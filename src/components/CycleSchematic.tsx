import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { CycleArchitecture, CycleStatePoint, EquipmentPowerEntry } from '../thermo/cycles';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertEnthalpyFromKJkg,
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  getPressureUnitLabel,
} from '../thermo/units';
import {
  EquipmentNode,
  FlowStepDef,
  StreamKind,
  buildCycleTopology,
  parseSvgPolyline,
  pointToPolylineDistance,
} from './schematic/topology';
import {
  buildEquipmentObstacles,
  getCompressorRadius,
} from './schematic/equipmentObstacles';
import {
  ArrowPlacementResult,
  DiagramObstacle,
  PlacedArrow,
  arrowToObstacle,
  computePolylineSegments,
  estimateLabelWidth,
  placeFlowArrowsWithDiagnostics,
} from './diagram/flowArrows';

interface CycleSchematicProps {
  architecture: CycleArchitecture;
  points: CycleStatePoint[];
  htPoints?: CycleStatePoint[];
  equipmentPowers?: EquipmentPowerEntry[];
  selectedPointId: string | null;
  hoveredPointId: string | null;
  onSelectPoint: (id: string | null) => void;
  onHoverPoint: (id: string | null) => void;
  activeStepPointIds?: string[];
  onSelectStep?: (stateIds: string[], circuit?: 'main' | 'lt' | 'ht') => void;
  coolingCapacityKW?: number;
  condenserHeatKW?: number;
  shaftPowerKW?: number;
  cycleValid?: boolean;
}

const STREAM_STYLE: Record<
  StreamKind,
  { color: string; width: number; label: string; dashArray?: string }
> = {
  'vapor-lp': { color: 'var(--adw-accent)', width: 2.6, label: 'Vapor BP (Sucção)' },
  'vapor-ip': {
    color: 'var(--adw-purple)',
    width: 2.4,
    label: 'Pressão Interm.',
    dashArray: '8 3',
  },
  'vapor-hp': { color: 'var(--adw-orange)', width: 2.6, label: 'Gás Quente AP' },
  'liquid-hp': { color: 'var(--adw-success)', width: 2.6, label: 'Líquido AP' },
  'liquid-lp': {
    color: '#0e7490',
    width: 2.9,
    label: 'Líquido BP (Bomba)',
    dashArray: '12 2.5 2 2.5',
  },
  'two-phase': {
    color: 'var(--adw-accent-text)',
    width: 2.3,
    label: 'Bifásico (Pós-Expansão)',
    dashArray: '5 4',
  },
};

const SCHEMATIC_ARROW_POLYGON = [
  { x: -6.4, y: -4.8 },
  { x: 6.8, y: 0 },
  { x: -6.4, y: 4.8 },
  { x: -3.8, y: 0 },
] as const;

const SCHEMATIC_ARROW_STROKE = 2.4;

const FlowArrow: React.FC<{
  pipeId: string;
  x: number;
  y: number;
  angleDeg: number;
  scale: number;
  kind: StreamKind;
  compact?: boolean;
  placement?: 'on-path' | 'compact-on-path' | 'callout';
  highlighted?: boolean;
  dimmed?: boolean;
}> = ({ pipeId, x, y, angleDeg, scale, kind, compact, placement = 'on-path', highlighted, dimmed }) => {
  const renderScale = highlighted ? scale * 1.12 : scale;
  return (
    <g
      data-flow-arrow={pipeId}
      data-pipe-id={pipeId}
      data-process-id={pipeId}
      data-arrow-kind="pipe"
      data-arrow-placement={placement}
      data-arrow-angle={angleDeg.toFixed(1)}
      data-arrow-scale={scale.toFixed(2)}
      data-arrow-compact={compact ? 'true' : 'false'}
      data-arrow-status="placed"
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angleDeg.toFixed(1)}) scale(${renderScale.toFixed(2)})`}
      pointerEvents="none"
    >
      <polygon
        points="-6.4,-4.8 6.8,0 -6.4,4.8 -3.8,0"
        fill={STREAM_STYLE[kind].color}
        fillOpacity={dimmed ? 0.35 : 1}
        stroke="var(--adw-card-bg)"
        strokeWidth={SCHEMATIC_ARROW_STROKE}
        strokeLinejoin="round"
        paintOrder="stroke"
        strokeOpacity={dimmed ? 0.5 : 0.96}
      />
    </g>
  );
};

function formatPowerEntry(kw: number, unitSystem: 'SI' | 'IP'): string {
  const p = convertPowerFromKW(kw, unitSystem);
  const decimals = Math.abs(p.value) > 0 && Math.abs(p.value) < 1 ? 2 : 1;
  return `${p.value.toFixed(decimals)} ${p.unit}`;
}

const EquipmentSymbol: React.FC<{
  node: EquipmentNode;
  highlighted: boolean;
  dimmed: boolean;
  showDetail: boolean;
  unitSystem: 'SI' | 'IP';
  heatText?: string;
}> = ({ node, highlighted, dimmed, showDetail, unitSystem, heatText }) => {
  const opacity = dimmed ? 0.48 : 1;
  const ring = highlighted ? (
    <rect
      x={(node.w ? node.x - 5 : node.x - 27)}
      y={(node.h ? node.y - 5 : node.y - 27)}
      width={(node.w ? node.w + 10 : 54)}
      height={(node.h ? node.h + 10 : 54)}
      rx={12}
      fill="var(--adw-accent)"
      fillOpacity={0.14}
      stroke="var(--adw-accent)"
      strokeWidth={1.6}
      strokeDasharray="4 2"
    />
  ) : null;

  if (node.kind === 'compressor') {
    const r = getCompressorRadius(node);
    const accent = node.id === 'comp_lp' || node.id === 'comp_lt' ? 'var(--adw-accent)' : 'var(--adw-orange)';
    const powerVal = node.powerEntries?.[0]?.powerKW;
    const powerLabel = showDetail && powerVal !== undefined && Number.isFinite(powerVal)
      ? `Ẇ ${formatPowerEntry(powerVal, unitSystem)}`
      : null;

    return (
      <g opacity={opacity} data-equipment-id={node.id}>
        {ring}
        <circle
          cx={node.x}
          cy={node.y}
          r={r}
          fill="var(--adw-card-bg)"
          stroke={highlighted ? 'var(--adw-accent)' : accent}
          strokeWidth={highlighted ? 2.6 : 2}
        />
        <line
          x1={node.x - r * 0.78}
          y1={node.y + r * 0.45}
          x2={node.x - r * 0.25}
          y2={node.y - r * 0.84}
          stroke={accent}
          strokeWidth={1.3}
          strokeOpacity={0.75}
        />
        <line
          x1={node.x + r * 0.78}
          y1={node.y + r * 0.45}
          x2={node.x + r * 0.25}
          y2={node.y - r * 0.84}
          stroke={accent}
          strokeWidth={1.3}
          strokeOpacity={0.75}
        />
        <text
          x={node.x}
          y={node.y + 3.5}
          textAnchor="middle"
          fill="var(--adw-fg)"
          className="font-sans text-[9.5px] font-bold"
        >
          {node.label}
        </text>
        {powerLabel && (
          <text
            data-equipment-label={`${node.id}-power`}
            x={node.x + r + 8}
            y={node.y + 3.5}
            textAnchor="start"
            fill="var(--adw-fg-muted)"
            className="font-mono text-[9.5px] font-semibold"
          >
            {powerLabel}
          </text>
        )}
      </g>
    );
  }

  if (node.kind === 'pump') {
    const shaftEntry = node.powerEntries?.find((e) => e.id === 'pump_shaft');
    const hydEntry = node.powerEntries?.find((e) => e.id === 'pump_hyd');
    return (
      <g opacity={opacity} data-equipment-id={node.id}>
        {ring}
        <circle
          cx={node.x}
          cy={node.y}
          r={node.r ?? 16}
          fill="var(--adw-card-bg)"
          stroke={highlighted ? 'var(--adw-accent)' : '#0e7490'}
          strokeWidth={highlighted ? 2.6 : 1.9}
        />
        <polygon
          points={`${node.x - 6},${node.y - 8} ${node.x + 10},${node.y} ${node.x - 6},${node.y + 8}`}
          fill="none"
          stroke="#0e7490"
          strokeWidth={1.4}
        />
        <text
          data-equipment-label={`${node.id}-name`}
          x={node.x}
          y={node.y - 21}
          textAnchor="middle"
          fill="var(--adw-fg-muted)"
          className="font-sans text-[9px] font-semibold"
        >
          {node.label}
        </text>
        {showDetail && (shaftEntry || hydEntry) && (
          <text
            data-equipment-label={`${node.id}-power`}
            x={node.x}
            y={node.y + 29}
            textAnchor="middle"
            fill="#0e7490"
            className="font-mono text-[8px] font-semibold"
          >
            {shaftEntry && (
              <tspan x={node.x} dy={0}>
                {`Eixo ${formatPowerEntry(shaftEntry.powerKW, unitSystem)}`}
              </tspan>
            )}
            {hydEntry && (
              <tspan x={node.x} dy={shaftEntry ? 10 : 0}>
                {`Hidr. ${formatPowerEntry(hydEntry.powerKW, unitSystem)}`}
              </tspan>
            )}
          </text>
        )}
      </g>
    );
  }

  if (node.kind === 'valve') {
    return (
      <g opacity={opacity} data-equipment-id={node.id}>
        {highlighted && (
          <circle
            cx={node.x}
            cy={node.y}
            r={19}
            fill="var(--adw-accent)"
            fillOpacity={0.14}
            stroke="var(--adw-accent)"
            strokeWidth={1.4}
          />
        )}
        <polygon
          points={`${node.x - 7},${node.y - 13} ${node.x},${node.y} ${node.x + 7},${node.y - 13}`}
          fill="var(--adw-card-bg)"
          stroke={highlighted ? 'var(--adw-accent)' : 'var(--adw-fg-muted)'}
          strokeWidth={1.7}
          strokeLinejoin="round"
        />
        <polygon
          points={`${node.x - 7},${node.y + 13} ${node.x},${node.y} ${node.x + 7},${node.y + 13}`}
          fill="var(--adw-card-bg)"
          stroke={highlighted ? 'var(--adw-accent)' : 'var(--adw-fg-muted)'}
          strokeWidth={1.7}
          strokeLinejoin="round"
        />
        <text
          data-equipment-label={`${node.id}-name`}
          x={node.x - 12}
          y={node.y + 3}
          textAnchor="end"
          fill="var(--adw-fg-muted)"
          className="font-sans text-[9.5px] font-medium"
        >
          {node.label}
        </text>
      </g>
    );
  }

  const w = node.w ?? 120;
  const h = node.h ?? 50;
  const midX = node.x + w / 2;
  const midY = node.y + h / 2;

  if (node.kind === 'intercooler' || node.kind === 'separator') {
    const isSep = node.kind === 'separator';
    const stroke = highlighted ? 'var(--adw-accent)' : isSep ? 'var(--adw-success)' : 'var(--adw-purple)';
    const liquidFill = isSep ? 'var(--adw-accent-soft)' : 'var(--adw-purple-soft)';
    const liquidTop = node.y + h * 0.56;
    return (
      <g opacity={opacity} data-equipment-id={node.id}>
        {ring}
        <rect
          x={node.x}
          y={node.y}
          width={w}
          height={h}
          rx={12}
          fill="var(--adw-card-alt)"
          stroke={stroke}
          strokeWidth={highlighted ? 2.4 : 1.8}
        />
        <path
          d={`M${node.x + 1} ${liquidTop} L${node.x + w - 1} ${liquidTop} L${node.x + w - 1} ${node.y + h - 11} Q${node.x + w - 1} ${node.y + h - 1} ${node.x + w - 11} ${node.y + h - 1} L${node.x + 11} ${node.y + h - 1} Q${node.x + 1} ${node.y + h - 1} ${node.x + 1} ${node.y + h - 11} Z`}
          fill={liquidFill}
        />
        <text
          x={midX}
          y={node.subLabel ? midY - 4 : midY + 2}
          textAnchor="middle"
          fill={isSep ? 'var(--adw-success)' : 'var(--adw-purple)'}
          className="font-sans text-[9.5px] font-bold"
        >
          {node.label}
        </text>
        {showDetail && node.subLabel && (
          <text
            x={midX}
            y={midY + 9}
            textAnchor="middle"
            fill="var(--adw-fg-muted)"
            className="font-sans text-[8px]"
          >
            {node.subLabel}
          </text>
        )}
      </g>
    );
  }

  if (node.kind === 'ihx' || node.kind === 'economizer' || node.kind === 'cascade_hx') {
    const isCascade = node.kind === 'cascade_hx';
    const stroke = highlighted ? 'var(--adw-accent)' : 'var(--adw-success)';
    return (
      <g opacity={opacity} data-equipment-id={node.id}>
        {ring}
        <rect
          x={node.x}
          y={node.y}
          width={w}
          height={h}
          rx={10}
          fill="var(--adw-card-alt)"
          stroke={stroke}
          strokeWidth={highlighted ? 2.4 : 1.8}
        />
        {/* Internal separating wall — explicitly shows heat transfer WITHOUT mixing */}
        <line
          x1={node.x + 8}
          y1={midY}
          x2={node.x + w - 8}
          y2={midY}
          stroke="var(--adw-success)"
          strokeWidth={1.3}
          strokeDasharray="4 3"
          strokeOpacity={0.75}
        />
        <text
          x={midX}
          y={isCascade ? midY - 8 : midY - 6}
          textAnchor="middle"
          fill="var(--adw-success)"
          className="font-sans text-[10px] font-bold"
        >
          {node.label}
        </text>
        {showDetail && node.subLabel && (
          <text
            x={midX}
            y={midY + 15}
            textAnchor="middle"
            fill="var(--adw-fg-muted)"
            className="font-sans text-[8.5px]"
          >
            {node.subLabel}
          </text>
        )}
      </g>
    );
  }

  // Condenser / Gas Cooler / Evaporator
  const isEvap = node.role === 'evap';
  const stroke = highlighted
    ? 'var(--adw-accent)'
    : isEvap
      ? 'var(--adw-accent)'
      : 'var(--adw-orange)';
  const fill = isEvap ? 'var(--adw-accent-soft)' : 'var(--adw-warning-soft)';
  const textCol = isEvap ? 'var(--adw-accent-text)' : 'var(--adw-orange)';

  return (
    <g opacity={opacity} data-equipment-id={node.id}>
      {ring}
      <rect
        x={node.x}
        y={node.y}
        width={w}
        height={h}
        rx={9}
        fill={fill}
        stroke={stroke}
        strokeWidth={highlighted ? 2.5 : 1.8}
      />
      <path
        d={`M${node.x + 12} ${node.y + h * 0.25} L${node.x + w * 0.28} ${node.y + h * 0.75} L${node.x + w * 0.44} ${node.y + h * 0.25} L${node.x + w * 0.6} ${node.y + h * 0.75} L${node.x + w * 0.76} ${node.y + h * 0.25} L${node.x + w - 12} ${node.y + h * 0.75}`}
        fill="none"
        stroke={stroke}
        strokeOpacity={0.32}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x={node.x + 10}
        y={showDetail && heatText ? midY - 14 : midY - 9}
        width={w - 20}
        height={showDetail && heatText ? 28 : 18}
        rx={5}
        fill="var(--adw-card-bg)"
        fillOpacity={0.94}
      />
      <text
        x={midX}
        y={showDetail && heatText ? midY - 2 : midY + 3.5}
        textAnchor="middle"
        fill={textCol}
        className="font-sans text-[10px] font-bold"
      >
        {node.label}
      </text>
      {showDetail && heatText && (
        <text
          x={midX}
          y={midY + 9.5}
          textAnchor="middle"
          fill={textCol}
          className="font-mono text-[8.5px] font-semibold"
        >
          {isEvap ? 'Q̇₀' : node.role === 'gas_cooler' ? 'Q̇gc' : 'Q̇c'} {heatText}
        </text>
      )}
      {isEvap ? (
        <g>
          <line
            x1={midX}
            y1={node.y + h + 22}
            x2={midX}
            y2={node.y + h + 4}
            stroke={textCol}
            strokeWidth={1.9}
          />
          <polygon
            points={`${midX - 3.5},${node.y + h + 8} ${midX},${node.y + h + 1} ${midX + 3.5},${node.y + h + 8}`}
            fill={textCol}
          />
        </g>
      ) : (
        <g>
          <line
            x1={midX}
            y1={node.y - 2}
            x2={midX}
            y2={Math.max(10, node.y - 21)}
            stroke={textCol}
            strokeWidth={1.9}
          />
          <polygon
            points={`${midX - 3.5},${Math.max(14, node.y - 17)} ${midX},${Math.max(7, node.y - 24)} ${midX + 3.5},${Math.max(14, node.y - 17)}`}
            fill={textCol}
          />
        </g>
      )}
    </g>
  );
};

export const CycleSchematic: React.FC<CycleSchematicProps> = ({
  architecture,
  points,
  htPoints = [],
  equipmentPowers = [],
  selectedPointId,
  hoveredPointId,
  onSelectPoint,
  onHoverPoint,
  activeStepPointIds = [],
  onSelectStep,
  coolingCapacityKW,
  condenserHeatKW,
  cycleValid,
}) => {
  const { unitSystem, siPressureUnit, pressureBasis } = useEngineering();
  const [detailMode, setDetailMode] = useState<'overview' | 'detailed'>('detailed');
  const [activeStepIdx, setActiveStepIdx] = useState<number | null>(null);

  // Reset active step when architecture switches
  useEffect(() => {
    setActiveStepIdx(null);
  }, [architecture]);

  const topology = useMemo(
    () => buildCycleTopology(architecture, equipmentPowers),
    [architecture, equipmentPowers]
  );

  const showDetail = detailMode === 'detailed';

  const displayPoints: CycleStatePoint[] = useMemo(() => {
    if (architecture !== 'cascade') return points;
    const htTagged = htPoints
      .filter((p) => p.kind !== 'isentropic-reference')
      .map((p) => ({
        ...p,
        id: `${p.id}H`,
        label: `${p.id}H · AT`,
      }));
    return [...points, ...htTagged];
  }, [architecture, points, htPoints]);

  const pointById = useMemo(() => {
    const map = new Map<string, CycleStatePoint>();
    for (const pt of displayPoints) map.set(pt.id, pt);
    return map;
  }, [displayPoints]);

  const steps = topology.flowSteps;
  const activeStep: FlowStepDef | null =
    activeStepIdx !== null && steps[activeStepIdx] ? steps[activeStepIdx] : null;

  const activateStep = (idx: number | null) => {
    setActiveStepIdx(idx);
    if (idx === null || !steps[idx]) {
      onSelectStep?.([]);
      onSelectPoint(null);
      return;
    }
    const step = steps[idx];
    const normalize = (id: string) =>
      architecture === 'cascade' && step.circuit === 'ht' ? id.replace(/H$/, '') : id;
    onSelectStep?.([normalize(step.stateFrom), normalize(step.stateTo)], step.circuit);
    onSelectPoint(step.stateFrom);
  };

  const stepFlow = (delta: number) => {
    if (steps.length === 0) return;
    if (activeStepIdx === null) {
      activateStep(delta >= 0 ? 0 : steps.length - 1);
      return;
    }
    const next = (activeStepIdx + delta + steps.length) % steps.length;
    activateStep(next);
  };

  // Priority for info panel: (1) active process step, (2) persistent selection, (3) hover
  const infoPointId = selectedPointId ?? hoveredPointId;
  const activePoint = infoPointId ? pointById.get(infoPointId) ?? null : null;
  const q0Disp =
    coolingCapacityKW !== undefined ? convertPowerFromKW(coolingCapacityKW, unitSystem) : null;
  const qcDisp =
    condenserHeatKW !== undefined ? convertPowerFromKW(condenserHeatKW, unitSystem) : null;
  const pUnitLabel = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);
  const pNodeDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1;

  // Compute ΔT, ΔP, Δh for active process step when both endpoint states exist
  const stepDeltas = useMemo(() => {
    if (!activeStep) return null;
    const fromPt = pointById.get(activeStep.stateFrom);
    const toPt = pointById.get(activeStep.stateTo);
    if (!fromPt || !toPt) return null;
    const dT =
      convertTempFromC(toPt.state.T_C, unitSystem).value -
      convertTempFromC(fromPt.state.T_C, unitSystem).value;
    const pFrom = convertPressureFromBar(fromPt.state.P_bar, unitSystem, pressureBasis, siPressureUnit);
    const pTo = convertPressureFromBar(toPt.state.P_bar, unitSystem, pressureBasis, siPressureUnit);
    const dP = pTo.value - pFrom.value;
    const hFrom = convertEnthalpyFromKJkg(fromPt.state.h, unitSystem, 0);
    const hTo = convertEnthalpyFromKJkg(toPt.state.h, unitSystem, 0);
    const dH = hTo.value - hFrom.value;
    return {
      dTStr: `${dT >= 0 ? '+' : ''}${dT.toFixed(1)} ${unitSystem === 'IP' ? '°F' : 'K'}`,
      dPStr: `${dP >= 0 ? '+' : ''}${dP.toFixed(pNodeDecimals)} ${pFrom.unit}`,
      dHStr: `${dH >= 0 ? '+' : ''}${dH.toFixed(1)} ${hFrom.unit}`,
    };
  }, [activeStep, pointById, unitSystem, pressureBasis, siPressureUnit, pNodeDecimals]);

  const highlightedPipeIds = useMemo(() => new Set(activeStep?.pipeIds ?? []), [activeStep]);
  const highlightedNodeIds = useMemo(() => {
    const s = new Set<string>(activeStepPointIds);
    if (activeStep) {
      s.add(activeStep.stateFrom);
      s.add(activeStep.stateTo);
    }
    if (selectedPointId) s.add(selectedPointId);
    if (hoveredPointId) s.add(hoveredPointId);
    return s;
  }, [activeStep, activeStepPointIds, selectedPointId, hoveredPointId]);

  const activePipeNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeStep) return ids;
    ids.add(activeStep.stateFrom);
    ids.add(activeStep.stateTo);
    for (const pipe of topology.pipes) {
      if (!highlightedPipeIds.has(pipe.id)) continue;
      if (pipe.stateFrom) ids.add(pipe.stateFrom);
      if (pipe.stateTo) ids.add(pipe.stateTo);
      const poly = parseSvgPolyline(pipe.d);
      if (poly.length >= 2) {
        for (const sn of topology.stateNodes) {
          if (pointToPolylineDistance(sn, poly) <= 1.5) {
            ids.add(sn.id);
          }
        }
      }
    }
    return ids;
  }, [activeStep, topology.pipes, topology.stateNodes, highlightedPipeIds]);

  // Strictly memoized topological visibility — NEVER depends on hoveredPointId
  const visibleEquipment = useMemo(
    () =>
      topology.equipment.filter(
        (eq) => showDetail || eq.overviewVisible || (activeStep !== null && activeStep.equipmentId === eq.id)
      ),
    [topology.equipment, showDetail, activeStep]
  );
  const visiblePipes = useMemo(
    () =>
      topology.pipes.filter(
        (p) => showDetail || p.overviewVisible || (activeStep !== null && highlightedPipeIds.has(p.id))
      ),
    [topology.pipes, showDetail, activeStep, highlightedPipeIds]
  );
  const visibleNodes = useMemo(
    () =>
      topology.stateNodes.filter(
        (n) =>
          showDetail ||
          n.overviewVisible ||
          activePipeNodeIds.has(n.id) ||
          (selectedPointId !== null && n.id === selectedPointId)
      ),
    [topology.stateNodes, showDetail, activePipeNodeIds, selectedPointId]
  );

  // Automatic obstacle-aware flow direction arrows for every visible pipe (strict polygon collision)
  const { computedArrows, arrowDiagnostics } = useMemo(() => {
    const obstacles: DiagramObstacle[] = [
      ...buildEquipmentObstacles(visibleEquipment, {
        showDetail,
        formatPowerKW: (kw) => formatPowerEntry(kw, unitSystem),
      }),
      ...visibleNodes.map((n) => ({
        kind: 'circle' as const,
        x: n.x,
        y: n.y,
        r: pointById.has(n.id) ? 13 : 14.5,
        id: `node-${n.id}`,
      })),
    ];

    // Add circuit label boxes as obstacles (Cascade BT/AT)
    for (const lbl of topology.circuitLabels ?? []) {
      const w = estimateLabelWidth(lbl.text, 10);
      obstacles.push({ kind: 'rect', x: lbl.x - w / 2, y: lbl.y - 10, w, h: 14, id: `clbl-${lbl.text}` });
    }

    // Add detailed T/P (or N/D) badge boxes so arrows never cover labels
    if (showDetail) {
      for (const n of visibleNodes) {
        const pt = pointById.get(n.id);
        let badgeText = 'N/D';
        if (pt) {
          const rawT = convertTempFromC(pt.state.T_C, unitSystem).value;
          const tStr = `${(Math.abs(rawT) < 0.5 ? 0 : rawT).toFixed(0)}°`;
          const pVal = convertPressureFromBar(pt.state.P_bar, unitSystem, pressureBasis, siPressureUnit);
          badgeText = `${tStr} · ${pVal.value.toFixed(pNodeDecimals)}`;
        }
        const bw = estimateLabelWidth(badgeText, 9);
        const bh = 12;
        if (n.placement === 'top') {
          obstacles.push({ kind: 'rect', x: n.x - bw / 2, y: n.y - 26, w: bw, h: bh, id: `badge-${n.id}` });
        } else if (n.placement === 'bottom') {
          obstacles.push({ kind: 'rect', x: n.x - bw / 2, y: n.y + 14, w: bw, h: bh, id: `badge-${n.id}` });
        } else if (n.placement === 'left') {
          obstacles.push({ kind: 'rect', x: n.x - 15 - bw, y: n.y - 6, w: bw, h: bh, id: `badge-${n.id}` });
        } else {
          obstacles.push({ kind: 'rect', x: n.x + 15, y: n.y - 6, w: bw, h: bh, id: `badge-${n.id}` });
        }
      }
    }

    // Junction points (shared pipe endpoints)
    const epCounts = new Map<string, { x: number; y: number; n: number }>();
    for (const p of visiblePipes) {
      if (p.fromJunction) {
        const k = `${Math.round(p.fromJunction.x)},${Math.round(p.fromJunction.y)}`;
        const prev = epCounts.get(k);
        epCounts.set(k, { x: p.fromJunction.x, y: p.fromJunction.y, n: (prev?.n ?? 0) + 1 });
      }
      if (p.toJunction) {
        const k = `${Math.round(p.toJunction.x)},${Math.round(p.toJunction.y)}`;
        const prev = epCounts.get(k);
        epCounts.set(k, { x: p.toJunction.x, y: p.toJunction.y, n: (prev?.n ?? 0) + 1 });
      }
    }
    for (const j of epCounts.values()) {
      if (j.n >= 2) {
        obstacles.push({ kind: 'circle', x: j.x, y: j.y, r: 7.5, id: `j-${j.x}-${j.y}` });
      }
    }

    const bounds = {
      x: 4,
      y: 4,
      w: topology.viewBoxWidth - 8,
      h: topology.viewBoxHeight - 8,
    };

    const arrowMap = new Map<string, PlacedArrow[]>();
    const diagnostics: ArrowPlacementResult[] = [];
    const placedArrowObstacles: DiagramObstacle[] = [];

    for (const pipe of visiblePipes) {
      const poly = parseSvgPolyline(pipe.d);
      const segs = computePolylineSegments(poly);
      const totalLen = segs.reduce((s, seg) => s + seg.length, 0);
      const maxArrows = totalLen >= 290 ? 2 : 1;
      const res = placeFlowArrowsWithDiagnostics(poly, [...obstacles, ...placedArrowObstacles], {
        id: pipe.id,
        bounds,
        maxArrows,
        minSpacing: 150,
        endPadding: 11,
        symbolPolygon: SCHEMATIC_ARROW_POLYGON,
        strokeWidth: SCHEMATIC_ARROW_STROKE,
        haloPad: 0.5,
        fullScale: 1.0,
        compactScale: 0.78,
        minReadableScale: 0.62,
        minClearance: 0.1,
        minSegmentLength: 18,
        minExtraSegmentLength: 110,
        allowCallout: true,
      });
      diagnostics.push(res);
      arrowMap.set(pipe.id, res.arrows);
      for (const a of res.arrows) {
        placedArrowObstacles.push(arrowToObstacle(a, `arrow-${pipe.id}`, 0.8));
      }
    }
    return { computedArrows: arrowMap, arrowDiagnostics: diagnostics };
  }, [
    visibleEquipment,
    visibleNodes,
    visiblePipes,
    topology.circuitLabels,
    topology.viewBoxWidth,
    topology.viewBoxHeight,
    showDetail,
    pointById,
    unitSystem,
    pressureBasis,
    siPressureUnit,
    pNodeDecimals,
  ]);

  const failedArrowDiagnostics = arrowDiagnostics.filter((d) => d.status !== 'placed');

  const missingVisibleCount = visibleNodes.filter((n) => !pointById.has(n.id)).length;
  const hiddenAuxCount =
    topology.equipment.filter((eq) => !eq.overviewVisible).length +
    topology.pipes.filter((p) => !p.overviewVisible).length +
    topology.stateNodes.filter((n) => !n.overviewVisible).length;

  return (
    <div className="adw-card overflow-hidden" data-testid="cycle-schematic" data-architecture={architecture} data-detail-mode={detailMode}>
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs"
        style={{ borderBottom: '1px solid var(--adw-hairline)' }}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
            Esquemático Topológico do Ciclo — Fluxo &amp; Processos
          </span>
          <div
            className="inline-flex rounded-md p-0.5 text-[10.5px]"
            style={{ background: 'var(--adw-card-alt)', border: '1px solid var(--adw-hairline)' }}
            role="group"
            aria-label="Nível de detalhe do esquemático"
          >
            <button
              type="button"
              onClick={() => setDetailMode('overview')}
              aria-pressed={detailMode === 'overview'}
              data-testid="schematic-mode-overview"
              className="rounded px-2 py-0.5 font-medium transition cursor-pointer"
              style={{
                background: detailMode === 'overview' ? 'var(--adw-card-bg)' : 'transparent',
                color: detailMode === 'overview' ? 'var(--adw-fg)' : 'var(--adw-fg-muted)',
              }}
            >
              Visão geral
            </button>
            <button
              type="button"
              onClick={() => setDetailMode('detailed')}
              aria-pressed={detailMode === 'detailed'}
              data-testid="schematic-mode-detailed"
              className="rounded px-2 py-0.5 font-medium transition cursor-pointer"
              style={{
                background: detailMode === 'detailed' ? 'var(--adw-card-bg)' : 'transparent',
                color: detailMode === 'detailed' ? 'var(--adw-fg)' : 'var(--adw-fg-muted)',
              }}
            >
              Visão detalhada
            </button>
          </div>
          {!showDetail && (
            <span
              className="text-[10.5px]"
              style={{ color: 'var(--adw-fg-subtle)' }}
              data-testid="schematic-overview-badge"
            >
              {hiddenAuxCount > 0
                ? `(Simplificado: circuito completo; +${hiddenAuxCount} marcadores e valores T/P na visão detalhada)`
                : '(Simplificado: circuito completo; valores T/P, potências e legenda na visão detalhada)'}
            </span>
          )}
        </div>

        {/* Process-based "Seguir o fluxo" stepper */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
            Seguir o fluxo:
          </span>
          <button
            type="button"
            onClick={() => stepFlow(-1)}
            className="adw-btn adw-btn-flat !px-1.5 !py-0.5"
            title="Processo anterior do ciclo"
            aria-label="Etapa anterior"
          >
            <ChevronLeft size={13} />
          </button>
          <span
            data-testid="flow-step-indicator"
            className="min-w-[82px] text-center font-mono text-[10.5px] font-semibold"
            style={{ color: activeStep ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)' }}
          >
            {activeStep && activeStepIdx !== null
              ? `${activeStep.shortLabel} (${activeStepIdx + 1}/${steps.length})`
              : `${steps.length} etapas`}
          </span>
          <button
            type="button"
            onClick={() => stepFlow(1)}
            className="adw-btn adw-btn-flat !px-1.5 !py-0.5"
            title="Próximo processo do ciclo"
            aria-label="Próxima etapa"
          >
            <ChevronRight size={13} />
          </button>
          {(activeStep || selectedPointId) && (
            <button
              type="button"
              onClick={() => activateStep(null)}
              className="adw-btn adw-btn-flat !px-1.5 !py-0.5"
              title="Resetar seleção"
              aria-label="Resetar seleção"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Direct process step chips */}
      <div
        className="flex flex-wrap items-center gap-1.5 px-4 py-1.5 text-[10.5px]"
        style={{
          background: 'var(--adw-card-alt)',
          borderBottom: '1px solid var(--adw-hairline)',
        }}
        role="group"
        aria-label="Etapas termodinâmicas do ciclo"
      >
        {steps.map((step, idx) => {
          const isCurrent = activeStepIdx === idx;
          return (
            <button
              key={step.id}
              type="button"
              data-testid={`flow-chip-${step.id}`}
              onClick={() => activateStep(isCurrent ? null : idx)}
              aria-pressed={isCurrent}
              className="rounded px-2 py-0.5 font-mono font-semibold transition cursor-pointer"
              style={{
                background: isCurrent ? 'var(--adw-accent)' : 'var(--adw-card-bg)',
                color: isCurrent ? '#ffffff' : 'var(--adw-fg-muted)',
                border: `1px solid ${isCurrent ? 'var(--adw-accent)' : 'var(--adw-hairline)'}`,
              }}
            >
              {step.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Fixed-height process/state detail bar — ALWAYS rendered so hover never shifts the SVG vertically */}
      <div
        data-testid={activeStep ? 'flow-step-panel' : 'schematic-detail-bar'}
        className="flex h-[36px] items-center justify-between gap-2 overflow-hidden px-4 text-[11px]"
        style={{
          background: activeStep || activePoint ? 'var(--adw-accent-soft)' : 'var(--adw-card-bg)',
          borderBottom: '1px solid var(--adw-hairline)',
          color: 'var(--adw-fg)',
        }}
      >
        {activeStep ? (
          <>
            <div className="min-w-0 truncate">
              <strong style={{ color: 'var(--adw-accent-text)' }}>{activeStep.title}</strong>
              {' — '}
              <span style={{ color: 'var(--adw-fg-muted)' }}>{activeStep.description}</span>
            </div>
            {stepDeltas && (
              <span className="shrink-0 font-mono font-semibold whitespace-nowrap" style={{ color: 'var(--adw-accent-text)' }}>
                ΔT {stepDeltas.dTStr} · ΔP {stepDeltas.dPStr} · Δh {stepDeltas.dHStr}
              </span>
            )}
          </>
        ) : activePoint ? (
          <>
            <span className="min-w-0 truncate">
              <strong style={{ color: 'var(--adw-accent-text)' }}>{activePoint.label}</strong>
              {' — '}
              <span style={{ color: 'var(--adw-fg-muted)' }}>{activePoint.description}</span>
            </span>
            <span className="shrink-0 font-mono font-semibold whitespace-nowrap" style={{ color: 'var(--adw-accent-text)' }}>
              {convertTempFromC(activePoint.state.T_C, unitSystem).value.toFixed(1)}{' '}
              {unitSystem === 'IP' ? '°F' : '°C'}
              {' · '}
              {convertPressureFromBar(activePoint.state.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2)}{' '}
              {pUnitLabel}
            </span>
          </>
        ) : (
          <span className="truncate" style={{ color: 'var(--adw-fg-subtle)' }}>
            Passe o cursor sobre um estado para inspecionar · Clique para fixar a seleção entre esquemático, gráfico e tabela.
          </span>
        )}
      </div>

      {(cycleValid === false || (missingVisibleCount > 0 && missingVisibleCount === visibleNodes.length)) && (
        <div
          data-testid="schematic-invalid-banner"
          className="px-4 py-1.5 text-[11px]"
          style={{
            background: 'var(--adw-card-alt)',
            borderBottom: '1px solid var(--adw-hairline)',
            color: 'var(--adw-fg-muted)',
          }}
        >
          Aviso geral: o ciclo está fora do domínio termodinâmico válido para os parâmetros atuais; os estados exibem propriedades como N/D.
        </div>
      )}

      <div className="px-3 pt-2 pb-1">
        <svg
          viewBox={`0 0 ${topology.viewBoxWidth} ${topology.viewBoxHeight}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={`Esquemático topológico do ciclo frigorífico (${architecture}) no sentido anti-horário`}
          data-arrow-diagnostics-failed={failedArrowDiagnostics.length}
          data-arrow-diagnostics-ids={failedArrowDiagnostics.map((d) => d.pipeOrProcessId ?? '?').join(',')}
        >
          {/* Layer 1: Independent circuit labels (Cascade) */}
          {topology.circuitLabels?.map((lbl) => (
            <text
              key={lbl.text}
              data-circuit-label={lbl.text}
              x={lbl.x}
              y={lbl.y}
              textAnchor="middle"
              fill={lbl.color}
              className="font-sans text-[10px] font-bold tracking-wide"
            >
              {lbl.text}
            </text>
          ))}

          {/* Layer 2: Pipes rendered from typed topology (strokes only; arrows sit in Layer 6) */}
          {visiblePipes.map((pipe) => {
            const st = STREAM_STYLE[pipe.streamKind];
            const isHighlighted = activeStep ? highlightedPipeIds.has(pipe.id) : false;
            const isDimmed = Boolean(activeStep && !isHighlighted);
            return (
              <g
                key={pipe.id}
                data-pipe-id={pipe.id}
                data-auxiliary={pipe.isAuxiliary ? 'true' : 'false'}
                data-overview-required={pipe.overviewRequired ? 'true' : 'false'}
                data-detail-only={pipe.detailOnly ? 'true' : 'false'}
              >
                {isHighlighted && (
                  <path
                    d={pipe.d}
                    fill="none"
                    stroke="var(--adw-accent)"
                    strokeWidth={st.width + 5}
                    strokeOpacity={0.22}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={pipe.d}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={isHighlighted ? st.width + 1.5 : st.width}
                  strokeOpacity={isDimmed ? 0.25 : 0.92}
                  strokeDasharray={st.dashArray}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* Layer 3: Thermal coupling indicator (never implies physical mixing) */}
          {topology.thermalLinks?.map((link, idx) => (
            <g
              key={`tlink-${idx}`}
              data-thermal-link={link.label}
              opacity={showDetail ? 0.92 : 0.78}
              pointerEvents="none"
            >
              <title>{link.label}</title>
              <line
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke="var(--adw-orange)"
                strokeWidth={showDetail ? 1.5 : 1.3}
                strokeDasharray="2.5 2.5"
              />
              <path
                d={`M${link.x1 - 3.5} ${link.y1 + 4} L${link.x1} ${link.y1} L${link.x1 + 3.5} ${link.y1 + 4}`}
                fill="none"
                stroke="var(--adw-orange)"
                strokeWidth={1.3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={`M${link.x2 - 3.5} ${link.y2 - 4} L${link.x2} ${link.y2} L${link.x2 + 3.5} ${link.y2 - 4}`}
                fill="none"
                stroke="var(--adw-orange)"
                strokeWidth={1.3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}

          {/* Layer 4: Equipment rendered from typed topology */}
          {visibleEquipment.map((eq) => {
            const isHighlighted = Boolean(activeStep && activeStep.equipmentId === eq.id);
            const isDimmed = Boolean(activeStep && !isHighlighted);
            const heatText =
              eq.role === 'evap' && q0Disp
                ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}`
                : (eq.role === 'cond' || eq.role === 'gas_cooler') && qcDisp
                  ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}`
                  : undefined;
            return (
              <EquipmentSymbol
                key={eq.id}
                node={eq}
                highlighted={isHighlighted}
                dimmed={isDimmed}
                showDetail={showDetail}
                unitSystem={unitSystem}
                heatText={heatText}
              />
            );
          })}

          {/* Layer 5: Interactive synchronized state markers */}
          {visibleNodes.map((node) => {
            const pt = pointById.get(node.id);
            if (!pt) {
              return (
                <g
                  key={node.id}
                  data-state-node={node.id}
                  data-missing-state="true"
                  aria-label={`Estado ${node.id} sem propriedades termodinâmicas calculadas`}
                >
                  <title>Estado definido na topologia, mas sem propriedades termodinâmicas calculadas.</title>
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={10}
                    fill="var(--adw-card-alt)"
                    stroke="var(--adw-border)"
                    strokeWidth={1.8}
                  />
                  <text
                    x={node.x}
                    y={node.y + 3.5}
                    textAnchor="middle"
                    fill="var(--adw-fg-muted)"
                    className="font-mono text-[8.8px] font-bold"
                  >
                    {node.id}
                  </text>
                  {/* Separate small warning indicator badge (never dashed red circle) */}
                  <g transform={`translate(${node.x + 8.5} ${node.y - 8.5})`} data-missing-badge="true">
                    <polygon
                      points="0,-5.2 5,3.8 -5,3.8"
                      fill="var(--adw-warning)"
                      stroke="var(--adw-card-bg)"
                      strokeWidth={1.1}
                      strokeLinejoin="round"
                    />
                    <text
                      x="0"
                      y="2.7"
                      textAnchor="middle"
                      fill="var(--adw-card-bg)"
                      className="font-sans text-[5.8px] font-bold"
                    >
                      !
                    </text>
                  </g>
                </g>
              );
            }
            const isSelected =
              selectedPointId === node.id ||
              activeStepPointIds.includes(node.id) ||
              (activeStep !== null && (activeStep.stateFrom === node.id || activeStep.stateTo === node.id));
            const isHovered = hoveredPointId === node.id;
            const active = highlightedNodeIds.has(node.id);
            const dimmed = Boolean(activeStep && !active);
            const toggleSelect = () => {
              setActiveStepIdx(null);
              const norm =
                architecture === 'cascade' && node.circuit === 'ht'
                  ? node.id.replace(/H$/, '')
                  : node.id;
              const nextSelected = selectedPointId === node.id ? null : node.id;
              onSelectStep?.(nextSelected ? [norm] : [], node.circuit);
              onSelectPoint(nextSelected);
            };

            return (
              <g
                key={node.id}
                data-state-node={node.id}
                data-overview-required={node.overviewRequired ? 'true' : 'false'}
                data-detail-only={node.detailOnly ? 'true' : 'false'}
                data-selected={isSelected ? 'true' : 'false'}
                data-hovered={isHovered ? 'true' : 'false'}
                opacity={dimmed ? 0.35 : 1}
              >
                {/* Decorative visual layers — strictly pointerEvents="none" and fixed geometry (no tremor) */}
                {active && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={16}
                    fill="var(--adw-accent)"
                    fillOpacity={isSelected ? 0.24 : 0.16}
                    pointerEvents="none"
                    aria-hidden="true"
                  />
                )}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={10}
                  fill={active ? 'var(--adw-accent)' : 'var(--adw-fg)'}
                  stroke={isHovered || isSelected ? 'var(--adw-accent-text)' : 'var(--adw-card-bg)'}
                  strokeWidth={isHovered || isSelected ? 2.4 : 2}
                  pointerEvents="none"
                  aria-hidden="true"
                />
                <text
                  x={node.x}
                  y={node.y + 3.5}
                  textAnchor="middle"
                  fill="var(--adw-card-bg)"
                  pointerEvents="none"
                  aria-hidden="true"
                  className="font-mono text-[9px] font-bold"
                >
                  {node.id}
                </text>
                {/* Stable fixed transparent hitbox — never resizes or moves on hover/selection */}
                <circle
                  data-hitbox={node.id}
                  cx={node.x}
                  cy={node.y}
                  r={15}
                  fill="transparent"
                  pointerEvents="all"
                  role="button"
                  tabIndex={0}
                  aria-label={`Estado ${node.id}: ${pt.label}`}
                  className="cursor-pointer outline-none focus-visible:stroke-[var(--adw-accent)]"
                  onPointerEnter={() => onHoverPoint(node.id)}
                  onPointerLeave={() => onHoverPoint(null)}
                  onFocus={() => onHoverPoint(node.id)}
                  onBlur={() => onHoverPoint(null)}
                  onClick={toggleSelect}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleSelect();
                    }
                  }}
                />
              </g>
            );
          })}

          {/* Layer 6: Automatic flow direction arrows (never obscured by pipes, equipment, or nodes) */}
          {visiblePipes.map((pipe) => {
            const arrows = computedArrows.get(pipe.id) ?? [];
            const isHighlighted = activeStep ? highlightedPipeIds.has(pipe.id) : false;
            const isDimmed = Boolean(activeStep && !isHighlighted);
            return arrows.map((a, idx) => (
              <g key={`${pipe.id}-arrow-${idx}`} pointerEvents="none">
                {a.placement === 'callout' && a.leaderFrom && a.leaderTo && (
                  <line
                    data-arrow-callout-leader={pipe.id}
                    x1={a.leaderFrom.x.toFixed(1)}
                    y1={a.leaderFrom.y.toFixed(1)}
                    x2={a.leaderTo.x.toFixed(1)}
                    y2={a.leaderTo.y.toFixed(1)}
                    stroke={STREAM_STYLE[pipe.streamKind].color}
                    strokeWidth={0.95}
                    strokeDasharray="2 2"
                    strokeOpacity={isDimmed ? 0.35 : 0.78}
                    pointerEvents="none"
                  />
                )}
                <FlowArrow
                  pipeId={pipe.id}
                  x={a.x}
                  y={a.y}
                  angleDeg={a.angleDeg}
                  scale={a.scale}
                  kind={pipe.streamKind}
                  compact={a.compact}
                  placement={a.placement}
                  highlighted={isHighlighted}
                  dimmed={isDimmed}
                />
              </g>
            ));
          })}

          {/* Layer 7: Detailed state T/P labels (always above arrows and geometry) */}
          {showDetail &&
            visibleNodes.map((node) => {
              const pt = pointById.get(node.id);
              if (!pt) {
                const badgePos =
                  node.placement === 'top'
                    ? { x: node.x, y: node.y - 17, textAnchor: 'middle' as const }
                    : node.placement === 'bottom'
                      ? { x: node.x, y: node.y + 23, textAnchor: 'middle' as const }
                      : node.placement === 'left'
                        ? { x: node.x - 15, y: node.y + 3, textAnchor: 'end' as const }
                        : { x: node.x + 15, y: node.y + 3, textAnchor: 'start' as const };
                return (
                  <text
                    key={`badge-${node.id}`}
                    x={badgePos.x}
                    y={badgePos.y}
                    textAnchor={badgePos.textAnchor}
                    fill="var(--adw-fg-muted)"
                    stroke="var(--adw-card-bg)"
                    strokeWidth={3}
                    paintOrder="stroke"
                    pointerEvents="none"
                    className="font-mono text-[9px] font-semibold"
                  >
                    N/D
                  </text>
                );
              }
              const active = highlightedNodeIds.has(node.id);
              const dimmed = Boolean(activeStep && !active);
              const rawT = convertTempFromC(pt.state.T_C, unitSystem).value;
              const tStr = `${(Math.abs(rawT) < 0.5 ? 0 : rawT).toFixed(0)}°`;
              const pVal = convertPressureFromBar(
                pt.state.P_bar,
                unitSystem,
                pressureBasis,
                siPressureUnit
              );
              const badgeText = `${tStr} · ${pVal.value.toFixed(pNodeDecimals)}`;
              const badgePos =
                node.placement === 'top'
                  ? { x: node.x, y: node.y - 17, textAnchor: 'middle' as const }
                  : node.placement === 'bottom'
                    ? { x: node.x, y: node.y + 23, textAnchor: 'middle' as const }
                    : node.placement === 'left'
                      ? { x: node.x - 15, y: node.y + 3, textAnchor: 'end' as const }
                      : { x: node.x + 15, y: node.y + 3, textAnchor: 'start' as const };
              return (
                <text
                  key={`badge-${node.id}`}
                  data-state-badge={node.id}
                  x={badgePos.x}
                  y={badgePos.y}
                  textAnchor={badgePos.textAnchor}
                  fill={active ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)'}
                  stroke="var(--adw-card-bg)"
                  strokeWidth={3}
                  paintOrder="stroke"
                  opacity={dimmed ? 0.35 : 1}
                  pointerEvents="none"
                  className="font-mono text-[9px] font-semibold"
                >
                  {badgeText}
                </text>
              );
            })}
        </svg>

        {/* Legend shown only in Detailed mode so Overview stays visually distinct and clean */}
        {showDetail && (
          <div
            data-testid="schematic-legend"
            className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-1.5 text-[10.5px]"
            style={{ borderColor: 'var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
          >
            <div className="flex flex-wrap items-center gap-3.5">
              {topology.legendStreams.map((kind) => {
                const st = STREAM_STYLE[kind];
                return (
                  <span key={kind} className="inline-flex items-center gap-1.5">
                    <svg width="22" height="8" aria-hidden="true">
                      <line
                        x1="0"
                        y1="4"
                        x2="22"
                        y2="4"
                        stroke={st.color}
                        strokeWidth={st.width}
                        strokeDasharray={st.dashArray}
                      />
                    </svg>
                    <span>{st.label}</span>
                  </span>
                );
              })}
              <span className="inline-flex items-center gap-1.5">
                <svg width="14" height="14" aria-hidden="true">
                  <circle cx="7" cy="7" r="5" fill="var(--adw-fg)" stroke="var(--adw-card-bg)" strokeWidth="1.2" />
                </svg>
                <span>Estado calculado</span>
              </span>
              {missingVisibleCount > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <svg width="18" height="14" aria-hidden="true">
                    <circle cx="6.5" cy="7.5" r="4.8" fill="var(--adw-card-alt)" stroke="var(--adw-border)" strokeWidth="1.2" />
                    <polygon points="12.5,1 16.5,7.5 8.5,7.5" fill="var(--adw-warning)" stroke="var(--adw-card-bg)" strokeWidth="0.8" />
                  </svg>
                  <span>Sem propriedades (N/D)</span>
                </span>
              )}
            </div>
            <span className="font-mono text-[10px]" style={{ color: 'var(--adw-fg-subtle)' }}>
              T [{unitSystem === 'IP' ? '°F' : '°C'}] · P [{pUnitLabel}]
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
