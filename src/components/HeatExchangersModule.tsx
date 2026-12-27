import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { REFRIGERANT_LIST } from '../thermo/refrigerants';
import { SECONDARY_FLUID_LIST, SecondaryFluidId } from '../thermo/secondaryFluids';
import {
  ExchangerType,
  FOULING_DEFAULTS_M2KW,
  FlowConfig,
  HeatExchangerInput,
  solveHeatExchanger,
} from '../thermo/heatExchangers';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertAreaFromM2,
  convertDeltaTFromK,
  convertMassFlowFromKgH,
  convertPowerFromKW,
  convertTempFromC,
  convertUFromWm2K,
  convertVolFlowFromM3H,
} from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSpinRow,
  AdwUnitSpinRow,
} from './AdwWidgets';
import {
  arrowToObstacle,
  placeFlowArrowsWithDiagnostics,
} from './diagram/flowArrows';

export type VisualFlowInsetMode = 'counterflow' | 'parallel' | 'crossflow';

/**
 * Discrete schematic inset representing the REAL spatial flow orientation
 * (separate from the 1D normalized thermal profile T(x)).
 */
export const FlowDirectionInset: React.FC<{
  mode: VisualFlowInsetMode;
  refLabel: string;
  secLabel: string;
}> = ({ mode, refLabel, secLabel }) => {
  const title =
    mode === 'counterflow'
      ? 'Contracorrente'
      : mode === 'parallel'
        ? 'Fluxo paralelo'
        : 'Fluxo cruzado (90°)';

  return (
    <div
      data-testid="hx-flow-inset"
      data-inset-mode={mode}
      className="inline-flex items-center gap-2.5 rounded-lg px-2.5 py-1.5"
      style={{
        backgroundColor: 'var(--adw-card-alt)',
        border: '1px solid var(--adw-hairline)',
      }}
    >
      <svg width="64" height="40" viewBox="0 0 64 40" role="img" aria-label={`Esquema de direção física: ${title}`}>
        <rect x="10" y="6" width="44" height="28" rx="4" fill="var(--adw-card-bg)" stroke="var(--adw-border)" strokeWidth="1" />
        {mode === 'crossflow' ? (
          <>
            {/* Secondary horizontal left -> right */}
            <line x1="4" y1="20" x2="54" y2="20" stroke="var(--adw-accent)" strokeWidth="2.1" />
            <polygon points="59,20 52,16 52,24" fill="var(--adw-accent)" data-inset-arrow="secondary" />
            {/* Refrigerant perpendicular top -> bottom */}
            <line x1="32" y1="1" x2="32" y2="33" stroke="var(--adw-orange)" strokeWidth="2.1" />
            <polygon points="32,39 28,32 36,32" fill="var(--adw-orange)" data-inset-arrow="refrigerant" />
          </>
        ) : (
          <>
            {/* Secondary horizontal left -> right */}
            <line x1="6" y1="14" x2="52" y2="14" stroke="var(--adw-accent)" strokeWidth="2.1" />
            <polygon points="58,14 51,10.5 51,17.5" fill="var(--adw-accent)" data-inset-arrow="secondary" />
            {/* Refrigerant: opposite (counterflow) or same (parallel) */}
            {mode === 'counterflow' ? (
              <>
                <line x1="58" y1="26" x2="12" y2="26" stroke="var(--adw-orange)" strokeWidth="2.1" />
                <polygon points="6,26 13,22.5 13,29.5" fill="var(--adw-orange)" data-inset-arrow="refrigerant" />
              </>
            ) : (
              <>
                <line x1="6" y1="26" x2="52" y2="26" stroke="var(--adw-orange)" strokeWidth="2.1" />
                <polygon points="58,26 51,22.5 51,29.5" fill="var(--adw-orange)" data-inset-arrow="refrigerant" />
              </>
            )}
          </>
        )}
      </svg>
      <div className="flex flex-col text-[10px] leading-tight">
        <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
          {title}
        </span>
        <span style={{ color: 'var(--adw-orange)' }}>Refr.: {refLabel}</span>
        <span style={{ color: 'var(--adw-accent-text)' }}>Sec.: {secLabel}</span>
      </div>
    </div>
  );
};

const TYPE_OPTIONS: Array<{ id: ExchangerType; label: string; defaultU: number }> = [
  { id: 'plate_evap', label: 'Evaporador a Placas (BPHE)', defaultU: 2200 },
  { id: 'plate_cond', label: 'Condensador a Placas (BPHE)', defaultU: 2600 },
  { id: 'evaporator_air', label: 'Evaporador Aletado (Ar Forçado)', defaultU: 38 },
  { id: 'condenser_air', label: 'Condensador Aletado (Ar)', defaultU: 45 },
];

const W = 760;
const H = 300;
const PAD = { top: 24, right: 24, bottom: 38, left: 52 };
const PW = W - PAD.left - PAD.right;
const PH = H - PAD.top - PAD.bottom;

export const HeatExchangersModule: React.FC = () => {
  const { unitSystem, hxSeed, coolpropTick } = useEngineering();
  const [input, setInput] = useState<HeatExchangerInput>({
    type: 'plate_evap',
    refrigerantId: 'R449A',
    heatDutyKW: 55,
    tRefSatC: -10,
    secondaryMedium: 'pg',
    concentrationPct: 35,
    secInletTempC: -2,
    secOutletTempC: -6,
    overallU_Wm2K: 2200,
    foulingResistanceM2KW: FOULING_DEFAULTS_M2KW.plate_evap,
    flowConfig: 'counterflow',
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!hxSeed) return;
    setInput((prev) => ({
      ...prev,
      refrigerantId: hxSeed.refrigerantId,
      type: hxSeed.type,
      heatDutyKW: Number(Math.max(1, hxSeed.heatDutyKW).toFixed(2)),
      tRefSatC: hxSeed.tRefSatC,
      secInletTempC: Math.round((hxSeed.tRefSatC + 8) * 10) / 10,
      secOutletTempC: Math.round((hxSeed.tRefSatC + 4) * 10) / 10,
    }));
  }, [hxSeed]);

  const deferredInput = useDeferredValue(input);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  const out = useMemo(() => solveHeatExchanger(deferredInput), [deferredInput, coolpropTick]);

  const chart = useMemo(() => {
    if (out.profile.length < 2) return null;
    const temps = out.profile.flatMap((p) => [p.tRefrigerantC, p.tSecondaryC]);
    const tMin = Math.floor(Math.min(...temps) - 3);
    const tMax = Math.ceil(Math.max(...temps) + 3);
    const mapX = (f: number) => PAD.left + f * PW;
    const mapY = (t: number) => PAD.top + PH - ((t - tMin) / Math.max(1, tMax - tMin)) * PH;

    const dRef = out.profile
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.fraction).toFixed(1)},${mapY(p.tRefrigerantC).toFixed(1)}`)
      .join(' ');
    const dSec = out.profile
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.fraction).toFixed(1)},${mapY(p.tSecondaryC).toFixed(1)}`)
      .join(' ');

    const refFlowPts = (
      input.flowConfig === 'counterflow' ? [...out.profile].reverse() : out.profile
    ).map((p) => ({ x: mapX(p.fraction), y: mapY(p.tRefrigerantC) }));
    const secFlowPts = out.profile.map((p) => ({ x: mapX(p.fraction), y: mapY(p.tSecondaryC) }));

    const HX_ARROW_POLYGON = [
      { x: -6.8, y: -5.2 },
      { x: 7.2, y: 0 },
      { x: -6.8, y: 5.2 },
      { x: -4.0, y: 0 },
    ] as const;
    const plotBounds = { x: PAD.left + 4, y: PAD.top + 4, w: PW - 8, h: PH - 8 };
    const refRes = placeFlowArrowsWithDiagnostics(refFlowPts, [], {
      id: 'hx-ref',
      bounds: plotBounds,
      maxArrows: 1,
      endPadding: 44,
      symbolPolygon: HX_ARROW_POLYGON,
      strokeWidth: 2.5,
      haloPad: 0.5,
      fullScale: 1.0,
      compactScale: 0.8,
      minReadableScale: 0.62,
      minClearance: 0.1,
      minSegmentLength: 14,
      allowCallout: true,
    });
    const refObs = refRes.arrows.map((a, idx) => arrowToObstacle(a, `hx-ref-arr-${idx}`, 28));
    const secRes = placeFlowArrowsWithDiagnostics(secFlowPts, refObs, {
      id: 'hx-sec',
      bounds: plotBounds,
      maxArrows: 1,
      endPadding: 44,
      symbolPolygon: HX_ARROW_POLYGON,
      strokeWidth: 2.5,
      haloPad: 0.5,
      fullScale: 1.0,
      compactScale: 0.8,
      minReadableScale: 0.62,
      minClearance: 0.1,
      minSegmentLength: 14,
      allowCallout: true,
    });
    const failedDiagCount = [refRes, secRes].filter((r) => r.status !== 'placed').length;

    return { tMin, tMax, dRef, dSec, mapX, mapY, refArrows: refRes.arrows, secArrows: secRes.arrows, failedDiagCount };
  }, [out.profile, input.flowConfig]);

  const hovered = hoverIdx !== null && out.profile[hoverIdx] ? out.profile[hoverIdx] : null;

  const update = <K extends keyof HeatExchangerInput>(key: K, val: HeatExchangerInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: val }));

  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const dTUnit = unitSystem === 'IP' ? '°R' : 'K';

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup title="Equipamento &amp; Fluidos">
          <AdwComboRow
            id="hx-type"
            label="Tipo de Trocador"
            value={input.type}
            onChange={(v) => {
              const t = v as ExchangerType;
              const meta = TYPE_OPTIONS.find((x) => x.id === t)!;
              const isAir = t.endsWith('air');
              const isEvap = t.includes('evap');
              setInput((prev) => ({
                ...prev,
                type: t,
                overallU_Wm2K: meta.defaultU,
                foulingResistanceM2KW: FOULING_DEFAULTS_M2KW[t],
                secondaryMedium: isAir
                  ? 'air'
                  : prev.secondaryMedium === 'air'
                    ? 'water'
                    : prev.secondaryMedium,
                tRefSatC: isEvap ? -10 : 40,
                secInletTempC: isEvap ? (isAir ? 2 : -2) : 30,
                secOutletTempC: isEvap ? (isAir ? -3 : -6) : 35,
                flowConfig: isAir ? 'crossflow' : 'counterflow',
              }));
            }}
            options={TYPE_OPTIONS.map((t) => ({ value: t.id, label: t.label }))}
          />
          <AdwComboRow
            id="hx-ref"
            label="Refrigerante"
            value={input.refrigerantId}
            onChange={(v) => update('refrigerantId', v)}
            options={REFRIGERANT_LIST.map((r) => ({
              value: r.id,
              label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})`,
            }))}
          />
          <AdwComboRow
            id="hx-sec"
            label="Meio Secundário"
            value={input.secondaryMedium}
            onChange={(v) => update('secondaryMedium', v as 'air' | SecondaryFluidId)}
            options={[
              { value: 'air', label: 'Ar Seco / Úmido' },
              ...SECONDARY_FLUID_LIST.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />
          <AdwComboRow
            id="hx-flowcfg"
            label="Arranjo de Fluxo"
            value={input.flowConfig}
            onChange={(v) => update('flowConfig', v as FlowConfig)}
            options={[
              { value: 'counterflow', label: 'Contracorrente' },
              { value: 'crossflow', label: 'Fluxo Cruzado' },
            ]}
          />
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Condições Térmicas &amp; Coeficiente U">
          <AdwUnitSpinRow
            id="hx-duty"
            quantity="power"
            label="Carga Térmica Q"
            step={5}
            min={1}
            max={5000}
            value={input.heatDutyKW}
            onChange={(v) => update('heatDutyKW', v)}
          />
          <AdwUnitSpinRow
            id="hx-tsat"
            quantity="temp"
            ariaLabel="Temperatura de Saturação do Refrigerante"
            label={
              <span>
                <Sym base="T" sub="sat" /> Refrigerante
              </span>
            }
            step={0.5}
            min={-45}
            max={65}
            value={input.tRefSatC}
            onChange={(v) => update('tRefSatC', v)}
          />
          <AdwUnitSpinRow
            id="hx-tin"
            quantity="temp"
            ariaLabel="Temperatura Entrada Secundário"
            label={
              <span>
                <Sym base="T" sub="ent" /> Secundário
              </span>
            }
            step={0.5}
            min={-35}
            max={60}
            value={input.secInletTempC}
            onChange={(v) => update('secInletTempC', v)}
          />
          <AdwUnitSpinRow
            id="hx-tout"
            quantity="temp"
            ariaLabel="Temperatura Saída Secundário"
            label={
              <span>
                <Sym base="T" sub="saí" /> Secundário
              </span>
            }
            step={0.5}
            min={-35}
            max={65}
            value={input.secOutletTempC}
            onChange={(v) => update('secOutletTempC', v)}
          />
          <AdwUnitSpinRow
            id="hx-u"
            quantity="uValue"
            label="Coeficiente Global U"
            hint={{
              title: 'Coeficiente global de troca térmica',
              body: 'Valores típicos: BPHE água/salmoura 1800–3200 W/(m²·K); serpentinas aletadas a ar 30–55 W/(m²·K). O cálculo desconta automaticamente o fator de incrustação (fouling).',
            }}
            step={50}
            min={15}
            max={6000}
            value={input.overallU_Wm2K}
            onChange={(v) => update('overallU_Wm2K', v)}
          />
          <AdwSpinRow
            id="hx-fouling"
            label="Fator de Incrustação (Rf)"
            subtitle={`Padrão TEMA/ASHRAE: ${(FOULING_DEFAULTS_M2KW[input.type] * 10000).toFixed(2)}×10⁻⁴`}
            unit="×10⁻⁴ m²·K/W"
            step={0.1}
            min={0}
            max={20}
            value={Number((input.foulingResistanceM2KW * 10000).toFixed(2))}
            onChange={(v) => update('foulingResistanceM2KW', Math.max(0, v) / 10000)}
          />
        </AdwPreferencesGroup>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        {!out.valid && (
          <AdwBanner tone="error">
            Configuração inválida ou termicamente inviável para dimensionamento. Revise as direções de temperatura, pinch, incrustação ou efetividade requerida.
          </AdwBanner>
        )}
        {out.warnings.length > 0 && <AdwBanner tone="warning">{out.warnings.join(' ')}</AdwBanner>}
        {out.crossflowNote && <AdwBanner tone="info">{out.crossflowNote}</AdwBanner>}
        {out.isApproximate && (
          <div
            className="rounded-xl px-3.5 py-2 text-[11.5px] font-medium"
            style={{
              backgroundColor: 'var(--adw-warning-soft)',
              color: 'var(--adw-warning)',
              border: '1px solid var(--adw-hairline)',
            }}
          >
            Modelo aproximado: envolve perfil linear de glide zeotrópico, correlação polinomial de fluido secundário ou propriedade aproximada.
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <AdwMetricTile
            highlight={out.valid}
            label="Área de Troca Requerida"
            value={
              out.requiredAreaM2 !== null
                ? convertAreaFromM2(out.requiredAreaM2, unitSystem).value.toFixed(2)
                : 'N/D'
            }
            unit={
              out.requiredAreaM2 !== null
                ? convertAreaFromM2(out.requiredAreaM2, unitSystem).unit
                : undefined
            }
            detail={
              out.uaRequiredKWK !== null
                ? `UA = ${(unitSystem === 'IP' ? out.uaRequiredKWK * 1.89563 : out.uaRequiredKWK).toFixed(2)} ${unitSystem === 'IP' ? 'kBTU/h·°F' : 'kW/K'} · ${convertPowerFromKW(input.heatDutyKW, unitSystem).value.toFixed(1)} ${unitSystem === 'IP' ? 'TR' : 'kW'}`
                : 'Dimensionamento indisponível'
            }
          />
          <AdwMetricTile
            label="LMTD Efetivo"
            value={
              out.effectiveLmtdK !== null
                ? convertDeltaTFromK(out.effectiveLmtdK, unitSystem).value.toFixed(2)
                : 'N/D'
            }
            unit={out.effectiveLmtdK !== null ? dTUnit : undefined}
            detail={`F = ${out.correctionFactorF !== null ? out.correctionFactorF.toFixed(2) : 'N/D'} · Pinch ${convertDeltaTFromK(out.pinchK, unitSystem).value.toFixed(1)} ${dTUnit}`}
          />
          <AdwMetricTile
            label="Vazão Secundário"
            value={
              out.secVolFlowM3H !== null
                ? convertVolFlowFromM3H(out.secVolFlowM3H, unitSystem).value.toFixed(1)
                : 'N/D'
            }
            unit={out.secVolFlowM3H !== null ? (unitSystem === 'IP' ? 'CFM' : 'm³/h') : undefined}
            detail={
              <span>
                {out.secMassFlowKgS !== null
                  ? unitSystem === 'IP'
                    ? `${convertMassFlowFromKgH(out.secMassFlowKgS * 3600, unitSystem).value.toFixed(0)} lb/h`
                    : `${out.secMassFlowKgS.toFixed(2)} kg/s`
                  : 'Vazão N/D'}{' '}
                · <Sym base="c" sub="p" /> {(unitSystem === 'IP' ? out.secCpKJKgK * 0.238846 : out.secCpKJKgK).toFixed(2)}
              </span>
            }
          />
          <AdwMetricTile
            label="Efetividade (ε-NTU)"
            value={out.effectivenessPct !== null ? out.effectivenessPct.toFixed(1) : 'N/D'}
            unit={out.effectivenessPct !== null ? '%' : undefined}
            detail={
              <span>
                NTU = {out.ntu !== null ? out.ntu.toFixed(2) : 'N/D'} · <Sym base="C" sub="r" /> = {out.capacityRateRatioCr.toFixed(2)} ·{' '}
                <Sym base="U" sub="ef" />{' '}
                {out.effectiveU_Wm2K !== null
                  ? `${convertUFromWm2K(out.effectiveU_Wm2K, unitSystem).value.toFixed(unitSystem === 'IP' ? 1 : 0)} ${convertUFromWm2K(out.effectiveU_Wm2K, unitSystem).unit}`
                  : 'N/D'}
              </span>
            }
          />
        </div>

        {out.glideK > 0.15 && (
          <div
            className="rounded-xl px-3.5 py-2 font-mono text-[11.5px] tabular-nums"
            style={{
              backgroundColor: 'var(--adw-accent-soft)',
              color: 'var(--adw-accent-text)',
              border: '1px solid var(--adw-hairline)',
            }}
          >
            Perfil zeotrópico ({input.refrigerantId}): entrada {convertTempFromC(out.tRefInC, unitSystem).value.toFixed(1)} {tUnit} → saída {convertTempFromC(out.tRefOutC, unitSystem).value.toFixed(1)} {tUnit} (glide {out.glideK.toFixed(2)} K)
          </div>
        )}

        <div className="adw-card overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
            style={{ borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
              Perfil Térmico ao Longo do Trocador (T vs. Fração de Carga Q)
            </span>
            <div className="flex flex-wrap items-center gap-4 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <svg width="20" height="10" aria-hidden="true">
                  <line x1="0" y1="5" x2="20" y2="5" stroke="var(--adw-orange)" strokeWidth="2.2" />
                  <polygon
                    points={input.flowConfig === 'counterflow' ? '6,1.5 1,5 6,8.5' : '14,1.5 19,5 14,8.5'}
                    fill="var(--adw-orange)"
                  />
                </svg>
                Refrigerante ({input.refrigerantId})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="20" height="10" aria-hidden="true">
                  <line x1="0" y1="5" x2="20" y2="5" stroke="var(--adw-accent)" strokeWidth="2.2" />
                  <polygon points="14,1.5 19,5 14,8.5" fill="var(--adw-accent)" />
                </svg>
                Fluido Secundário
              </span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--adw-fg-subtle)' }}>
                {input.flowConfig === 'counterflow' ? 'Contracorrente (sentidos opostos)' : 'Fluxo cruzado (perfil 1D)'}
              </span>
            </div>
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px]"
            style={{ backgroundColor: 'var(--adw-card-alt)', borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <span data-testid="hx-profile-convention" style={{ color: 'var(--adw-fg-muted)' }}>
              Coordenada normalizada do perfil térmico — não representa a geometria espacial do escoamento.
            </span>
            <FlowDirectionInset
              mode={input.flowConfig}
              refLabel={input.refrigerantId}
              secLabel={
                input.secondaryMedium === 'air'
                  ? 'Ar'
                  : SECONDARY_FLUID_LIST.find((f) => f.id === input.secondaryMedium)?.name ?? 'Sec.'
              }
            />
          </div>

          <div className="p-3">
            {chart ? (
            <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              data-hx-diagnostics-failed={chart.failedDiagCount}
              onMouseMove={(e) => {
                if (!svgRef.current) return;
                const rect = svgRef.current.getBoundingClientRect();
                const svgX = ((e.clientX - rect.left) * W) / Math.max(1, rect.width);
                if (svgX < PAD.left || svgX > PAD.left + PW) {
                  setHoverIdx(null);
                  return;
                }
                const fHover = (svgX - PAD.left) / PW;
                let best = 0;
                let bestDist = Infinity;
                out.profile.forEach((pt, idx) => {
                  const d = Math.abs(pt.fraction - fHover);
                  if (d < bestDist) {
                    bestDist = d;
                    best = idx;
                  }
                });
                setHoverIdx(best);
              }}
              onMouseLeave={() => setHoverIdx(null)}
              className="h-auto w-full select-none cursor-crosshair"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const y = PAD.top + PH - f * PH;
                const val = convertTempFromC(chart.tMin + f * (chart.tMax - chart.tMin), unitSystem).value;
                return (
                  <g key={`hy-${f}`}>
                    <line x1={PAD.left} y1={y} x2={PAD.left + PW} y2={y} stroke="var(--adw-hairline)" />
                    <text x={PAD.left - 8} y={y + 4} textAnchor="end" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                      {val.toFixed(0)}{tUnit}
                    </text>
                  </g>
                );
              })}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const x = chart.mapX(f);
                return (
                  <g key={`hx-${f}`}>
                    <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PH} stroke="var(--adw-hairline)" />
                    <text x={x} y={PAD.top + PH + 16} textAnchor="middle" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                      {(f * 100).toFixed(0)}%
                    </text>
                  </g>
                );
              })}

              <path d={chart.dRef} data-process-id="hx-ref" fill="none" stroke="var(--adw-orange)" strokeWidth={2.5} />
              <path d={chart.dSec} data-process-id="hx-sec" fill="none" stroke="var(--adw-accent)" strokeWidth={2.5} />

              {chart.refArrows.map((a, idx) => (
                <g
                  key={`ref-arr-${idx}`}
                  data-hx-arrow="refrigerant"
                  data-flow-arrow="hx-ref"
                  data-process-id="hx-ref"
                  data-arrow-kind="hx-profile"
                  data-arrow-placement={a.placement}
                  data-flow-config={input.flowConfig}
                  data-arrow-angle={a.angleDeg.toFixed(1)}
                  data-arrow-scale={a.scale.toFixed(2)}
                  data-arrow-status="placed"
                  transform={`translate(${a.x.toFixed(1)},${a.y.toFixed(1)}) rotate(${a.angleDeg.toFixed(1)}) scale(${a.scale.toFixed(2)})`}
                  pointerEvents="none"
                >
                  <polygon
                    points="-6.8,-5.2 7.2,0 -6.8,5.2 -4.0,0"
                    fill="var(--adw-orange)"
                    stroke="var(--adw-card-bg)"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  />
                </g>
              ))}

              {chart.secArrows.map((a, idx) => (
                <g
                  key={`sec-arr-${idx}`}
                  data-hx-arrow="secondary"
                  data-flow-arrow="hx-sec"
                  data-process-id="hx-sec"
                  data-arrow-kind="hx-profile"
                  data-arrow-placement={a.placement}
                  data-flow-config={input.flowConfig}
                  data-arrow-angle={a.angleDeg.toFixed(1)}
                  data-arrow-scale={a.scale.toFixed(2)}
                  data-arrow-status="placed"
                  transform={`translate(${a.x.toFixed(1)},${a.y.toFixed(1)}) rotate(${a.angleDeg.toFixed(1)}) scale(${a.scale.toFixed(2)})`}
                  pointerEvents="none"
                >
                  <polygon
                    points="-6.8,-5.2 7.2,0 -6.8,5.2 -4.0,0"
                    fill="var(--adw-accent)"
                    stroke="var(--adw-card-bg)"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  />
                </g>
              ))}

              {hovered && (
                <g pointerEvents="none">
                  <line
                    x1={chart.mapX(hovered.fraction)}
                    y1={PAD.top}
                    x2={chart.mapX(hovered.fraction)}
                    y2={PAD.top + PH}
                    stroke="var(--adw-fg-subtle)"
                    strokeDasharray="3 3"
                  />
                  <circle cx={chart.mapX(hovered.fraction)} cy={chart.mapY(hovered.tRefrigerantC)} r={4.5} fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth={1.8} />
                  <circle cx={chart.mapX(hovered.fraction)} cy={chart.mapY(hovered.tSecondaryC)} r={4.5} fill="var(--adw-accent)" stroke="var(--adw-card-bg)" strokeWidth={1.8} />
                </g>
              )}

              <rect x={PAD.left} y={PAD.top} width={PW} height={PH} fill="none" stroke="var(--adw-border)" />
            </svg>

            <div
              className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums"
              style={{ borderTop: '1px solid var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
            >
              {hovered ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                    Q = {(hovered.fraction * 100).toFixed(0)}%
                  </span>
                  <span>
                    <Sym base="T" sub="ref" /> = {convertTempFromC(hovered.tRefrigerantC, unitSystem).value.toFixed(1)} {tUnit}
                  </span>
                  <span>
                    <Sym base="T" sub="sec" /> = {convertTempFromC(hovered.tSecondaryC, unitSystem).value.toFixed(1)} {tUnit}
                  </span>
                  <span>
                    ΔT local = {convertDeltaTFromK(Math.abs(hovered.tSecondaryC - hovered.tRefrigerantC), unitSystem).value.toFixed(1)} {dTUnit}
                  </span>
                </div>
              ) : (
                <span className="font-sans text-[11.5px]">
                  Passe o cursor sobre o perfil para inspecionar o gradiente térmico (ΔT) e aproximação ao pinch.
                </span>
              )}
            </div>
            </>
            ) : (
              <div className="py-10 text-center text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
                Perfil térmico indisponível para a configuração atual.
              </div>
            )}
          </div>
        </div>

        <AdwPreferencesGroup title="Premissas &amp; Limitações do Modelo" collapsible defaultOpen={false}>
          <div className="p-3.5 space-y-1.5 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
            {out.assumptions.map((a) => (
              <div key={a}>• {a}</div>
            ))}
          </div>
        </AdwPreferencesGroup>
      </div>
    </div>
  );
};
