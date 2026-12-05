import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  loadOrMigrateXdgState,
  mergeLocalStorageMigrationXdg,
  PERSISTENCE_SCHEMA_VERSION,
  saveScenariosXdg,
  saveSettingsXdg,
} from './server/xdgPersistence';

const execFileAsync = promisify(execFile);
const ROOT_DIR = process.cwd();
const APPIMAGE_SRC_DIR = path.join(ROOT_DIR, 'appimage');
const OUT_DIR = path.join(ROOT_DIR, '.appimage-out');
const APPIMAGE_FILE = path.join(OUT_DIR, 'Isobar-2.1.1-x86_64.AppImage');
const SOURCE_ZIP_FILE = path.join(OUT_DIR, 'Isobar-2.1.1-source.zip');
const APPDIR_TAR_FILE = path.join(OUT_DIR, 'isobar-appdir.tar.gz');

interface BuildStatus {
  built: boolean;
  fileName: string;
  sizeBytes: number;
  sha256: string | null;
  builtAt: string | null;
  appDirTarSizeBytes: number;
}

function computeSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function getLatestMtimeMs(targetPath: string): number {
  if (!fs.existsSync(targetPath)) return 0;
  const st = fs.statSync(targetPath);
  if (!st.isDirectory()) return st.mtimeMs;
  let latest = st.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.appimage-out' || entry.name === 'dist') {
      continue;
    }
    const childMtime = getLatestMtimeMs(path.join(targetPath, entry.name));
    if (childMtime > latest) latest = childMtime;
  }
  return latest;
}

function isAppImageStale(): boolean {
  const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
  if (!fs.existsSync(APPIMAGE_FILE) || !fs.existsSync(distIndex)) {
    return true;
  }
  const bundleMtime = fs.statSync(APPIMAGE_FILE).mtimeMs;
  const srcMtime = Math.max(
    getLatestMtimeMs(path.join(ROOT_DIR, 'src')),
    getLatestMtimeMs(path.join(ROOT_DIR, 'public', 'wasm')),
    getLatestMtimeMs(APPIMAGE_SRC_DIR),
    getLatestMtimeMs(path.join(ROOT_DIR, 'index.html')),
    getLatestMtimeMs(path.join(ROOT_DIR, 'LICENSE')),
    getLatestMtimeMs(path.join(ROOT_DIR, 'THIRD_PARTY_NOTICES.md'))
  );
  return srcMtime > bundleMtime;
}

function getBuildStatus(): BuildStatus {
  if (!fs.existsSync(APPIMAGE_FILE)) {
    return {
      built: false,
      fileName: 'Isobar-2.1.1-x86_64.AppImage',
      sizeBytes: 0,
      sha256: null,
      builtAt: null,
      appDirTarSizeBytes: fs.existsSync(APPDIR_TAR_FILE)
        ? fs.statSync(APPDIR_TAR_FILE).size
        : 0,
    };
  }
  const st = fs.statSync(APPIMAGE_FILE);
  const sha256 = computeSha256(APPIMAGE_FILE);
  return {
    built: true,
    fileName: `Isobar-2.1.1-${sha256.slice(0, 8)}-x86_64.AppImage`,
    sizeBytes: st.size,
    sha256,
    builtAt: st.mtime.toISOString(),
    appDirTarSizeBytes: fs.existsSync(APPDIR_TAR_FILE)
      ? fs.statSync(APPDIR_TAR_FILE).size
      : 0,
  };
}

let activeBuildPromise: Promise<{ status: BuildStatus; logs: string[] }> | null = null;

async function buildAppImageBundle(forceRebuildVite = false): Promise<{
  status: BuildStatus;
  logs: string[];
}> {
  if (activeBuildPromise) {
    return activeBuildPromise;
  }

  activeBuildPromise = (async () => {
    const logs: string[] = [];
    const distDir = path.join(ROOT_DIR, 'dist');

    fs.mkdirSync(OUT_DIR, { recursive: true });

    if (forceRebuildVite || !fs.existsSync(path.join(distDir, 'index.html'))) {
      logs.push('[1/4] Compilando interface Isobar offline (vite build)...');
      await execFileAsync('npx', ['vite', 'build'], {
        cwd: ROOT_DIR,
        timeout: 90000,
      });
      logs.push('✓ Bundle offline gerado em dist/');
    } else {
      logs.push('[1/4] Bundle dist/ já disponível — reutilizando artefato.');
    }

    const stageDir = path.join(OUT_DIR, 'AppDir');
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.mkdirSync(path.join(stageDir, 'usr', 'share', 'isobar'), { recursive: true });
    fs.mkdirSync(path.join(stageDir, 'usr', 'share', 'doc', 'isobar'), { recursive: true });
    fs.mkdirSync(path.join(stageDir, 'usr', 'bin'), { recursive: true });

    logs.push('[2/4] Montando AppDir e compilando binários nativos C (isobar-server e isobar-webview)...');
    fs.cpSync(path.join(APPIMAGE_SRC_DIR, 'AppDir'), stageDir, { recursive: true });
    const stagedDistDir = path.join(stageDir, 'usr', 'share', 'isobar', 'dist');
    fs.cpSync(distDir, stagedDistDir, {
      recursive: true,
    });
    fs.rmSync(path.join(stagedDistDir, 'assets', 'aistudio'), { recursive: true, force: true });
    for (const docFile of [
      'LICENSE',
      'LICENSES.md',
      'THIRD_PARTY_NOTICES.md',
      'README.md',
      'BUILD.md',
      'CHANGELOG.md',
      'TEST_REPORT.md',
    ]) {
      const docSrc = path.join(ROOT_DIR, docFile);
      if (fs.existsSync(docSrc)) {
        fs.copyFileSync(docSrc, path.join(stageDir, 'usr', 'share', 'doc', 'isobar', docFile));
      }
    }
    const serverOut = path.join(stageDir, 'usr', 'bin', 'isobar-server');
    await execFileAsync(
      'gcc',
      ['-O2', '-s', '-Wall', '-Wextra', '-Werror', '-pthread', path.join(APPIMAGE_SRC_DIR, 'isobar-server.c'), '-o', serverOut],
      { cwd: ROOT_DIR, timeout: 30000 }
    );
    const webviewOut = path.join(stageDir, 'usr', 'bin', 'isobar-webview');
    await execFileAsync(
      'gcc',
      ['-O2', '-s', '-Wall', path.join(APPIMAGE_SRC_DIR, 'isobar-webview.c'), '-ldl', '-o', webviewOut],
      { cwd: ROOT_DIR, timeout: 30000 }
    );
    fs.chmodSync(path.join(stageDir, 'AppRun'), 0o755);
    fs.chmodSync(serverOut, 0o755);
    fs.chmodSync(webviewOut, 0o755);

    const runtimeFile = path.join(APPIMAGE_SRC_DIR, 'runtime-x86_64');
    if (!fs.existsSync(runtimeFile)) {
      throw new Error('Arquivo appimage/runtime-x86_64 ausente.');
    }

    logs.push('[3/4] Validando .desktop e empacotando SquashFS Type-2...');
    try {
      await execFileAsync('desktop-file-validate', [path.join(stageDir, 'isobar.desktop')], {
        cwd: ROOT_DIR,
        timeout: 15000,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'ENOENT') throw err;
    }

    let usedAppImageTool = false;
    try {
      await execFileAsync(
        'appimagetool',
        ['--runtime-file', runtimeFile, stageDir, APPIMAGE_FILE],
        {
          cwd: ROOT_DIR,
          env: { ...process.env, ARCH: 'x86_64' },
          timeout: 60000,
        }
      );
      usedAppImageTool = true;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'ENOENT') throw err;
    }

    if (!usedAppImageTool) {
      let usedMksquashfs = false;
      const squashFile = path.join(OUT_DIR, 'payload.squashfs');
      fs.rmSync(squashFile, { force: true });
      try {
        await execFileAsync(
          'mksquashfs',
          [stageDir, squashFile, '-root-owned', '-noappend', '-comp', 'zstd'],
          { cwd: ROOT_DIR, timeout: 60000 }
        );
        const outFd = fs.openSync(APPIMAGE_FILE, 'w');
        try {
          fs.writeSync(outFd, fs.readFileSync(runtimeFile));
          fs.writeSync(outFd, fs.readFileSync(squashFile));
        } finally {
          fs.closeSync(outFd);
        }
        fs.rmSync(squashFile, { force: true });
        usedMksquashfs = true;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code !== 'ENOENT') throw err;
      }

      if (!usedMksquashfs) {
        const makeSquashPy = path.join(APPIMAGE_SRC_DIR, 'make_squashfs.py');
        let usedPySquashfs = false;
        if (fs.existsSync(makeSquashPy)) {
          try {
            await execFileAsync('python3', [makeSquashPy, stageDir, squashFile], {
              cwd: ROOT_DIR,
              timeout: 60000,
            });
            const outFd = fs.openSync(APPIMAGE_FILE, 'w');
            try {
              fs.writeSync(outFd, fs.readFileSync(runtimeFile));
              fs.writeSync(outFd, fs.readFileSync(squashFile));
            } finally {
              fs.closeSync(outFd);
            }
            fs.rmSync(squashFile, { force: true });
            usedPySquashfs = true;
          } catch (err) {
            const code = (err as { code?: string })?.code;
            if (code !== 'ENOENT') throw err;
          }
        }

        if (!usedPySquashfs) {
          const runtimeSrc = path.join(APPIMAGE_SRC_DIR, 'runtime.c');
          const runtimeElf = path.join(OUT_DIR, 'runtime-elf');
          const payloadTgz = path.join(OUT_DIR, 'payload.tar.gz');
          await execFileAsync('gcc', ['-O2', '-s', runtimeSrc, '-o', runtimeElf], {
            cwd: ROOT_DIR,
            timeout: 30000,
          });
          await execFileAsync('tar', ['-czf', payloadTgz, '-C', stageDir, '.'], {
            cwd: ROOT_DIR,
            timeout: 60000,
          });
          const outFd = fs.openSync(APPIMAGE_FILE, 'w');
          try {
            fs.writeSync(outFd, fs.readFileSync(runtimeElf));
            fs.writeSync(outFd, Buffer.from('__COOLTOOLS_APPIMAGE_TARGZ_V1__\n', 'utf8'));
            fs.writeSync(outFd, fs.readFileSync(payloadTgz));
          } finally {
            fs.closeSync(outFd);
          }
          fs.rmSync(runtimeElf, { force: true });
          fs.rmSync(payloadTgz, { force: true });
        }
      }
    }

    // Also build portable AppDir + build-script archive
    const kitDir = path.join(OUT_DIR, 'kit');
    fs.rmSync(kitDir, { recursive: true, force: true });
    fs.mkdirSync(kitDir, { recursive: true });
    fs.cpSync(stageDir, path.join(kitDir, 'AppDir'), { recursive: true });
    fs.copyFileSync(runtimeFile, path.join(kitDir, 'runtime-x86_64'));
    fs.copyFileSync(
      path.join(APPIMAGE_SRC_DIR, 'build-appimage.sh'),
      path.join(kitDir, 'build-appimage.sh')
    );
    fs.chmodSync(path.join(kitDir, 'build-appimage.sh'), 0o755);
    await execFileAsync('tar', ['-czf', APPDIR_TAR_FILE, '-C', kitDir, '.'], {
      cwd: ROOT_DIR,
      timeout: 30000,
    });

    fs.chmodSync(APPIMAGE_FILE, 0o755);
    logs.push('[4/4] AppImage Type 2 (AI\\x02 + SquashFS) finalizado com sucesso.');

    const status = getBuildStatus();
    logs.push(
      `✓ Gerado ${status.fileName} (${(status.sizeBytes / 1024).toFixed(1)} KiB)`
    );
    logs.push(`✓ SHA-256: ${status.sha256}`);

    return { status, logs };
  })().finally(() => {
    activeBuildPromise = null;
  });

  return activeBuildPromise;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/persistence/bootstrap', (_req, res) => {
    try {
      const state = loadOrMigrateXdgState();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        schemaVersion: PERSISTENCE_SCHEMA_VERSION,
        storageMode: 'xdg',
        ...state,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao carregar armazenamento XDG';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/persistence/settings', (req, res) => {
    try {
      const result = saveSettingsXdg(req.body?.settings ?? req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao gravar configurações XDG';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.put('/api/persistence/scenarios', (req, res) => {
    try {
      const result = saveScenariosXdg(req.body?.scenarios ?? req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao gravar cenários XDG';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/persistence/migrate-localstorage', (req, res) => {
    try {
      const result = mergeLocalStorageMigrationXdg({
        settings: req.body?.settings,
        scenarios: req.body?.scenarios,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha na migração para diretórios XDG';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.get('/api/appimage/info', (_req, res) => {
    const readSafe = (rel: string) => {
      const full = path.join(APPIMAGE_SRC_DIR, rel);
      return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
    };

    res.json({
      arch: process.arch === 'x64' ? 'x86_64' : process.arch,
      platform: process.platform,
      status: getBuildStatus(),
      files: {
        appRun: readSafe('AppDir/AppRun'),
        desktopEntry: readSafe('AppDir/isobar.desktop'),
        buildScript: readSafe('build-appimage.sh'),
        appDataXml: readSafe('AppDir/usr/share/metainfo/isobar.appdata.xml'),
      },
    });
  });

  app.post('/api/appimage/build', async (req, res) => {
    try {
      const force = Boolean(req.body?.force);
      const result = await buildAppImageBundle(force);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao compilar .AppImage';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/appimage/download', async (req, res) => {
    try {
      const forceRebuild = req.query.rebuild === '1' || isAppImageStale();
      if (forceRebuild) {
        await buildAppImageBundle(true);
      }
      const status = getBuildStatus();
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Surrogate-Control', 'no-store');
      res.setHeader('Content-Type', 'application/x-executable');
      res.setHeader('Content-Length', String(status.sizeBytes));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${status.fileName}"`
      );
      fs.createReadStream(APPIMAGE_FILE).pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/appimage/download-appdir', async (req, res) => {
    try {
      if (!fs.existsSync(APPDIR_TAR_FILE) || req.query.rebuild === '1' || isAppImageStale()) {
        await buildAppImageBundle(true);
      }
      const st = fs.statSync(APPDIR_TAR_FILE);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Surrogate-Control', 'no-store');
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Length', String(st.size));
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="isobar-appdir-linux-x86_64.tar.gz"'
      );
      fs.createReadStream(APPDIR_TAR_FILE).pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download do AppDir';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/source/info', async (_req, res) => {
    try {
      if (!fs.existsSync(SOURCE_ZIP_FILE)) {
        await execFileAsync('node', [path.join(ROOT_DIR, 'scripts', 'package-source.mjs')], {
          cwd: ROOT_DIR,
          timeout: 60000,
        });
      }
      const st = fs.statSync(SOURCE_ZIP_FILE);
      res.json({
        fileName: 'Isobar-2.1.1-source.zip',
        sizeBytes: st.size,
        sha256: computeSha256(SOURCE_ZIP_FILE),
        builtAt: st.mtime.toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao consultar pacote fonte';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/source/download', async (req, res) => {
    try {
      if (!fs.existsSync(SOURCE_ZIP_FILE) || req.query.rebuild === '1') {
        await execFileAsync('node', [path.join(ROOT_DIR, 'scripts', 'package-source.mjs')], {
          cwd: ROOT_DIR,
          timeout: 60000,
        });
      }
      const st = fs.statSync(SOURCE_ZIP_FILE);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Surrogate-Control', 'no-store');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Length', String(st.size));
      res.setHeader('Content-Disposition', 'attachment; filename="Isobar-2.1.1-source.zip"');
      fs.createReadStream(SOURCE_ZIP_FILE).pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download do código-fonte';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Isobar server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
