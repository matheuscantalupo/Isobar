#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ROOT_DIR = process.cwd();
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const VERSION = PKG.version;
const OUT_DIR = path.join(ROOT_DIR, '.appimage-out');
const OUT_ZIP = path.join(OUT_DIR, `Isobar-${VERSION}-source.zip`);
const PREFIX = `Isobar-${VERSION}-source`;

const EXCLUDED_TOP = new Set([
  '.git',
  '.aistudio',
  '.appimage-out',
  '.playwright-cli',
  'coverage',
  'dist',
  'dist-desktop',
  'dist-web',
  'dev-dist',
  'node_modules',
  'playwright-report',
  'server.js',
  'test-results',
]);

const EXCLUDED_REL_PREFIXES = [
  '.backup-',
  'public/assets/aistudio',
];

const EXCLUDED_EXTENSIONS = ['.AppImage', '.zip', '.tar.gz'];

// CRC32 table for standard PKZIP (IEEE 802.3)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function shouldExclude(relPosix) {
  const top = relPosix.split('/')[0];
  if (EXCLUDED_TOP.has(top)) return true;
  for (const pref of EXCLUDED_REL_PREFIXES) {
    if (relPosix === pref || relPosix.startsWith(pref)) return true;
  }
  if (/^\.env(\..+)?$/.test(path.basename(relPosix)) && path.basename(relPosix) !== '.env.example') {
    return true;
  }
  for (const ext of EXCLUDED_EXTENSIONS) {
    if (relPosix.endsWith(ext)) return true;
  }
  if (relPosix.endsWith('.log') || relPosix.endsWith('.tmp')) return true;
  return false;
}

function collectFiles(dir, relBase = '', out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  for (const entry of entries) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (shouldExclude(rel)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, rel, out);
    } else if (entry.isFile()) {
      const st = fs.statSync(full);
      const isExec = (st.mode & 0o111) !== 0 || rel.endsWith('.sh') || rel === 'appimage/AppDir/AppRun';
      out.push({ full, rel, isExec });
    }
  }
  return out;
}

function buildZipBuffer(files) {
  // Deterministic DOS timestamp: 2026-12-06 12:00:00
  const dosTime = (12 << 11) | (0 << 5) | 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 6;

  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const f of files) {
    const entryName = `${PREFIX}/${f.rel}`;
    const nameBuf = Buffer.from(entryName, 'utf8');
    const rawData = fs.readFileSync(f.full);
    const compressed = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawData);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(payload.length, 18);
    localHdr.writeUInt32LE(rawData.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localChunks.push(localHdr, nameBuf, payload);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE((3 << 8) | 20, 4); // UNIX creator + version 2.0
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(dosTime, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(payload.length, 20);
    centralHdr.writeUInt32LE(rawData.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    const posixMode = f.isExec ? 0o100755 : 0o100644;
    centralHdr.writeUInt32LE((posixMode << 16) >>> 0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralChunks.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDirBuf, eocd]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const files = collectFiles(ROOT_DIR);
const zipBuffer = buildZipBuffer(files);
fs.writeFileSync(OUT_ZIP, zipBuffer);
const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');

console.log(`Empacotado ${OUT_ZIP} (${files.length} arquivos, ${(zipBuffer.length / 1024).toFixed(1)} KiB)`);
console.log(`SHA-256: ${sha256}`);
