/**
 * Pure geometric engine for collision-free automatic flow-direction arrow
 * placement and diagram label placement across Isobar SVG views
 * (CycleSchematic, ThermoChart P-h/T-s, PsychroModule, HeatExchangersModule).
 *
 * Functional diagram reference: ISO 10628-1:2014 & ISO 10628-2:2012
 * (without claiming full industrial P&ID compliance).
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CircleObstacle {
  kind: 'circle';
  x: number;
  y: number;
  r: number;
  id?: string;
}

export interface RectObstacle {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  id?: string;
}

export interface PolygonObstacle {
  kind: 'polygon';
  points: Point2D[];
  id?: string;
}

export type DiagramObstacle = CircleObstacle | RectObstacle | PolygonObstacle;

export interface PolylineSegment {
  index: number;
  a: Point2D;
  b: Point2D;
  length: number;
  ux: number;
  uy: number;
  angleDeg: number;
}

/**
 * Default chevron arrow polygon matching the rendered SVG symbol:
 * `<polygon points="-6.4,-4.8 6.8,0 -6.4,4.8 -3.8,0" />`
 */
export const DEFAULT_ARROW_POLYGON: readonly Point2D[] = [
  { x: -6.4, y: -4.8 },
  { x: 6.8, y: 0 },
  { x: -6.4, y: 4.8 },
  { x: -3.8, y: 0 },
];

export const DEFAULT_ARROW_STROKE_WIDTH = 2.4;
export const DEFAULT_ARROW_MIN_SCALE = 0.62;
export const DEFAULT_ARROW_COMPACT_SCALE = 0.78;
export const DEFAULT_ARROW_FULL_SCALE = 1.0;

export type ArrowPlacementKind = 'on-path' | 'compact-on-path' | 'callout';

export interface PlacedArrow {
  x: number;
  y: number;
  angleDeg: number;
  scale: number;
  compact: boolean;
  placement: ArrowPlacementKind;
  segmentIndex: number;
  segmentLength: number;
  /** Minimum signed clearance from the full transformed arrow polygon + stroke halo to any obstacle or bound. */
  clearance: number;
  /** World-space vertices of the transformed arrow polygon (before stroke halo expansion). */
  polygon: Point2D[];
  /** Effective radial expansion applied for stroke & contrast halo (strokeWidth/2 + safetyPad). */
  strokePad: number;
  /** Anchor point on the physical process path when placement === 'callout'. */
  leaderFrom?: Point2D;
  /** Center point of the callout arrow when placement === 'callout'. */
  leaderTo?: Point2D;
}

export type ArrowPlacementStatus =
  | 'placed'
  | 'no_safe_position'
  | 'invalid_path'
  | 'too_short'
  | 'unsupported_geometry'
  | 'invalid_obstacle';

export interface ArrowPlacementResult {
  status: ArrowPlacementStatus;
  arrows: PlacedArrow[];
  pipeOrProcessId?: string;
  reason?: string;
  minRequiredClearance: number;
  bestAttemptedClearance?: number;
  closestObstacleId?: string;
}

export interface ArrowPlacementOptions {
  /** Stable identifier of the pipe or thermodynamic process (included in diagnostics). */
  id?: string;
  /** Allowed viewBox or plot bounds (keeps entire arrow polygon + stroke inside). */
  bounds?: RectBox;
  /** Desired max number of arrows along long multi-turn polylines (default 1). */
  maxArrows?: number;
  /** Minimum pixel distance between two arrows on the same polyline (default 110). */
  minSpacing?: number;
  /** Minimum distance from polyline endpoints (default 12). */
  endPadding?: number;
  /** Local polygon vertices of the arrow symbol (default DEFAULT_ARROW_POLYGON). */
  symbolPolygon?: readonly Point2D[];
  /** SVG stroke width of the rendered arrow (paintOrder="stroke" extends strokeWidth/2 outside). */
  strokeWidth?: number;
  /** Extra safety margin beyond strokeWidth/2 for crisp visual separation (default 0.6). */
  haloPad?: number;
  /** Full scale factor for standard arrows (default 1.0). */
  fullScale?: number;
  /** Scale factor for compact arrows on short/tight segments (default 0.78). */
  compactScale?: number;
  /** Minimum legible scale allowed when shrinking proportionally (default 0.62). */
  minReadableScale?: number;
  /** Minimum required clearance outside the expanded arrow polygon (default 0.25). */
  minClearance?: number;
  /** Minimum segment length to qualify for a full-scale arrow (default 18). */
  minSegmentLength?: number;
  /** Minimum segment length to qualify for a second arrow (default 95). */
  minExtraSegmentLength?: number;
  /** Optional legacy hint (default false; absolute unsafe placement is permanently prohibited). */
  allowCompactFallback?: boolean;
  /**
   * When true, if no strictly safe on-path position exists (too_short or no_safe_position),
   * places a tangent-aligned callout arrow in nearby free space connected by a discrete leader line.
   * Still strictly enforces clearance >= minClearance against all obstacles and bounds.
   */
  allowCallout?: boolean;
}

function isFinitePoint(p: Point2D | undefined | null): p is Point2D {
  return Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y));
}

export function isValidObstacle(obs: DiagramObstacle): boolean {
  if (obs.kind === 'circle') {
    return Number.isFinite(obs.x) && Number.isFinite(obs.y) && Number.isFinite(obs.r) && obs.r > 0;
  }
  if (obs.kind === 'rect') {
    return (
      Number.isFinite(obs.x) &&
      Number.isFinite(obs.y) &&
      Number.isFinite(obs.w) &&
      Number.isFinite(obs.h) &&
      obs.w > 0 &&
      obs.h > 0
    );
  }
  return obs.points.length >= 3 && obs.points.every(isFinitePoint);
}

export function computePolylineSegments(points: Point2D[]): PolylineSegment[] {
  const segs: PolylineSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!isFinitePoint(a) || !isFinitePoint(b)) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-3) continue;
    segs.push({
      index: i,
      a,
      b,
      length,
      ux: dx / length,
      uy: dy / length,
      angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    });
  }
  return segs;
}

/**
 * Transforms local arrow polygon vertices into world SVG coordinates
 * applying translate(x, y) -> rotate(angleDeg) -> scale(scale).
 */
export function transformArrowPolygon(
  x: number,
  y: number,
  angleDeg: number,
  scale: number,
  localPoints: readonly Point2D[] = DEFAULT_ARROW_POLYGON
): Point2D[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return localPoints.map((p) => {
    const sx = p.x * scale;
    const sy = p.y * scale;
    return {
      x: x + sx * cos - sy * sin,
      y: y + sx * sin + sy * cos,
    };
  });
}

export function polygonBoundingBox(points: readonly Point2D[], pad = 0): RectBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX - pad,
    y: minY - pad,
    w: maxX - minX + pad * 2,
    h: maxY - minY + pad * 2,
  };
}

/**
 * Computes the local horizontal span (maxX - minX) of an arrow symbol polygon.
 */
export function arrowSymbolSpan(localPoints: readonly Point2D[] = DEFAULT_ARROW_POLYGON): {
  length: number;
  halfWidth: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let maxAbsY = 0;
  for (const p of localPoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (Math.abs(p.y) > maxAbsY) maxAbsY = Math.abs(p.y);
  }
  return {
    length: Math.max(0, maxX - minX),
    halfWidth: maxAbsY,
  };
}

/**
 * Signed distance from a point to a circle/rect/polygon obstacle boundary.
 * Positive = outside and clear; zero = touching; negative = inside obstacle.
 */
export function distancePointToObstacle(p: Point2D, obs: DiagramObstacle): number {
  if (obs.kind === 'circle') {
    return Math.hypot(p.x - obs.x, p.y - obs.y) - obs.r;
  }
  if (obs.kind === 'rect') {
    const dx = Math.max(obs.x - p.x, 0, p.x - (obs.x + obs.w));
    const dy = Math.max(obs.y - p.y, 0, p.y - (obs.y + obs.h));
    if (dx > 0 || dy > 0) {
      return Math.hypot(dx, dy);
    }
    const toLeft = p.x - obs.x;
    const toRight = obs.x + obs.w - p.x;
    const toTop = p.y - obs.y;
    const toBottom = obs.y + obs.h - p.y;
    return -Math.min(toLeft, toRight, toTop, toBottom);
  }
  const inside = pointInPolygon(p, obs.points);
  let minEdge = Infinity;
  for (let i = 0; i < obs.points.length; i++) {
    const d = distancePointToSegment(p, obs.points[i], obs.points[(i + 1) % obs.points.length]);
    if (d < minEdge) minEdge = d;
  }
  return inside ? -minEdge : minEdge;
}

export function minClearance(p: Point2D, obstacles: DiagramObstacle[]): number {
  if (obstacles.length === 0) return Infinity;
  let min = Infinity;
  for (const obs of obstacles) {
    const d = distancePointToObstacle(p, obs);
    if (d < min) min = d;
  }
  return min;
}

function distancePointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function segmentsCrossOrTouch(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const orient = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const onSeg = (p: Point2D, q: Point2D, r: Point2D) =>
    Math.min(p.x, r.x) - 1e-9 <= q.x &&
    q.x <= Math.max(p.x, r.x) + 1e-9 &&
    Math.min(p.y, r.y) - 1e-9 <= q.y &&
    q.y <= Math.max(p.y, r.y) + 1e-9;

  const d1 = orient(b1, b2, a1);
  const d2 = orient(b1, b2, a2);
  const d3 = orient(a1, a2, b1);
  const d4 = orient(a1, a2, b2);

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  if (Math.abs(d1) < 1e-9 && onSeg(b1, a1, b2)) return true;
  if (Math.abs(d2) < 1e-9 && onSeg(b1, a2, b2)) return true;
  if (Math.abs(d3) < 1e-9 && onSeg(a1, b1, a2)) return true;
  if (Math.abs(d4) < 1e-9 && onSeg(a1, b2, a2)) return true;
  return false;
}

function pointInPolygon(p: Point2D, poly: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    const intersects =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distanceSegmentToSegment(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  if (segmentsCrossOrTouch(a1, a2, b1, b2)) return 0;
  return Math.min(
    distancePointToSegment(a1, b1, b2),
    distancePointToSegment(a2, b1, b2),
    distancePointToSegment(b1, a1, a2),
    distancePointToSegment(b2, a1, a2)
  );
}

function rectToPolygon(r: RectBox): Point2D[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}

/**
 * Signed distance between two polygons (positive = separated, <= 0 = touching/overlapping).
 */
export function distancePolygonToPolygon(polyA: readonly Point2D[], polyB: readonly Point2D[]): number {
  let intersecting = false;
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (segmentsCrossOrTouch(a1, a2, b1, b2)) {
        intersecting = true;
        break;
      }
    }
    if (intersecting) break;
  }

  const anyInside =
    intersecting ||
    polyA.some((p) => pointInPolygon(p, polyB)) ||
    polyB.some((p) => pointInPolygon(p, polyA));

  if (anyInside) {
    if (intersecting) return -1;
    // Compute penetration approximation via closest edge distance (negative)
    let minD = Infinity;
    for (let i = 0; i < polyA.length; i++) {
      const a1 = polyA[i];
      const a2 = polyA[(i + 1) % polyA.length];
      for (let j = 0; j < polyB.length; j++) {
        const b1 = polyB[j];
        const b2 = polyB[(j + 1) % polyB.length];
        const d = distanceSegmentToSegment(a1, a2, b1, b2);
        if (d < minD) minD = d;
      }
    }
    return -Math.max(minD, 0.5);
  }

  let minD = Infinity;
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      const d = distanceSegmentToSegment(a1, a2, b1, b2);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

/**
 * Signed distance from a transformed arrow polygon (expanded by `strokePad`)
 * to any circle, rectangle, or polygon obstacle.
 * Positive = completely clear including stroke halo; <= 0 = collision/touching.
 */
export function distancePolygonToObstacle(
  poly: readonly Point2D[],
  obs: DiagramObstacle,
  strokePad = 0
): number {
  if (obs.kind === 'circle') {
    const center = { x: obs.x, y: obs.y };
    if (pointInPolygon(center, poly)) {
      let minEdge = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const d = distancePointToSegment(center, poly[i], poly[(i + 1) % poly.length]);
        if (d < minEdge) minEdge = d;
      }
      return -(minEdge + obs.r + strokePad);
    }
    let minEdge = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const d = distancePointToSegment(center, poly[i], poly[(i + 1) % poly.length]);
      if (d < minEdge) minEdge = d;
    }
    return minEdge - obs.r - strokePad;
  }

  const targetPoly = obs.kind === 'rect' ? rectToPolygon(obs) : obs.points;
  return distancePolygonToPolygon(poly, targetPoly) - strokePad;
}

export function polygonBoundsMargin(
  poly: readonly Point2D[],
  bounds?: RectBox,
  strokePad = 0
): number {
  if (!bounds) return Infinity;
  let min = Infinity;
  for (const p of poly) {
    const m = Math.min(
      p.x - strokePad - bounds.x,
      bounds.x + bounds.w - (p.x + strokePad),
      p.y - strokePad - bounds.y,
      bounds.y + bounds.h - (p.y + strokePad)
    );
    if (m < min) min = m;
  }
  return min;
}

export function evaluateArrowPlacementClearance(
  poly: readonly Point2D[],
  obstacles: DiagramObstacle[],
  strokePad: number,
  bounds?: RectBox
): { clearance: number; closestObstacleId?: string } {
  let min = polygonBoundsMargin(poly, bounds, strokePad);
  let closestObstacleId = Number.isFinite(min) ? 'bounds' : undefined;

  for (const obs of obstacles) {
    const d = distancePolygonToObstacle(poly, obs, strokePad);
    if (d < min) {
      min = d;
      closestObstacleId = obs.id ?? obs.kind;
    }
  }
  return { clearance: min, closestObstacleId };
}

function angularDiffDeg(a: number, b: number): number {
  let d = ((a - b) % 360 + 540) % 360 - 180;
  if (d < -180) d += 360;
  return Math.abs(d);
}

export function isArrowAlignedWithSegment(
  arrow: { angleDeg: number },
  segStart: Point2D,
  segEnd: Point2D,
  maxErrorDeg = 2.0
): boolean {
  const dx = segEnd.x - segStart.x;
  const dy = segEnd.y - segStart.y;
  if (Math.hypot(dx, dy) < 1e-4) return false;
  const expected = (Math.atan2(dy, dx) * 180) / Math.PI;
  return angularDiffDeg(arrow.angleDeg, expected) <= maxErrorDeg;
}

const SAMPLE_TS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.19, 0.81, 0.13, 0.87, 0.08, 0.92];

/**
 * Strict, geometry-aware arrow placement engine with typed diagnostics.
 *
 * Guarantees:
 * - Evaluates the FULL transformed arrow polygon (rotation, scale, stroke/halo pad).
 * - NEVER emits an arrow whose symbol+stroke invades any obstacle or exits bounds.
 * - On tight/short segments, automatically searches alternate segments and steps
 *   scale proportionally down to `minReadableScale` while strictly requiring
 *   positive clearance.
 * - Returns typed diagnostics (`status`, `reason`, `closestObstacleId`) if no
 *   safe position exists so the caller can adjust topology/layout instead of
 *   hiding collisions.
 */
export function placeFlowArrowsWithDiagnostics(
  points: Point2D[],
  obstacles: DiagramObstacle[] = [],
  options: ArrowPlacementOptions = {}
): ArrowPlacementResult {
  const {
    id,
    bounds,
    maxArrows = 1,
    minSpacing = 120,
    endPadding = 12,
    symbolPolygon = DEFAULT_ARROW_POLYGON,
    strokeWidth = DEFAULT_ARROW_STROKE_WIDTH,
    haloPad = 0.6,
    fullScale = DEFAULT_ARROW_FULL_SCALE,
    compactScale = DEFAULT_ARROW_COMPACT_SCALE,
    minReadableScale = DEFAULT_ARROW_MIN_SCALE,
    minClearance: requiredClearance = 0.25,
    minSegmentLength = 18,
    minExtraSegmentLength = 95,
  } = options;

  if (!Array.isArray(points) || points.length < 2) {
    return {
      status: 'invalid_path',
      arrows: [],
      pipeOrProcessId: id,
      reason: 'Polilinha com menos de 2 pontos.',
      minRequiredClearance: requiredClearance,
    };
  }

  if (points.some((p) => !isFinitePoint(p))) {
    return {
      status: 'invalid_path',
      arrows: [],
      pipeOrProcessId: id,
      reason: 'Polilinha contém coordenadas não finitas (NaN/Infinity).',
      minRequiredClearance: requiredClearance,
    };
  }

  if (symbolPolygon.length < 3 || symbolPolygon.some((p) => !isFinitePoint(p))) {
    return {
      status: 'unsupported_geometry',
      arrows: [],
      pipeOrProcessId: id,
      reason: 'Polígono do símbolo da seta inválido ou com menos de 3 vértices.',
      minRequiredClearance: requiredClearance,
    };
  }

  for (const obs of obstacles) {
    if (!isValidObstacle(obs)) {
      return {
        status: 'invalid_obstacle',
        arrows: [],
        pipeOrProcessId: id,
        reason: `Obstáculo inválido (${obs.id ?? obs.kind}) sem dimensão positiva finita.`,
        minRequiredClearance: requiredClearance,
      };
    }
  }

  const segs = computePolylineSegments(points);
  if (segs.length === 0) {
    return {
      status: 'invalid_path',
      arrows: [],
      pipeOrProcessId: id,
      reason: 'Todos os segmentos têm comprimento nulo.',
      minRequiredClearance: requiredClearance,
    };
  }

  const totalLength = segs.reduce((sum, s) => sum + s.length, 0);
  const symbolSpan = arrowSymbolSpan(symbolPolygon);
  const minStrokePadBase = Math.max(0, strokeWidth) * 0.5 + Math.max(0, haloPad);
  const minReadableFootprint = symbolSpan.length * minReadableScale + minStrokePadBase * 2;
  const longestSeg = Math.max(...segs.map((s) => s.length));

  const tryPlaceCalloutArrow = (): PlacedArrow | null => {
    if (!options.allowCallout) return null;
    // Choose the longest segment (or fallback to first valid segment) for the anchor & tangent
    const anchorSeg = [...segs].sort((a, b) => b.length - a.length)[0];
    if (!anchorSeg) return null;
    const mid: Point2D = {
      x: (anchorSeg.a.x + anchorSeg.b.x) * 0.5,
      y: (anchorSeg.a.y + anchorSeg.b.y) * 0.5,
    };
    const calloutScale = Math.max(minReadableScale, Math.min(compactScale, 0.84));
    const strokePad = Math.max(0, strokeWidth) * 0.5 * calloutScale + Math.max(0, haloPad);
    // Unit normal perpendicular to segment tangent
    const nx = -anchorSeg.uy;
    const ny = anchorSeg.ux;
    const dirAnglesRad = [
      Math.atan2(ny, nx),
      Math.atan2(-ny, -nx),
      Math.atan2(ny * 0.7 + anchorSeg.uy * 0.7, nx * 0.7 + anchorSeg.ux * 0.7),
      Math.atan2(-ny * 0.7 + anchorSeg.uy * 0.7, -nx * 0.7 + anchorSeg.ux * 0.7),
      Math.atan2(ny * 0.7 - anchorSeg.uy * 0.7, nx * 0.7 - anchorSeg.ux * 0.7),
      Math.atan2(-ny * 0.7 - anchorSeg.uy * 0.7, -nx * 0.7 - anchorSeg.ux * 0.7),
      Math.atan2(anchorSeg.uy, anchorSeg.ux),
      Math.atan2(-anchorSeg.uy, -anchorSeg.ux),
      ...Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4 + Math.PI / 8),
    ];
    const radii = [18, 24, 30, 38, 46, 56, 68, 82];

    let best: { arrow: PlacedArrow; score: number } | null = null;
    for (const radius of radii) {
      for (let i = 0; i < dirAnglesRad.length; i++) {
        const ang = dirAnglesRad[i];
        const cx = mid.x + Math.cos(ang) * radius;
        const cy = mid.y + Math.sin(ang) * radius;
        const poly = transformArrowPolygon(cx, cy, anchorSeg.angleDeg, calloutScale, symbolPolygon);
        const evalRes = evaluateArrowPlacementClearance(poly, obstacles, strokePad, bounds);
        if (evalRes.clearance < requiredClearance) continue;
        // Prefer closest free spot perpendicular to the process line
        const perpBonus = i < 2 ? 10 : i < 6 ? 4 : 0;
        const score = Math.min(evalRes.clearance, 18) * 1.2 - radius * 0.8 + perpBonus;
        if (!best || score > best.score) {
          best = {
            score,
            arrow: {
              x: cx,
              y: cy,
              angleDeg: anchorSeg.angleDeg,
              scale: calloutScale,
              compact: true,
              placement: 'callout',
              segmentIndex: anchorSeg.index,
              segmentLength: anchorSeg.length,
              clearance: evalRes.clearance,
              polygon: poly,
              strokePad,
              leaderFrom: mid,
              leaderTo: { x: cx, y: cy },
            },
          };
        }
      }
      if (best) return best.arrow;
    }
    return null;
  };

  if (totalLength < Math.max(4, minReadableFootprint * 0.55) || longestSeg < 4) {
    const callout = tryPlaceCalloutArrow();
    if (callout) {
      return {
        status: 'placed',
        arrows: [callout],
        pipeOrProcessId: id,
        reason: `Seta posicionada como callout (caminho curto: ${totalLength.toFixed(1)} px).`,
        minRequiredClearance: requiredClearance,
        bestAttemptedClearance: callout.clearance,
      };
    }
    return {
      status: 'too_short',
      arrows: [],
      pipeOrProcessId: id,
      reason: `Caminho curto demais (${totalLength.toFixed(1)} px; maior segmento ${longestSeg.toFixed(1)} px; mínimo legível ~${minReadableFootprint.toFixed(1)} px).`,
      minRequiredClearance: requiredClearance,
    };
  }

  interface Candidate {
    x: number;
    y: number;
    angleDeg: number;
    scale: number;
    compact: boolean;
    segmentIndex: number;
    segmentLength: number;
    clearance: number;
    closestObstacleId?: string;
    polygon: Point2D[];
    strokePad: number;
    score: number;
  }

  const evaluateAtScale = (
    scale: number,
    padEndpoints: number,
    minSegLen: number,
    compactFlag: boolean
  ): { safe: Candidate[]; bestAttempt?: Candidate } => {
    const strokePad = Math.max(0, strokeWidth) * 0.5 * scale + Math.max(0, haloPad);
    const safe: Candidate[] = [];
    let bestAttempt: Candidate | undefined;

    for (const seg of segs) {
      if (seg.length < minSegLen) continue;
      const segMinEnd = Math.min(padEndpoints, seg.length * 0.18);
      const usableTs =
        seg.length < 18
          ? [0.5, 0.4, 0.6]
          : seg.length < 40
            ? [0.5, 0.35, 0.65, 0.25, 0.75]
            : SAMPLE_TS;

      for (const t of usableTs) {
        const distFromStart = t * seg.length;
        const distFromEnd = (1 - t) * seg.length;
        const edgeDist = Math.min(distFromStart, distFromEnd);
        if (seg.length >= padEndpoints * 2.2 && edgeDist < segMinEnd) continue;

        const x = seg.a.x + seg.ux * distFromStart;
        const y = seg.a.y + seg.uy * distFromStart;
        const polygon = transformArrowPolygon(x, y, seg.angleDeg, scale, symbolPolygon);
        const { clearance, closestObstacleId } = evaluateArrowPlacementClearance(
          polygon,
          obstacles,
          strokePad,
          bounds
        );

        const centerBias = 1 - Math.abs(t - 0.5) * 2;
        const lenScore = Math.min(seg.length, 220) * 0.14;
        const clearScore = Math.min(clearance, 28) * 1.8;
        const score = clearScore + lenScore + centerBias * 6;

        const cand: Candidate = {
          x,
          y,
          angleDeg: seg.angleDeg,
          scale,
          compact: compactFlag,
          segmentIndex: seg.index,
          segmentLength: seg.length,
          clearance,
          closestObstacleId,
          polygon,
          strokePad,
          score,
        };

        if (!bestAttempt || cand.clearance > bestAttempt.clearance) {
          bestAttempt = cand;
        }
        if (clearance >= requiredClearance) {
          safe.push(cand);
        }
      }
    }

    safe.sort((a, b) => b.score - a.score);
    return { safe, bestAttempt };
  };

  // Build ordered scale ladder: full -> compact -> proportional shrink down to minReadableScale
  const scaleSteps: Array<{ scale: number; pad: number; minLen: number; compact: boolean }> = [
    { scale: fullScale, pad: endPadding, minLen: minSegmentLength, compact: false },
  ];
  const candidateCompactScales = [
    compactScale,
    Math.max(minReadableScale, Number(((compactScale + minReadableScale) / 2).toFixed(2))),
    minReadableScale,
  ];
  const seenScales = new Set<number>([Number(fullScale.toFixed(2))]);
  for (const sc of candidateCompactScales) {
    const r = Number(sc.toFixed(2));
    if (r < minReadableScale - 1e-6 || seenScales.has(r)) continue;
    seenScales.add(r);
    scaleSteps.push({
      scale: r,
      pad: Math.min(endPadding, 3),
      minLen: Math.max(6, symbolSpan.length * r * 0.55),
      compact: true,
    });
  }

  let chosenPool: Candidate[] = [];
  let bestAttemptOverall: Candidate | undefined;

  for (const step of scaleSteps) {
    const { safe, bestAttempt } = evaluateAtScale(step.scale, step.pad, step.minLen, step.compact);
    if (bestAttempt && (!bestAttemptOverall || bestAttempt.clearance > bestAttemptOverall.clearance)) {
      bestAttemptOverall = bestAttempt;
    }
    if (safe.length > 0) {
      chosenPool = safe;
      break;
    }
  }

  if (chosenPool.length === 0) {
    const callout = tryPlaceCalloutArrow();
    if (callout) {
      return {
        status: 'placed',
        arrows: [callout],
        pipeOrProcessId: id,
        reason: 'Seta posicionada como callout por falta de folga segura sobre o trecho.',
        minRequiredClearance: requiredClearance,
        bestAttemptedClearance: callout.clearance,
      };
    }
    return {
      status: 'no_safe_position',
      arrows: [],
      pipeOrProcessId: id,
      reason: bestAttemptOverall
        ? `Nenhuma posição segura (melhor folga ${bestAttemptOverall.clearance.toFixed(2)} px < mínimo ${requiredClearance.toFixed(2)} px; obstáculo mais próximo: ${bestAttemptOverall.closestObstacleId ?? 'desconhecido'}).`
        : 'Nenhum segmento elegível para posicionar a seta com segurança.',
      minRequiredClearance: requiredClearance,
      bestAttemptedClearance: bestAttemptOverall?.clearance,
      closestObstacleId: bestAttemptOverall?.closestObstacleId,
    };
  }

  const placed: PlacedArrow[] = [];
  const toPlaced = (c: Candidate): PlacedArrow => ({
    x: c.x,
    y: c.y,
    angleDeg: c.angleDeg,
    scale: c.scale,
    compact: c.compact,
    placement: c.compact ? 'compact-on-path' : 'on-path',
    segmentIndex: c.segmentIndex,
    segmentLength: c.segmentLength,
    clearance: c.clearance,
    polygon: c.polygon,
    strokePad: c.strokePad,
  });

  placed.push(toPlaced(chosenPool[0]));

  // Optional additional well-spaced arrows on long multi-turn polylines
  if (maxArrows > 1) {
    for (const c of chosenPool) {
      if (placed.length >= maxArrows) break;
      if (c.segmentLength < minExtraSegmentLength) continue;
      const tooClose = placed.some((p) => {
        if (Math.hypot(p.x - c.x, p.y - c.y) < minSpacing) return true;
        // Also strictly guarantee no polygon overlap between arrows on the same path
        return distancePolygonToPolygon(p.polygon, c.polygon) - (p.strokePad + c.strokePad) < requiredClearance;
      });
      if (tooClose) continue;
      placed.push(toPlaced(c));
    }
  }

  return {
    status: 'placed',
    arrows: placed,
    pipeOrProcessId: id,
    minRequiredClearance: requiredClearance,
    bestAttemptedClearance: placed[0].clearance,
  };
}

/**
 * Convenience wrapper returning only safely placed arrows.
 * Never returns an arrow that overlaps an obstacle or exits bounds.
 */
export function placeFlowArrows(
  points: Point2D[],
  obstacles: DiagramObstacle[] = [],
  options: ArrowPlacementOptions = {}
): PlacedArrow[] {
  return placeFlowArrowsWithDiagnostics(points, obstacles, options).arrows;
}

/**
 * Converts a placed arrow into a precise polygon obstacle for subsequent
 * arrow placements and label collision avoidance.
 */
export function arrowToObstacle(arrow: PlacedArrow, id?: string, extraPad = 1.0): PolygonObstacle {
  const cx = arrow.x;
  const cy = arrow.y;
  const pad = arrow.strokePad + extraPad;
  const expanded = arrow.polygon.map((v) => {
    const dx = v.x - cx;
    const dy = v.y - cy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return v;
    return {
      x: v.x + (dx / len) * pad,
      y: v.y + (dy / len) * pad,
    };
  });
  return {
    kind: 'polygon',
    points: expanded,
    id: id ?? 'arrow',
  };
}

/**
 * Deterministic SVG monospace/sans text width estimator (slightly conservative to prevent overlap).
 */
export function estimateLabelWidth(text: string, fontSize = 11): number {
  const safeLen = Math.max(1, text.length);
  return safeLen * fontSize * 0.68 + 4;
}

export function boxesIntersect(a: RectBox, b: RectBox, pad = 0): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

export function boxOverlapArea(a: RectBox, b: RectBox, pad = 0): number {
  const xOverlap = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
  const yOverlap = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
  if (xOverlap <= 0 || yOverlap <= 0) return 0;
  return xOverlap * yOverlap;
}

function boxCircleOverlap(box: RectBox, c: CircleObstacle, pad = 0): boolean {
  const closestX = Math.max(box.x, Math.min(c.x, box.x + box.w));
  const closestY = Math.max(box.y, Math.min(c.y, box.y + box.h));
  const dx = c.x - closestX;
  const dy = c.y - closestY;
  return dx * dx + dy * dy < (c.r + pad) * (c.r + pad);
}

function pointInBox(p: Point2D, b: RectBox): boolean {
  return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
}

function segmentsCross(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cross(b1, b2, a1);
  const d2 = cross(b1, b2, a2);
  const d3 = cross(a1, a2, b1);
  const d4 = cross(a1, a2, b2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentIntersectsBox(a: Point2D, b: Point2D, box: RectBox): boolean {
  if (pointInBox(a, box) || pointInBox(b, box)) return true;
  const tl = { x: box.x, y: box.y };
  const tr = { x: box.x + box.w, y: box.y };
  const br = { x: box.x + box.w, y: box.y + box.h };
  const bl = { x: box.x, y: box.y + box.h };
  return (
    segmentsCross(a, b, tl, tr) ||
    segmentsCross(a, b, tr, br) ||
    segmentsCross(a, b, br, bl) ||
    segmentsCross(a, b, bl, tl)
  );
}

export interface LabelItem {
  id: string;
  text: string;
  anchorX: number;
  anchorY: number;
  fontSize?: number;
  markerRadius?: number;
  preferredSide?: 'right' | 'left' | 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  priority?: number;
}

export interface PlacedLabel {
  id: string;
  text: string;
  anchorX: number;
  anchorY: number;
  box: RectBox;
  /** SVG text x coordinate */
  x: number;
  /** SVG text baseline y coordinate */
  y: number;
  textAnchor: 'start' | 'middle' | 'end';
  needsLeader: boolean;
  leaderEndX: number;
  leaderEndY: number;
}

const SIDE_VECTORS: Array<{ side: string; ux: number; uy: number }> = [
  { side: 'right', ux: 1, uy: 0 },
  { side: 'top-right', ux: 0.78, uy: -0.78 },
  { side: 'bottom-right', ux: 0.78, uy: 0.78 },
  { side: 'top', ux: 0, uy: -1 },
  { side: 'bottom', ux: 0, uy: 1 },
  { side: 'top-left', ux: -0.78, uy: -0.78 },
  { side: 'bottom-left', ux: -0.78, uy: 0.78 },
  { side: 'left', ux: -1, uy: 0 },
];

/**
 * Places state/point labels around their true thermodynamic anchor coordinates
 * without ever altering the anchor point itself. Automatically resolves tight
 * clusters (e.g. Flooded R717 states 4 & 7, 2sL & 2L, economizer 6 & 6v) and
 * emits leader-line coordinates whenever a label must be shifted farther away.
 */
export function placeDiagramLabels(
  items: LabelItem[],
  bounds: RectBox,
  obstacles: DiagramObstacle[] = [],
  lineSegments: Array<{ a: Point2D; b: Point2D }> = []
): PlacedLabel[] {
  if (items.length === 0) return [];

  // Process higher priority first, then denser clusters, then stable id order
  const ordered = [...items].sort((a, b) => {
    const pDiff = (b.priority ?? 0) - (a.priority ?? 0);
    if (pDiff !== 0) return pDiff;
    const densityA = items.reduce(
      (s, o) => s + (o.id !== a.id && Math.hypot(o.anchorX - a.anchorX, o.anchorY - a.anchorY) < 42 ? 1 : 0),
      0
    );
    const densityB = items.reduce(
      (s, o) => s + (o.id !== b.id && Math.hypot(o.anchorX - b.anchorX, o.anchorY - b.anchorY) < 42 ? 1 : 0),
      0
    );
    if (densityB !== densityA) return densityB - densityA;
    return a.id.localeCompare(b.id);
  });

  // Include every item's true marker circle as an obstacle for all labels
  const markerObstacles: DiagramObstacle[] = [
    ...obstacles,
    ...items.map(
      (it): CircleObstacle => ({
        kind: 'circle',
        x: it.anchorX,
        y: it.anchorY,
        r: (it.markerRadius ?? 6) + 2,
        id: `marker-${it.id}`,
      })
    ),
  ];

  const placedBoxes: RectBox[] = [];
  const results = new Map<string, PlacedLabel>();

  for (const item of ordered) {
    const fontSize = item.fontSize ?? 11;
    const w = estimateLabelWidth(item.text, fontSize);
    const h = fontSize + 3;
    const baseDist = (item.markerRadius ?? 6) + 5;

    const candidates: Array<{
      box: RectBox;
      x: number;
      y: number;
      textAnchor: 'start' | 'middle' | 'end';
      dist: number;
      side: string;
    }> = [];

    const radii = [baseDist, baseDist + 11, baseDist + 24, baseDist + 38, baseDist + 54];
    for (const r of radii) {
      const dirs =
        r <= baseDist + 12
          ? SIDE_VECTORS
          : Array.from({ length: 12 }, (_, idx) => {
              const ang = (idx * Math.PI * 2) / 12;
              return { side: `deg-${idx * 30}`, ux: Math.cos(ang), uy: Math.sin(ang) };
            });

      for (const dir of dirs) {
        let bx: number;
        let by: number;
        let textAnchor: 'start' | 'middle' | 'end';
        if (dir.ux > 0.35) {
          bx = item.anchorX + dir.ux * r;
          textAnchor = 'start';
        } else if (dir.ux < -0.35) {
          bx = item.anchorX + dir.ux * r - w;
          textAnchor = 'end';
        } else {
          bx = item.anchorX + dir.ux * r - w / 2;
          textAnchor = 'middle';
        }

        if (dir.uy < -0.35) {
          by = item.anchorY + dir.uy * r - h;
        } else if (dir.uy > 0.35) {
          by = item.anchorY + dir.uy * r;
        } else {
          by = item.anchorY + dir.uy * r - h / 2;
        }

        const box: RectBox = { x: bx, y: by, w, h };
        const x =
          textAnchor === 'start' ? bx + 2 : textAnchor === 'end' ? bx + w - 2 : bx + w / 2;
        const y = by + h - 3;

        candidates.push({ box, x, y, textAnchor, dist: r, side: dir.side });
      }
    }

    let best = candidates[0];
    let bestScore = Infinity;

    for (const c of candidates) {
      let score = 0;

      // 1) Bounds containment (strongly prefer inside plot area)
      const outLeft = Math.max(0, bounds.x + 2 - c.box.x);
      const outRight = Math.max(0, c.box.x + c.box.w - (bounds.x + bounds.w - 2));
      const outTop = Math.max(0, bounds.y + 2 - c.box.y);
      const outBottom = Math.max(0, c.box.y + c.box.h - (bounds.y + bounds.h - 2));
      score += (outLeft + outRight + outTop + outBottom) * 500;

      // 2) Overlap with already placed labels (absolute top priority: zero collisions)
      for (const pb of placedBoxes) {
        const area = boxOverlapArea(c.box, pb, 3);
        if (area > 0) score += 20000 + area * 60;
      }

      // 3) Overlap with markers, arrows (exact polygon), property labels, equipment obstacles
      for (const obs of markerObstacles) {
        if (obs.kind === 'circle') {
          if (boxCircleOverlap(c.box, obs, 1.5)) score += 5000;
        } else if (obs.kind === 'rect') {
          const area = boxOverlapArea(c.box, obs, 1.5);
          if (area > 0) score += 5000 + area * 30;
        } else {
          const d = distancePolygonToObstacle(rectToPolygon(c.box), obs, 1.5);
          if (d <= 0) score += 7000 + Math.abs(d) * 50;
        }
      }

      // 4) Crossing process line segments
      let lineHits = 0;
      for (const seg of lineSegments) {
        if (segmentIntersectsBox(seg.a, seg.b, c.box)) lineHits++;
      }
      score += lineHits * 90;

      // 5) Mild preference for closeness and preferred side
      score += c.dist * 3.5;
      if (item.preferredSide && c.side === item.preferredSide) {
        score -= 18;
      }

      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    placedBoxes.push(best.box);

    const cx = best.box.x + best.box.w / 2;
    const cy = best.box.y + best.box.h / 2;
    const leaderEndX = Math.max(best.box.x, Math.min(item.anchorX, best.box.x + best.box.w));
    const leaderEndY = Math.max(best.box.y, Math.min(item.anchorY, best.box.y + best.box.h));
    const gap = Math.hypot(leaderEndX - item.anchorX, leaderEndY - item.anchorY);
    const needsLeader = gap > (item.markerRadius ?? 6) + 11;

    results.set(item.id, {
      id: item.id,
      text: item.text,
      anchorX: item.anchorX,
      anchorY: item.anchorY,
      box: best.box,
      x: best.x,
      y: best.y,
      textAnchor: best.textAnchor,
      needsLeader,
      leaderEndX: Number.isFinite(leaderEndX) ? leaderEndX : cx,
      leaderEndY: Number.isFinite(leaderEndY) ? leaderEndY : cy,
    });
  }

  return items.map((it) => results.get(it.id)!);
}
