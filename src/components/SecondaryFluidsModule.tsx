import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  SECONDARY_FLUID_LIST,
  SECONDARY_FLUIDS,
  SecondaryFluidInput,
  computeSecondaryFluidProperties,
  generateSecondaryFluidCurve,
} from '../thermo/secondaryFluids';
import { useEngineering } from '../context/EngineeringContext';
import { convertDeltaTFromK, convertTempFromC, convertVelocityFromMS } from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

const W = 760;
const H = 310;
const PAD = { top: 24, right: 24, bottom: 38, left: 56 };
const PW = W - PAD.left - PAD.right;
const PH = H - PAD.top - PAD.bottom;

export const SecondaryFluidsModule: React.FC = () => {
  const { unitSystem } = useEngineering();
  const [input, setInput] = useState<SecondaryFluidInput>({
    fluidId: 'eg',
    concentrationPct: 35,
    temperatureC: -10,
    flowRateM3H: 8.5,
    pipeIdMm: 40,
  });

  const deferredInput = useDeferredValue(input);
  const spec = SECONDARY_FLUIDS[deferredInput.fluidId];
  const props = useMemo(() => computeSecondaryFluidProperties(deferredInput), [deferredInput]);
  const curve = useMemo(
    () => generateSecondaryFluidCurve(deferredInput.fluidId, deferredInput.concentrationPct),
    [deferredInput.fluidId, deferredInput.concentrationPct]
  );
  const [metric, setMetric] = useState<'viscosity' | 'cp'>('viscosity');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const chartGeometry = useMemo(() => {
    if (curve.length < 2) return null;
    const tMin = curve[0].temperatureC;
    const tMax = curve[curve.length - 1].temperatureC;
    const vals = curve.map((p) => (metric === 'viscosity' ? p.viscosityMPaS : p.cpKJKgK));
    const vMin = metric === 'viscosity' ? 0 : Math.floor(Math.min(...vals) * 10) / 10 - 0.1;
    const vMax = Math.max(...vals) * 1.12;
    const mapX = (t: number) => PAD.left + ((t - tMin) / Math.max(1, tMax - tMin)) * PW;
    const mapY = (v: number) => PAD.top + PH - ((v - vMin) / Math.max(0.1, vMax - vMin)) * PH;
    const d = curve
      .map((p, idx) => {
        const val = metric === 'viscosity' ? p.viscosityMPaS : p.cpKJKgK;
        return `${idx === 0 ? 'M' : 'L'}${mapX(p.temperatureC).toFixed(1)},${mapY(val).toFixed(1)}`;
      })
      .join(' ');
    const curVal = metric === 'viscosity' ? props.viscosityMPaS : props.cpKJKgK;
    return {
      tMin,
      tMax,
      vMin,
      vMax,
      d,
      cx: mapX(Math.min(tMax, Math.max(tMin, deferredInput.temperatureC))),
      cy: mapY(curVal),
      mapX,
      mapY,
    };
  }, [curve, metric, props, deferredInput.temperatureC]);

  const hoveredPoint = hoverIdx !== null && curve[hoverIdx] ? curve[hoverIdx] : null;

  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const dTUnit = unitSystem === 'IP' ? '°R' : 'K';

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup
          title="Fluido Secundário &amp; Salmoura"
          description={`${spec.description} · ${props.modelReference}`}
        >
          <AdwComboRow
            id="brine-fluid"
            label="Meio Secundário"
            value={input.fluidId}
            onChange={(val) => {
              const id = val as SecondaryFluidInput['fluidId'];
              const s = SECONDARY_FLUIDS[id];
              setInput((prev) => ({
                ...prev,
                fluidId: id,
                concentrationPct: s.defaultConcPct,
                temperatureC: id === 'water' ? Math.max(5, prev.temperatureC) : prev.temperatureC,
              }));
            }}
            options={SECONDARY_FLUID_LIST.map((f) => ({ value: f.id, label: f.name }))}
          />
          {input.fluidId !== 'water' && (
            <AdwSliderRow
              id="brine-conc"
              label="Concentração em Massa"
              hint={{
                title: 'Compromisso anticongelante vs. bombeamento',
                body: 'Concentrações excessivas de glicol reduzem o calor específico e aumentam fortemente a viscosidade dinâmica a baixas temperaturas, elevando o custo de bombeamento.',
              }}
              valueLabel={`${input.concentrationPct.toFixed(0)}%`}
              min={spec.minConcPct}
              max={spec.maxConcPct}
              step={1}
              value={input.concentrationPct}
              onChange={(v) => setInput((p) => ({ ...p, concentrationPct: v }))}
            />
          )}
          <AdwSliderRow
            id="brine-temp"
            label="Temperatura de Operação"
            valueLabel={`${convertTempFromC(input.temperatureC, unitSystem).value.toFixed(1)} ${tUnit}`}
            min={-35}
            max={40}
            step={0.5}
            value={input.temperatureC}
            onChange={(v) => setInput((p) => ({ ...p, temperatureC: v }))}
          />
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Escoamento na Tubulação">
          <AdwUnitSpinRow
            id="brine-flow"
            quantity="volFlow"
            label="Vazão Volumétrica"
            step={0.5}
            min={0.2}
            max={500}
            value={input.flowRateM3H}
            onChange={(v) => setInput((p) => ({ ...p, flowRateM3H: v }))}
          />
          <AdwUnitSpinRow
            id="brine-id"
            quantity="diameter"
            label="Diâmetro Interno"
            step={2}
            min={8}
            max={300}
            value={input.pipeIdMm}
            onChange={(v) => setInput((p) => ({ ...p, pipeIdMm: v }))}
          />
        </AdwPreferencesGroup>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <AdwBanner tone="info">
          <strong>Modelo aproximado — correlação polinomial:</strong> propriedades calculadas por polinômios paramétricos inspirados em Melinder/ASHRAE (não equação de estado Helmholtz).
        </AdwBanner>
        {props.isFrozen && (
          <AdwBanner tone="error">
            Atenção: temperatura ({convertTempFromC(deferredInput.temperatureC, unitSystem).value.toFixed(1)} {tUnit}) igual ou inferior ao ponto de congelamento (
            {convertTempFromC(props.freezingPointC, unitSystem).value.toFixed(1)} {tUnit}). Aumente a concentração da solução.
          </AdwBanner>
        )}
        {(!props.valid || props.outOfRange) && !props.isFrozen && (
          <AdwBanner tone="warning">
            <strong>Fora da faixa validada / condição inválida:</strong>{' '}
            {props.rangeWarnings.join(' ')}
            {props.effectiveConcentrationPct !== deferredInput.concentrationPct &&
              ` (concentração efetiva: ${props.effectiveConcentrationPct.toFixed(1)}%)`}
            {props.effectiveTemperatureC !== deferredInput.temperatureC &&
              ` (temperatura efetiva: ${props.effectiveTemperatureC.toFixed(1)} °C)`}
          </AdwBanner>
        )}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <AdwMetricTile
            highlight
            label="Ponto de Congelamento"
            value={convertTempFromC(props.freezingPointC, unitSystem).value.toFixed(1)}
            unit={tUnit}
            detail={`Margem ${convertDeltaTFromK(deferredInput.temperatureC - props.freezingPointC, unitSystem).value.toFixed(1)} ${dTUnit}`}
          />
          <AdwMetricTile
            label={
              <span>
                Calor Específico (<Sym base="c" sub="p" />)
              </span>
            }
            value={
              unitSystem === 'IP'
                ? (props.cpKJKgK * 0.238846).toFixed(3)
                : props.cpKJKgK.toFixed(3)
            }
            unit={unitSystem === 'IP' ? 'BTU/(lb·°F)' : 'kJ/kg·K'}
            detail={
              unitSystem === 'IP'
                ? `ρ = ${(props.densityKgM3 * 0.062428).toFixed(2)} lb/ft³`
                : `ρ = ${props.densityKgM3.toFixed(1)} kg/m³`
            }
          />
          <AdwMetricTile
            label="Viscosidade Dinâmica"
            value={props.viscosityMPaS.toFixed(2)}
            unit={unitSystem === 'IP' ? 'cP' : 'mPa·s'}
            detail={`Pr = ${props.prandtl.toFixed(1)} · k = ${props.thermalConductivityWMK.toFixed(3)} W/m·K`}
          />
          <AdwMetricTile
            label="Perda de Carga"
            value={
              props.pressureDropKPaPerM !== null
                ? unitSystem === 'IP'
                  ? (props.pressureDropKPaPerM * 4.4218).toFixed(2)
                  : props.pressureDropKPaPerM.toFixed(2)
                : 'N/D'
            }
            unit={
              props.pressureDropKPaPerM !== null
                ? unitSystem === 'IP'
                  ? 'psi/100ft'
                  : 'kPa/m'
                : undefined
            }
            detail={
              props.velocityMS !== null
                ? `v = ${convertVelocityFromMS(props.velocityMS, unitSystem).value.toFixed(unitSystem === 'IP' ? 0 : 2)} ${convertVelocityFromMS(props.velocityMS, unitSystem).unit} · ${props.regime}`
                : `Escoamento indisponível · ${props.regime}`
            }
          />
        </div>

        <div className="adw-card overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
            style={{ borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <span className="text-[12.5px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
              Curva Térmica vs. Temperatura — {spec.name}{' '}
              <span className="font-normal text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                (correlação polinomial)
              </span>
            </span>
            <AdwViewSwitcher
              value={metric}
              onChange={(v) => setMetric(v as 'viscosity' | 'cp')}
              items={[
                { id: 'viscosity', label: unitSystem === 'IP' ? 'Viscosidade [cP]' : 'Viscosidade [mPa·s]' },
                { id: 'cp', label: unitSystem === 'IP' ? 'Calor Esp. [BTU/lb·°F]' : 'Calor Esp. [kJ/kg·K]' },
              ]}
            />
          </div>

          <div className="p-3">
            {chartGeometry && (
              <>
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${W} ${H}`}
                  onMouseMove={(e) => {
                    if (!svgRef.current) return;
                    const rect = svgRef.current.getBoundingClientRect();
                    const svgX = ((e.clientX - rect.left) * W) / Math.max(1, rect.width);
                    if (svgX < PAD.left || svgX > PAD.left + PW) {
                      setHoverIdx(null);
                      return;
                    }
                    const tHover =
                      chartGeometry.tMin + ((svgX - PAD.left) / PW) * (chartGeometry.tMax - chartGeometry.tMin);
                    let best = 0;
                    let bestDist = Infinity;
                    curve.forEach((pt, idx) => {
                      const d = Math.abs(pt.temperatureC - tHover);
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
                    const raw = chartGeometry.vMin + f * (chartGeometry.vMax - chartGeometry.vMin);
                    const disp = metric === 'cp' && unitSystem === 'IP' ? raw * 0.238846 : raw;
                    return (
                      <g key={`gy-${f}`}>
                        <line x1={PAD.left} y1={y} x2={PAD.left + PW} y2={y} stroke="var(--adw-hairline)" />
                        <text x={PAD.left - 8} y={y + 4} textAnchor="end" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                          {disp.toFixed(metric === 'cp' ? 2 : 1)}
                        </text>
                      </g>
                    );
                  })}

                  {[-30, -20, -10, 0, 10, 20, 30, 40].map((t) => {
                    if (t < chartGeometry.tMin || t > chartGeometry.tMax) return null;
                    const x = chartGeometry.mapX(t);
                    return (
                      <g key={`gx-${t}`}>
                        <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PH} stroke="var(--adw-hairline)" />
                        <text x={x} y={PAD.top + PH + 16} textAnchor="middle" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                          {Math.round(convertTempFromC(t, unitSystem).value)}{tUnit}
                        </text>
                      </g>
                    );
                  })}

                  <path d={chartGeometry.d} fill="none" stroke="var(--adw-accent)" strokeWidth={2.5} strokeLinejoin="round" />
                  <circle cx={chartGeometry.cx} cy={chartGeometry.cy} r={5.5} fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth={2} />

                  {hoveredPoint && (
                    <g>
                      <line
                        x1={chartGeometry.mapX(hoveredPoint.temperatureC)}
                        y1={PAD.top}
                        x2={chartGeometry.mapX(hoveredPoint.temperatureC)}
                        y2={PAD.top + PH}
                        stroke="var(--adw-fg-subtle)"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={chartGeometry.mapX(hoveredPoint.temperatureC)}
                        cy={chartGeometry.mapY(metric === 'viscosity' ? hoveredPoint.viscosityMPaS : hoveredPoint.cpKJKgK)}
                        r={4.5}
                        fill="var(--adw-accent)"
                        stroke="var(--adw-card-bg)"
                        strokeWidth={1.8}
                      />
                    </g>
                  )}

                  <rect x={PAD.left} y={PAD.top} width={PW} height={PH} fill="none" stroke="var(--adw-border)" />
                </svg>

                <div
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums"
                  style={{ borderTop: '1px solid var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
                >
                  {hoveredPoint ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                        T = {convertTempFromC(hoveredPoint.temperatureC, unitSystem).value.toFixed(1)} {tUnit}
                      </span>
                      <span>
                        μ = {hoveredPoint.viscosityMPaS.toFixed(2)} {unitSystem === 'IP' ? 'cP' : 'mPa·s'}
                      </span>
                      <span>
                        cp = {(unitSystem === 'IP' ? hoveredPoint.cpKJKgK * 0.238846 : hoveredPoint.cpKJKgK).toFixed(3)}{' '}
                        {unitSystem === 'IP' ? 'BTU/(lb·°F)' : 'kJ/(kg·K)'}
                      </span>
                      <span>
                        ρ = {(unitSystem === 'IP' ? hoveredPoint.densityKgM3 * 0.062428 : hoveredPoint.densityKgM3).toFixed(1)}{' '}
                        {unitSystem === 'IP' ? 'lb/ft³' : 'kg/m³'}
                      </span>
                    </div>
                  ) : (
                    <span className="font-sans text-[11.5px]">
                      Passe o cursor sobre a curva para consultar viscosidade, calor específico e massa específica por temperatura.
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
