import { CycleArchitecture, EquipmentPowerEntry } from '../../thermo/cycles';

export type StreamKind =
  | 'vapor-lp'
  | 'vapor-ip'
  | 'vapor-hp'
  | 'liquid-hp'
  | 'liquid-lp'
  | 'two-phase';

export type CircuitId = 'main' | 'lt' | 'ht';

export type EquipmentKind =
  | 'compressor'
  | 'condenser'
  | 'gas_cooler'
  | 'evaporator'
  | 'valve'
  | 'ihx'
  | 'intercooler'
  | 'economizer'
  | 'cascade_hx'
  | 'separator'
  | 'pump';

export type LabelPlacement = 'top' | 'bottom' | 'left' | 'right';
export type ArrowDir = 'up' | 'down' | 'left' | 'right';

export interface Point2D {
  x: number;
  y: number;
}

export interface PortRef {
  equipmentId: string;
  port: string;
}

export interface EquipmentNode {
  id: string;
  kind: EquipmentKind;
  circuit: CircuitId;
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** Explicit radius shared by symbol renderer and port coordinates (compressors, pumps) */
  r?: number;
  /** Named physical connection ports on the equipment perimeter */
  ports: Record<string, Point2D>;
  label: string;
  subLabel?: string;
  role?: 'evap' | 'cond' | 'gas_cooler' | 'hx';
  powerEntries?: EquipmentPowerEntry[];
  overviewVisible: boolean;
  /** Physically required to preserve circuit closure and architectural identity in Overview mode */
  overviewRequired?: boolean;
  /** Complementary detail marker intended solely for Detailed view when no step is selected */
  detailOnly?: boolean;
  powerPlacement?: 'below' | 'right' | 'left';
}

export interface PipeSegment {
  id: string;
  circuit: CircuitId;
  streamKind: StreamKind;
  stateFrom: string;
  stateTo: string;
  d: string;
  /** Explicit physical origin port (or tee/mixing junction coordinate) */
  fromPort?: PortRef;
  fromJunction?: Point2D;
  /** Explicit physical destination port (or tee/mixing junction coordinate) */
  toPort?: PortRef;
  toJunction?: Point2D;
  arrows?: Array<{ x: number; y: number; dir: ArrowDir }>;
  overviewVisible: boolean;
  /** Physically required to preserve circuit closure and architectural identity in Overview mode */
  overviewRequired?: boolean;
  /** Complementary pipe intended solely for Detailed view */
  detailOnly?: boolean;
  isAuxiliary?: boolean;
}

export interface StateNodeDef {
  id: string;
  circuit: CircuitId;
  x: number;
  y: number;
  placement: LabelPlacement;
  /** Optional explicit pipe ID(s) to which this state node must attach (within tolerance) */
  pipeId?: string;
  pipeIds?: string[];
  overviewVisible: boolean;
  /** Physically required to identify essential states/junctions in Overview mode */
  overviewRequired?: boolean;
  /** Complementary intermediate state marker shown only in Detailed mode */
  detailOnly?: boolean;
}

export interface FlowStepDef {
  id: string;
  circuit: CircuitId;
  shortLabel: string;
  title: string;
  equipmentId: string;
  pipeIds: string[];
  stateFrom: string;
  stateTo: string;
  description: string;
}

export interface CycleTopology {
  architecture: CycleArchitecture;
  viewBoxWidth: number;
  viewBoxHeight: number;
  equipment: EquipmentNode[];
  pipes: PipeSegment[];
  stateNodes: StateNodeDef[];
  flowSteps: FlowStepDef[];
  legendStreams: StreamKind[];
  circuitLabels?: Array<{ x: number; y: number; text: string; color: string }>;
  thermalLinks?: Array<{ x1: number; y1: number; x2: number; y2: number; label: string }>;
}

const byId = (powers: EquipmentPowerEntry[], id: string) =>
  powers.filter((e) => e.id === id);

/**
 * Parse simple orthogonal SVG path commands (M/L/m/l ONLY) into polyline vertices.
 * Rejects any unsupported SVG command (e.g. C, Q, H, V, Z, A, S, T) explicitly.
 */
export function parseSvgPolyline(d: string): Point2D[] {
  const unsupported = d.match(/[A-Za-z]/g)?.filter((ch) => !/^[MLml]$/.test(ch)) ?? [];
  if (unsupported.length > 0) {
    throw new Error(
      `Unsupported SVG path command(s) in parseSvgPolyline: ${[...new Set(unsupported)].join(', ')} (only M/L/m/l are supported).`
    );
  }
  const tokens = d.match(/[MLml]|-?\d+(?:\.\d+)?/g) ?? [];
  const pts: Point2D[] = [];
  let cmd = '';
  let i = 0;
  let curX = 0;
  let curY = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MLml]$/.test(t)) {
      cmd = t;
      i += 1;
      continue;
    }
    if (!cmd) {
      throw new Error(`SVG path "${d}" contains coordinates before any M/L command.`);
    }
    const nx = Number(tokens[i]);
    const ny = Number(tokens[i + 1]);
    i += 2;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      throw new Error(`SVG path "${d}" contains malformed numeric coordinate pair.`);
    }
    if (cmd === 'm' || cmd === 'l') {
      curX += nx;
      curY += ny;
    } else {
      curX = nx;
      curY = ny;
    }
    pts.push({ x: curX, y: curY });
    if (cmd === 'M') cmd = 'L';
    if (cmd === 'm') cmd = 'l';
  }
  return pts;
}

export function pointToSegmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointToPolylineDistance(p: Point2D, poly: Point2D[]): number {
  let minDist = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const d = pointToSegmentDistance(p, poly[i - 1], poly[i]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export interface TopologyValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates that the neutral Overview mode (no active flow step selected) represents a
 * physically complete, closed refrigeration circuit without disconnected equipment ports.
 */
export function validateOverviewCompleteness(topology: CycleTopology): TopologyValidationResult {
  const errors: string[] = [];
  const visibleEq = new Map<string, EquipmentNode>();
  const visiblePipes = topology.pipes.filter((p) => p.overviewVisible);
  const visibleNodes = new Set(topology.stateNodes.filter((n) => n.overviewVisible).map((n) => n.id));

  for (const eq of topology.equipment) {
    if (eq.overviewRequired && !eq.overviewVisible) {
      errors.push(`Equipment "${eq.id}" is overviewRequired but overviewVisible=false`);
    }
    if (eq.overviewVisible) visibleEq.set(eq.id, eq);
  }

  for (const p of topology.pipes) {
    if (p.overviewRequired && !p.overviewVisible) {
      errors.push(`Pipe "${p.id}" is overviewRequired but overviewVisible=false`);
    }
    if (p.overviewVisible) {
      if (p.fromPort && !visibleEq.has(p.fromPort.equipmentId)) {
        errors.push(`Overview pipe "${p.id}" starts at hidden equipment "${p.fromPort.equipmentId}"`);
      }
      if (p.toPort && !visibleEq.has(p.toPort.equipmentId)) {
        errors.push(`Overview pipe "${p.id}" ends at hidden equipment "${p.toPort.equipmentId}"`);
      }
    }
  }

  for (const n of topology.stateNodes) {
    if (n.overviewRequired && !n.overviewVisible) {
      errors.push(`State node "${n.id}" is overviewRequired but overviewVisible=false`);
    }
  }

  // Every visible equipment port must have at least one visible pipe attached
  const connectedPorts = new Set<string>();
  const equipmentDegree = new Map<string, number>();
  for (const eq of visibleEq.values()) {
    equipmentDegree.set(eq.id, 0);
  }

  for (const p of visiblePipes) {
    if (p.fromPort) {
      connectedPorts.add(`${p.fromPort.equipmentId}.${p.fromPort.port}`);
      equipmentDegree.set(p.fromPort.equipmentId, (equipmentDegree.get(p.fromPort.equipmentId) ?? 0) + 1);
    }
    if (p.toPort) {
      connectedPorts.add(`${p.toPort.equipmentId}.${p.toPort.port}`);
      equipmentDegree.set(p.toPort.equipmentId, (equipmentDegree.get(p.toPort.equipmentId) ?? 0) + 1);
    }
  }

  for (const eq of visibleEq.values()) {
    for (const portName of Object.keys(eq.ports)) {
      const key = `${eq.id}.${portName}`;
      if (!connectedPorts.has(key)) {
        errors.push(`Overview leaves equipment port "${key}" disconnected (no visible pipe)`);
      }
    }
    const deg = equipmentDegree.get(eq.id) ?? 0;
    if (deg < 2) {
      errors.push(`Overview equipment "${eq.id}" has degree ${deg} (< 2), creating a dead end`);
    }
  }

  // Every visible tee/mixing junction must connect to >= 2 endpoints OR sit strictly
  // as a tee tap (<= 1.0 SVG unit) on another visible pipe of the same circuit
  const visiblePolys = visiblePipes.map((p) => ({
    id: p.id,
    circuit: p.circuit,
    poly: parseSvgPolyline(p.d),
  }));
  const junctionUsers = new Map<string, { pt: Point2D; circuit: CircuitId; pipeIds: Set<string>; endpoints: number }>();
  const recordJunction = (pt: Point2D, p: PipeSegment) => {
    const k = `${pt.x},${pt.y}`;
    const entry = junctionUsers.get(k) ?? { pt, circuit: p.circuit, pipeIds: new Set<string>(), endpoints: 0 };
    entry.endpoints += 1;
    entry.pipeIds.add(p.id);
    junctionUsers.set(k, entry);
  };
  for (const p of visiblePipes) {
    if (p.fromJunction) recordJunction(p.fromJunction, p);
    if (p.toJunction) recordJunction(p.toJunction, p);
  }
  for (const [coord, info] of junctionUsers.entries()) {
    if (info.endpoints >= 2) continue;
    const attachedToOtherVisiblePipe = visiblePolys.some(
      (vp) =>
        vp.circuit === info.circuit &&
        !info.pipeIds.has(vp.id) &&
        pointToPolylineDistance(info.pt, vp.poly) <= 1.0
    );
    if (!attachedToOtherVisiblePipe) {
      errors.push(`Overview junction (${coord}) is dangling (degree=${info.endpoints})`);
    }
  }

  // Architecture-specific essential thermal coupling / recirculation checks
  if (
    (topology.architecture === 'ihx' ||
      topology.architecture === 'two_stage_subcooler' ||
      topology.architecture === 'cascade') &&
    (!topology.thermalLinks || topology.thermalLinks.length === 0)
  ) {
    errors.push(`Architecture "${topology.architecture}" must expose thermalLinks`);
  }

  if (topology.architecture === 'flooded') {
    for (const pid of ['p_sep_pump', 'p_pump_evap', 'p_evap_sep']) {
      if (!visiblePipes.some((p) => p.id === pid)) {
        errors.push(`Flooded overview must include recirculation pipe "${pid}"`);
      }
    }
    for (const nid of ['5', '6', '7']) {
      if (!visibleNodes.has(nid)) {
        errors.push(`Flooded overview must include recirculation state node "${nid}"`);
      }
    }
  }

  if (topology.architecture === 'two_stage') {
    for (const pid of ['p_clt_ic', 'p_ic_vlp']) {
      if (!visiblePipes.some((p) => p.id === pid)) {
        errors.push(`Two-stage overview must include intermediate pipe "${pid}"`);
      }
    }
    for (const nid of ['2', '6', '7']) {
      if (!visibleNodes.has(nid)) {
        errors.push(`Two-stage overview must include intermediate state node "${nid}"`);
      }
    }
  }

  if (topology.architecture === 'two_stage_subcooler') {
    if (!visibleEq.has('valve_bleed')) {
      errors.push('Economizer overview must include "valve_bleed"');
    }
    for (const pid of ['p_eco_tap', 'p_eco_bleed_in', 'p_eco_inj']) {
      if (!visiblePipes.some((p) => p.id === pid)) {
        errors.push(`Economizer overview must include bleed/injection pipe "${pid}"`);
      }
    }
    for (const nid of ['6', '7']) {
      if (!visibleNodes.has(nid)) {
        errors.push(`Economizer overview must include state node "${nid}"`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates referential integrity, circuit isolation, port continuity, and state-node
 * attachment to SVG pipes for a given cycle topology (default tolerance: 1.0 SVG unit).
 */
export function validateTopology(
  topology: CycleTopology,
  tolerance = 1.0
): TopologyValidationResult {
  const errors: string[] = [];
  const eqMap = new Map<string, EquipmentNode>();
  const pipeMap = new Map<string, PipeSegment>();
  const nodeMap = new Map<string, StateNodeDef>();
  const stepIds = new Set<string>();

  for (const eq of topology.equipment) {
    if (eqMap.has(eq.id)) errors.push(`Duplicate equipment id "${eq.id}"`);
    eqMap.set(eq.id, eq);
  }

  for (const p of topology.pipes) {
    if (pipeMap.has(p.id)) errors.push(`Duplicate pipe id "${p.id}"`);
    pipeMap.set(p.id, p);
  }

  for (const n of topology.stateNodes) {
    if (nodeMap.has(n.id)) errors.push(`Duplicate state node id "${n.id}"`);
    nodeMap.set(n.id, n);
  }

  // Validate pipes: state refs, endpoints vs ports/junctions, circuit isolation
  const pipePolylines = new Map<string, Point2D[]>();
  for (const p of topology.pipes) {
    if (!nodeMap.has(p.stateFrom)) {
      errors.push(`Pipe "${p.id}" references missing stateFrom "${p.stateFrom}"`);
    }
    if (!nodeMap.has(p.stateTo)) {
      errors.push(`Pipe "${p.id}" references missing stateTo "${p.stateTo}"`);
    }

    let poly: Point2D[];
    try {
      poly = parseSvgPolyline(p.d);
    } catch (err) {
      errors.push(`Pipe "${p.id}" has invalid SVG path: ${(err as Error).message}`);
      continue;
    }
    pipePolylines.set(p.id, poly);
    if (poly.length < 2) {
      errors.push(`Pipe "${p.id}" path has fewer than 2 vertices`);
      continue;
    }

    const start = poly[0];
    const end = poly[poly.length - 1];

    if (p.fromPort) {
      const eq = eqMap.get(p.fromPort.equipmentId);
      if (!eq) {
        errors.push(`Pipe "${p.id}" fromPort references missing equipment "${p.fromPort.equipmentId}"`);
      } else {
        const pt = eq.ports[p.fromPort.port];
        if (!pt) {
          errors.push(`Pipe "${p.id}" fromPort references missing port "${p.fromPort.equipmentId}.${p.fromPort.port}"`);
        } else {
          const dist = Math.hypot(start.x - pt.x, start.y - pt.y);
          if (dist > tolerance) {
            errors.push(
              `Pipe "${p.id}" start (${start.x},${start.y}) is ${dist.toFixed(2)} units from port ${p.fromPort.equipmentId}.${p.fromPort.port} (${pt.x},${pt.y})`
            );
          }
        }
        if (eq.circuit !== 'main' && p.circuit !== eq.circuit) {
          errors.push(`Pipe "${p.id}" (circuit=${p.circuit}) crosses into equipment "${eq.id}" (circuit=${eq.circuit})`);
        }
      }
    } else if (p.fromJunction) {
      const dist = Math.hypot(start.x - p.fromJunction.x, start.y - p.fromJunction.y);
      if (dist > tolerance) {
        errors.push(
          `Pipe "${p.id}" start (${start.x},${start.y}) is ${dist.toFixed(2)} units from fromJunction (${p.fromJunction.x},${p.fromJunction.y})`
        );
      }
    } else {
      errors.push(`Pipe "${p.id}" must specify either fromPort or fromJunction`);
    }

    if (p.toPort) {
      const eq = eqMap.get(p.toPort.equipmentId);
      if (!eq) {
        errors.push(`Pipe "${p.id}" toPort references missing equipment "${p.toPort.equipmentId}"`);
      } else {
        const pt = eq.ports[p.toPort.port];
        if (!pt) {
          errors.push(`Pipe "${p.id}" toPort references missing port "${p.toPort.equipmentId}.${p.toPort.port}"`);
        } else {
          const dist = Math.hypot(end.x - pt.x, end.y - pt.y);
          if (dist > tolerance) {
            errors.push(
              `Pipe "${p.id}" end (${end.x},${end.y}) is ${dist.toFixed(2)} units from port ${p.toPort.equipmentId}.${p.toPort.port} (${pt.x},${pt.y})`
            );
          }
        }
        if (eq.circuit !== 'main' && p.circuit !== eq.circuit) {
          errors.push(`Pipe "${p.id}" (circuit=${p.circuit}) crosses into equipment "${eq.id}" (circuit=${eq.circuit})`);
        }
      }
    } else if (p.toJunction) {
      const dist = Math.hypot(end.x - p.toJunction.x, end.y - p.toJunction.y);
      if (dist > tolerance) {
        errors.push(
          `Pipe "${p.id}" end (${end.x},${end.y}) is ${dist.toFixed(2)} units from toJunction (${p.toJunction.x},${p.toJunction.y})`
        );
      }
    } else {
      errors.push(`Pipe "${p.id}" must specify either toPort or toJunction`);
    }
  }

  // Validate state nodes lie strictly on their explicitly declared pipe(s) (if given),
  // or at least one pipe of the same circuit (within tolerance)
  for (const n of topology.stateNodes) {
    const declaredPipeIds = n.pipeIds ?? (n.pipeId ? [n.pipeId] : null);
    if (declaredPipeIds && declaredPipeIds.length > 0) {
      for (const pid of declaredPipeIds) {
        const pipe = pipeMap.get(pid);
        if (!pipe) {
          errors.push(`State node "${n.id}" references missing pipe "${pid}"`);
          continue;
        }
        const poly = pipePolylines.get(pid) ?? [];
        const d = pointToPolylineDistance({ x: n.x, y: n.y }, poly);
        if (d > tolerance) {
          errors.push(
            `State node "${n.id}" (${n.x},${n.y}) is ${d.toFixed(2)} units off declared pipe "${pid}" (tolerance=${tolerance})`
          );
        }
      }
      continue;
    }
    let bestDist = Infinity;
    for (const p of topology.pipes) {
      if (p.circuit !== n.circuit) continue;
      const poly = pipePolylines.get(p.id) ?? [];
      const d = pointToPolylineDistance({ x: n.x, y: n.y }, poly);
      if (d < bestDist) bestDist = d;
    }
    if (bestDist > tolerance) {
      errors.push(
        `State node "${n.id}" (${n.x},${n.y}, circuit=${n.circuit}) floats ${bestDist.toFixed(2)} units off nearest pipe`
      );
    }
  }

  // Validate flow steps: refs, circuit isolation, AND graph connectivity along pipeIds
  for (const step of topology.flowSteps) {
    if (stepIds.has(step.id)) errors.push(`Duplicate flowStep id "${step.id}"`);
    stepIds.add(step.id);

    const eq = eqMap.get(step.equipmentId);
    if (!eq) {
      errors.push(`FlowStep "${step.id}" references missing equipmentId "${step.equipmentId}"`);
    } else if (eq.circuit !== 'main' && eq.circuit !== step.circuit) {
      errors.push(`FlowStep "${step.id}" (circuit=${step.circuit}) targets equipment "${eq.id}" (circuit=${eq.circuit})`);
    }

    const fromNode = nodeMap.get(step.stateFrom);
    const toNode = nodeMap.get(step.stateTo);
    if (!fromNode) errors.push(`FlowStep "${step.id}" references missing stateFrom "${step.stateFrom}"`);
    if (!toNode) errors.push(`FlowStep "${step.id}" references missing stateTo "${step.stateTo}"`);
    if (fromNode && fromNode.circuit !== step.circuit) {
      errors.push(`FlowStep "${step.id}" stateFrom "${step.stateFrom}" belongs to circuit "${fromNode.circuit}", expected "${step.circuit}"`);
    }
    if (toNode && toNode.circuit !== step.circuit) {
      errors.push(`FlowStep "${step.id}" stateTo "${step.stateTo}" belongs to circuit "${toNode.circuit}", expected "${step.circuit}"`);
    }

    if (step.pipeIds.length === 0) {
      errors.push(`FlowStep "${step.id}" has empty pipeIds`);
      continue;
    }

    const stepPipes: PipeSegment[] = [];
    for (const pid of step.pipeIds) {
      const pipe = pipeMap.get(pid);
      if (!pipe) {
        errors.push(`FlowStep "${step.id}" references missing pipeId "${pid}"`);
      } else if (pipe.circuit !== step.circuit) {
        errors.push(`FlowStep "${step.id}" (circuit=${step.circuit}) references pipe "${pid}" (circuit=${pipe.circuit})`);
      } else {
        stepPipes.push(pipe);
      }
    }

    if (stepPipes.length > 0) {
      // Check that both stateFrom and stateTo attach to at least one pipe in step.pipeIds
      if (fromNode) {
        const fromAttached = stepPipes.some(
          (p) => pointToPolylineDistance({ x: fromNode.x, y: fromNode.y }, pipePolylines.get(p.id) ?? []) <= tolerance
        );
        if (!fromAttached) {
          errors.push(`FlowStep "${step.id}" stateFrom "${step.stateFrom}" does not lie on any pipe in pipeIds`);
        }
      }
      if (toNode) {
        const toAttached = stepPipes.some(
          (p) => pointToPolylineDistance({ x: toNode.x, y: toNode.y }, pipePolylines.get(p.id) ?? []) <= tolerance
        );
        if (!toAttached) {
          errors.push(`FlowStep "${step.id}" stateTo "${step.stateTo}" does not lie on any pipe in pipeIds`);
        }
      }

      // Check graph connectivity among step.pipeIds via shared equipment, shared junction, or tee tap
      const pipesConnected = (a: PipeSegment, b: PipeSegment): boolean => {
        const eqA = new Set<string>([
          ...(a.fromPort ? [a.fromPort.equipmentId] : []),
          ...(a.toPort ? [a.toPort.equipmentId] : []),
        ]);
        const eqB = new Set<string>([
          ...(b.fromPort ? [b.fromPort.equipmentId] : []),
          ...(b.toPort ? [b.toPort.equipmentId] : []),
        ]);
        for (const eid of eqA) {
          if (eqB.has(eid)) return true;
        }
        const jA = [a.fromJunction, a.toJunction].filter((j): j is Point2D => Boolean(j));
        const jB = [b.fromJunction, b.toJunction].filter((j): j is Point2D => Boolean(j));
        for (const ja of jA) {
          for (const jb of jB) {
            if (Math.hypot(ja.x - jb.x, ja.y - jb.y) <= tolerance) return true;
          }
          if (pointToPolylineDistance(ja, pipePolylines.get(b.id) ?? []) <= tolerance) return true;
        }
        for (const jb of jB) {
          if (pointToPolylineDistance(jb, pipePolylines.get(a.id) ?? []) <= tolerance) return true;
        }
        return false;
      };

      const visited = new Set<number>([0]);
      const queue = [0];
      while (queue.length > 0) {
        const idx = queue.shift()!;
        for (let j = 0; j < stepPipes.length; j++) {
          if (!visited.has(j) && pipesConnected(stepPipes[idx], stepPipes[j])) {
            visited.add(j);
            queue.push(j);
          }
        }
      }
      if (visited.size !== stepPipes.length) {
        errors.push(
          `FlowStep "${step.id}" pipeIds [${step.pipeIds.join(', ')}] do not form a connected path`
        );
      }
    }
  }

  // Cascade strict physical separation check: no pipe joins LT and HT
  if (topology.architecture === 'cascade') {
    for (const p of topology.pipes) {
      if (p.circuit === 'main') {
        errors.push(`Cascade pipe "${p.id}" must belong strictly to "lt" or "ht", never "main"`);
      }
    }
    const ltNodeCount = topology.stateNodes.filter((n) => n.circuit === 'lt').length;
    const htNodeCount = topology.stateNodes.filter((n) => n.circuit === 'ht').length;
    if (ltNodeCount !== 4 || htNodeCount !== 4) {
      errors.push(`Cascade must define 4 LT nodes and 4 HT nodes (got lt=${ltNodeCount}, ht=${htNodeCount})`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Single structural topology model for all 7 refrigeration cycle architectures.
 * Every state node ID matches `src/thermo/cycles.ts` directly (for cascade, LT states
 * keep `1L..4L` and HT states use `1H..4H` derived from `cascadeSummary.htPoints`).
 * Pipe endpoints bind to named equipment ports or junctions within tolerance (<= 1.0 SVG unit).
 */
export function buildCycleTopology(
  architecture: CycleArchitecture,
  equipmentPowers: EquipmentPowerEntry[] = []
): CycleTopology {
  switch (architecture) {
    case 'single':
    case 'transcritical': {
      const isTrans = architecture === 'transcritical';
      const condId = isTrans ? 'gas_cooler' : 'condenser';
      return {
        architecture,
        viewBoxWidth: 760,
        viewBoxHeight: 332,
        legendStreams: ['vapor-lp', 'vapor-hp', 'liquid-hp', 'two-phase'],
        equipment: [
          {
            id: condId,
            kind: isTrans ? 'gas_cooler' : 'condenser',
            circuit: 'main',
            x: 300,
            y: 42,
            w: 160,
            h: 50,
            ports: {
              in: { x: 460, y: 67 },
              out: { x: 300, y: 67 },
            },
            label: isTrans ? 'Gas Cooler' : 'Condensador',
            role: isTrans ? 'gas_cooler' : 'cond',
            overviewVisible: true,
          },
          {
            id: 'valve_exp',
            kind: 'valve',
            circuit: 'main',
            x: 130,
            y: 166,
            ports: {
              in: { x: 130, y: 153 },
              out: { x: 130, y: 179 },
            },
            label: isTrans ? 'Válv. BPV' : 'Válv. Exp.',
            overviewVisible: true,
          },
          {
            id: 'evaporator',
            kind: 'evaporator',
            circuit: 'main',
            x: 300,
            y: 238,
            w: 160,
            h: 50,
            ports: {
              in: { x: 300, y: 263 },
              out: { x: 460, y: 263 },
            },
            label: 'Evaporador',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'compressor',
            kind: 'compressor',
            circuit: 'main',
            x: 626,
            y: 166,
            r: 22,
            ports: {
              suction: { x: 626, y: 188 },
              discharge: { x: 626, y: 144 },
            },
            label: 'COMP',
            powerEntries: byId(equipmentPowers, 'comp_shaft'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_evap_comp',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1',
            stateTo: '1',
            fromPort: { equipmentId: 'evaporator', port: 'out' },
            toPort: { equipmentId: 'compressor', port: 'suction' },
            d: 'M460 263 L626 263 L626 188',
            arrows: [
              { x: 515, y: 263, dir: 'right' },
              { x: 626, y: 222, dir: 'up' },
            ],
            overviewVisible: true,
          },
          {
            id: 'p_comp_cond',
            circuit: 'main',
            streamKind: 'vapor-hp',
            stateFrom: '2',
            stateTo: '2',
            fromPort: { equipmentId: 'compressor', port: 'discharge' },
            toPort: { equipmentId: condId, port: 'in' },
            d: 'M626 144 L626 67 L460 67',
            arrows: [
              { x: 626, y: 106, dir: 'up' },
              { x: 515, y: 67, dir: 'left' },
            ],
            overviewVisible: true,
          },
          {
            id: 'p_cond_valve',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '3',
            stateTo: '3',
            fromPort: { equipmentId: condId, port: 'out' },
            toPort: { equipmentId: 'valve_exp', port: 'in' },
            d: 'M300 67 L130 67 L130 153',
            arrows: [
              { x: 205, y: 67, dir: 'left' },
              { x: 130, y: 112, dir: 'down' },
            ],
            overviewVisible: true,
          },
          {
            id: 'p_valve_evap',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '4',
            stateTo: '4',
            fromPort: { equipmentId: 'valve_exp', port: 'out' },
            toPort: { equipmentId: 'evaporator', port: 'in' },
            d: 'M130 179 L130 263 L300 263',
            arrows: [
              { x: 130, y: 220, dir: 'down' },
              { x: 215, y: 263, dir: 'right' },
            ],
            overviewVisible: true,
          },
        ],
        stateNodes: [
          { id: '1', circuit: 'main', x: 558, y: 263, placement: 'bottom', overviewVisible: true },
          { id: '2', circuit: 'main', x: 558, y: 67, placement: 'top', overviewVisible: true },
          { id: '3', circuit: 'main', x: 222, y: 67, placement: 'top', overviewVisible: true },
          { id: '4', circuit: 'main', x: 222, y: 263, placement: 'bottom', overviewVisible: true },
        ],
        flowSteps: [
          {
            id: 'step_comp',
            circuit: 'main',
            shortLabel: '1→2 Comp.',
            title: 'Compressão de Vapor (1 → 2)',
            equipmentId: 'compressor',
            pipeIds: ['p_evap_comp', 'p_comp_cond'],
            stateFrom: '1',
            stateTo: '2',
            description:
              'O compressor eleva a pressão e a temperatura do vapor superaquecido recebendo trabalho de eixo.',
          },
          {
            id: 'step_cond',
            circuit: 'main',
            shortLabel: isTrans ? '2→3 Gas Cool.' : '2→3 Cond.',
            title: isTrans
              ? 'Resfriamento Supercrítico no Gas Cooler (2 → 3)'
              : 'Condensação e Sub-resfriamento (2 → 3)',
            equipmentId: condId,
            pipeIds: ['p_comp_cond', 'p_cond_valve'],
            stateFrom: '2',
            stateTo: '3',
            description: isTrans
              ? 'Em pressão acima do ponto crítico do CO₂, o fluido rejeita calor sensível sem mudança de fase.'
              : 'O refrigerante rejeita calor ao ambiente em alta pressão, condensando até líquido sub-resfriado.',
          },
          {
            id: 'step_exp',
            circuit: 'main',
            shortLabel: '3→4 Exp.',
            title: 'Expansão Isoentálpica (3 → 4)',
            equipmentId: 'valve_exp',
            pipeIds: ['p_cond_valve', 'p_valve_evap'],
            stateFrom: '3',
            stateTo: '4',
            description:
              'A válvula reduz a pressão abruptamente a entalpia constante (h₃ ≈ h₄), gerando flash de vapor.',
          },
          {
            id: 'step_evap',
            circuit: 'main',
            shortLabel: '4→1 Evap.',
            title: 'Evaporação e Superaquecimento (4 → 1)',
            equipmentId: 'evaporator',
            pipeIds: ['p_valve_evap', 'p_evap_comp'],
            stateFrom: '4',
            stateTo: '1',
            description:
              'O fluido absorve a carga térmica útil em baixa pressão, evaporando e retornando superaquecido à sucção.',
          },
        ],
      };
    }

    case 'ihx':
      return {
        architecture,
        viewBoxWidth: 760,
        viewBoxHeight: 332,
        legendStreams: ['vapor-lp', 'vapor-hp', 'liquid-hp', 'two-phase'],
        equipment: [
          {
            id: 'condenser',
            kind: 'condenser',
            circuit: 'main',
            x: 310,
            y: 38,
            w: 150,
            h: 48,
            ports: {
              in: { x: 460, y: 62 },
              out: { x: 310, y: 62 },
            },
            label: 'Condensador',
            role: 'cond',
            overviewVisible: true,
          },
          {
            id: 'ihx',
            kind: 'ihx',
            circuit: 'main',
            x: 224,
            y: 122,
            w: 126,
            h: 64,
            ports: {
              liq_in: { x: 286, y: 122 },
              liq_out: { x: 224, y: 140 },
              vap_in: { x: 350, y: 172 },
              vap_out: { x: 350, y: 156 },
            },
            label: 'IHX Interno',
            subLabel: 'Líq. AP × Suc. BP',
            role: 'hx',
            overviewVisible: true,
          },
          {
            id: 'valve_exp',
            kind: 'valve',
            circuit: 'main',
            x: 108,
            y: 204,
            ports: {
              in: { x: 108, y: 191 },
              out: { x: 108, y: 217 },
            },
            label: 'Válv. Exp.',
            overviewVisible: true,
          },
          {
            id: 'evaporator',
            kind: 'evaporator',
            circuit: 'main',
            x: 310,
            y: 244,
            w: 150,
            h: 48,
            ports: {
              in: { x: 310, y: 268 },
              out: { x: 460, y: 268 },
            },
            label: 'Evaporador',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'compressor',
            kind: 'compressor',
            circuit: 'main',
            x: 628,
            y: 162,
            r: 22,
            ports: {
              suction: { x: 628, y: 184 },
              discharge: { x: 628, y: 140 },
            },
            label: 'COMP',
            powerEntries: byId(equipmentPowers, 'comp_shaft'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_evap_ihx',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1a',
            stateTo: '1',
            fromPort: { equipmentId: 'evaporator', port: 'out' },
            toPort: { equipmentId: 'ihx', port: 'vap_in' },
            d: 'M460 268 L516 268 L516 172 L350 172',
            arrows: [{ x: 430, y: 172, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_ihx_comp',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1',
            stateTo: '2',
            fromPort: { equipmentId: 'ihx', port: 'vap_out' },
            toPort: { equipmentId: 'compressor', port: 'suction' },
            d: 'M350 156 L576 156 L576 226 L628 226 L628 184',
            arrows: [{ x: 528, y: 156, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_comp_cond',
            circuit: 'main',
            streamKind: 'vapor-hp',
            stateFrom: '2',
            stateTo: '3',
            fromPort: { equipmentId: 'compressor', port: 'discharge' },
            toPort: { equipmentId: 'condenser', port: 'in' },
            d: 'M628 140 L628 62 L460 62',
            arrows: [{ x: 536, y: 62, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_cond_ihx',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '3',
            stateTo: '3b',
            fromPort: { equipmentId: 'condenser', port: 'out' },
            toPort: { equipmentId: 'ihx', port: 'liq_in' },
            d: 'M310 62 L286 62 L286 122',
            arrows: [{ x: 286, y: 108, dir: 'down' }],
            overviewVisible: true,
          },
          {
            id: 'p_ihx_valve',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '3b',
            stateTo: '4',
            fromPort: { equipmentId: 'ihx', port: 'liq_out' },
            toPort: { equipmentId: 'valve_exp', port: 'in' },
            d: 'M224 140 L108 140 L108 191',
            arrows: [{ x: 186, y: 140, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_valve_evap',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '4',
            stateTo: '1a',
            fromPort: { equipmentId: 'valve_exp', port: 'out' },
            toPort: { equipmentId: 'evaporator', port: 'in' },
            d: 'M108 217 L108 268 L310 268',
            arrows: [{ x: 215, y: 268, dir: 'right' }],
            overviewVisible: true,
          },
        ],
        stateNodes: [
          { id: '1a', circuit: 'main', x: 500, y: 268, placement: 'bottom', overviewVisible: false, detailOnly: true },
          { id: '1', circuit: 'main', x: 468, y: 156, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '2', circuit: 'main', x: 556, y: 62, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '3', circuit: 'main', x: 286, y: 84, placement: 'left', overviewVisible: true, overviewRequired: true },
          { id: '3b', circuit: 'main', x: 152, y: 140, placement: 'top', overviewVisible: false, detailOnly: true },
          { id: '4', circuit: 'main', x: 175, y: 268, placement: 'bottom', overviewVisible: true, overviewRequired: true },
        ],
        thermalLinks: [
          { x1: 238, y1: 138, x2: 238, y2: 170, label: 'Troca térmica (sem mistura)' },
        ],
        flowSteps: [
          {
            id: 'step_ihx_suc',
            circuit: 'main',
            shortLabel: '1a→1 IHX(v)',
            title: 'Aquecimento da Sucção no IHX (1a → 1)',
            equipmentId: 'ihx',
            pipeIds: ['p_evap_ihx', 'p_ihx_comp'],
            stateFrom: '1a',
            stateTo: '1',
            description:
              'O vapor da saída do evaporador absorve calor do líquido quente em canais isolados (sem mistura).',
          },
          {
            id: 'step_comp',
            circuit: 'main',
            shortLabel: '1→2 Comp.',
            title: 'Compressão de Vapor (1 → 2)',
            equipmentId: 'compressor',
            pipeIds: ['p_ihx_comp', 'p_comp_cond'],
            stateFrom: '1',
            stateTo: '2',
            description:
              'O compressor eleva a pressão do vapor com superaquecimento adicional na sucção.',
          },
          {
            id: 'step_cond',
            circuit: 'main',
            shortLabel: '2→3 Cond.',
            title: 'Condensação (2 → 3)',
            equipmentId: 'condenser',
            pipeIds: ['p_comp_cond', 'p_cond_ihx'],
            stateFrom: '2',
            stateTo: '3',
            description: 'Rejeição de calor ao ambiente externo em alta pressão.',
          },
          {
            id: 'step_ihx_liq',
            circuit: 'main',
            shortLabel: '3→3b IHX(l)',
            title: 'Sub-resfriamento no IHX (3 → 3b)',
            equipmentId: 'ihx',
            pipeIds: ['p_cond_ihx', 'p_ihx_valve'],
            stateFrom: '3',
            stateTo: '3b',
            description:
              'O líquido quente cede calor à linha de sucção, reduzindo a entalpia antes da válvula de expansão.',
          },
          {
            id: 'step_exp',
            circuit: 'main',
            shortLabel: '3b→4 Exp.',
            title: 'Expansão Isoentálpica (3b → 4)',
            equipmentId: 'valve_exp',
            pipeIds: ['p_ihx_valve', 'p_valve_evap'],
            stateFrom: '3b',
            stateTo: '4',
            description: 'Redução de pressão com menor título de vapor na entrada do evaporador.',
          },
          {
            id: 'step_evap',
            circuit: 'main',
            shortLabel: '4→1a Evap.',
            title: 'Evaporação (4 → 1a)',
            equipmentId: 'evaporator',
            pipeIds: ['p_valve_evap', 'p_evap_ihx'],
            stateFrom: '4',
            stateTo: '1a',
            description: 'Absorção de calor útil com maior efeito frigorífico específico.',
          },
        ],
      };

    case 'two_stage':
      return {
        architecture,
        viewBoxWidth: 760,
        viewBoxHeight: 336,
        legendStreams: ['vapor-lp', 'vapor-ip', 'vapor-hp', 'liquid-hp', 'two-phase'],
        equipment: [
          {
            id: 'condenser',
            kind: 'condenser',
            circuit: 'main',
            x: 295,
            y: 36,
            w: 150,
            h: 48,
            ports: {
              in: { x: 445, y: 60 },
              out: { x: 295, y: 60 },
            },
            label: 'Condensador',
            role: 'cond',
            overviewVisible: true,
          },
          {
            id: 'valve_hp',
            kind: 'valve',
            circuit: 'main',
            x: 112,
            y: 96,
            ports: {
              in: { x: 112, y: 83 },
              out: { x: 112, y: 109 },
            },
            label: 'Válv. AP→PI',
            overviewVisible: true,
          },
          {
            id: 'intercooler',
            kind: 'intercooler',
            circuit: 'main',
            x: 196,
            y: 126,
            w: 114,
            h: 84,
            ports: {
              two_phase_in: { x: 196, y: 148 },
              liq_out: { x: 196, y: 196 },
              vap_in: { x: 310, y: 184 },
              vap_out: { x: 310, y: 148 },
            },
            label: 'Flash Tank',
            subLabel: 'Dessup. / Sep.',
            overviewVisible: true,
          },
          {
            id: 'valve_lp',
            kind: 'valve',
            circuit: 'main',
            x: 112,
            y: 236,
            ports: {
              in: { x: 112, y: 223 },
              out: { x: 112, y: 249 },
            },
            label: 'Válv. PI→BP',
            overviewVisible: true,
          },
          {
            id: 'evaporator',
            kind: 'evaporator',
            circuit: 'main',
            x: 295,
            y: 244,
            w: 150,
            h: 48,
            ports: {
              in: { x: 295, y: 268 },
              out: { x: 445, y: 268 },
            },
            label: 'Evaporador',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'comp_lp',
            kind: 'compressor',
            circuit: 'main',
            x: 626,
            y: 240,
            r: 19,
            ports: {
              suction: { x: 626, y: 259 },
              discharge: { x: 626, y: 221 },
            },
            label: 'C-BP',
            powerEntries: byId(equipmentPowers, 'comp_lp'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
          {
            id: 'comp_hp',
            kind: 'compressor',
            circuit: 'main',
            x: 626,
            y: 108,
            r: 19,
            ports: {
              suction: { x: 607, y: 108 },
              discharge: { x: 626, y: 89 },
            },
            label: 'C-AP',
            powerEntries: byId(equipmentPowers, 'comp_hp'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_evap_clt',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1',
            stateTo: '2',
            fromPort: { equipmentId: 'evaporator', port: 'out' },
            toPort: { equipmentId: 'comp_lp', port: 'suction' },
            d: 'M445 268 L626 268 L626 259',
            arrows: [{ x: 525, y: 268, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_clt_ic',
            circuit: 'main',
            streamKind: 'vapor-ip',
            stateFrom: '2',
            stateTo: '3',
            fromPort: { equipmentId: 'comp_lp', port: 'discharge' },
            toPort: { equipmentId: 'intercooler', port: 'vap_in' },
            d: 'M626 221 L626 184 L310 184',
            arrows: [{ x: 472, y: 184, dir: 'left' }],
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
          {
            id: 'p_ic_cht',
            circuit: 'main',
            streamKind: 'vapor-ip',
            stateFrom: '3',
            stateTo: '4',
            fromPort: { equipmentId: 'intercooler', port: 'vap_out' },
            toPort: { equipmentId: 'comp_hp', port: 'suction' },
            d: 'M310 148 L576 148 L576 108 L607 108',
            arrows: [{ x: 446, y: 148, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_cht_cond',
            circuit: 'main',
            streamKind: 'vapor-hp',
            stateFrom: '4',
            stateTo: '5',
            fromPort: { equipmentId: 'comp_hp', port: 'discharge' },
            toPort: { equipmentId: 'condenser', port: 'in' },
            d: 'M626 89 L626 60 L445 60',
            arrows: [{ x: 530, y: 60, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_cond_vhp',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '5',
            stateTo: '6',
            fromPort: { equipmentId: 'condenser', port: 'out' },
            toPort: { equipmentId: 'valve_hp', port: 'in' },
            d: 'M295 60 L112 60 L112 83',
            arrows: [{ x: 205, y: 60, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_vhp_ic',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '6',
            stateTo: '7',
            fromPort: { equipmentId: 'valve_hp', port: 'out' },
            toPort: { equipmentId: 'intercooler', port: 'two_phase_in' },
            d: 'M112 109 L112 148 L196 148',
            arrows: [{ x: 152, y: 148, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_ic_vlp',
            circuit: 'main',
            streamKind: 'liquid-lp',
            stateFrom: '7',
            stateTo: '8',
            fromPort: { equipmentId: 'intercooler', port: 'liq_out' },
            toPort: { equipmentId: 'valve_lp', port: 'in' },
            d: 'M196 196 L112 196 L112 223',
            arrows: [{ x: 154, y: 196, dir: 'left' }],
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
          {
            id: 'p_vlp_evap',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '8',
            stateTo: '1',
            fromPort: { equipmentId: 'valve_lp', port: 'out' },
            toPort: { equipmentId: 'evaporator', port: 'in' },
            d: 'M112 249 L112 268 L295 268',
            arrows: [{ x: 205, y: 268, dir: 'right' }],
            overviewVisible: true,
          },
        ],
        stateNodes: [
          { id: '1', circuit: 'main', x: 540, y: 268, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '2', circuit: 'main', x: 530, y: 184, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '3', circuit: 'main', x: 378, y: 148, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '4', circuit: 'main', x: 548, y: 60, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '5', circuit: 'main', x: 222, y: 60, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '6', circuit: 'main', x: 152, y: 148, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '7', circuit: 'main', x: 152, y: 196, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '8', circuit: 'main', x: 222, y: 268, placement: 'bottom', overviewVisible: true, overviewRequired: true },
        ],
        flowSteps: [
          {
            id: 'step_cbt',
            circuit: 'main',
            shortLabel: '1→2 C-BP',
            title: 'Compressão de Baixa Pressão (1 → 2)',
            equipmentId: 'comp_lp',
            pipeIds: ['p_evap_clt', 'p_clt_ic'],
            stateFrom: '1',
            stateTo: '2',
            description: 'O estágio BP comprime o vapor do evaporador até a pressão intermediária.',
          },
          {
            id: 'step_ic',
            circuit: 'main',
            shortLabel: '2→3 Flash',
            title: 'Dessuperaquecimento no Flash Tank (2 → 3)',
            equipmentId: 'intercooler',
            pipeIds: ['p_clt_ic', 'p_ic_cht'],
            stateFrom: '2',
            stateTo: '3',
            description: 'O vapor da descarga BP é resfriado até saturação antes de entrar no estágio AP.',
          },
          {
            id: 'step_cat',
            circuit: 'main',
            shortLabel: '3→4 C-AP',
            title: 'Compressão de Alta Pressão (3 → 4)',
            equipmentId: 'comp_hp',
            pipeIds: ['p_ic_cht', 'p_cht_cond'],
            stateFrom: '3',
            stateTo: '4',
            description: 'O estágio AP recebe a vazão combinada (BP + flash) e comprime até a alta pressão.',
          },
          {
            id: 'step_cond',
            circuit: 'main',
            shortLabel: '4→5 Cond.',
            title: 'Condensação (4 → 5)',
            equipmentId: 'condenser',
            pipeIds: ['p_cht_cond', 'p_cond_vhp'],
            stateFrom: '4',
            stateTo: '5',
            description: 'Rejeição total de calor na pressão de condensação.',
          },
          {
            id: 'step_vhp',
            circuit: 'main',
            shortLabel: '5→6 Exp.1',
            title: '1ª Expansão AP → PI (5 → 6)',
            equipmentId: 'valve_hp',
            pipeIds: ['p_cond_vhp', 'p_vhp_ic'],
            stateFrom: '5',
            stateTo: '6',
            description: 'Expansão parcial até a pressão intermediária do vaso flash aberto.',
          },
          {
            id: 'step_vlp',
            circuit: 'main',
            shortLabel: '7→8 Exp.2',
            title: '2ª Expansão PI → BP (7 → 8)',
            equipmentId: 'valve_lp',
            pipeIds: ['p_ic_vlp', 'p_vlp_evap'],
            stateFrom: '7',
            stateTo: '8',
            description: 'O líquido saturado intermediário expande até a pressão de evaporação.',
          },
          {
            id: 'step_evap',
            circuit: 'main',
            shortLabel: '8→1 Evap.',
            title: 'Evaporação (8 → 1)',
            equipmentId: 'evaporator',
            pipeIds: ['p_vlp_evap', 'p_evap_clt'],
            stateFrom: '8',
            stateTo: '1',
            description: 'Absorção de calor útil em baixa pressão.',
          },
        ],
      };

    case 'two_stage_subcooler':
      return {
        architecture,
        viewBoxWidth: 760,
        viewBoxHeight: 336,
        legendStreams: ['vapor-lp', 'vapor-ip', 'vapor-hp', 'liquid-hp', 'two-phase'],
        equipment: [
          {
            id: 'condenser',
            kind: 'condenser',
            circuit: 'main',
            x: 315,
            y: 36,
            w: 145,
            h: 48,
            ports: {
              in: { x: 460, y: 60 },
              out: { x: 315, y: 60 },
            },
            label: 'Condensador',
            role: 'cond',
            overviewVisible: true,
          },
          {
            id: 'economizer',
            kind: 'economizer',
            circuit: 'main',
            x: 204,
            y: 122,
            w: 118,
            h: 64,
            ports: {
              main_in: { x: 276, y: 122 },
              main_out: { x: 204, y: 168 },
              bleed_in: { x: 204, y: 142 },
              inj_out: { x: 322, y: 134 },
            },
            label: 'Economizer',
            subLabel: 'Sub-resfriador',
            role: 'hx',
            overviewVisible: true,
          },
          {
            id: 'valve_bleed',
            kind: 'valve',
            circuit: 'main',
            x: 156,
            y: 94,
            ports: {
              in: { x: 156, y: 81 },
              out: { x: 156, y: 107 },
            },
            label: 'Bleed',
            overviewVisible: true,
            overviewRequired: true,
          },
          {
            id: 'valve_exp',
            kind: 'valve',
            circuit: 'main',
            x: 106,
            y: 208,
            ports: {
              in: { x: 106, y: 195 },
              out: { x: 106, y: 221 },
            },
            label: 'Válv. BP',
            overviewVisible: true,
          },
          {
            id: 'evaporator',
            kind: 'evaporator',
            circuit: 'main',
            x: 300,
            y: 244,
            w: 150,
            h: 48,
            ports: {
              in: { x: 300, y: 268 },
              out: { x: 450, y: 268 },
            },
            label: 'Evaporador',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'comp_lp',
            kind: 'compressor',
            circuit: 'main',
            x: 626,
            y: 240,
            r: 19,
            ports: {
              suction: { x: 626, y: 259 },
              discharge: { x: 626, y: 221 },
            },
            label: 'C-BP',
            powerEntries: byId(equipmentPowers, 'comp_lp'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
          {
            id: 'comp_hp',
            kind: 'compressor',
            circuit: 'main',
            x: 626,
            y: 108,
            r: 19,
            ports: {
              suction: { x: 607, y: 108 },
              discharge: { x: 626, y: 89 },
            },
            label: 'C-AP',
            powerEntries: byId(equipmentPowers, 'comp_hp'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_evap_clt',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1',
            stateTo: '2',
            fromPort: { equipmentId: 'evaporator', port: 'out' },
            toPort: { equipmentId: 'comp_lp', port: 'suction' },
            d: 'M450 268 L626 268 L626 259',
            arrows: [{ x: 525, y: 268, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_clt_mix',
            circuit: 'main',
            streamKind: 'vapor-ip',
            stateFrom: '2',
            stateTo: '3',
            fromPort: { equipmentId: 'comp_lp', port: 'discharge' },
            toJunction: { x: 538, y: 134 },
            d: 'M626 221 L626 178 L538 178 L538 134',
            arrows: [{ x: 582, y: 178, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_mix_cht',
            circuit: 'main',
            streamKind: 'vapor-ip',
            stateFrom: '3',
            stateTo: '4',
            fromJunction: { x: 538, y: 134 },
            toPort: { equipmentId: 'comp_hp', port: 'suction' },
            d: 'M538 134 L584 134 L584 108 L607 108',
            arrows: [{ x: 562, y: 134, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_cht_cond',
            circuit: 'main',
            streamKind: 'vapor-hp',
            stateFrom: '4',
            stateTo: '5',
            fromPort: { equipmentId: 'comp_hp', port: 'discharge' },
            toPort: { equipmentId: 'condenser', port: 'in' },
            d: 'M626 89 L626 60 L460 60',
            arrows: [{ x: 538, y: 60, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_cond_eco_main',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '5',
            stateTo: '7',
            fromPort: { equipmentId: 'condenser', port: 'out' },
            toPort: { equipmentId: 'economizer', port: 'main_in' },
            d: 'M315 60 L276 60 L276 122',
            arrows: [{ x: 276, y: 92, dir: 'down' }],
            overviewVisible: true,
          },
          {
            id: 'p_eco_valve',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '7',
            stateTo: '8',
            fromPort: { equipmentId: 'economizer', port: 'main_out' },
            toPort: { equipmentId: 'valve_exp', port: 'in' },
            d: 'M204 168 L106 168 L106 195',
            arrows: [{ x: 158, y: 168, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_eco_tap',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '5',
            stateTo: '6',
            fromJunction: { x: 276, y: 60 },
            toPort: { equipmentId: 'valve_bleed', port: 'in' },
            d: 'M276 60 L156 60 L156 81',
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
          {
            id: 'p_eco_bleed_in',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '6',
            stateTo: '6',
            fromPort: { equipmentId: 'valve_bleed', port: 'out' },
            toPort: { equipmentId: 'economizer', port: 'bleed_in' },
            d: 'M156 107 L156 142 L204 142',
            arrows: [{ x: 182, y: 142, dir: 'right' }],
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
          {
            id: 'p_eco_inj',
            circuit: 'main',
            streamKind: 'vapor-ip',
            stateFrom: '6v',
            stateTo: '3',
            fromPort: { equipmentId: 'economizer', port: 'inj_out' },
            toJunction: { x: 538, y: 134 },
            d: 'M322 134 L538 134',
            arrows: [{ x: 432, y: 134, dir: 'right' }],
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
          {
            id: 'p_valve_evap',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '8',
            stateTo: '1',
            fromPort: { equipmentId: 'valve_exp', port: 'out' },
            toPort: { equipmentId: 'evaporator', port: 'in' },
            d: 'M106 221 L106 268 L300 268',
            arrows: [{ x: 205, y: 268, dir: 'right' }],
            overviewVisible: true,
          },
        ],
        stateNodes: [
          { id: '1', circuit: 'main', x: 540, y: 268, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '2', circuit: 'main', x: 578, y: 178, placement: 'bottom', overviewVisible: false, detailOnly: true },
          { id: '3', circuit: 'main', x: 538, y: 134, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '4', circuit: 'main', x: 548, y: 60, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '5', circuit: 'main', x: 288, y: 60, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '6', circuit: 'main', x: 156, y: 126, placement: 'left', overviewVisible: true, overviewRequired: true },
          { id: '6v', circuit: 'main', x: 382, y: 134, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '7', circuit: 'main', x: 146, y: 168, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '8', circuit: 'main', x: 210, y: 268, placement: 'bottom', overviewVisible: true, overviewRequired: true },
        ],
        thermalLinks: [
          { x1: 218, y1: 136, x2: 218, y2: 172, label: 'Troca térmica (sem mistura)' },
        ],
        flowSteps: [
          {
            id: 'step_cbt',
            circuit: 'main',
            shortLabel: '1→2 C-BP',
            title: 'Compressão BP (1 → 2)',
            equipmentId: 'comp_lp',
            pipeIds: ['p_evap_clt', 'p_clt_mix'],
            stateFrom: '1',
            stateTo: '2',
            description: 'Estágio de baixa pressão eleva o vapor da sucção até a pressão intermediária.',
          },
          {
            id: 'step_mix',
            circuit: 'main',
            shortLabel: '2→3 Mistura',
            title: 'Mistura com Vapor do Economizer (2 → 3)',
            equipmentId: 'economizer',
            pipeIds: ['p_clt_mix', 'p_eco_inj', 'p_mix_cht'],
            stateFrom: '2',
            stateTo: '3',
            description: 'O vapor da descarga BP mistura-se com o vapor intermediário vindo do bleed do economizer.',
          },
          {
            id: 'step_cat',
            circuit: 'main',
            shortLabel: '3→4 C-AP',
            title: 'Compressão AP (3 → 4)',
            equipmentId: 'comp_hp',
            pipeIds: ['p_mix_cht', 'p_cht_cond'],
            stateFrom: '3',
            stateTo: '4',
            description: 'Estágio de alta pressão comprime a vazão total até a pressão de condensação.',
          },
          {
            id: 'step_cond',
            circuit: 'main',
            shortLabel: '4→5 Cond.',
            title: 'Condensação (4 → 5)',
            equipmentId: 'condenser',
            pipeIds: ['p_cht_cond', 'p_cond_eco_main'],
            stateFrom: '4',
            stateTo: '5',
            description: 'Rejeição de calor ao ambiente externo em alta pressão.',
          },
          {
            id: 'step_eco',
            circuit: 'main',
            shortLabel: '5→7 Subresf.',
            title: 'Sub-resfriamento Fechado no Economizer (5 → 7)',
            equipmentId: 'economizer',
            pipeIds: ['p_cond_eco_main', 'p_eco_tap', 'p_eco_bleed_in', 'p_eco_inj', 'p_eco_valve'],
            stateFrom: '5',
            stateTo: '7',
            description: 'Fração bleed expande até PI (6) para sub-resfriar o líquido principal até o estado 7.',
          },
          {
            id: 'step_exp',
            circuit: 'main',
            shortLabel: '7→8 Exp.',
            title: 'Expansão Principal (7 → 8)',
            equipmentId: 'valve_exp',
            pipeIds: ['p_eco_valve', 'p_valve_evap'],
            stateFrom: '7',
            stateTo: '8',
            description: 'Líquido fortemente sub-resfriado expande até a pressão de evaporação.',
          },
          {
            id: 'step_evap',
            circuit: 'main',
            shortLabel: '8→1 Evap.',
            title: 'Evaporação (8 → 1)',
            equipmentId: 'evaporator',
            pipeIds: ['p_valve_evap', 'p_evap_clt'],
            stateFrom: '8',
            stateTo: '1',
            description: 'Absorção de calor útil em baixa pressão.',
          },
        ],
      };

    case 'cascade':
      return {
        architecture,
        viewBoxWidth: 780,
        viewBoxHeight: 378,
        legendStreams: ['vapor-lp', 'vapor-ip', 'vapor-hp', 'liquid-hp', 'two-phase'],
        circuitLabels: [
          { x: 162, y: 24, text: 'CIRCUITO AT (Independente)', color: 'var(--adw-orange)' },
          { x: 162, y: 364, text: 'CIRCUITO BT (Independente)', color: 'var(--adw-accent-text)' },
        ],
        thermalLinks: [
          { x1: 276, y1: 168, x2: 276, y2: 202, label: 'Troca térmica (sem mistura de fluidos)' },
          { x1: 454, y1: 168, x2: 454, y2: 202, label: 'Troca térmica (sem mistura de fluidos)' },
        ],
        equipment: [
          {
            id: 'cond_ht',
            kind: 'condenser',
            circuit: 'ht',
            x: 290,
            y: 36,
            w: 150,
            h: 44,
            ports: {
              in: { x: 440, y: 58 },
              out: { x: 290, y: 58 },
            },
            label: 'Cond. AT',
            role: 'cond',
            overviewVisible: true,
          },
          {
            id: 'valve_ht',
            kind: 'valve',
            circuit: 'ht',
            x: 112,
            y: 100,
            ports: {
              in: { x: 112, y: 87 },
              out: { x: 112, y: 113 },
            },
            label: 'Válv. AT',
            overviewVisible: true,
          },
          {
            id: 'comp_ht',
            kind: 'compressor',
            circuit: 'ht',
            x: 636,
            y: 100,
            r: 19,
            ports: {
              suction: { x: 636, y: 119 },
              discharge: { x: 636, y: 81 },
            },
            label: 'C-AT',
            powerEntries: byId(equipmentPowers, 'comp_ht'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
          {
            id: 'cascade_hx',
            kind: 'cascade_hx',
            circuit: 'main',
            x: 255,
            y: 144,
            w: 220,
            h: 82,
            ports: {
              ht_in: { x: 255, y: 162 },
              ht_out: { x: 475, y: 162 },
              lt_in: { x: 475, y: 208 },
              lt_out: { x: 255, y: 208 },
            },
            label: 'Trocador de Cascata',
            subLabel: 'Evap. AT  ∥  Cond. BT',
            role: 'hx',
            overviewVisible: true,
          },
          {
            id: 'valve_lt',
            kind: 'valve',
            circuit: 'lt',
            x: 112,
            y: 268,
            ports: {
              in: { x: 112, y: 255 },
              out: { x: 112, y: 281 },
            },
            label: 'Válv. BT',
            overviewVisible: true,
          },
          {
            id: 'evap_lt',
            kind: 'evaporator',
            circuit: 'lt',
            x: 290,
            y: 292,
            w: 150,
            h: 44,
            ports: {
              in: { x: 290, y: 314 },
              out: { x: 440, y: 314 },
            },
            label: 'Evap. BT',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'comp_lt',
            kind: 'compressor',
            circuit: 'lt',
            x: 636,
            y: 268,
            r: 19,
            ports: {
              suction: { x: 636, y: 287 },
              discharge: { x: 636, y: 249 },
            },
            label: 'C-BT',
            powerEntries: byId(equipmentPowers, 'comp_lt'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_ht_evap_comp',
            circuit: 'ht',
            streamKind: 'vapor-ip',
            stateFrom: '1H',
            stateTo: '2H',
            fromPort: { equipmentId: 'cascade_hx', port: 'ht_out' },
            toPort: { equipmentId: 'comp_ht', port: 'suction' },
            d: 'M475 162 L636 162 L636 119',
            arrows: [{ x: 556, y: 162, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_ht_comp_cond',
            circuit: 'ht',
            streamKind: 'vapor-hp',
            stateFrom: '2H',
            stateTo: '3H',
            fromPort: { equipmentId: 'comp_ht', port: 'discharge' },
            toPort: { equipmentId: 'cond_ht', port: 'in' },
            d: 'M636 81 L636 58 L440 58',
            arrows: [{ x: 536, y: 58, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_ht_cond_valve',
            circuit: 'ht',
            streamKind: 'liquid-hp',
            stateFrom: '3H',
            stateTo: '4H',
            fromPort: { equipmentId: 'cond_ht', port: 'out' },
            toPort: { equipmentId: 'valve_ht', port: 'in' },
            d: 'M290 58 L112 58 L112 87',
            arrows: [{ x: 204, y: 58, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_ht_valve_hx',
            circuit: 'ht',
            streamKind: 'two-phase',
            stateFrom: '4H',
            stateTo: '1H',
            fromPort: { equipmentId: 'valve_ht', port: 'out' },
            toPort: { equipmentId: 'cascade_hx', port: 'ht_in' },
            d: 'M112 113 L112 162 L255 162',
            arrows: [{ x: 184, y: 162, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_lt_evap_comp',
            circuit: 'lt',
            streamKind: 'vapor-lp',
            stateFrom: '1L',
            stateTo: '2L',
            fromPort: { equipmentId: 'evap_lt', port: 'out' },
            toPort: { equipmentId: 'comp_lt', port: 'suction' },
            d: 'M440 314 L636 314 L636 287',
            arrows: [{ x: 536, y: 314, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_lt_comp_hx',
            circuit: 'lt',
            streamKind: 'vapor-ip',
            stateFrom: '2L',
            stateTo: '3L',
            fromPort: { equipmentId: 'comp_lt', port: 'discharge' },
            toPort: { equipmentId: 'cascade_hx', port: 'lt_in' },
            d: 'M636 249 L636 208 L475 208',
            arrows: [{ x: 556, y: 208, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_lt_hx_valve',
            circuit: 'lt',
            streamKind: 'liquid-hp',
            stateFrom: '3L',
            stateTo: '4L',
            fromPort: { equipmentId: 'cascade_hx', port: 'lt_out' },
            toPort: { equipmentId: 'valve_lt', port: 'in' },
            d: 'M255 208 L112 208 L112 255',
            arrows: [{ x: 184, y: 208, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_lt_valve_evap',
            circuit: 'lt',
            streamKind: 'two-phase',
            stateFrom: '4L',
            stateTo: '1L',
            fromPort: { equipmentId: 'valve_lt', port: 'out' },
            toPort: { equipmentId: 'evap_lt', port: 'in' },
            d: 'M112 281 L112 314 L290 314',
            arrows: [{ x: 204, y: 314, dir: 'right' }],
            overviewVisible: true,
          },
        ],
        stateNodes: [
          { id: '1H', circuit: 'ht', x: 522, y: 162, placement: 'top', overviewVisible: true },
          { id: '2H', circuit: 'ht', x: 522, y: 58, placement: 'top', overviewVisible: true },
          { id: '3H', circuit: 'ht', x: 214, y: 58, placement: 'top', overviewVisible: true },
          { id: '4H', circuit: 'ht', x: 214, y: 162, placement: 'top', overviewVisible: true },
          { id: '1L', circuit: 'lt', x: 522, y: 314, placement: 'bottom', overviewVisible: true },
          { id: '2L', circuit: 'lt', x: 522, y: 208, placement: 'bottom', overviewVisible: true },
          { id: '3L', circuit: 'lt', x: 214, y: 208, placement: 'bottom', overviewVisible: true },
          { id: '4L', circuit: 'lt', x: 214, y: 314, placement: 'bottom', overviewVisible: true },
        ],
        flowSteps: [
          {
            id: 'step_lt_evap',
            circuit: 'lt',
            shortLabel: 'BT 4L→1L',
            title: 'BT · Evaporação de Baixa Temperatura (4L → 1L)',
            equipmentId: 'evap_lt',
            pipeIds: ['p_lt_valve_evap', 'p_lt_evap_comp'],
            stateFrom: '4L',
            stateTo: '1L',
            description: 'O refrigerante do circuito BT absorve a carga frigorífica em baixa temperatura.',
          },
          {
            id: 'step_lt_comp',
            circuit: 'lt',
            shortLabel: 'BT 1L→2L',
            title: 'BT · Compressão do Circuito BT (1L → 2L)',
            equipmentId: 'comp_lt',
            pipeIds: ['p_lt_evap_comp', 'p_lt_comp_hx'],
            stateFrom: '1L',
            stateTo: '2L',
            description: 'O compressor C-BT eleva o fluido BT até a pressão de condensação no trocador de cascata.',
          },
          {
            id: 'step_lt_cond',
            circuit: 'lt',
            shortLabel: 'BT 2L→3L',
            title: 'BT · Condensação no Trocador de Cascata (2L → 3L)',
            equipmentId: 'cascade_hx',
            pipeIds: ['p_lt_comp_hx', 'p_lt_hx_valve'],
            stateFrom: '2L',
            stateTo: '3L',
            description: 'Calor cedido termicamente ao circuito AT — sem mistura física entre os fluidos.',
          },
          {
            id: 'step_lt_exp',
            circuit: 'lt',
            shortLabel: 'BT 3L→4L',
            title: 'BT · Expansão do Circuito BT (3L → 4L)',
            equipmentId: 'valve_lt',
            pipeIds: ['p_lt_hx_valve', 'p_lt_valve_evap'],
            stateFrom: '3L',
            stateTo: '4L',
            description: 'Expansão isoentálpica fechando o circuito independente BT.',
          },
          {
            id: 'step_ht_evap',
            circuit: 'ht',
            shortLabel: 'AT 4H→1H',
            title: 'AT · Evaporação no Trocador de Cascata (4H → 1H)',
            equipmentId: 'cascade_hx',
            pipeIds: ['p_ht_valve_hx', 'p_ht_evap_comp'],
            stateFrom: '4H',
            stateTo: '1H',
            description: 'O fluido AT absorve o calor rejeitado pelo circuito BT através da parede do trocador.',
          },
          {
            id: 'step_ht_comp',
            circuit: 'ht',
            shortLabel: 'AT 1H→2H',
            title: 'AT · Compressão do Circuito AT (1H → 2H)',
            equipmentId: 'comp_ht',
            pipeIds: ['p_ht_evap_comp', 'p_ht_comp_cond'],
            stateFrom: '1H',
            stateTo: '2H',
            description: 'O compressor C-AT comprime o fluido AT até a pressão de rejeição externa.',
          },
          {
            id: 'step_ht_cond',
            circuit: 'ht',
            shortLabel: 'AT 2H→3H',
            title: 'AT · Condensação Externa (2H → 3H)',
            equipmentId: 'cond_ht',
            pipeIds: ['p_ht_comp_cond', 'p_ht_cond_valve'],
            stateFrom: '2H',
            stateTo: '3H',
            description: 'Rejeição do calor somado (BT + potência de C-BT + C-AT) ao ambiente.',
          },
          {
            id: 'step_ht_exp',
            circuit: 'ht',
            shortLabel: 'AT 3H→4H',
            title: 'AT · Expansão do Circuito AT (3H → 4H)',
            equipmentId: 'valve_ht',
            pipeIds: ['p_ht_cond_valve', 'p_ht_valve_hx'],
            stateFrom: '3H',
            stateTo: '4H',
            description: 'Expansão isoentálpica fechando o circuito independente AT.',
          },
        ],
      };

    case 'flooded':
      return {
        architecture,
        viewBoxWidth: 760,
        viewBoxHeight: 344,
        legendStreams: ['vapor-lp', 'liquid-lp', 'vapor-hp', 'liquid-hp', 'two-phase'],
        equipment: [
          {
            id: 'condenser',
            kind: 'condenser',
            circuit: 'main',
            x: 305,
            y: 38,
            w: 150,
            h: 48,
            ports: {
              in: { x: 455, y: 62 },
              out: { x: 305, y: 62 },
            },
            label: 'Condensador',
            role: 'cond',
            overviewVisible: true,
          },
          {
            id: 'valve_exp',
            kind: 'valve',
            circuit: 'main',
            x: 122,
            y: 100,
            ports: {
              in: { x: 122, y: 87 },
              out: { x: 122, y: 113 },
            },
            label: 'Válv. Exp.',
            overviewVisible: true,
          },
          {
            id: 'separator',
            kind: 'separator',
            circuit: 'main',
            x: 185,
            y: 112,
            w: 62,
            h: 88,
            ports: {
              two_phase_in: { x: 185, y: 146 },
              return_in: { x: 247, y: 146 },
              vap_out: { x: 216, y: 112 },
              liq_out: { x: 216, y: 200 },
            },
            label: 'Separador',
            overviewVisible: true,
          },
          {
            id: 'pump',
            kind: 'pump',
            circuit: 'main',
            x: 256,
            y: 254,
            r: 16,
            ports: {
              suction: { x: 240, y: 254 },
              discharge: { x: 272, y: 254 },
            },
            label: 'Bomba',
            powerEntries: [
              ...byId(equipmentPowers, 'pump_shaft'),
              ...byId(equipmentPowers, 'pump_hyd'),
            ],
            overviewVisible: true,
            powerPlacement: 'below',
          },
          {
            id: 'evaporator',
            kind: 'evaporator',
            circuit: 'main',
            x: 368,
            y: 230,
            w: 132,
            h: 48,
            ports: {
              in: { x: 368, y: 254 },
              out: { x: 500, y: 254 },
            },
            label: 'Evap. Inund.',
            role: 'evap',
            overviewVisible: true,
          },
          {
            id: 'compressor',
            kind: 'compressor',
            circuit: 'main',
            x: 628,
            y: 158,
            r: 22,
            ports: {
              suction: { x: 628, y: 180 },
              discharge: { x: 628, y: 136 },
            },
            label: 'COMP',
            powerEntries: byId(equipmentPowers, 'comp_shaft'),
            overviewVisible: true,
            powerPlacement: 'right',
          },
        ],
        pipes: [
          {
            id: 'p_cond_valve',
            circuit: 'main',
            streamKind: 'liquid-hp',
            stateFrom: '3',
            stateTo: '4',
            fromPort: { equipmentId: 'condenser', port: 'out' },
            toPort: { equipmentId: 'valve_exp', port: 'in' },
            d: 'M305 62 L122 62 L122 87',
            arrows: [{ x: 245, y: 62, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_valve_sep',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '4',
            stateTo: '4',
            fromPort: { equipmentId: 'valve_exp', port: 'out' },
            toPort: { equipmentId: 'separator', port: 'two_phase_in' },
            d: 'M122 113 L122 146 L185 146',
            arrows: [{ x: 154, y: 146, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_sep_comp',
            circuit: 'main',
            streamKind: 'vapor-lp',
            stateFrom: '1',
            stateTo: '2',
            fromPort: { equipmentId: 'separator', port: 'vap_out' },
            toPort: { equipmentId: 'compressor', port: 'suction' },
            d: 'M216 112 L216 98 L578 98 L578 214 L628 214 L628 180',
            arrows: [
              { x: 420, y: 98, dir: 'right' },
              { x: 628, y: 198, dir: 'up' },
            ],
            overviewVisible: true,
          },
          {
            id: 'p_comp_cond',
            circuit: 'main',
            streamKind: 'vapor-hp',
            stateFrom: '2',
            stateTo: '3',
            fromPort: { equipmentId: 'compressor', port: 'discharge' },
            toPort: { equipmentId: 'condenser', port: 'in' },
            d: 'M628 136 L628 62 L455 62',
            arrows: [{ x: 525, y: 62, dir: 'left' }],
            overviewVisible: true,
          },
          {
            id: 'p_sep_pump',
            circuit: 'main',
            streamKind: 'liquid-lp',
            stateFrom: '5',
            stateTo: '5',
            fromPort: { equipmentId: 'separator', port: 'liq_out' },
            toPort: { equipmentId: 'pump', port: 'suction' },
            d: 'M216 200 L216 254 L240 254',
            arrows: [{ x: 216, y: 238, dir: 'down' }],
            overviewVisible: true,
          },
          {
            id: 'p_pump_evap',
            circuit: 'main',
            streamKind: 'liquid-lp',
            stateFrom: '6',
            stateTo: '6',
            fromPort: { equipmentId: 'pump', port: 'discharge' },
            toPort: { equipmentId: 'evaporator', port: 'in' },
            d: 'M272 254 L368 254',
            arrows: [{ x: 294, y: 254, dir: 'right' }],
            overviewVisible: true,
          },
          {
            id: 'p_evap_sep',
            circuit: 'main',
            streamKind: 'two-phase',
            stateFrom: '7',
            stateTo: '7',
            fromPort: { equipmentId: 'evaporator', port: 'out' },
            toPort: { equipmentId: 'separator', port: 'return_in' },
            d: 'M500 254 L526 254 L526 146 L247 146',
            arrows: [{ x: 356, y: 146, dir: 'left' }],
            overviewVisible: true,
            overviewRequired: true,
            isAuxiliary: false,
          },
        ],
        stateNodes: [
          // Positioned strictly on p_sep_comp suction vapor line (y=98, dist=0.0)
          { id: '1', circuit: 'main', x: 526, y: 98, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '2', circuit: 'main', x: 548, y: 62, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '3', circuit: 'main', x: 210, y: 62, placement: 'top', overviewVisible: true, overviewRequired: true },
          { id: '4', circuit: 'main', x: 152, y: 146, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '5', circuit: 'main', x: 216, y: 224, placement: 'left', overviewVisible: true, overviewRequired: true },
          { id: '6', circuit: 'main', x: 328, y: 254, placement: 'bottom', overviewVisible: true, overviewRequired: true },
          { id: '7', circuit: 'main', x: 405, y: 146, placement: 'bottom', overviewVisible: true, overviewRequired: true },
        ],
        flowSteps: [
          {
            id: 'step_comp',
            circuit: 'main',
            shortLabel: '1→2 Comp.',
            title: 'Compressão do Vapor Seco (1 → 2)',
            equipmentId: 'compressor',
            pipeIds: ['p_sep_comp', 'p_comp_cond'],
            stateFrom: '1',
            stateTo: '2',
            description: 'O compressor aspira exclusivamente vapor seco do topo do separador de líquido.',
          },
          {
            id: 'step_cond',
            circuit: 'main',
            shortLabel: '2→3 Cond.',
            title: 'Condensação (2 → 3)',
            equipmentId: 'condenser',
            pipeIds: ['p_comp_cond', 'p_cond_valve'],
            stateFrom: '2',
            stateTo: '3',
            description: 'Rejeição de calor ao ambiente externo em alta pressão.',
          },
          {
            id: 'step_exp',
            circuit: 'main',
            shortLabel: '3→4 Exp.',
            title: 'Expansão para o Separador (3 → 4)',
            equipmentId: 'valve_exp',
            pipeIds: ['p_cond_valve', 'p_valve_sep'],
            stateFrom: '3',
            stateTo: '4',
            description: 'Mistura bifásica é descarregada no separador vertical em baixa pressão.',
          },
          {
            id: 'step_pump',
            circuit: 'main',
            shortLabel: '5→6 Bomba',
            title: 'Bombeamento de Líquido BP (5 → 6)',
            equipmentId: 'pump',
            pipeIds: ['p_sep_pump', 'p_pump_evap'],
            stateFrom: '5',
            stateTo: '6',
            description: 'A bomba recircula líquido frio do fundo do separador com excesso de vazão (n×).',
          },
          {
            id: 'step_evap',
            circuit: 'main',
            shortLabel: '6→7 Evap.',
            title: 'Evaporação Inundada & Retorno Bifásico (6 → 7)',
            equipmentId: 'evaporator',
            pipeIds: ['p_pump_evap', 'p_evap_sep'],
            stateFrom: '6',
            stateTo: '7',
            description: 'O evaporador opera inundado com retorno bifásico ao separador para nova separação líquido-vapor.',
          },
        ],
      };
  }
}
