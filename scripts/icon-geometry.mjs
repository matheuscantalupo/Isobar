import assert from 'node:assert/strict';

/**
 * Single Source of Truth for Isobar's P-h vapor-compression icon geometry.
 * Every SVG variant (icon.svg, favicon.svg, icon-symbolic.svg, icon-maskable.svg)
 * and every rasterized PNG derives directly from this exact module.
 */

export const CANVAS_SIZE = 512;

export const TILE = {
  x: 20,
  y: 20,
  size: 472,
  radius: 104,
};

// Asymmetric P-h saturation dome (shifted slightly left so superheated suction 1
// and discharge 2 sit boldly OUTSIDE and RIGHT of the saturated vapor curve,
// while subcooled state 3 sits LEFT of the saturated liquid curve).
export const DOME_LEFT = [
  [72, 416],
  [96, 260],
  [148, 126],
  [214, 120],
];

export const DOME_RIGHT = [
  [214, 120],
  [280, 126],
  [330, 244],
  [358, 416],
];

export const DOME_BASE_Y = 416;

export const PALETTE = {
  bgStops: [
    [0.0, '#1a2748'],
    [0.55, '#222a54'],
    [1.0, '#2e2459'],
  ],
  rimColor: '#93c5fd',
  rimOpacity: 0.18,
  domeStroke: '#7ec4ff',
  domeFillTop: '#7cc4ff',
  domeFillBottom: '#3584e4',
  domeFillTopOpacity: 0.34,
  domeFillBottomOpacity: 0.10,
  cycleStart: '#f59e0b',
  cycleEnd: '#fde047',
  dotFill: '#fef08a',
  dotStroke: '#1e2949',
};

function evalCubic(curve, t) {
  const mt = 1 - t;
  const [p0, p1, p2, p3] = curve;
  const x =
    mt * mt * mt * p0[0] +
    3 * mt * mt * t * p1[0] +
    3 * mt * t * t * p2[0] +
    t * t * t * p3[0];
  const y =
    mt * mt * mt * p0[1] +
    3 * mt * mt * t * p1[1] +
    3 * mt * t * t * p2[1] +
    t * t * t * p3[1];
  return [x, y];
}

export function sampleCubic(curve, n = 64) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    pts.push(evalCubic(curve, i / n));
  }
  return pts;
}

export function sampleQuad(p0, p1, p2, n = 40) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    pts.push([x, y]);
  }
  return pts;
}

/**
 * Numerically solve x along a monotonic cubic Bezier curve for a given target y.
 */
function solveDomeX(curve, targetY) {
  let lo = 0;
  let hi = 1;
  const y0 = curve[0][1];
  const y1 = curve[3][1];
  const ascending = y1 < y0; // left curve goes from bottom (416) to top (120)
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) * 0.5;
    const [, y] = evalCubic(curve, mid);
    if (ascending) {
      if (y > targetY) lo = mid;
      else hi = mid;
    } else {
      if (y < targetY) lo = mid;
      else hi = mid;
    }
  }
  return evalCubic(curve, (lo + hi) * 0.5)[0];
}

export const Y_HP = 198; // High pressure (condensing)
export const Y_LP = 344; // Low pressure (evaporating)

export const DOME_INTERCEPTS = {
  xLiqHp: solveDomeX(DOME_LEFT, Y_HP),
  xVapHp: solveDomeX(DOME_RIGHT, Y_HP),
  xLiqLp: solveDomeX(DOME_LEFT, Y_LP),
  xVapLp: solveDomeX(DOME_RIGHT, Y_LP),
};

// State points placed with strict physical margins relative to saturation curves:
// 3: subcooled liquid (LEFT of saturated liquid line at P_high)
// 4: two-phase mixture (strictly INSIDE dome at P_low, vertical isenthalpic from 3)
// 1: superheated vapor (strictly RIGHT of saturated vapor line at P_low)
// 2: superheated discharge vapor (strictly RIGHT of dome at P_high, h2 > h1)
const x3 = Math.round(DOME_INTERCEPTS.xLiqHp - 20); // ~132 (left of liquid line ~152)
const x4 = x3; // isenthalpic vertical drop 3->4 (inside dome: liq ~89 .. vap ~342)
const x1 = Math.round(DOME_INTERCEPTS.xVapLp + 36); // ~378 (clearly right of vapor line ~342)
const x2 = Math.round(Math.min(448, Math.max(x1 + 52, DOME_INTERCEPTS.xVapHp + 128))); // ~436

export const STATES = {
  1: [x1, Y_LP],
  2: [x2, Y_HP],
  3: [x3, Y_HP],
  4: [x4, Y_LP],
};

// Isentropic compression curve 1 -> 2 bends LEFT and UP of chord 1->2 in (h, log P).
// Reference verified via CoolProp HEOS R134a (T1=0°C, P1=2.43 bar -> P2=11.60 bar, T2s=55.38°C, ws=33.43 kJ/kg):
// s1 = 1.7461 kJ/(kg·K); every interior point yields negative normalized deviation dev(fh - fP):
// fP=0.125→-0.0036, 0.250→-0.0057, 0.375→-0.0066, 0.500→-0.0063, 0.625→-0.0052, 0.750→-0.0036, 0.875→-0.0017.
export const COMPRESSION_CTRL = [
  Math.round((x1 + x2) * 0.5 - 16),
  Math.round((Y_LP + Y_HP) * 0.5 - 14),
];

export const DOME_POINTS = [
  ...sampleCubic(DOME_LEFT, 64),
  ...sampleCubic(DOME_RIGHT, 64).slice(1),
];

export const COMP_POINTS = sampleQuad(STATES[1], COMPRESSION_CTRL, STATES[2], 40);

export const DOTS_ORDERED = [STATES[1], STATES[2], STATES[3], STATES[4]];

// Physical invariant assertions — fail fast if geometry ever violates thermodynamics
export function verifyIconThermodynamics() {
  const { xLiqHp, xVapHp, xLiqLp, xVapLp } = DOME_INTERCEPTS;
  const s1 = STATES[1];
  const s2 = STATES[2];
  const s3 = STATES[3];
  const s4 = STATES[4];

  assert.ok(s3[0] <= xLiqHp - 10, `State 3 (${s3[0]}) must be on/left of liquid curve (${xLiqHp.toFixed(1)})`);
  assert.ok(s4[0] > xLiqLp + 18 && s4[0] < xVapLp - 18, `State 4 (${s4[0]}) must be inside dome (${xLiqLp.toFixed(1)}..${xVapLp.toFixed(1)})`);
  assert.equal(s3[0], s4[0], 'Expansion 3->4 must be vertical (isenthalpic)');
  assert.equal(s2[1], s3[1], 'Condensation 2->3 must be horizontal (isobaric)');
  assert.equal(s4[1], s1[1], 'Evaporation 4->1 must be horizontal (isobaric)');
  assert.ok(s1[0] >= xVapLp + 18, `State 1 (${s1[0]}) must be right of vapor dome (${xVapLp.toFixed(1)})`);
  assert.ok(s2[0] >= xVapHp + 40, `State 2 (${s2[0]}) must be right of vapor dome (${xVapHp.toFixed(1)})`);
  assert.ok(s2[0] > s1[0] + 20, `State 2 (${s2[0]}) must lie to the right of State 1 (${s1[0]})`);
  assert.ok(s2[1] < s1[1], 'Compression 1->2 must ascend in pressure');

  // Ensure every compression sample stays strictly outside the right dome leg
  // and bends physically LEFT/UP of straight chord 1 -> 2 (real HEOS d²h/d(lnP)² < 0)
  for (let i = 0; i < COMP_POINTS.length; i++) {
    const [cx, cy] = COMP_POINTS[i];
    const xv = solveDomeX(DOME_RIGHT, cy);
    assert.ok(cx > xv + 8, `Compression curve point (${cx.toFixed(1)}, ${cy.toFixed(1)}) must remain right of vapor line (${xv.toFixed(1)})`);
    if (i > 0 && i < COMP_POINTS.length - 1) {
      const fP = (s1[1] - cy) / (s1[1] - s2[1]);
      const xChord = s1[0] + fP * (s2[0] - s1[0]);
      assert.ok(
        cx < xChord,
        `Interior compression point (${cx.toFixed(1)}, ${cy.toFixed(1)}) must bend LEFT/UP of chord (${xChord.toFixed(1)})`
      );
    }
  }

  return {
    domeIntercepts: {
      xLiqHp: Number(xLiqHp.toFixed(1)),
      xVapHp: Number(xVapHp.toFixed(1)),
      xLiqLp: Number(xLiqLp.toFixed(1)),
      xVapLp: Number(xVapLp.toFixed(1)),
    },
    states: STATES,
    compressionCtrl: COMPRESSION_CTRL,
  };
}

function domePathD() {
  const l = DOME_LEFT;
  const r = DOME_RIGHT;
  return `M ${l[0][0]} ${l[0][1]} C ${l[1][0]} ${l[1][1]}, ${l[2][0]} ${l[2][1]}, ${l[3][0]} ${l[3][1]} C ${r[1][0]} ${r[1][1]}, ${r[2][0]} ${r[2][1]}, ${r[3][0]} ${r[3][1]}`;
}

function cyclePathD() {
  const [s1, s2, s3, s4] = [STATES[1], STATES[2], STATES[3], STATES[4]];
  const c = COMPRESSION_CTRL;
  return `M ${s4[0]} ${s4[1]} L ${s1[0]} ${s1[1]} Q ${c[0]} ${c[1]} ${s2[0]} ${s2[1]} L ${s3[0]} ${s3[1]} Z`;
}

export function buildMasterIconSvg({ maskable = false } = {}) {
  const strokeScale = maskable ? 1.12 : 1.0;
  const domeStrokeW = Math.round(18 * strokeScale);
  const cycleStrokeW = Math.round(16 * strokeScale);
  const dotR = Math.round(17 * strokeScale);
  const dotStrokeW = Math.round(5.5 * strokeScale);

  const bgMarkup = maskable
    ? `<rect x="0" y="0" width="512" height="512" fill="url(#bg)"/>`
    : `<rect x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" fill="url(#bg)"/>
  <rect x="${TILE.x + 2}" y="${TILE.y + 2}" width="${TILE.size - 4}" height="${TILE.size - 4}" rx="${TILE.radius - 2}" fill="none" stroke="${PALETTE.rimColor}" stroke-opacity="${PALETTE.rimOpacity}" stroke-width="4"/>`;

  const innerContent = `
    <path d="${domePathD()} Z" fill="url(#domeFill)"/>
    <path d="${domePathD()}" fill="none" stroke="${PALETTE.domeStroke}" stroke-width="${domeStrokeW}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${cyclePathD()}" fill="none" stroke="url(#cycleGold)" stroke-width="${cycleStrokeW}" stroke-linecap="round" stroke-linejoin="round"/>
    ${DOTS_ORDERED.map(
      ([dx, dy]) =>
        `<circle cx="${dx}" cy="${dy}" r="${dotR}" fill="${PALETTE.dotFill}" stroke="${PALETTE.dotStroke}" stroke-width="${dotStrokeW}"/>`
    ).join('\n    ')}
  `;

  const wrapped = maskable
    ? `<g transform="translate(256, 256) scale(0.72) translate(-256, -256)">${innerContent}</g>`
    : innerContent;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1a2748"/>
      <stop offset="55%" stop-color="#222a54"/>
      <stop offset="100%" stop-color="#2e2459"/>
    </linearGradient>
    <linearGradient id="domeFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${PALETTE.domeFillTop}" stop-opacity="${PALETTE.domeFillTopOpacity}"/>
      <stop offset="100%" stop-color="${PALETTE.domeFillBottom}" stop-opacity="${PALETTE.domeFillBottomOpacity}"/>
    </linearGradient>
    <linearGradient id="cycleGold" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0%" stop-color="${PALETTE.cycleStart}"/>
      <stop offset="100%" stop-color="${PALETTE.cycleEnd}"/>
    </linearGradient>
  </defs>
  ${bgMarkup}
  ${wrapped}
</svg>
`;
}

export function buildFaviconSvg() {
  // Derived directly from exact master 512x512 coordinates scaled cleanly to 64x64 viewBox
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="64" height="64">
  <rect x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" fill="#1e2949"/>
  <path d="${domePathD()}" fill="none" stroke="${PALETTE.domeStroke}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${cyclePathD()}" fill="none" stroke="${PALETTE.cycleStart}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
  ${DOTS_ORDERED.map(
    ([dx, dy]) =>
      `<circle cx="${dx}" cy="${dy}" r="22" fill="${PALETTE.dotFill}" stroke="#1e2949" stroke-width="5"/>`
  ).join('\n  ')}
</svg>
`;
}

export function buildSymbolicSvg() {
  // Minimal monochrome GNOME symbolic icon strictly preserving exact P-h geometry
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="16" height="16">
  <path d="${domePathD()}" fill="none" stroke="currentColor" stroke-width="38" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>
  <path d="${cyclePathD()}" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
}
