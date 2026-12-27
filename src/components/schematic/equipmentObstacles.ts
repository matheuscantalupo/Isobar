import { DiagramObstacle, estimateLabelWidth } from '../diagram/flowArrows';
import { EquipmentNode } from './topology';

export interface EquipmentObstacleOptions {
  showDetail: boolean;
  /** Optional formatter for power numbers (allows unit-aware SI/IP rendering). */
  formatPowerKW?: (kw: number) => string;
}

export function getCompressorRadius(eq: EquipmentNode): number {
  return (
    eq.r ??
    (eq.circuit === 'ht' || eq.id === 'comp_lp' || eq.id === 'comp_hp' || eq.id === 'comp_lt'
      ? 19
      : 22)
  );
}

/**
 * Single source of truth describing equipment symbol AND ALL external label
 * obstacle rectangles used by both CycleSchematic and automated geometry tests.
 */
export function buildEquipmentObstacles(
  equipment: EquipmentNode[],
  options: EquipmentObstacleOptions
): DiagramObstacle[] {
  const { showDetail, formatPowerKW = (kw) => `${kw.toFixed(Math.abs(kw) > 0 && Math.abs(kw) < 1 ? 2 : 1)} kW` } = options;
  const obs: DiagramObstacle[] = [];

  for (const eq of equipment) {
    if (eq.kind === 'compressor') {
      const r = getCompressorRadius(eq);
      obs.push({ kind: 'circle', x: eq.x, y: eq.y, r: r + 2.5, id: `eq-${eq.id}` });
      const powerVal = eq.powerEntries?.[0]?.powerKW;
      if (showDetail && powerVal !== undefined && Number.isFinite(powerVal)) {
        const powerLabel = `Ẇ ${formatPowerKW(powerVal)}`;
        const lw = estimateLabelWidth(powerLabel, 9.5);
        obs.push({
          kind: 'rect',
          x: eq.x + r + 6,
          y: eq.y - 7,
          w: lw + 2,
          h: 14,
          id: `eq-lbl-${eq.id}-power`,
        });
      }
    } else if (eq.kind === 'pump') {
      const r = eq.r ?? 16;
      obs.push({ kind: 'circle', x: eq.x, y: eq.y, r: r + 2.5, id: `eq-${eq.id}` });
      const nameW = estimateLabelWidth(eq.label, 9);
      obs.push({
        kind: 'rect',
        x: eq.x - nameW / 2 - 1,
        y: eq.y - 31,
        w: nameW + 2,
        h: 12,
        id: `eq-lbl-${eq.id}-name`,
      });
      if (showDetail) {
        const shaftEntry = eq.powerEntries?.find((e) => e.id === 'pump_shaft');
        const hydEntry = eq.powerEntries?.find((e) => e.id === 'pump_hyd');
        const lines: string[] = [];
        if (shaftEntry) lines.push(`Eixo ${formatPowerKW(shaftEntry.powerKW)}`);
        if (hydEntry) lines.push(`Hidr. ${formatPowerKW(hydEntry.powerKW)}`);
        if (lines.length > 0) {
          const maxW = Math.max(...lines.map((l) => estimateLabelWidth(l, 8)));
          const totalH = lines.length === 2 ? 21 : 11;
          obs.push({
            kind: 'rect',
            x: eq.x - maxW / 2 - 1,
            y: eq.y + 20,
            w: maxW + 2,
            h: totalH,
            id: `eq-lbl-${eq.id}-power`,
          });
        }
      }
    } else if (eq.kind === 'valve') {
      obs.push({ kind: 'rect', x: eq.x - 9, y: eq.y - 14.5, w: 18, h: 29, id: `eq-${eq.id}` });
      const lw = estimateLabelWidth(eq.label, 9.5);
      obs.push({
        kind: 'rect',
        x: eq.x - 12 - lw - 1,
        y: eq.y - 7,
        w: lw + 2,
        h: 13,
        id: `eq-lbl-${eq.id}-name`,
      });
    } else if (eq.w !== undefined && eq.h !== undefined) {
      obs.push({ kind: 'rect', x: eq.x - 2, y: eq.y - 2, w: eq.w + 4, h: eq.h + 4, id: `eq-${eq.id}` });
      if (eq.role === 'evap') {
        const midX = eq.x + eq.w / 2;
        obs.push({ kind: 'rect', x: midX - 6, y: eq.y + eq.h, w: 12, h: 24, id: `eq-q-${eq.id}` });
      } else if (eq.role === 'cond' || eq.role === 'gas_cooler') {
        const midX = eq.x + eq.w / 2;
        const topY = Math.max(6, eq.y - 24);
        obs.push({ kind: 'rect', x: midX - 6, y: topY, w: 12, h: eq.y - topY, id: `eq-q-${eq.id}` });
      }
    }
  }

  return obs;
}
