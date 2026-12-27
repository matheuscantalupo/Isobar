import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import {
  PRODUCT_CATALOG,
  TransientSimInput,
  simulateTransientCooldown,
} from '../thermo/coldRoomLoad';
import { useEngineering } from '../context/EngineeringContext';
import { convertDeltaTFromK, convertTempFromC, downloadCsvFile } from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwSpinRow,
  AdwUnitSpinRow,
} from './AdwWidgets';

const W = 780;
const H = 330;
const PAD = { top: 24, right: 24, bottom: 38, left: 52 };
const PW = W - PAD.left - PAD.right;
const PH = H - PAD.top - PAD.bottom;

export const TransientModule: React.FC = () => {
  const { unitSystem } = useEngineering();
  const [input, setInput] = useState<TransientSimInput>({
    roomVolumeM3: 168,
    initialRoomTempC: 15,
    targetRoomTempC: -18,
    ambientTempC: 32,
    uaRoomKWK: 0.045,
    productMassKg: 3500,
    productId: 'beef',
    initialProductTempC: 6,
    evapNominalCapacityKW: 16,
    productUaKWK: 0.55,
    durationHours: 36,
  });

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const deferredInput = useDeferredValue(input);
  const out = useMemo(() => simulateTransientCooldown(deferredInput), [deferredInput]);
  const update = <K extends keyof TransientSimInput>(k: K, v: TransientSimInput[K]) =>
    setInput((p) => ({ ...p, [k]: v }));

  const chart = useMemo(() => {
    const temps = out.series.flatMap((p) => [p.tRoomC, p.tProductC]);
    const tMin = Math.floor(Math.min(...temps, deferredInput.targetRoomTempC) - 2);
    const tMax = Math.ceil(Math.max(...temps) + 2);
    const maxH = Math.max(2, deferredInput.durationHours);

    const mapX = (h: number) => PAD.left + (h / maxH) * PW;
    const mapY = (t: number) => PAD.top + PH - ((t - tMin) / Math.max(1, tMax - tMin)) * PH;

    const dRoom = out.series
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.hour).toFixed(1)},${mapY(p.tRoomC).toFixed(1)}`)
      .join(' ');
    const dProd = out.series
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.hour).toFixed(1)},${mapY(p.tProductC).toFixed(1)}`)
      .join(' ');

    return { tMin, tMax, maxH, dRoom, dProd, mapX, mapY };
  }, [out.series, deferredInput.durationHours, deferredInput.targetRoomTempC]);

  const hovered = hoverIdx !== null && out.series[hoverIdx] ? out.series[hoverIdx] : null;
  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const dTUnit = unitSystem === 'IP' ? '°R' : 'K';

  const handleExportCsv = () => {
    downloadCsvFile(
      `isobar-transiente-${deferredInput.productId}.csv`,
      ['Hora [h]', `T_ar_camara [${tUnit}]`, `T_produto [${tUnit}]`],
      out.series.map((s) => [
        s.hour.toFixed(1),
        convertTempFromC(s.tRoomC, unitSystem).value.toFixed(2),
        convertTempFromC(s.tProductC, unitSystem).value.toFixed(2),
      ])
    );
  };

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup title="Produto &amp; Carga Térmica Inicial">
          <AdwComboRow
            id="tr-prod"
            label="Produto"
            value={input.productId}
            onChange={(v) => update('productId', v)}
            options={PRODUCT_CATALOG.map((p) => ({
              value: p.id,
              label: `${p.name} (Congel. ${convertTempFromC(p.freezingPointC, unitSystem).value.toFixed(1)} ${tUnit})`,
            }))}
          />
          <AdwUnitSpinRow id="tr-mass" quantity="mass" label="Massa de Produto" step={250} min={50} max={100000} value={input.productMassKg} onChange={(v) => update('productMassKg', v)} />
          <AdwUnitSpinRow id="tr-evap" quantity="power" label="Cap. Evaporador" step={1} min={1} max={1000} value={input.evapNominalCapacityKW} onChange={(v) => update('evapNominalCapacityKW', v)} />
          <AdwUnitSpinRow id="tr-troom0" quantity="temp" label="T Inicial Ar Câmara" step={1} min={-20} max={45} value={input.initialRoomTempC} onChange={(v) => update('initialRoomTempC', v)} />
          <AdwUnitSpinRow id="tr-tprod0" quantity="temp" label="T Inicial Produto" step={1} min={-20} max={45} value={input.initialProductTempC} onChange={(v) => update('initialProductTempC', v)} />
          <AdwUnitSpinRow id="tr-target" quantity="temp" label="Setpoint Câmara" step={1} min={-40} max={20} value={input.targetRoomTempC} onChange={(v) => update('targetRoomTempC', v)} />
          <AdwSpinRow id="tr-dur" label="Horizonte Simulação" unit="h" step={6} min={6} max={72} value={input.durationHours} onChange={(v) => update('durationHours', v)} />
          <AdwSliderRow
            id="tr-ua"
            label="Troca Convectiva Produto (UA)"
            hint={{
              title: 'Condutância térmica superficial (UA)',
              body: 'Representa a facilidade com que o produto troca calor com o ar (embalagem, velocidade do ar e geometria de empilhamento). Caixas fechadas em paletes têm UA muito menor que peças soltas.',
            }}
            valueLabel={
              unitSystem === 'IP'
                ? `${(input.productUaKWK * 1.89563).toFixed(2)} kBTU/h·°F`
                : `${input.productUaKWK.toFixed(2)} kW/K`
            }
            min={0.1}
            max={2.0}
            step={0.05}
            value={input.productUaKWK}
            onChange={(v) => update('productUaKWK', v)}
          />
        </AdwPreferencesGroup>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <AdwBanner tone={out.convergence.converged ? 'success' : 'warning'}>
          Convergência numérica (Δt = {out.convergence.stepMinutesUsed} min vs. {out.convergence.comparedStepMinutes} min): Δmáx ar = {out.convergence.maxRoomTempDiffK.toFixed(3)} K · Δmáx produto = {out.convergence.maxProductTempDiffK.toFixed(3)} K
          {out.convergence.timeToTargetRoomDiffH !== null ? ` · Δt_ar = ${out.convergence.timeToTargetRoomDiffH.toFixed(2)} h` : ''}
          {out.convergence.timeToTargetDiffH !== null ? ` · Δt_prod = ${out.convergence.timeToTargetDiffH.toFixed(2)} h` : ''}.
        </AdwBanner>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <AdwMetricTile
            label="Pull-Down da Câmara"
            value={out.timeToTargetRoomHours !== null ? `${out.timeToTargetRoomHours.toFixed(1)} h` : 'Não atingido'}
            detail={`Alvo ${convertTempFromC(deferredInput.targetRoomTempC, unitSystem).value.toFixed(0)} ${tUnit}`}
          />
          <AdwMetricTile
            label="Resfriamento do Produto"
            value={out.timeToTargetProductHours !== null ? `${out.timeToTargetProductHours.toFixed(1)} h` : `> ${deferredInput.durationHours} h`}
            detail={`Até ${convertTempFromC(out.targetProductTempCUsed, unitSystem).value.toFixed(0)} ${tUnit}`}
          />
          <AdwMetricTile
            highlight
            label="T Final do Produto"
            value={convertTempFromC(out.finalProductTempC, unitSystem).value.toFixed(1)}
            unit={tUnit}
            detail={`Após ${deferredInput.durationHours} h`}
          />
          <AdwMetricTile
            label="T Final do Ar Câmara"
            value={convertTempFromC(out.finalRoomTempC, unitSystem).value.toFixed(1)}
            unit={tUnit}
            detail={`ΔT prod–ar ${convertDeltaTFromK(out.finalProductTempC - out.finalRoomTempC, unitSystem).value.toFixed(1)} ${dTUnit}`}
          />
        </div>

        <div className="adw-card overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
            style={{ borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
              Evolução Temporal da Temperatura (Produto vs. Ar da Câmara)
            </span>
            <div className="flex items-center gap-4 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4" style={{ backgroundColor: 'var(--adw-orange)' }} />
                Produto
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4" style={{ backgroundColor: 'var(--adw-accent)' }} />
                Ar da Câmara
              </span>
              <button
                type="button"
                onClick={handleExportCsv}
                className="adw-no-print inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--adw-card-alt)',
                  color: 'var(--adw-fg)',
                  border: '1px solid var(--adw-hairline)',
                }}
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          <div className="p-3">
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
                const hrHover = ((svgX - PAD.left) / PW) * chart.maxH;
                let best = 0;
                let bestDist = Infinity;
                out.series.forEach((pt, idx) => {
                  const d = Math.abs(pt.hour - hrHover);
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
                  <g key={`ty-${f}`}>
                    <line x1={PAD.left} y1={y} x2={PAD.left + PW} y2={y} stroke="var(--adw-hairline)" />
                    <text x={PAD.left - 8} y={y + 4} textAnchor="end" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                      {val.toFixed(0)}{tUnit}
                    </text>
                  </g>
                );
              })}

              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const hr = f * chart.maxH;
                const x = chart.mapX(hr);
                return (
                  <g key={`tx-${f}`}>
                    <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PH} stroke="var(--adw-hairline)" />
                    <text x={x} y={PAD.top + PH + 16} textAnchor="middle" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                      {hr.toFixed(0)}h
                    </text>
                  </g>
                );
              })}

              <line
                x1={PAD.left}
                y1={chart.mapY(deferredInput.targetRoomTempC)}
                x2={PAD.left + PW}
                y2={chart.mapY(deferredInput.targetRoomTempC)}
                stroke="var(--adw-success)"
                strokeDasharray="4 4"
                strokeWidth={1.3}
              />

              <path d={chart.dRoom} fill="none" stroke="var(--adw-accent)" strokeWidth={2.4} />
              <path d={chart.dProd} fill="none" stroke="var(--adw-orange)" strokeWidth={2.6} />

              {hovered && (
                <g>
                  <line
                    x1={chart.mapX(hovered.hour)}
                    y1={PAD.top}
                    x2={chart.mapX(hovered.hour)}
                    y2={PAD.top + PH}
                    stroke="var(--adw-fg-subtle)"
                    strokeDasharray="3 3"
                  />
                  <circle cx={chart.mapX(hovered.hour)} cy={chart.mapY(hovered.tRoomC)} r={4.5} fill="var(--adw-accent)" stroke="var(--adw-card-bg)" strokeWidth={1.8} />
                  <circle cx={chart.mapX(hovered.hour)} cy={chart.mapY(hovered.tProductC)} r={4.5} fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth={1.8} />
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
                    t = {hovered.hour.toFixed(1)} h
                  </span>
                  <span>
                    <Sym base="T" sub="prod" /> = {convertTempFromC(hovered.tProductC, unitSystem).value.toFixed(1)} {tUnit}
                  </span>
                  <span>
                    <Sym base="T" sub="ar" /> = {convertTempFromC(hovered.tRoomC, unitSystem).value.toFixed(1)} {tUnit}
                  </span>
                  <span>
                    ΔT = {convertDeltaTFromK(hovered.tProductC - hovered.tRoomC, unitSystem).value.toFixed(1)} {dTUnit}
                  </span>
                </div>
              ) : (
                <span className="font-sans text-[11.5px]">
                  Passe o cursor sobre a simulação para inspecionar temperatura instantânea do ar e do produto.
                </span>
              )}
            </div>
          </div>
        </div>

        <AdwPreferencesGroup title="Premissas &amp; Limitações do Modelo Transiente" collapsible defaultOpen={false}>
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
