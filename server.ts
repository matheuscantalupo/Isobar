import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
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

export const ISOBAR_VERSION = '2.2.0-rc.9';
export const APPIMAGE_FILENAME = `Isobar-${ISOBAR_VERSION}-x86_64.AppImage`;
export const SOURCE_ZIP_FILENAME = `Isobar-${ISOBAR_VERSION}-source.zip`;
export const CHECKSUMS_FILENAME = `Isobar-${ISOBAR_VERSION}-SHA256SUMS.txt`;

const APPIMAGE_FILE = path.join(OUT_DIR, APPIMAGE_FILENAME);
const SOURCE_ZIP_FILE = path.join(OUT_DIR, SOURCE_ZIP_FILENAME);
const CHECKSUMS_FILE = path.join(OUT_DIR, CHECKSUMS_FILENAME);
const APPDIR_TAR_FILE = path.join(OUT_DIR, 'isobar-appdir.tar.gz');

export interface BuildStatus {
  built: boolean;
  fileName: string;
  sizeBytes: number;
  sha256: string | null;
  builtAt: string | null;
  appDirTarSizeBytes: number;
}

export interface ServerSecurityOptions {
  adminToken?: string;
  nodeEnv?: string;
  disableVite?: boolean;
  appUrl?: string;
  sharedAppUrl?: string;
}

const EPHEMERAL_ADMIN_TOKEN = crypto.randomBytes(32).toString('hex');

export function resolveBindHost(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.HOST?.trim();
  if (explicit) return explicit;
  return env.ISOBAR_ALLOW_REMOTE === '1' ? '0.0.0.0' : '127.0.0.1';
}

export function resolveAdminToken(overrideToken?: string, env: NodeJS.ProcessEnv = process.env): string {
  return overrideToken?.trim() || env.ISOBAR_ADMIN_TOKEN?.trim() || EPHEMERAL_ADMIN_TOKEN;
}

function extractProvidedAdminToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return token || null;
  }
  const header = req.headers['x-isobar-admin-token'];
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }
  return null;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseHostHeader(rawHost: string | undefined): { hostname: string; port: string } | null {
  if (!rawHost) return null;
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed || /[\s/\\@,]/.test(trimmed)) return null;
  if (trimmed.startsWith('[')) {
    const m = /^(\[::1\])(?::(\d+))?$/.exec(trimmed);
    return m ? { hostname: m[1], port: m[2] ?? '' } : null;
  }
  const colonIdx = trimmed.lastIndexOf(':');
  if (colonIdx > 0 && trimmed.indexOf(':') === colonIdx) {
    const port = trimmed.slice(colonIdx + 1);
    if (!/^\d+$/.test(port)) return null;
    return { hostname: trimmed.slice(0, colonIdx), port };
  }
  return { hostname: trimmed, port: '' };
}

function computeSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function verifyType2AppImageFile(filePath: string, runtimeSize: number): void {
  const fd = fs.openSync(filePath, 'r');
  try {
    const elfHdr = Buffer.alloc(20);
    const r1 = fs.readSync(fd, elfHdr, 0, elfHdr.length, 0);
    if (r1 < 18) {
      throw new Error('Arquivo AppImage truncado.');
    }
    if (elfHdr[0] !== 0x7f || elfHdr[1] !== 0x45 || elfHdr[2] !== 0x4c || elfHdr[3] !== 0x46) {
      throw new Error('AppImage inválido: cabeçalho ELF ausente.');
    }
    if (elfHdr[4] !== 2 || elfHdr.readUInt16LE(18) !== 62) {
      throw new Error('AppImage inválido: runtime não é ELF x86_64.');
    }
    if (elfHdr[8] !== 0x41 || elfHdr[9] !== 0x49 || elfHdr[10] !== 0x02) {
      throw new Error('AppImage inválido: assinatura AppImage Type 2 (AI\\x02) ausente.');
    }
    const sqHdr = Buffer.alloc(4);
    const r2 = fs.readSync(fd, sqHdr, 0, 4, runtimeSize);
    if (r2 < 4 || sqHdr.toString('ascii') !== 'hsqs') {
      throw new Error('AppImage inválido: assinatura SquashFS (hsqs) ausente após o runtime.');
    }
  } finally {
    fs.closeSync(fd);
  }
}

export function writeChecksumsFile(): string {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const lines: string[] = [];
  if (fs.existsSync(APPIMAGE_FILE)) {
    lines.push(`${computeSha256(APPIMAGE_FILE)}  ${APPIMAGE_FILENAME}`);
  }
  if (fs.existsSync(SOURCE_ZIP_FILE)) {
    lines.push(`${computeSha256(SOURCE_ZIP_FILE)}  ${SOURCE_ZIP_FILENAME}`);
  }
  if (lines.length === 0) {
    throw new Error('Nenhum artefato distribuível encontrado em .appimage-out/ para gerar SHA256SUMS.');
  }
  fs.writeFileSync(CHECKSUMS_FILE, `${lines.join('\n')}\n`, 'utf8');
  return CHECKSUMS_FILE;
}

function getBuildStatus(): BuildStatus {
  if (!fs.existsSync(APPIMAGE_FILE)) {
    return {
      built: false,
      fileName: APPIMAGE_FILENAME,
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
    fileName: APPIMAGE_FILENAME,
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

    logs.push('[2/4] Montando AppDir (Type 2) e compilando binários nativos C...');
    fs.cpSync(path.join(APPIMAGE_SRC_DIR, 'AppDir'), stageDir, { recursive: true });
    const stagedDistDir = path.join(stageDir, 'usr', 'share', 'isobar', 'dist');
    fs.cpSync(distDir, stagedDistDir, { recursive: true });
    fs.rmSync(path.join(stagedDistDir, 'assets', 'aistudio'), { recursive: true, force: true });

    for (const docFile of [
      'LICENSE',
      'LICENSES.md',
      'THIRD_PARTY_NOTICES.md',
      'README.md',
      'BUILD.md',
      'CHANGELOG.md',
      'SECURITY.md',
      'CONTRIBUTING.md',
      'TEST_REPORT.md',
    ]) {
      const docSrc = path.join(ROOT_DIR, docFile);
      if (fs.existsSync(docSrc)) {
        fs.copyFileSync(docSrc, path.join(stageDir, 'usr', 'share', 'doc', 'isobar', docFile));
      }
    }

    const licensesSrcDir = path.join(ROOT_DIR, 'licenses');
    if (fs.existsSync(licensesSrcDir)) {
      fs.cpSync(licensesSrcDir, path.join(stageDir, 'usr', 'share', 'doc', 'isobar', 'licenses'), {
        recursive: true,
      });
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
      throw new Error('Dependência ausente: appimage/runtime-x86_64 não encontrado para empacotamento Type 2.');
    }

    logs.push('[3/4] Validando .desktop e gerando SquashFS Type 2...');
    try {
      await execFileAsync('desktop-file-validate', [path.join(stageDir, 'isobar.desktop')], {
        cwd: ROOT_DIR,
        timeout: 15000,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'ENOENT') throw err;
    }

    let packagedType2 = false;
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
      packagedType2 = true;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'ENOENT') throw err;
    }

    if (!packagedType2) {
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
        packagedType2 = true;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code !== 'ENOENT') throw err;
      }

      if (!packagedType2) {
        const makeSquashPy = path.join(APPIMAGE_SRC_DIR, 'make_squashfs.py');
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
            packagedType2 = true;
          } catch (err) {
            const code = (err as { code?: string })?.code;
            if (code !== 'ENOENT') throw err;
          }
        }
      }
    }

    if (!packagedType2) {
      throw new Error(
        'Empacotamento AppImage Type 2 falhou: nenhuma ferramenta SquashFS disponível. Instale "appimagetool" ou "squashfs-tools" (mksquashfs), ou garanta "python3" com appimage/make_squashfs.py.'
      );
    }

    verifyType2AppImageFile(APPIMAGE_FILE, fs.statSync(runtimeFile).size);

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
    writeChecksumsFile();
    logs.push('[4/4] AppImage Type 2 (AI\\x02 + SquashFS) validado com sucesso.');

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

function sendSafeOutArtifact(
  res: express.Response,
  filePath: string,
  contentType: string,
  downloadName: string
): void {
  const resolvedOut = path.resolve(OUT_DIR);
  const resolvedTarget = path.resolve(filePath);
  if (!resolvedTarget.startsWith(resolvedOut + path.sep)) {
    res.status(403).json({ error: 'Caminho de artefato fora do diretório autorizado.' });
    return;
  }
  if (!fs.existsSync(resolvedTarget)) {
    res.status(404).json({
      error: `Artefato ${downloadName} ainda não foi gerado.`,
    });
    return;
  }
  const st = fs.lstatSync(resolvedTarget);
  if (!st.isFile() || st.isSymbolicLink()) {
    res.status(403).json({ error: 'Artefato inválido ou symlink bloqueado.' });
    return;
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(st.size));
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  fs.createReadStream(resolvedTarget).pipe(res);
}

export async function createIsobarApp(options: ServerSecurityOptions = {}): Promise<{
  app: express.Express;
  adminToken: string;
}> {
  const app = express();
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';
  const adminToken = resolveAdminToken(options.adminToken);

  const allowedHostnames = new Set<string>(['localhost', '127.0.0.1', '[::1]']);
  const allowedOrigins = new Set<string>();

  for (const urlStr of [
    options.appUrl ?? process.env.APP_URL,
    options.sharedAppUrl ?? process.env.SHARED_APP_URL,
  ]) {
    if (!urlStr || !urlStr.trim()) continue;
    try {
      const parsed = new URL(urlStr.trim());
      allowedHostnames.add(parsed.hostname.toLowerCase());
      allowedOrigins.add(parsed.origin);
    } catch {
      /* ignore invalid URL */
    }
  }

  if (process.env.ISOBAR_ALLOWED_HOSTS) {
    for (const h of process.env.ISOBAR_ALLOWED_HOSTS.split(',')) {
      const trimmed = h.trim().toLowerCase();
      if (trimmed) allowedHostnames.add(trimmed);
    }
  }

  const isAllowedOrigin = (originHeader: string, req: express.Request): boolean => {
    try {
      const parsed = new URL(originHeader);
      if (allowedOrigins.has(parsed.origin)) return true;
      if (parsed.protocol !== 'http:') return false;
      const host = parsed.hostname.toLowerCase();
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return false;
      const localPort = req.socket?.localPort ? String(req.socket.localPort) : '';
      return parsed.port === '' || parsed.port === localPort;
    } catch {
      return false;
    }
  };

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const parsedHost = parseHostHeader(req.headers.host);
    if (!parsedHost || !allowedHostnames.has(parsedHost.hostname)) {
      res.status(403).json({ error: 'Host não autorizado.' });
      return;
    }

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null;
    const isApi = req.path.startsWith('/api/');
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());

    if (origin) {
      if (!isAllowedOrigin(origin, req)) {
        if (isApi || isMutating) {
          res.status(403).json({ error: 'Origin não autorizada (proteção CSRF/CORS).' });
          return;
        }
      } else {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Isobar-Admin-Token');
      }
    }

    const fetchSite = typeof req.headers['sec-fetch-site'] === 'string'
      ? req.headers['sec-fetch-site'].toLowerCase()
      : '';
    const isSensitiveGet =
      req.path.startsWith('/api/persistence/') || req.query.rebuild === '1';
    if ((isMutating || isSensitiveGet) && fetchSite === 'cross-site') {
      res.status(403).json({ error: 'Requisição cross-site bloqueada.' });
      return;
    }

    if (req.method === 'OPTIONS' && isApi) {
      res.status(204).end();
      return;
    }

    if (isApi && isMutating) {
      const ct = (req.headers['content-type'] ?? '').toLowerCase();
      if (ct && !ct.startsWith('application/json')) {
        res.status(415).json({ error: 'Content-Type deve ser application/json.' });
        return;
      }
    }

    next();
  });

  app.use(express.json({ limit: '2mb' }));

  const requireAdminBuildAccess = (req: express.Request, res: express.Response): boolean => {
    if (isProd) {
      res.status(403).json({ error: 'Rotas de compilação administrativas estão desabilitadas em modo produção.' });
      return false;
    }
    const provided = extractProvidedAdminToken(req);
    if (!provided || !timingSafeTokenMatch(provided, adminToken)) {
      res.status(401).json({
        error: 'Autenticação administrativa necessária (header Authorization: Bearer <ISOBAR_ADMIN_TOKEN> ou X-Isobar-Admin-Token).',
      });
      return false;
    }
    return true;
  };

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
      if (!req.is('application/json')) {
        res.status(415).json({ ok: false, error: 'Content-Type application/json obrigatório.' });
        return;
      }
      const result = saveSettingsXdg(req.body?.settings ?? req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao gravar configurações XDG';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.put('/api/persistence/scenarios', (req, res) => {
    try {
      if (!req.is('application/json')) {
        res.status(415).json({ ok: false, error: 'Content-Type application/json obrigatório.' });
        return;
      }
      const result = saveScenariosXdg(req.body?.scenarios ?? req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao gravar cenários XDG';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/persistence/migrate-localstorage', (req, res) => {
    try {
      if (!req.is('application/json')) {
        res.status(415).json({ ok: false, error: 'Content-Type application/json obrigatório.' });
        return;
      }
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
      const base = path.resolve(APPIMAGE_SRC_DIR);
      const full = path.resolve(base, rel);
      if (!full.startsWith(base + path.sep)) return '';
      return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
    };

    res.json({
      version: ISOBAR_VERSION,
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
    if (!requireAdminBuildAccess(req, res)) return;
    try {
      const force = Boolean(req.body?.force);
      const result = await buildAppImageBundle(force);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao compilar .AppImage Type 2';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/appimage/download', async (req, res) => {
    try {
      if (req.query.rebuild === '1') {
        if (!requireAdminBuildAccess(req, res)) return;
        await buildAppImageBundle(true);
      }
      sendSafeOutArtifact(res, APPIMAGE_FILE, 'application/x-executable', APPIMAGE_FILENAME);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download do AppImage';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/appimage/download-appdir', async (req, res) => {
    try {
      if (req.query.rebuild === '1') {
        if (!requireAdminBuildAccess(req, res)) return;
        await buildAppImageBundle(true);
      }
      sendSafeOutArtifact(
        res,
        APPDIR_TAR_FILE,
        'application/gzip',
        `isobar-${ISOBAR_VERSION}-appdir-linux-x86_64.tar.gz`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download do AppDir';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/source/info', (_req, res) => {
    if (!fs.existsSync(SOURCE_ZIP_FILE)) {
      res.json({
        built: false,
        fileName: SOURCE_ZIP_FILENAME,
        sizeBytes: 0,
        sha256: null,
        builtAt: null,
      });
      return;
    }
    const st = fs.statSync(SOURCE_ZIP_FILE);
    res.json({
      built: true,
      fileName: SOURCE_ZIP_FILENAME,
      sizeBytes: st.size,
      sha256: computeSha256(SOURCE_ZIP_FILE),
      builtAt: st.mtime.toISOString(),
    });
  });

  app.get('/api/source/download', async (req, res) => {
    try {
      if (req.query.rebuild === '1') {
        if (!requireAdminBuildAccess(req, res)) return;
        await execFileAsync('node', [path.join(ROOT_DIR, 'scripts', 'package-source.mjs')], {
          cwd: ROOT_DIR,
          timeout: 60000,
        });
        writeChecksumsFile();
      }
      sendSafeOutArtifact(res, SOURCE_ZIP_FILE, 'application/zip', SOURCE_ZIP_FILENAME);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha no download do código-fonte';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/checksums/download', (_req, res) => {
    try {
      if (!fs.existsSync(CHECKSUMS_FILE) && (fs.existsSync(APPIMAGE_FILE) || fs.existsSync(SOURCE_ZIP_FILE))) {
        writeChecksumsFile();
      }
      sendSafeOutArtifact(res, CHECKSUMS_FILE, 'text/plain; charset=utf-8', CHECKSUMS_FILENAME);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao obter arquivo de checksums';
      res.status(500).json({ error: message });
    }
  });

  if (!options.disableVite) {
    if (!isProd) {
      const disableHmr = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ...(disableHmr ? { ws: false, hmr: false, watch: null } : {}),
        },
        appType: 'spa',
      });
      if (disableHmr) {
        // Vite 8 still executes transport.connect() inside /@vite/client even when hmr/ws are false.
        // Preserve all real CSS/overlay helpers while skipping the WebSocket handshake in HMR-disabled environments.
        app.get('/@vite/client', async (_req, res, next) => {
          try {
            const transformed = await vite.transformRequest('/@vite/client');
            if (!transformed) {
              next();
              return;
            }
            const code = transformed.code.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled via DISABLE_HMR=true */'
            );
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            res.send(code);
          } catch (err) {
            next(err);
          }
        });
      }
      app.use(vite.middlewares);
    } else {
      const distDir = path.join(ROOT_DIR, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return { app, adminToken };
}

export async function startServer(): Promise<void> {
  const { app } = await createIsobarApp();
  const host = resolveBindHost();
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, host, () => {
    console.log(`Isobar ${ISOBAR_VERSION} server listening on http://${host}:${port}`);
  });
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer();
}
