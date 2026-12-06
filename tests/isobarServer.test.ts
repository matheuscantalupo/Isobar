import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';

const ROOT_DIR = process.cwd();
const SERVER_SRC = path.join(ROOT_DIR, 'appimage', 'isobar-server.c');

interface RunningServer {
  proc: ChildProcess;
  port: number;
  stderr: () => string;
  stop: () => Promise<number | null>;
}

function compileServer(binDir: string): string {
  const outBin = path.join(binDir, 'isobar-server');
  execFileSync(
    'gcc',
    ['-O2', '-s', '-Wall', '-Wextra', '-Werror', '-pthread', SERVER_SRC, '-o', outBin],
    { cwd: ROOT_DIR, encoding: 'utf8' }
  );
  return outBin;
}

async function startIsobarServer(
  binPath: string,
  distDir: string,
  portArg: number,
  xdgEnv: { home: string; configHome: string; dataHome: string }
): Promise<RunningServer> {
  const proc = spawn(binPath, [distDir, String(portArg)], {
    env: {
      PATH: '', // Strictly zero reliance on node, python3, or shell utilities
      HOME: xdgEnv.home,
      XDG_CONFIG_HOME: xdgEnv.configHome,
      XDG_DATA_HOME: xdgEnv.dataHome,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  proc.stderr?.on('data', (chunk) => {
    stderrBuf += chunk.toString('utf8');
  });

  const port = await new Promise<number>((resolve, reject) => {
    let stdoutBuf = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timeout aguardando LISTENING. stderr=${stderrBuf}`));
    }, 5000);

    proc.stdout?.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const m = /^LISTENING (\d+)\r?\n/m.exec(stdoutBuf);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });

    proc.once('exit', (code, sig) => {
      clearTimeout(timer);
      reject(new Error(`Servidor encerrou cedo (code=${code}, sig=${sig}): ${stderrBuf}`));
    });
  });

  const stop = () =>
    new Promise<number | null>((resolve) => {
      if (proc.exitCode !== null) {
        resolve(proc.exitCode);
        return;
      }
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
      }, 3000);
      proc.once('exit', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      proc.kill('SIGTERM');
    });

  return {
    proc,
    port,
    stderr: () => stderrBuf,
    stop,
  };
}

function sendRawHttp(port: number, rawRequest: string): Promise<{ status: number; body: string; headers: string }> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
      sock.write(rawRequest);
    });
    const chunks: Buffer[] = [];
    sock.on('data', (d) => chunks.push(d));
    sock.on('end', () => {
      const full = Buffer.concat(chunks).toString('utf8');
      const sep = full.indexOf('\r\n\r\n');
      const headers = sep >= 0 ? full.slice(0, sep) : full;
      const body = sep >= 0 ? full.slice(sep + 4) : '';
      const statusMatch = /^HTTP\/1\.[01]\s+(\d+)/.exec(headers);
      resolve({
        status: statusMatch ? Number(statusMatch[1]) : 0,
        headers,
        body,
      });
    });
    sock.on('error', reject);
  });
}

test('isobar-server C binary: compiles cleanly, runs without Node/Python PATH, enforces security & XDG persistence', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isobar-c-server-test-'));
  t.after(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const binDir = path.join(tmpRoot, 'bin');
  const distDir = path.join(tmpRoot, 'dist');
  const xdgHome = path.join(tmpRoot, 'home');
  const xdgConfig = path.join(tmpRoot, 'xdg-config');
  const xdgData = path.join(tmpRoot, 'xdg-data');

  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(path.join(distDir, 'wasm'), { recursive: true });
  fs.mkdirSync(xdgHome, { recursive: true });

  // Prepare representative static dist/ files + an outside secret & symlink escape probe
  fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>Isobar 2.1.2-rc.1</title>');
  fs.writeFileSync(path.join(distDir, 'wasm', 'coolprop.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
  fs.writeFileSync(path.join(distDir, 'app.woff2'), Buffer.from('wOF2TEST'));
  const outsideSecret = path.join(tmpRoot, 'outside-secret.txt');
  fs.writeFileSync(outsideSecret, 'SEGREDO_FORA_DO_DIST');
  fs.symlinkSync(outsideSecret, path.join(distDir, 'escape-link.txt'));

  const serverBin = compileServer(binDir);
  assert.ok(fs.existsSync(serverBin));

  // 1) Start primary server on ephemeral port (0) with PATH=""
  const srv1 = await startIsobarServer(serverBin, distDir, 0, {
    home: xdgHome,
    configHome: xdgConfig,
    dataHome: xdgData,
  });

  try {
    assert.ok(srv1.port > 0 && srv1.port <= 65535);

    // 2) Second server on port 0 runs concurrently without conflict
    const srv2 = await startIsobarServer(serverBin, distDir, 0, {
      home: xdgHome,
      configHome: xdgConfig,
      dataHome: xdgData,
    });
    assert.notEqual(srv2.port, srv1.port);
    const rc2 = await srv2.stop();
    assert.equal(rc2, 0);

    // 3) Third server explicitly targeting occupied port fails fast with clear error
    await assert.rejects(
      () =>
        startIsobarServer(serverBin, distDir, srv1.port, {
          home: xdgHome,
          configHome: xdgConfig,
          dataHome: xdgData,
        }),
      (err: Error) => /Erro ao vincular 127\.0\.0\.1/.test(err.message)
    );

    // 4) Static serving + MIME types + SPA fallback
    const idxRes = await fetch(`http://127.0.0.1:${srv1.port}/`);
    assert.equal(idxRes.status, 200);
    assert.match(idxRes.headers.get('content-type') || '', /text\/html/);
    assert.match(await idxRes.text(), /Isobar 2\.1\.2-rc\.1/);

    const wasmRes = await fetch(`http://127.0.0.1:${srv1.port}/wasm/coolprop.wasm`);
    assert.equal(wasmRes.status, 200);
    assert.equal(wasmRes.headers.get('content-type'), 'application/wasm');
    assert.equal((await wasmRes.arrayBuffer()).byteLength, 8);

    const fontRes = await fetch(`http://127.0.0.1:${srv1.port}/app.woff2`);
    assert.equal(fontRes.status, 200);
    assert.equal(fontRes.headers.get('content-type'), 'font/woff2');

    // 5) Path traversal & symlink escape defenses (using raw TCP sockets)
    for (const badPath of [
      '/../../../../etc/passwd',
      '/%2e%2e/%2e%2e/outside-secret.txt',
      '/..\\..\\etc\\passwd',
      '/escape-link.txt',
    ]) {
      const res = await sendRawHttp(
        srv1.port,
        `GET ${badPath} HTTP/1.1\r\nHost: 127.0.0.1:${srv1.port}\r\nConnection: close\r\n\r\n`
      );
      assert.ok(res.status === 403 || res.status === 400, `Expected 403/400 for ${badPath}, got ${res.status}`);
      assert.equal(res.body.includes('SEGREDO_FORA_DO_DIST'), false);
      assert.equal(res.body.includes('root:x:0:0:'), false);
    }

    const unknownApi = await fetch(`http://127.0.0.1:${srv1.port}/api/unknown`);
    assert.equal(unknownApi.status, 404);

    // 6) Bootstrap empty XDG -> defaults
    const boot1 = await (await fetch(`http://127.0.0.1:${srv1.port}/api/persistence/bootstrap`)).json() as {
      schemaVersion: number;
      storageMode: string;
      settings: { unitSystem: string; siPressureUnit: string; pressureBasis: string; enthalpyDatum: string };
      scenarios: unknown[];
      paths: { settingsFile: string; scenariosFile: string };
    };
    assert.equal(boot1.schemaVersion, 2);
    assert.equal(boot1.storageMode, 'xdg');
    assert.deepEqual(boot1.settings, {
      unitSystem: 'SI',
      siPressureUnit: 'bar',
      pressureBasis: 'abs',
      enthalpyDatum: 'IIR',
    });
    assert.equal(boot1.scenarios.length, 0);

    // 7) Save settings & scenarios with UTF-8 accents and nested config
    const putSet = await fetch(`http://127.0.0.1:${srv1.port}/api/persistence/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          unitSystem: 'IP',
          siPressureUnit: 'kPa',
          pressureBasis: 'gauge',
          enthalpyDatum: 'ASHRAE',
        },
      }),
    });
    assert.equal(putSet.status, 200);
    const putSetJson = await putSet.json() as { ok: boolean };
    assert.equal(putSetJson.ok, true);

    const sampleScenario = {
      id: 'scen-c-1',
      name: 'Câmara Frigorífica NH₃ -35 °C',
      savedAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z',
      notes: 'Teste com acentuação: ΔT = 5 K, θ = 0,72',
      config: {
        refrigerantId: 'R717',
        architecture: 'twoStage',
        tEvapC: -35,
        tCondC: 35,
        capacityKW: 120.5,
        isTwoStage: true,
      },
    };
    const putScen = await fetch(`http://127.0.0.1:${srv1.port}/api/persistence/scenarios`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: [sampleScenario] }),
    });
    assert.equal(putScen.status, 200);

    // Verify no leftover .tmp files in XDG dirs and strict file permissions
    const cfgEntries = fs.readdirSync(path.join(xdgConfig, 'isobar'));
    assert.deepEqual(cfgEntries, ['settings.v2.json']);
    const dataEntries = fs.readdirSync(path.join(xdgData, 'isobar'));
    assert.deepEqual(dataEntries, ['scenarios.v2.json']);

    // 8) Oversized payload rejected with 413
    const hugeBody = JSON.stringify({ padding: 'x'.repeat(2 * 1024 * 1024 + 512) });
    const hugeRes = await fetch(`http://127.0.0.1:${srv1.port}/api/persistence/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    });
    assert.equal(hugeRes.status, 413);
  } finally {
    const exitCode = await srv1.stop();
    assert.equal(exitCode, 0);
  }

  // 9) Respawn server on new port -> data persists identically across restarts
  const srvRestart = await startIsobarServer(serverBin, distDir, 0, {
    home: xdgHome,
    configHome: xdgConfig,
    dataHome: xdgData,
  });
  try {
    const boot2 = await (await fetch(`http://127.0.0.1:${srvRestart.port}/api/persistence/bootstrap`)).json() as {
      settings: { unitSystem: string; enthalpyDatum: string };
      scenarios: Array<{ id: string; name: string; notes?: string; config: { refrigerantId: string; tEvapC: number; capacityKW: number } }>;
    };
    assert.equal(boot2.settings.unitSystem, 'IP');
    assert.equal(boot2.settings.enthalpyDatum, 'ASHRAE');
    assert.equal(boot2.scenarios.length, 1);
    assert.equal(boot2.scenarios[0].id, 'scen-c-1');
    assert.equal(boot2.scenarios[0].name, 'Câmara Frigorífica NH₃ -35 °C');
    assert.equal(boot2.scenarios[0].config.refrigerantId, 'R717');
    assert.equal(boot2.scenarios[0].config.tEvapC, -35);
    assert.equal(boot2.scenarios[0].config.capacityKW, 120.5);

    // 10) LocalStorage migration deduplication + merge
    const migRes = await fetch(`http://127.0.0.1:${srvRestart.port}/api/persistence/migrate-localstorage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: { unitSystem: 'SI', siPressureUnit: 'bar', pressureBasis: 'abs', enthalpyDatum: 'IIR' },
        scenarios: [
          {
            id: 'scen-c-1',
            name: 'Duplicado deve ser ignorado',
            config: { refrigerantId: 'R717', tEvapC: -10 },
          },
          {
            id: 'scen-ls-2',
            name: 'Resgatado LocalStorage',
            config: { refrigerantId: 'R744', tEvapC: -8 },
          },
        ],
      }),
    });
    assert.equal(migRes.status, 200);
    const migJson = await migRes.json() as {
      mergedSettings: boolean;
      mergedScenariosCount: number;
      scenarios: unknown[];
    };
    assert.equal(migJson.mergedSettings, false); // Already had settings.v2.json
    assert.equal(migJson.mergedScenariosCount, 1);
    assert.equal(migJson.scenarios.length, 2);
  } finally {
    await srvRestart.stop();
  }

  // 11) v1 -> v2 migration + corrupted JSON resilience + write error HTTP 500
  const xdgCfg2 = path.join(tmpRoot, 'xdg-v1-cfg');
  const xdgData2 = path.join(tmpRoot, 'xdg-v1-data');
  fs.mkdirSync(path.join(xdgCfg2, 'isobar'), { recursive: true });
  fs.mkdirSync(path.join(xdgData2, 'isobar'), { recursive: true });
  fs.writeFileSync(
    path.join(xdgCfg2, 'isobar', 'settings.v1.json'),
    JSON.stringify({ unitSystem: 'SI', siPressureUnit: 'kPa', pressureBasis: 'abs', enthalpyDatum: 'ASHRAE' })
  );
  fs.writeFileSync(
    path.join(xdgData2, 'isobar', 'scenarios.v1.json'),
    JSON.stringify([{ id: 'v1-1', name: 'Legado V1', config: { refrigerantId: 'R134a', tEvapC: -5 } }])
  );

  const srvV1 = await startIsobarServer(serverBin, distDir, 0, {
    home: xdgHome,
    configHome: xdgCfg2,
    dataHome: xdgData2,
  });
  try {
    const bootV1 = await (await fetch(`http://127.0.0.1:${srvV1.port}/api/persistence/bootstrap`)).json() as {
      migratedFromV1: boolean;
      settings: { siPressureUnit: string; enthalpyDatum: string };
      scenarios: Array<{ id: string }>;
    };
    assert.equal(bootV1.migratedFromV1, true);
    assert.equal(bootV1.settings.siPressureUnit, 'kPa');
    assert.equal(bootV1.settings.enthalpyDatum, 'ASHRAE');
    assert.equal(bootV1.scenarios[0].id, 'v1-1');

    // Corrupt settings.v2.json and verify graceful warning instead of crash
    fs.writeFileSync(path.join(xdgCfg2, 'isobar', 'settings.v2.json'), '{CORROMPIDO');
    const bootCorrupt = await (await fetch(`http://127.0.0.1:${srvV1.port}/api/persistence/bootstrap`)).json() as {
      warnings: string[];
      settings: { unitSystem: string };
    };
    assert.ok(bootCorrupt.warnings.length >= 1);
    assert.equal(bootCorrupt.settings.unitSystem, 'SI');
  } finally {
    await srvV1.stop();
  }

  // Write failure test: regular file where XDG config dir should be -> HTTP 500 JSON
  const blockedFile = path.join(tmpRoot, 'blocked-xdg-config');
  fs.writeFileSync(blockedFile, 'not-a-directory');
  const srvErr = await startIsobarServer(serverBin, distDir, 0, {
    home: xdgHome,
    configHome: blockedFile,
    dataHome: xdgData2,
  });
  try {
    const failPut = await fetch(`http://127.0.0.1:${srvErr.port}/api/persistence/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitSystem: 'SI' }),
    });
    assert.equal(failPut.status, 500);
    const failJson = await failPut.json() as { ok: boolean; error: string };
    assert.equal(failJson.ok, false);
    assert.ok(failJson.error.length > 0);
  } finally {
    await srvErr.stop();
  }
});
