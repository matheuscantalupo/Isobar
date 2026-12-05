import React from 'react';
import { CycleArchitecture, CycleStatePoint } from '../thermo/cycles';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  getPressureUnitLabel,
} from '../thermo/units';

interface CycleSchematicProps {
  architecture: CycleArchitecture;
  points: CycleStatePoint[];
  htPoints?: CycleStatePoint[];
  activePointId: string | null;
  onSelectPoint: (id: string | null) => void;
  coolingCapacityKW?: number;
  condenserHeatKW?: number;
  shaftPowerKW?: number;
}

type StreamKind = 'vapor-lp' | 'vapor-ip' | 'vapor-hp' | 'liquid-hp' | 'two-phase';

interface NodeAnchor {
  x: number;
  y: number;
  placement: 'top' | 'bottom' | 'left' | 'right';
}

const STREAM_STYLE: Record<
  StreamKind,
  { color: string; dashed?: boolean; width: number; label: string }
> = {
  'vapor-lp': { color: 'var(--adw-accent)', width: 2.6, label: 'Vapor BP (Sucção)' },
  'vapor-ip': { color: 'var(--adw-purple)', width: 2.4, label: 'Pressão Interm.' },
  'vapor-hp': { color: 'var(--adw-orange)', width: 2.6, label: 'Gás Quente AP' },
  'liquid-hp': { color: 'var(--adw-success)', width: 2.6, label: 'Líquido AP' },
  'two-phase': {
    color: 'var(--adw-accent-text)',
    dashed: true,
    width: 2.3,
    label: 'Bifásico (Pós-Expansão)',
  },
};

const W = 760;

const POINT_ANCHORS: Record<CycleArchitecture, Record<string, NodeAnchor>> = {
  single: {
    '1': { x: 555, y: 252, placement: 'bottom' },
    '2': { x: 555, y: 64, placement: 'top' },
    '3': { x: 205, y: 64, placement: 'top' },
    '4': { x: 205, y: 252, placement: 'bottom' },
  },
  transcritical: {
    '1': { x: 555, y: 252, placement: 'bottom' },
    '2': { x: 555, y: 64, placement: 'top' },
    '3': { x: 205, y: 64, placement: 'top' },
    '4': { x: 205, y: 252, placement: 'bottom' },
  },
  ihx: {
    '1a': { x: 332, y: 252, placement: 'bottom' },
    '1': { x: 545, y: 252, placement: 'bottom' },
    '2': { x: 604, y: 64, placement: 'top' },
    '3': { x: 420, y: 102, placement: 'left' },
    '3b': { x: 215, y: 144, placement: 'top' },
    '4': { x: 158, y: 252, placement: 'bottom' },
  },
  two_stage: {
    '1': { x: 545, y: 252, placement: 'bottom' },
    '2': { x: 525, y: 174, placement: 'bottom' },
    '3': { x: 525, y: 130, placement: 'top' },
    '4': { x: 545, y: 64, placement: 'top' },
    '5': { x: 215, y: 64, placement: 'top' },
    '6': { x: 225, y: 136, placement: 'top' },
    '7': { x: 225, y: 202, placement: 'top' },
    '8': { x: 215, y: 252, placement: 'bottom' },
  },
  two_stage_subcooler: {
    '1': { x: 545, y: 252, placement: 'bottom' },
    '2': { x: 545, y: 174, placement: 'bottom' },
    '3': { x: 582, y: 130, placement: 'bottom' },
    '4': { x: 575, y: 64, placement: 'top' },
    '5': { x: 360, y: 64, placement: 'top' },
    '6': { x: 222, y: 144, placement: 'top' },
    '7': { x: 162, y: 170, placement: 'bottom' },
    '8': { x: 215, y: 252, placement: 'bottom' },
  },
  cascade: {
    '1H': { x: 545, y: 172, placement: 'top' },
    '2H': { x: 545, y: 58, placement: 'top' },
    '3H': { x: 215, y: 58, placement: 'top' },
    '4H': { x: 215, y: 172, placement: 'top' },
    '1L': { x: 545, y: 318, placement: 'bottom' },
    '2L': { x: 545, y: 204, placement: 'bottom' },
    '3L': { x: 215, y: 204, placement: 'bottom' },
    '4L': { x: 215, y: 318, placement: 'bottom' },
  },
  flooded: {
    '1': { x: 548, y: 252, placement: 'bottom' },
    '2': { x: 545, y: 64, placement: 'top' },
    '3': { x: 215, y: 64, placement: 'top' },
    '4': { x: 148, y: 146, placement: 'bottom' },
    '5': { x: 215, y: 222, placement: 'left' },
    '6': { x: 308, y: 252, placement: 'bottom' },
    '7': { x: 390, y: 146, placement: 'bottom' },
  },
};

const Pipe: React.FC<{
  d: string;
  kind: StreamKind;
  highlighted?: boolean;
}> = ({ d, kind, highlighted }) => {
  const st = STREAM_STYLE[kind];
  return (
    <path
      d={d}
      fill="none"
      stroke={st.color}
      strokeWidth={highlighted ? st.width + 1.8 : st.width}
      strokeOpacity={highlighted ? 1 : 0.88}
      strokeDasharray={st.dashed ? '6 4' : undefined}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
};

const FlowArrow: React.FC<{
  x: number;
  y: number;
  dir: 'right' | 'left' | 'up' | 'down';
  kind: StreamKind;
}> = ({ x, y, dir, kind }) => {
  const rot = dir === 'right' ? 0 : dir === 'down' ? 90 : dir === 'left' ? 180 : -90;
  return (
    <polygon
      points="-4,-3.5 5,0 -4,3.5"
      fill={STREAM_STYLE[kind].color}
      transform={`translate(${x} ${y}) rotate(${rot})`}
    />
  );
};

const CompressorSymbol: React.FC<{
  cx: number;
  cy: number;
  r?: number;
  label: string;
  accent?: string;
  powerText?: string;
}> = ({ cx, cy, r = 22, label, accent = 'var(--adw-orange)', powerText }) => (
  <g>
    <circle
      cx={cx}
      cy={cy}
      r={r}
      fill="var(--adw-card-bg)"
      stroke={accent}
      strokeWidth={2}
    />
    {/* Standard ISO/ASHRAE converging suction (bottom) -> discharge (top) lines */}
    <line
      x1={cx - r * 0.78}
      y1={cy + r * 0.45}
      x2={cx - r * 0.25}
      y2={cy - r * 0.84}
      stroke={accent}
      strokeWidth={1.3}
      strokeOpacity={0.75}
    />
    <line
      x1={cx + r * 0.78}
      y1={cy + r * 0.45}
      x2={cx + r * 0.25}
      y2={cy - r * 0.84}
      stroke={accent}
      strokeWidth={1.3}
      strokeOpacity={0.75}
    />
    <text
      x={cx}
      y={cy + 3.5}
      textAnchor="middle"
      fill="var(--adw-fg)"
      className="font-sans text-[10px] font-bold"
    >
      {label}
    </text>
    {powerText && (
      <text
        x={cx + r + 8}
        y={cy + 3}
        textAnchor="start"
        fill="var(--adw-fg-muted)"
        className="font-mono text-[9.5px] font-semibold"
      >
        Ẇ {powerText}
      </text>
    )}
  </g>
);

const ValveSymbol: React.FC<{
  cx: number;
  cy: number;
  label?: string;
  labelSide?: 'left' | 'right';
}> = ({ cx, cy, label = 'Válv. Exp.', labelSide = 'left' }) => (
  <g>
    <polygon
      points={`${cx - 7},${cy - 13} ${cx},${cy} ${cx + 7},${cy - 13}`}
      fill="var(--adw-card-bg)"
      stroke="var(--adw-fg-muted)"
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
    <polygon
      points={`${cx - 7},${cy + 13} ${cx},${cy} ${cx + 7},${cy + 13}`}
      fill="var(--adw-card-bg)"
      stroke="var(--adw-fg-muted)"
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
    <text
      x={labelSide === 'left' ? cx - 12 : cx + 12}
      y={cy + 3}
      textAnchor={labelSide === 'left' ? 'end' : 'start'}
      fill="var(--adw-fg-muted)"
      className="font-sans text-[9.5px] font-medium"
    >
      {label}
    </text>
  </g>
);

const HeatExchangerBox: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  role: 'evap' | 'cond';
  heatText?: string;
}> = ({ x, y, w, h, title, role, heatText }) => {
  const isEvap = role === 'evap';
  const stroke = isEvap ? 'var(--adw-accent)' : 'var(--adw-orange)';
  const fill = isEvap ? 'var(--adw-accent-soft)' : 'var(--adw-warning-soft)';
  const textCol = isEvap ? 'var(--adw-accent-text)' : 'var(--adw-orange)';
  const midX = x + w / 2;
  const midY = y + h / 2;

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={9}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.8}
      />
      {/* Internal horizontal serpentine coil */}
      <path
        d={`M${x + 12} ${y + h * 0.25} L${x + w * 0.28} ${y + h * 0.75} L${x + w * 0.44} ${y + h * 0.25} L${x + w * 0.6} ${y + h * 0.75} L${x + w * 0.76} ${y + h * 0.25} L${x + w - 12} ${y + h * 0.75}`}
        fill="none"
        stroke={stroke}
        strokeOpacity={0.32}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x={x + 10}
        y={heatText ? midY - 14 : midY - 9}
        width={w - 20}
        height={heatText ? 28 : 18}
        rx={5}
        fill="var(--adw-card-bg)"
        fillOpacity={0.94}
      />
      <text
        x={midX}
        y={heatText ? midY - 2 : midY + 3.5}
        textAnchor="middle"
        fill={textCol}
        className="font-sans text-[10px] font-bold"
      >
        {title}
      </text>
      {heatText && (
        <text
          x={midX}
          y={midY + 9.5}
          textAnchor="middle"
          fill={textCol}
          className="font-mono text-[8.5px] font-semibold"
        >
          {isEvap ? 'Q̇₀' : 'Q̇c'} {heatText}
        </text>
      )}
      {/* Heat arrows: Q_c rejected UP from top Condenser; Q_0 absorbed UP into bottom Evaporator */}
      {isEvap ? (
        <g>
          <line
            x1={midX}
            y1={y + h + 26}
            x2={midX}
            y2={y + h + 5}
            stroke={textCol}
            strokeWidth={1.9}
          />
          <polygon
            points={`${midX - 3.5},${y + h + 9} ${midX},${y + h + 2} ${midX + 3.5},${y + h + 9}`}
            fill={textCol}
          />
        </g>
      ) : (
        <g>
          <line
            x1={midX}
            y1={y - 3}
            x2={midX}
            y2={Math.max(10, y - 24)}
            stroke={textCol}
            strokeWidth={1.9}
          />
          <polygon
            points={`${midX - 3.5},${Math.max(14, y - 20)} ${midX},${Math.max(7, y - 27)} ${midX + 3.5},${Math.max(14, y - 20)}`}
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
  activePointId,
  onSelectPoint,
  coolingCapacityKW,
  condenserHeatKW,
  shaftPowerKW,
}) => {
  const { unitSystem, siPressureUnit, pressureBasis } = useEngineering();
  const anchors = POINT_ANCHORS[architecture];
  const H = architecture === 'cascade' ? 376 : 316;

  // Combine LT and HT points cleanly when Cascade is active
  const displayPoints: CycleStatePoint[] = React.useMemo(() => {
    if (architecture !== 'cascade') return points;
    const htTagged = htPoints
      .filter((p) => p.id !== '2s')
      .map((p) => ({
        ...p,
        id: `${p.id}H`,
        label: `${p.id}H · AT`,
      }));
    return [...points, ...htTagged];
  }, [architecture, points, htPoints]);

  const activePoint = displayPoints.find((p) => p.id === activePointId) ?? null;

  const q0Disp =
    coolingCapacityKW !== undefined ? convertPowerFromKW(coolingCapacityKW, unitSystem) : null;
  const qcDisp =
    condenserHeatKW !== undefined ? convertPowerFromKW(condenserHeatKW, unitSystem) : null;
  const wDisp = shaftPowerKW !== undefined ? convertPowerFromKW(shaftPowerKW, unitSystem) : null;
  const pUnitLabel = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);
  const pNodeDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1;

  const isSingle = architecture === 'single' || architecture === 'transcritical';
  const isTranscritical = architecture === 'transcritical';

  return (
    <div className="adw-card overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs"
        style={{ borderBottom: '1px solid var(--adw-hairline)' }}
      >
        <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
          Esquemático Funcional P&amp;ID — Fluxo &amp; Pontos de Estado
        </span>
        <span className="font-mono text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
          {activePoint ? (
            <>
              <strong style={{ color: 'var(--adw-accent-text)' }}>{activePoint.label}</strong>
              {' · '}
              {convertTempFromC(activePoint.state.T_C, unitSystem).value.toFixed(1)}{' '}
              {unitSystem === 'IP' ? '°F' : '°C'}
              {' · '}
              {convertPressureFromBar(activePoint.state.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2)}{' '}
              {convertPressureFromBar(activePoint.state.P_bar, unitSystem, pressureBasis, siPressureUnit).unit}
            </>
          ) : (
            'Sentido anti-horário · Passe ou clique em um ponto para destacar estado e diagrama'
          )}
        </span>
      </div>

      <div className="px-3 pt-2 pb-1">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Esquemático P&ID do ciclo frigorífico no sentido anti-horário"
        >
          {/* 1) SINGLE & TRANSCRITICAL (Counter-Clockwise: Top Cond -> Left Valve -> Bottom Evap -> Right Comp) */}
          {isSingle && (
            <g>
              <Pipe
                d="M455 252 L635 252 L635 180"
                kind="vapor-lp"
                highlighted={activePointId === '1'}
              />
              <Pipe
                d="M635 136 L635 64 L455 64"
                kind="vapor-hp"
                highlighted={activePointId === '2'}
              />
              <Pipe
                d="M305 64 L125 64 L125 145"
                kind="liquid-hp"
                highlighted={activePointId === '3'}
              />
              <Pipe
                d="M125 171 L125 252 L305 252"
                kind="two-phase"
                highlighted={activePointId === '4'}
              />

              <FlowArrow x={505} y={252} dir="right" kind="vapor-lp" />
              <FlowArrow x={635} y={214} dir="up" kind="vapor-lp" />
              <FlowArrow x={635} y={102} dir="up" kind="vapor-hp" />
              <FlowArrow x={505} y={64} dir="left" kind="vapor-hp" />
              <FlowArrow x={260} y={64} dir="left" kind="liquid-hp" />
              <FlowArrow x={125} y={102} dir="down" kind="liquid-hp" />
              <FlowArrow x={125} y={214} dir="down" kind="two-phase" />
              <FlowArrow x={260} y={252} dir="right" kind="two-phase" />

              <HeatExchangerBox
                x={305}
                y={40}
                w={150}
                h={48}
                title={isTranscritical ? 'Gas Cooler' : 'Condensador'}
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={125} cy={158} />
              <HeatExchangerBox
                x={305}
                y={228}
                w={150}
                h={48}
                title="Evaporador"
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol
                cx={635}
                cy={158}
                label="COMP"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* 2) IHX (Internal Heat Exchanger — Counter-Clockwise) */}
          {architecture === 'ihx' && (
            <g>
              {/* Evap out (1a) -> IHX bottom pass -> Comp in (1) */}
              <Pipe
                d="M310 252 L340 252"
                kind="vapor-lp"
                highlighted={activePointId === '1a'}
              />
              <Pipe d="M310 252 L310 172 L420 172" kind="vapor-lp" />
              <Pipe
                d="M420 172 L460 172 L460 252 L635 252 L635 180"
                kind="vapor-lp"
                highlighted={activePointId === '1'}
              />
              {/* Comp out (2) -> Condenser right */}
              <Pipe
                d="M635 136 L635 64 L575 64"
                kind="vapor-hp"
                highlighted={activePointId === '2'}
              />
              {/* Condenser left (3) -> IHX top pass -> (3b) -> Left Valve -> (4) -> Evap */}
              <Pipe
                d="M455 64 L420 64 L420 144 L310 144"
                kind="liquid-hp"
                highlighted={activePointId === '3'}
              />
              <Pipe
                d="M310 144 L125 144 L125 185"
                kind="liquid-hp"
                highlighted={activePointId === '3b'}
              />
              <Pipe
                d="M125 211 L125 252 L190 252"
                kind="two-phase"
                highlighted={activePointId === '4'}
              />

              <FlowArrow x={495} y={252} dir="right" kind="vapor-lp" />
              <FlowArrow x={635} y={214} dir="up" kind="vapor-lp" />
              <FlowArrow x={635} y={102} dir="up" kind="vapor-hp" />
              <FlowArrow x={420} y={124} dir="down" kind="liquid-hp" />
              <FlowArrow x={265} y={144} dir="left" kind="liquid-hp" />
              <FlowArrow x={365} y={172} dir="right" kind="vapor-lp" />
              <FlowArrow x={158} y={252} dir="right" kind="two-phase" />

              {/* IHX Box */}
              <rect
                x={310}
                y={130}
                width={110}
                height={56}
                rx={9}
                fill="var(--adw-card-alt)"
                stroke="var(--adw-success)"
                strokeWidth={1.8}
              />
              <text
                x={365}
                y={162}
                textAnchor="middle"
                fill="var(--adw-success)"
                className="font-sans text-[10px] font-bold"
              >
                IHX Interno
              </text>
              <line
                x1={336}
                y1={147}
                x2={336}
                y2={169}
                stroke="var(--adw-orange)"
                strokeWidth={1.3}
                strokeDasharray="2 2"
              />
              <line
                x1={394}
                y1={147}
                x2={394}
                y2={169}
                stroke="var(--adw-orange)"
                strokeWidth={1.3}
                strokeDasharray="2 2"
              />

              <HeatExchangerBox
                x={455}
                y={40}
                w={120}
                h={48}
                title="Condensador"
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={125} cy={198} />
              <HeatExchangerBox
                x={190}
                y={228}
                w={120}
                h={48}
                title="Evaporador"
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol
                cx={635}
                cy={158}
                label="COMP"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* 3) TWO STAGE (Open Flash Tank — Counter-Clockwise) */}
          {architecture === 'two_stage' && (
            <g>
              <Pipe
                d="M455 252 L640 252 L640 225"
                kind="vapor-lp"
                highlighted={activePointId === '1'}
              />
              <Pipe
                d="M640 187 L640 174 L416 174"
                kind="vapor-ip"
                highlighted={activePointId === '2'}
              />
              <Pipe
                d="M416 130 L640 130 L640 129"
                kind="vapor-ip"
                highlighted={activePointId === '3'}
              />
              <Pipe
                d="M640 91 L640 64 L455 64"
                kind="vapor-hp"
                highlighted={activePointId === '4'}
              />
              <Pipe
                d="M305 64 L125 64 L125 87"
                kind="liquid-hp"
                highlighted={activePointId === '5'}
              />
              <Pipe
                d="M125 113 L125 136 L344 136"
                kind="two-phase"
                highlighted={activePointId === '6'}
              />
              <Pipe
                d="M380 194 L380 202 L125 202 L125 213"
                kind="vapor-ip"
                highlighted={activePointId === '7'}
              />
              <Pipe
                d="M125 239 L125 252 L305 252"
                kind="two-phase"
                highlighted={activePointId === '8'}
              />

              <FlowArrow x={595} y={252} dir="right" kind="vapor-lp" />
              <FlowArrow x={470} y={174} dir="left" kind="vapor-ip" />
              <FlowArrow x={595} y={130} dir="right" kind="vapor-ip" />
              <FlowArrow x={495} y={64} dir="left" kind="vapor-hp" />
              <FlowArrow x={265} y={64} dir="left" kind="liquid-hp" />
              <FlowArrow x={285} y={136} dir="right" kind="two-phase" />
              <FlowArrow x={285} y={202} dir="left" kind="vapor-ip" />
              <FlowArrow x={265} y={252} dir="right" kind="two-phase" />

              {/* Flash Tank Vessel */}
              <rect
                x={344}
                y={114}
                width={72}
                height={80}
                rx={14}
                fill="var(--adw-card-alt)"
                stroke="var(--adw-purple)"
                strokeWidth={1.8}
              />
              <path
                d="M345 158 L415 158 L415 180 Q415 193 402 193 L358 193 Q345 193 345 180 Z"
                fill="var(--adw-purple-soft)"
              />
              <text
                x={380}
                y={145}
                textAnchor="middle"
                fill="var(--adw-purple)"
                className="font-sans text-[9.5px] font-bold"
              >
                Flash Tank
              </text>

              <HeatExchangerBox
                x={305}
                y={40}
                w={150}
                h={48}
                title="Condensador"
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={125} cy={100} label="Válv. AP" />
              <ValveSymbol cx={125} cy={226} label="Válv. BP" />
              <HeatExchangerBox
                x={305}
                y={228}
                w={150}
                h={48}
                title="Evaporador"
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol cx={640} cy={206} r={19} label="BP" accent="var(--adw-accent)" />
              <CompressorSymbol
                cx={640}
                cy={110}
                r={19}
                label="AP"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* 4) TWO STAGE SUBCOOLER (Closed Economizer — Counter-Clockwise) */}
          {architecture === 'two_stage_subcooler' && (
            <g>
              <Pipe
                d="M455 252 L640 252 L640 225"
                kind="vapor-lp"
                highlighted={activePointId === '1'}
              />
              <Pipe
                d="M640 187 L640 174 L545 174 L545 130"
                kind="vapor-ip"
                highlighted={activePointId === '2'}
              />
              <Pipe
                d="M545 130 L640 130 L640 129"
                kind="vapor-ip"
                highlighted={activePointId === '3'}
              />
              <Pipe
                d="M640 91 L640 64 L515 64"
                kind="vapor-hp"
                highlighted={activePointId === '4'}
              />
              {/* Main liquid from Cond -> tee at x=335 -> Economizer lower pass -> Main Valve BP -> Evap */}
              <Pipe
                d="M385 64 L335 64 L335 170 L250 170"
                kind="liquid-hp"
                highlighted={activePointId === '5'}
              />
              <Pipe
                d="M250 170 L125 170 L125 199"
                kind="liquid-hp"
                highlighted={activePointId === '7'}
              />
              <Pipe
                d="M125 225 L125 252 L305 252"
                kind="two-phase"
                highlighted={activePointId === '8'}
              />
              {/* Bleed branch -> Bleed Valve -> Economizer upper pass -> AP suction */}
              <Pipe d="M335 64 L185 64 L185 91" kind="liquid-hp" />
              <Pipe
                d="M185 117 L185 144 L250 144"
                kind="two-phase"
                highlighted={activePointId === '6'}
              />
              <Pipe d="M300 132 L300 108 L545 108 L545 130" kind="vapor-ip" />

              <FlowArrow x={595} y={252} dir="right" kind="vapor-lp" />
              <FlowArrow x={580} y={174} dir="left" kind="vapor-ip" />
              <FlowArrow x={616} y={130} dir="right" kind="vapor-ip" />
              <FlowArrow x={540} y={64} dir="left" kind="vapor-hp" />
              <FlowArrow x={335} y={118} dir="down" kind="liquid-hp" />
              <FlowArrow x={445} y={108} dir="right" kind="vapor-ip" />
              <FlowArrow x={265} y={252} dir="right" kind="two-phase" />

              {/* Closed Economizer Box */}
              <rect
                x={250}
                y={132}
                width={100}
                height={52}
                rx={9}
                fill="var(--adw-card-alt)"
                stroke="var(--adw-success)"
                strokeWidth={1.8}
              />
              <text
                x={300}
                y={161}
                textAnchor="middle"
                fill="var(--adw-success)"
                className="font-sans text-[10px] font-bold"
              >
                Economizer
              </text>

              <HeatExchangerBox
                x={385}
                y={40}
                w={130}
                h={48}
                title="Condensador"
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={185} cy={104} label="Bleed" />
              <ValveSymbol cx={125} cy={212} label="Válv. BP" />
              <HeatExchangerBox
                x={305}
                y={228}
                w={150}
                h={48}
                title="Evaporador"
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol cx={640} cy={206} r={19} label="BP" accent="var(--adw-accent)" />
              <CompressorSymbol
                cx={640}
                cy={110}
                r={19}
                label="AP"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* 5) CASCADE (Stacked Counter-Clockwise Loops: AT Top + BT Bottom coupled in Cascade HX) */}
          {architecture === 'cascade' && (
            <g>
              {/* AT Loop (Top, Counter-Clockwise) */}
              <Pipe
                d="M465 172 L635 172 L635 133"
                kind="vapor-lp"
                highlighted={activePointId === '1H'}
              />
              <Pipe
                d="M635 95 L635 58 L455 58"
                kind="vapor-hp"
                highlighted={activePointId === '2H'}
              />
              <Pipe
                d="M305 58 L125 58 L125 101"
                kind="liquid-hp"
                highlighted={activePointId === '3H'}
              />
              <Pipe
                d="M125 127 L125 172 L295 172"
                kind="two-phase"
                highlighted={activePointId === '4H'}
              />

              {/* BT Loop (Bottom, Counter-Clockwise) */}
              <Pipe
                d="M455 318 L635 318 L635 281"
                kind="vapor-lp"
                highlighted={activePointId === '1L'}
              />
              <Pipe
                d="M635 243 L635 204 L465 204"
                kind="vapor-hp"
                highlighted={activePointId === '2L'}
              />
              <Pipe
                d="M295 204 L125 204 L125 249"
                kind="liquid-hp"
                highlighted={activePointId === '3L'}
              />
              <Pipe
                d="M125 275 L125 318 L305 318"
                kind="two-phase"
                highlighted={activePointId === '4L'}
              />

              {/* AT Flow Arrows */}
              <FlowArrow x={595} y={172} dir="right" kind="vapor-lp" />
              <FlowArrow x={495} y={58} dir="left" kind="vapor-hp" />
              <FlowArrow x={265} y={58} dir="left" kind="liquid-hp" />
              <FlowArrow x={265} y={172} dir="right" kind="two-phase" />

              {/* BT Flow Arrows */}
              <FlowArrow x={595} y={318} dir="right" kind="vapor-lp" />
              <FlowArrow x={495} y={204} dir="left" kind="vapor-hp" />
              <FlowArrow x={265} y={204} dir="left" kind="liquid-hp" />
              <FlowArrow x={265} y={318} dir="right" kind="two-phase" />

              {/* Center Cascade HX (Counter-Flow) */}
              <rect
                x={290}
                y={156}
                width={180}
                height={64}
                rx={10}
                fill="var(--adw-card-alt)"
                stroke="var(--adw-success)"
                strokeWidth={1.8}
              />
              <line
                x1={302}
                y1={188}
                x2={458}
                y2={188}
                stroke="var(--adw-success)"
                strokeDasharray="3 3"
                strokeOpacity={0.55}
              />
              <text
                x={380}
                y={180}
                textAnchor="middle"
                fill="var(--adw-success)"
                className="font-sans text-[10px] font-bold"
              >
                Trocador Cascata
              </text>
              <text
                x={302}
                y={175}
                textAnchor="start"
                fill="var(--adw-accent-text)"
                className="font-mono text-[8.5px] font-bold"
              >
                AT →
              </text>
              <text
                x={458}
                y={207}
                textAnchor="end"
                fill="var(--adw-orange)"
                className="font-mono text-[8.5px] font-bold"
              >
                ← BT
              </text>

              <HeatExchangerBox
                x={305}
                y={34}
                w={150}
                h={48}
                title="Cond. AT"
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={125} cy={114} label="Válv. AT" />
              <ValveSymbol cx={125} cy={262} label="Válv. BT" />
              <HeatExchangerBox
                x={305}
                y={294}
                w={150}
                h={48}
                title="Evap. BT"
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol cx={635} cy={114} r={19} label="C-AT" />
              <CompressorSymbol
                cx={635}
                cy={262}
                r={19}
                label="C-BT"
                accent="var(--adw-accent)"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* 6) FLOODED (Liquid Separator + Pump Overfeed — Counter-Clockwise) */}
          {architecture === 'flooded' && (
            <g>
              {/* Separator dry vapor top (1) -> Comp right */}
              <Pipe
                d="M215 114 L215 104 L548 104 L548 252 L635 252 L635 180"
                kind="vapor-lp"
                highlighted={activePointId === '1'}
              />
              {/* Comp out (2) -> Condenser top */}
              <Pipe
                d="M635 136 L635 64 L455 64"
                kind="vapor-hp"
                highlighted={activePointId === '2'}
              />
              {/* Condenser (3) -> Left Valve -> (4) -> Separator */}
              <Pipe
                d="M305 64 L125 64 L125 89"
                kind="liquid-hp"
                highlighted={activePointId === '3'}
              />
              <Pipe
                d="M125 115 L125 146 L185 146"
                kind="two-phase"
                highlighted={activePointId === '4'}
              />
              {/* Separator bottom (5) -> Pump -> (6) -> Flooded Evap bottom */}
              <Pipe
                d="M215 202 L215 252 L239 252"
                kind="vapor-ip"
                highlighted={activePointId === '5'}
              />
              <Pipe
                d="M271 252 L345 252"
                kind="liquid-hp"
                highlighted={activePointId === '6'}
              />
              {/* Flooded Evap wet return (7) -> Separator */}
              <Pipe
                d="M475 252 L502 252 L502 146 L245 146"
                kind="two-phase"
                highlighted={activePointId === '7'}
              />

              <FlowArrow x={410} y={104} dir="right" kind="vapor-lp" />
              <FlowArrow x={635} y={214} dir="up" kind="vapor-lp" />
              <FlowArrow x={505} y={64} dir="left" kind="vapor-hp" />
              <FlowArrow x={265} y={64} dir="left" kind="liquid-hp" />
              <FlowArrow x={215} y={243} dir="down" kind="vapor-ip" />
              <FlowArrow x={286} y={252} dir="right" kind="liquid-hp" />
              <FlowArrow x={332} y={146} dir="left" kind="two-phase" />

              {/* Vertical Liquid Separator */}
              <rect
                x={185}
                y={114}
                width={60}
                height={88}
                rx={12}
                fill="var(--adw-card-alt)"
                stroke="var(--adw-success)"
                strokeWidth={1.8}
              />
              <path
                d="M186 164 L244 164 L244 189 Q244 201 232 201 L198 201 Q186 201 186 189 Z"
                fill="var(--adw-accent-soft)"
              />
              <text
                x={215}
                y={152}
                textAnchor="middle"
                fill="var(--adw-success)"
                className="font-sans text-[9.5px] font-bold"
              >
                Separador
              </text>

              {/* Liquid Pump */}
              <circle
                cx={255}
                cy={252}
                r={16}
                fill="var(--adw-card-bg)"
                stroke="var(--adw-accent)"
                strokeWidth={1.8}
              />
              <polygon
                points="249,244 265,252 249,260"
                fill="none"
                stroke="var(--adw-accent)"
                strokeWidth={1.3}
              />
              <text
                x={255}
                y={231}
                textAnchor="middle"
                fill="var(--adw-fg-muted)"
                className="font-sans text-[9px] font-semibold"
              >
                Bomba
              </text>

              <HeatExchangerBox
                x={305}
                y={40}
                w={150}
                h={48}
                title="Condensador"
                role="cond"
                heatText={qcDisp ? `${qcDisp.value.toFixed(1)} ${qcDisp.unit}` : undefined}
              />
              <ValveSymbol cx={125} cy={102} />
              <HeatExchangerBox
                x={345}
                y={228}
                w={130}
                h={48}
                title="Evap. Inund."
                role="evap"
                heatText={q0Disp ? `${q0Disp.value.toFixed(1)} ${q0Disp.unit}` : undefined}
              />
              <CompressorSymbol
                cx={635}
                cy={158}
                label="COMP"
                powerText={wDisp ? `${wDisp.value.toFixed(1)} ${wDisp.unit}` : undefined}
              />
            </g>
          )}

          {/* Synchronized Interactive State Nodes + Live T/P Callouts */}
          {displayPoints.map((pt) => {
            const anchor = anchors[pt.id];
            if (!anchor) return null;
            const active = activePointId === pt.id;
            const tStr = `${convertTempFromC(pt.state.T_C, unitSystem).value.toFixed(0)}°`;
            const pVal = convertPressureFromBar(pt.state.P_bar, unitSystem, pressureBasis, siPressureUnit);
            const badgeText = `${tStr} · ${pVal.value.toFixed(pNodeDecimals)}`;

            const badgePos =
              anchor.placement === 'top'
                ? { x: anchor.x, y: anchor.y - 20, textAnchor: 'middle' as const }
                : anchor.placement === 'bottom'
                  ? { x: anchor.x, y: anchor.y + 25, textAnchor: 'middle' as const }
                  : anchor.placement === 'left'
                    ? { x: anchor.x - 15, y: anchor.y + 3, textAnchor: 'end' as const }
                    : { x: anchor.x + 15, y: anchor.y + 3, textAnchor: 'start' as const };

            return (
              <g
                key={pt.id}
                className="cursor-pointer"
                onMouseEnter={() => onSelectPoint(pt.id)}
                onMouseLeave={() => onSelectPoint(null)}
                onClick={() => onSelectPoint(active ? null : pt.id)}
              >
                {active && (
                  <circle
                    cx={anchor.x}
                    cy={anchor.y}
                    r={16}
                    fill="var(--adw-accent)"
                    fillOpacity={0.22}
                  />
                )}
                <circle
                  cx={anchor.x}
                  cy={anchor.y}
                  r={active ? 11.5 : 10}
                  fill={active ? 'var(--adw-accent)' : 'var(--adw-fg)'}
                  stroke="var(--adw-card-bg)"
                  strokeWidth={2}
                />
                <text
                  x={anchor.x}
                  y={anchor.y + 3.5}
                  textAnchor="middle"
                  fill="var(--adw-card-bg)"
                  className="font-mono text-[9.5px] font-bold"
                >
                  {pt.id}
                </text>
                <text
                  x={badgePos.x}
                  y={badgePos.y}
                  textAnchor={badgePos.textAnchor}
                  fill={active ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)'}
                  className="font-mono text-[9.5px] font-semibold"
                >
                  {badgeText}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Compact Color Legend */}
        <div
          className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-1.5 text-[10.5px]"
          style={{ borderColor: 'var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
        >
          <div className="flex flex-wrap items-center gap-3.5">
            {(
              [
                'vapor-lp',
                ...(architecture === 'two_stage' ||
                architecture === 'two_stage_subcooler' ||
                architecture === 'flooded'
                  ? (['vapor-ip'] as StreamKind[])
                  : []),
                'vapor-hp',
                'liquid-hp',
                'two-phase',
              ] as StreamKind[]
            ).map((k) => {
              const st = STREAM_STYLE[k];
              const label =
                k === 'vapor-ip' && architecture === 'flooded' ? 'Líquido BP (Bomba)' : st.label;
              return (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-4"
                    style={{
                      borderTop: `2.5px ${st.dashed ? 'dashed' : 'solid'} ${st.color}`,
                    }}
                  />
                  <span>{label}</span>
                </span>
              );
            })}
          </div>
          <span className="font-mono text-[10px]">
            Nós: {unitSystem === 'IP' ? '°F' : '°C'} · {pUnitLabel}
          </span>
        </div>
      </div>
    </div>
  );
};
