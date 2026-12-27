import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  COMP_POINTS,
  DOME_BASE_Y,
  DOME_POINTS,
  DOTS_ORDERED,
  STATES,
  TILE,
  buildFaviconSvg,
  buildMasterIconSvg,
  buildSymbolicSvg,
  verifyIconThermodynamics,
} from './icon-geometry.mjs';

/**
 * Deterministic zero-native-dependency icon builder for Isobar.
 * Consumes scripts/icon-geometry.mjs as the SINGLE source of geometry,
 * writes all 4 SVG assets, verifies thermodynamic state placement invariants,
 * and rasterizes every PNG size with supersampled SDF anti-aliasing.
 */

const proof = verifyIconThermodynamics();
console.log('Icon thermodynamic geometry verified:', JSON.stringify(proof));

// 1. Write all SVG variants directly from the single geometry module
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/icon.svg', buildMasterIconSvg({ maskable: false }));
fs.writeFileSync('public/icon-maskable.svg', buildMasterIconSvg({ maskable: true }));
fs.writeFileSync('public/favicon.svg', buildFaviconSvg());
fs.writeFileSync('public/icon-symbolic.svg', buildSymbolicSvg());

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function blendOver(dst, sr, sg, sb, sa) {
  if (sa <= 0) return;
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  dst[0] = (sr * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (sg * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (sb * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function distToPolyline(px, py, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const s = sdSegment(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (s < d) d = s;
  }
  return d;
}

function pointInDome(px, py) {
  if (py > DOME_BASE_Y || py < 116 || px < 68 || px > 362) return false;
  let inside = false;
  for (let i = 0, j = DOME_POINTS.length - 1; i < DOME_POINTS.length; j = i++) {
    const xi = DOME_POINTS[i][0];
    const yi = DOME_POINTS[i][1];
    const xj = DOME_POINTS[j][0];
    const yj = DOME_POINTS[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function bgColor(u, v) {
  const t = clamp((u + v) * 0.5);
  if (t < 0.55) {
    const k = t / 0.55;
    return [lerp(0x1a, 0x22, k), lerp(0x27, 0x2a, k), lerp(0x48, 0x54, k)];
  }
  const k = (t - 0.55) / 0.45;
  return [lerp(0x22, 0x2e, k), lerp(0x2a, 0x24, k), lerp(0x54, 0x59, k)];
}

function sampleIcon(u, v, { maskable = false, smallBoost = 1.0 } = {}) {
  const out = [0, 0, 0, 0];
  const fullX = u * 512;
  const fullY = v * 512;

  if (maskable) {
    const [r, g, b] = bgColor(u, v);
    blendOver(out, r, g, b, 1);
  } else {
    const hw = TILE.size * 0.5;
    const dTile = sdRoundedBox(fullX, fullY, 256, 256, hw, hw, TILE.radius);
    const tileAlpha = 1 - smoothstep(-1.2, 1.2, dTile);
    if (tileAlpha <= 0) return out;
    const [r, g, b] = bgColor(u, v);
    blendOver(out, r, g, b, tileAlpha);
    const rimAlpha = (1 - smoothstep(0, 4.2, Math.abs(dTile + 2))) * 0.18;
    blendOver(out, 0x93, 0xc5, 0xfd, rimAlpha * tileAlpha);
  }

  const scale = maskable ? 0.72 : 1.0;
  const strokeBoost = (maskable ? 1.12 : 1.0) * smallBoost;
  const x = (fullX - 256) / scale + 256;
  const y = (fullY - 256) / scale + 256;
  const aa = 1.6 / scale;

  // Translucent dome fill
  if (pointInDome(x, y)) {
    const f = clamp((y - 120) / (DOME_BASE_Y - 120));
    blendOver(
      out,
      lerp(0x7c, 0x35, f),
      lerp(0xc4, 0x84, f),
      lerp(0xff, 0xe4, f),
      lerp(0.34, 0.10, f)
    );
  }

  // Dome stroke (18px -> half 9)
  const dDome = distToPolyline(x, y, DOME_POINTS);
  const domeHalf = 9 * strokeBoost;
  const domeStroke = 1 - smoothstep(domeHalf - aa, domeHalf + aa, dDome);
  blendOver(out, 0x7e, 0xc4, 0xff, domeStroke);

  // Cycle stroke (4->1 evap, 1->2 compression, 2->3 cond, 3->4 expansion)
  const s1 = STATES[1];
  const s2 = STATES[2];
  const s3 = STATES[3];
  const s4 = STATES[4];
  const dExp = sdSegment(x, y, s3[0], s3[1], s4[0], s4[1]);
  const dEvap = sdSegment(x, y, s4[0], s4[1], s1[0], s1[1]);
  const dComp = distToPolyline(x, y, COMP_POINTS);
  const dCond = sdSegment(x, y, s2[0], s2[1], s3[0], s3[1]);
  const dCycle = Math.min(dExp, dEvap, dComp, dCond);
  const cycleHalf = 8 * strokeBoost;
  const cycleStroke = 1 - smoothstep(cycleHalf - aa, cycleHalf + aa, dCycle);
  if (cycleStroke > 0) {
    const gk = clamp(((x - s3[0]) / (s2[0] - s3[0])) * 0.5 + ((s4[1] - y) / (s4[1] - s3[1])) * 0.5);
    blendOver(
      out,
      lerp(0xf5, 0xfd, gk),
      lerp(0x9e, 0xe0, gk),
      lerp(0x0b, 0x47, gk),
      cycleStroke
    );
  }

  // 4 state dots (compact radius so all 4 segments stay clearly visible even at 16px)
  const outerR = (smallBoost > 1 ? 21 : 19.75) * (maskable ? 1.12 : 1.0);
  const innerR = (smallBoost > 1 ? 15 : 14.25) * (maskable ? 1.12 : 1.0);
  for (const [dx, dy] of DOTS_ORDERED) {
    const dDot = Math.hypot(x - dx, y - dy);
    const outer = 1 - smoothstep(outerR - aa, outerR + aa, dDot);
    blendOver(out, 0x1e, 0x29, 0x49, outer);
    const inner = 1 - smoothstep(innerR - aa, innerR + aa, dDot);
    blendOver(out, 0xfe, 0xf0, 0x8a, inner);
  }

  return out;
}

function renderPng(size, outPath, opts = {}) {
  const png = new PNG({ width: size, height: size });
  const sub = size <= 64 ? 4 : 2;
  const invSub2 = 1 / (sub * sub);
  const smallBoost = size <= 24 ? 1.38 : size <= 48 ? 1.18 : 1.0;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const u = (px + (sx + 0.5) / sub) / size;
          const v = (py + (sy + 0.5) / sub) / size;
          const c = sampleIcon(u, v, { ...opts, smallBoost });
          rAcc += c[0] * c[3];
          gAcc += c[1] * c[3];
          bAcc += c[2] * c[3];
          aAcc += c[3];
        }
      }
      const idx = (py * size + px) * 4;
      const alpha = aAcc * invSub2;
      if (alpha > 0) {
        png.data[idx] = Math.round(clamp(rAcc / aAcc, 0, 255));
        png.data[idx + 1] = Math.round(clamp(gAcc / aAcc, 0, 255));
        png.data[idx + 2] = Math.round(clamp(bAcc / aAcc, 0, 255));
        png.data[idx + 3] = Math.round(clamp(alpha * 255, 0, 255));
      } else {
        png.data[idx] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 0;
      }
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, PNG.sync.write(png));
}

// 2. PWA & Web icons
renderPng(180, 'public/apple-touch-icon.png');
renderPng(192, 'public/pwa-192x192.png');
renderPng(512, 'public/pwa-512x512.png');
renderPng(512, 'public/pwa-maskable-512x512.png', { maskable: true });

// 3. Linux hicolor & AppImage icons
for (const sz of [16, 32, 64, 128, 256, 512]) {
  renderPng(sz, `appimage/AppDir/usr/share/icons/hicolor/${sz}x${sz}/apps/isobar.png`);
}
fs.copyFileSync(
  'appimage/AppDir/usr/share/icons/hicolor/256x256/apps/isobar.png',
  'appimage/AppDir/isobar.png'
);
fs.copyFileSync(
  'appimage/AppDir/usr/share/icons/hicolor/256x256/apps/isobar.png',
  'appimage/AppDir/.DirIcon'
);
fs.mkdirSync('appimage/AppDir/usr/share/icons/hicolor/scalable/apps', { recursive: true });
fs.mkdirSync('appimage/AppDir/usr/share/icons/hicolor/symbolic/apps', { recursive: true });
fs.copyFileSync(
  'public/icon.svg',
  'appimage/AppDir/usr/share/icons/hicolor/scalable/apps/isobar.svg'
);
fs.copyFileSync(
  'public/icon-symbolic.svg',
  'appimage/AppDir/usr/share/icons/hicolor/symbolic/apps/isobar-symbolic.svg'
);

console.log('Generated all Isobar SVGs & PNGs from single geometry source.');
