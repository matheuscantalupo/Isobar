import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createIsobarApp, ISOBAR_VERSION, resolveBindHost } from '../server';

function sendRaw(port: number, raw: string): Promise<{ status: number; headers: string; body: string }> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: '127.0.0.1', port }, () => {
      sock.write(raw);
    });
    const chunks: Buffer[] = [];
    sock.on('data', (d) => chunks.push(d));
    sock.on('end', () => {
      const full = Buffer.concat(chunks).toString('utf8');
      const idx = full.indexOf('\r\n\r\n');
      const headers = idx >= 0 ? full.slice(0, idx) : full;
      const body = idx >= 0 ? full.slice(idx + 4) : '';
      const m = /^HTTP\/1\.[01]\s+(\d+)/.exec(headers);
      resolve({ status: m ? Number(m[1]) : 0, headers, body });
    });
    sock.on('error', reject);
  });
}

test('resolveBindHost defaults strictly to 127.0.0.1 unless explicitly overridden', () => {
  assert.equal(resolveBindHost({}), '127.0.0.1');
  assert.equal(resolveBindHost({ ISOBAR_ALLOW_REMOTE: '0' }), '127.0.0.1');
  assert.equal(resolveBindHost({ ISOBAR_ALLOW_REMOTE: '1' }), '0.0.0.0');
  assert.equal(resolveBindHost({ HOST: '127.0.0.2' }), '127.0.0.2');
});

test('Express server security: blocks DNS rebinding, cross-origin CSRF, unauthenticated builds, and prod builds', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isobar-express-sec-'));
  const prevCfg = process.env.XDG_CONFIG_HOME;
  const prevData = process.env.XDG_DATA_HOME;
  process.env.XDG_CONFIG_HOME = path.join(tmpRoot, 'cfg');
  process.env.XDG_DATA_HOME = path.join(tmpRoot, 'data');

  t.after(() => {
    if (prevCfg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prevCfg;
    if (prevData === undefined) delete process.env.XDG_DATA_HOME;
    else process.env.XDG_DATA_HOME = prevData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const adminToken = 'test-admin-secret-token-212rc1';
  const { app } = await createIsobarApp({
    adminToken,
    nodeEnv: 'development',
    disableVite: true,
    appUrl: 'https://preview.isobar.example',
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1) Valid loopback Host succeeds and exposes 2.2.0-rc.9 metadata
  const infoRes = await fetch(`${baseUrl}/api/appimage/info`);
  assert.equal(infoRes.status, 200);
  const infoJson = (await infoRes.json()) as { version: string; status: { fileName: string } };
  assert.equal(infoJson.version, ISOBAR_VERSION);
  assert.equal(infoJson.status.fileName, `Isobar-${ISOBAR_VERSION}-x86_64.AppImage`);

  // 2) DNS rebinding Host rejected with 403
  const rebindRes = await sendRaw(
    port,
    'GET /api/appimage/info HTTP/1.1\r\nHost: evil.attacker.example:3000\r\nConnection: close\r\n\r\n'
  );
  assert.equal(rebindRes.status, 403);

  // 3) Cross-origin CSRF & mismatched port blocked with 403
  const csrfEvil = await fetch(`${baseUrl}/api/persistence/settings`, {
    method: 'PUT',
    headers: {
      Origin: 'https://evil.attacker.example',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unitSystem: 'IP' }),
  });
  assert.equal(csrfEvil.status, 403);

  const csrfWrongPort = await fetch(`${baseUrl}/api/persistence/settings`, {
    method: 'PUT',
    headers: {
      Origin: 'http://127.0.0.1:9999',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unitSystem: 'IP' }),
  });
  assert.equal(csrfWrongPort.status, 403);

  const csrfFetchSite = await fetch(`${baseUrl}/api/persistence/settings`, {
    method: 'PUT',
    headers: {
      'Sec-Fetch-Site': 'cross-site',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unitSystem: 'IP' }),
  });
  assert.equal(csrfFetchSite.status, 403);

  // 4) Non-JSON Content-Type rejected on mutating persistence endpoint (415)
  const badCt = await fetch(`${baseUrl}/api/persistence/settings`, {
    method: 'PUT',
    headers: {
      Origin: baseUrl,
      'Content-Type': 'text/plain',
    },
    body: 'unitSystem=IP',
  });
  assert.equal(badCt.status, 415);

  // 5) Same-origin JSON persistence succeeds and does NOT emit wildcard CORS
  const okPut = await fetch(`${baseUrl}/api/persistence/settings`, {
    method: 'PUT',
    headers: {
      Origin: baseUrl,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      unitSystem: 'SI',
      siPressureUnit: 'kPa',
      pressureBasis: 'gauge',
      enthalpyDatum: 'ASHRAE',
    }),
  });
  assert.equal(okPut.status, 200);
  assert.equal(okPut.headers.get('access-control-allow-origin'), baseUrl);
  assert.notEqual(okPut.headers.get('access-control-allow-origin'), '*');

  // 6) Admin token enforcement on build & ?rebuild=1 routes
  const noTokBuild = await fetch(`${baseUrl}/api/appimage/build`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: false }),
  });
  assert.equal(noTokBuild.status, 401);

  const badTokBuild = await fetch(`${baseUrl}/api/appimage/build`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer wrong-token',
    },
    body: JSON.stringify({ force: false }),
  });
  assert.equal(badTokBuild.status, 401);

  const unauthRebuildAppImage = await fetch(`${baseUrl}/api/appimage/download?rebuild=1`);
  assert.equal(unauthRebuildAppImage.status, 401);

  const unauthRebuildSource = await fetch(`${baseUrl}/api/source/download?rebuild=1`);
  assert.equal(unauthRebuildSource.status, 401);

  // 6b) Direct browser download GET links succeed even with Sec-Fetch-Site: cross-site (e.g. clicked from AI Studio),
  //     while sensitive persistence GET and ?rebuild=1 remain blocked.
  const crossSiteBootstrap = await fetch(`${baseUrl}/api/persistence/bootstrap`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(crossSiteBootstrap.status, 403);

  const crossSiteRebuild = await fetch(`${baseUrl}/api/appimage/download?rebuild=1`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(crossSiteRebuild.status, 403);

  const crossSiteChecksums = await fetch(`${baseUrl}/api/checksums/download`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.notEqual(crossSiteChecksums.status, 403);

  // 7) Production mode completely disables build endpoint even with valid token
  const { app: prodApp } = await createIsobarApp({
    adminToken,
    nodeEnv: 'production',
    disableVite: true,
  });
  const prodServer = await new Promise<import('node:http').Server>((resolve) => {
    const s = prodApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise<void>((resolve) => prodServer.close(() => resolve())));
  const prodPort = (prodServer.address() as AddressInfo).port;

  const prodBuild = await fetch(`http://127.0.0.1:${prodPort}/api/appimage/build`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ force: false }),
  });
  assert.equal(prodBuild.status, 403);
});
