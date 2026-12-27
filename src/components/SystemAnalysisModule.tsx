import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { REFRIGERANT_LIST } from '../thermo/refrigerants';
import {
  CLIMATE_PROFILES,
  ClimatePresetId,
  CompressorModelInput,
  SeasonalInput,
  solveCompressorPoint,
  solveSeasonalAnalysis,
} from '../thermo/systemAnalysis';
import { useEngineering } from '../context/EngineeringContext';
import { convertPowerFromKW, convertTempFromC, convertVolFlowFromM3H, downloadCsvFile } from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwSpinRow,
  AdwSwitchRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

const CW = 760;
const CH = 250;
const CPAD = { top: 20, right: 24, bottom: 36, left: 54 };
const CPW = CW - CPAD.left - CPAD.right;
const CPH = CH - CPAD.top - CPAD.bottom;

export const SystemAnalysisModule: React.FC = () => {
  const { unitSystem, coolpropTick } = useEngineering();
  const [subTab, setSubTab] = useState<'compressor' | 'seasonal'>('compressor');

  const [compInput, setCompInput] = useState<CompressorModelInput>({
    refrigerantId: 'R448A',
    displacementM3H: 52,
    rpmRatioPct: 100,
    clearancePct: 4,
    etaIsentropicBase: 0.72,
    etaMechElec: 0.9,
    tEvapC: -10,
    tCondC: 40,
    pGasCoolerBar: 95,
    superheatK: 6,
    subcoolK: 3,
  });

  const [seasInput, setSeasInput] = useState<SeasonalInput>({
    refrigerantId: 'R448A',
    climateId: 'sp_sudeste',
    designCoolingKW: 55,
    tEvapC: -10,
    minCondTempC: 22,
    condenserApproachK: 10,
    fixedHeadCondC: 44,
    pGasCoolerBar: 95,
    etaIsentropic: 0.72,
    inverterVfd: true,
    electricityCostPerKWh: 0.85,
    gridCo2KgPerKWh: 0.09,
  });

  const [compChartMetric, setCompChartMetric] = useState<'q0' | 'cop' | 'power'>('q0');
  const [compHoverIdx, setCompHoverIdx] = useState<number | null>(null);
  const compSvgRef = useRef<SVGSVGElement | null>(null);

  const deferredCompInput = useDeferredValue(compInput);
  const deferredSeasInput = useDeferredValue(seasInput);

  const compOut = useMemo(
    () => (subTab === 'compressor' ? solveCompressorPoint(deferredCompInput) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [subTab, deferredCompInput, coolpropTick]
  );
  const seasOut = useMemo(
    () => (subTab === 'seasonal' ? solveSeasonalAnalysis(deferredSeasInput) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [subTab, deferredSeasInput, coolpropTick]
  );

  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const qUnit = unitSystem === 'IP' ? 'TR' : 'kW';

  const compChart = useMemo(() => {
    if (!compOut || compOut.envelope.length < 2) return null;
    const rows = compOut.envelope;
    const tMin = rows[0].tEvapC;
    const tMax = rows[rows.length - 1].tEvapC;
    const getVal = (r: (typeof rows)[number]) =>
      compChartMetric === 'q0'
        ? convertPowerFromKW(r.coolingCapacityKW, unitSystem).value
        : compChartMetric === 'cop'
          ? r.cop
          : r.elecPowerKW;
    const vals = rows.map(getVal);
    const vMin = compChartMetric === 'cop' ? 0 : 0;
    const vMax = Math.max(0.5, ...vals) * 1.15;
    const mapX = (t: number) => CPAD.left + ((t - tMin) / Math.max(1, tMax - tMin)) * CPW;
    const mapY = (v: number) => CPAD.top + CPH - ((v - vMin) / Math.max(0.1, vMax - vMin)) * CPH;
    const d = rows
      .map((r, i) => `${i === 0 ? 'M' : 'L'}${mapX(r.tEvapC).toFixed(1)},${mapY(getVal(r)).toFixed(1)}`)
      .join(' ');
    const curY =
      compChartMetric === 'q0'
        ? convertPowerFromKW(compOut.coolingCapacityKW, unitSystem).value
        : compChartMetric === 'cop'
          ? compOut.cop
          : compOut.elecPowerKW;
    return { rows, tMin, tMax, vMin, vMax, d, mapX, mapY, getVal, curX: mapX(deferredCompInput.tEvapC), curY: mapY(curY) };
  }, [compOut, compChartMetric, unitSystem, deferredCompInput.tEvapC]);

  const compHovered =
    compChart && compHoverIdx !== null && compChart.rows[compHoverIdx] ? compChart.rows[compHoverIdx] : null;

  const handleExportEnvelopeCsv = () => {
    if (!compOut) return;
    downloadCsvFile(
      `isobar-compressor-${compInput.refrigerantId}.csv`,
      [`T_evap [${tUnit}]`, `Q0 [${qUnit}]`, 'Potência Elétrica [kW]', 'COP', 'eta_vol [%]', `T_descarga [${tUnit}]`],
      compOut.envelope.map((row) => [
        convertTempFromC(row.tEvapC, unitSystem).value.toFixed(1),
        convertPowerFromKW(row.coolingCapacityKW, unitSystem).value.toFixed(2),
        row.elecPowerKW.toFixed(2),
        row.cop.toFixed(2),
        row.volumetricEfficiencyPct.toFixed(1),
        convertTempFromC(row.dischargeTempC, unitSystem).value.toFixed(1),
      ])
    );
  };

  const handleExportSeasonalCsv = () => {
    if (!seasOut) return;
    downloadCsvFile(
      `isobar-sazonal-${seasInput.refrigerantId}-${seasInput.climateId}.csv`,
      [`T_amb [${tUnit}]`, 'Horas/Ano', `T_cond [${tUnit}]`, 'Fator Carga [%]', 'COP Bin', 'Energia [kWh]'],
      seasOut.bins.map((b) => [
        convertTempFromC(b.ambientTempC, unitSystem).value.toFixed(1),
        b.hours,
        convertTempFromC(b.tCondC, unitSystem).value.toFixed(1),
        (b.loadRatio * 100).toFixed(0),
        b.copSystem.toFixed(2),
        b.energyKWh.toFixed(0),
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 adw-no-print">
        <AdwViewSwitcher
          value={subTab}
          onChange={(v) => setSubTab(v as 'compressor' | 'seasonal')}
          items={[
            { id: 'compressor', label: 'Curvas & Envelope de Compressor' },
            { id: 'seasonal', label: 'Análise Energética Anual (8760 h)' },
          ]}
        />
      </div>

      {subTab === 'compressor' && compOut ? (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
            <AdwPreferencesGroup title="Parâmetros do Compressor">
              <AdwComboRow
                id="cmp-ref"
                label="Refrigerante"
                value={compInput.refrigerantId}
                onChange={(v) => setCompInput((p) => ({ ...p, refrigerantId: v }))}
                options={REFRIGERANT_LIST.map((r) => ({ value: r.id, label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})` }))}
              />
              <AdwUnitSpinRow
                id="cmp-disp"
                quantity="volFlow"
                label="Deslocamento Nominal"
                step={2}
                min={2}
                max={2000}
                value={compInput.displacementM3H}
                onChange={(v) => setCompInput((p) => ({ ...p, displacementM3H: v }))}
              />
              <AdwSpinRow
                id="cmp-clr"
                label="Espaço Nocivo (Clearance)"
                hint={{
                  title: 'Volume morto do cilindro',
                  body: 'Fração do volume varrido que permanece aprisionada ao final do curso de descarga. Aumenta a reexpansão quando a razão de compressão cresce, reduzindo a eficiência volumétrica.',
                }}
                unit="%"
                step={0.5}
                min={1}
                max={10}
                value={compInput.clearancePct}
                onChange={(v) => setCompInput((p) => ({ ...p, clearancePct: v }))}
              />
              <AdwSliderRow
                id="cmp-rpm"
                label="Rotação (Inversor VFD)"
                valueLabel={`${compInput.rpmRatioPct}%`}
                min={40}
                max={120}
                step={5}
                value={compInput.rpmRatioPct}
                onChange={(v) => setCompInput((p) => ({ ...p, rpmRatioPct: v }))}
              />
              <AdwUnitSpinRow
                id="cmp-te"
                quantity="temp"
                ariaLabel="Temperatura de Evaporação"
                label={
                  <span>
                    <Sym base="T" sub="evap" /> (Evaporação)
                  </span>
                }
                step={1}
                min={-45}
                max={20}
                value={compInput.tEvapC}
                onChange={(v) => setCompInput((p) => ({ ...p, tEvapC: v }))}
              />
              <AdwUnitSpinRow
                id="cmp-tc"
                quantity="temp"
                ariaLabel="Temperatura de Condensação"
                label={
                  <span>
                    <Sym base="T" sub="cond" /> (Condensação)
                  </span>
                }
                step={1}
                min={15}
                max={65}
                value={compInput.tCondC}
                onChange={(v) => setCompInput((p) => ({ ...p, tCondC: v }))}
              />
              {compInput.refrigerantId === 'R744' && (
                <AdwSpinRow
                  id="cmp-pgc"
                  label="Pressão Gas Cooler (CO₂)"
                  unit="bar"
                  step={1}
                  min={78}
                  max={135}
                  value={compInput.pGasCoolerBar ?? 95}
                  onChange={(v) => setCompInput((p) => ({ ...p, pGasCoolerBar: v }))}
                />
              )}
            </AdwPreferencesGroup>
          </aside>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <AdwMetricTile
                highlight
                label="Capacidade Frigorífica"
                value={convertPowerFromKW(compOut.coolingCapacityKW, unitSystem).value.toFixed(2)}
                unit={qUnit}
                detail={
                  <span>
                    <Sym base="Q" sub="cond" /> {convertPowerFromKW(compOut.condenserHeatKW, unitSystem).value.toFixed(1)} {qUnit}
                  </span>
                }
              />
              <AdwMetricTile
                label="Potência Elétrica"
                value={compOut.elecPowerKW.toFixed(2)}
                unit="kW"
                detail={`Eixo ${compOut.shaftPowerKW.toFixed(2)} kW`}
              />
              <AdwMetricTile
                label="Eficiência Volumétrica"
                value={compOut.volumetricEfficiencyPct.toFixed(1)}
                unit="%"
                detail={
                  <span>
                    <Sym base="r" sub="p" /> = {compOut.pressureRatio.toFixed(2)}
                  </span>
                }
              />
              <AdwMetricTile
                label="COP / Descarga"
                value={compOut.cop.toFixed(2)}
                detail={
                  <span>
                    <Sym base="T" sub="desc" /> {convertTempFromC(compOut.dischargeTempC, unitSystem).value.toFixed(1)} {tUnit} ·{' '}
                    {convertVolFlowFromM3H(compInput.displacementM3H * (compInput.rpmRatioPct / 100), unitSystem).value.toFixed(0)}{' '}
                    {convertVolFlowFromM3H(1, unitSystem).unit}
                  </span>
                }
              />
            </div>

            {compChart && (
              <div className="adw-card overflow-hidden">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  style={{ borderBottom: '1px solid var(--adw-hairline)' }}
                >
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                    Curva de Desempenho do Compressor ({compInput.refrigerantId} · {compInput.rpmRatioPct}% RPM)
                  </span>
                  <AdwViewSwitcher
                    value={compChartMetric}
                    onChange={(v) => setCompChartMetric(v as 'q0' | 'cop' | 'power')}
                    items={[
                      { id: 'q0', label: `Q₀ [${qUnit}]` },
                      { id: 'cop', label: 'COP' },
                      { id: 'power', label: 'Potência [kW]' },
                    ]}
                  />
                </div>
                <div className="p-3">
                  <svg
                    ref={compSvgRef}
                    viewBox={`0 0 ${CW} ${CH}`}
                    onMouseMove={(e) => {
                      if (!compSvgRef.current) return;
                      const rect = compSvgRef.current.getBoundingClientRect();
                      const svgX = ((e.clientX - rect.left) * CW) / Math.max(1, rect.width);
                      if (svgX < CPAD.left || svgX > CPAD.left + CPW) {
                        setCompHoverIdx(null);
                        return;
                      }
                      const tHover =
                        compChart.tMin + ((svgX - CPAD.left) / CPW) * (compChart.tMax - compChart.tMin);
                      let best = 0;
                      let bestDist = Infinity;
                      compChart.rows.forEach((r, idx) => {
                        const d = Math.abs(r.tEvapC - tHover);
                        if (d < bestDist) {
                          bestDist = d;
                          best = idx;
                        }
                      });
                      setCompHoverIdx(best);
                    }}
                    onMouseLeave={() => setCompHoverIdx(null)}
                    className="h-auto w-full select-none cursor-crosshair"
                  >
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                      const y = CPAD.top + CPH - f * CPH;
                      const v = compChart.vMin + f * (compChart.vMax - compChart.vMin);
                      return (
                        <g key={`cy-${f}`}>
                          <line x1={CPAD.left} y1={y} x2={CPAD.left + CPW} y2={y} stroke="var(--adw-hairline)" />
                          <text x={CPAD.left - 8} y={y + 4} textAnchor="end" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                            {v.toFixed(compChartMetric === 'cop' ? 1 : 0)}
                          </text>
                        </g>
                      );
                    })}
                    {compChart.rows.map((r) => (
                      <g key={`cx-${r.tEvapC}`}>
                        <line x1={compChart.mapX(r.tEvapC)} y1={CPAD.top} x2={compChart.mapX(r.tEvapC)} y2={CPAD.top + CPH} stroke="var(--adw-hairline)" />
                        <text x={compChart.mapX(r.tEvapC)} y={CPAD.top + CPH + 16} textAnchor="middle" fill="var(--adw-fg-muted)" className="font-mono text-[10.5px]">
                          {convertTempFromC(r.tEvapC, unitSystem).value.toFixed(0)}{tUnit}
                        </text>
                      </g>
                    ))}
                    <path d={compChart.d} fill="none" stroke="var(--adw-accent)" strokeWidth={2.6} strokeLinejoin="round" />
                    <circle cx={compChart.curX} cy={compChart.curY} r={5.5} fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth={2} />
                    {compHovered && (
                      <g>
                        <line
                          x1={compChart.mapX(compHovered.tEvapC)}
                          y1={CPAD.top}
                          x2={compChart.mapX(compHovered.tEvapC)}
                          y2={CPAD.top + CPH}
                          stroke="var(--adw-fg-subtle)"
                          strokeDasharray="3 3"
                        />
                        <circle
                          cx={compChart.mapX(compHovered.tEvapC)}
                          cy={compChart.mapY(compChart.getVal(compHovered))}
                          r={4.5}
                          fill="var(--adw-accent)"
                          stroke="var(--adw-card-bg)"
                          strokeWidth={1.8}
                        />
                      </g>
                    )}
                    <rect x={CPAD.left} y={CPAD.top} width={CPW} height={CPH} fill="none" stroke="var(--adw-border)" />
                  </svg>
                  <div
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums"
                    style={{ borderTop: '1px solid var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
                  >
                    {compHovered ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                          <Sym base="T" sub="evap" /> = {convertTempFromC(compHovered.tEvapC, unitSystem).value.toFixed(0)} {tUnit}
                        </span>
                        <span>
                          <Sym base="Q" sub="0" /> = {convertPowerFromKW(compHovered.coolingCapacityKW, unitSystem).value.toFixed(2)} {qUnit}
                        </span>
                        <span>COP = {compHovered.cop.toFixed(2)}</span>
                        <span>
                          <Sym base="P" sub="elét" /> = {compHovered.elecPowerKW.toFixed(2)} kW
                        </span>
                        <span>
                          <Sym base="η" sub="vol" /> = {compHovered.volumetricEfficiencyPct.toFixed(1)}%
                        </span>
                      </div>
                    ) : (
                      <span className="font-sans text-[11.5px]">
                        Passe o cursor sobre a curva para comparar capacidade, COP e potência ao longo do envelope.
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="adw-card overflow-hidden">
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                style={{ borderBottom: '1px solid var(--adw-hairline)' }}
              >
                <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                  Envelope de Desempenho vs. Temperatura de Evaporação (<Sym base="T" sub="cond" /> ={' '}
                  {convertTempFromC(compInput.tCondC, unitSystem).value.toFixed(0)} {tUnit})
                </h3>
                <button
                  type="button"
                  onClick={handleExportEnvelopeCsv}
                  className="adw-no-print adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>CSV</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead
                    style={{
                      backgroundColor: 'var(--adw-card-alt)',
                      borderBottom: '1px solid var(--adw-hairline)',
                      color: 'var(--adw-fg-muted)',
                    }}
                  >
                    <tr>
                      <th className="px-4 py-2 font-semibold text-right">
                        <Sym base="T" sub="evap" /> [{tUnit}]
                      </th>
                      <th className="px-4 py-2 font-semibold text-right">
                        Capacidade <Sym base="Q" sub="0" /> [{qUnit}]
                      </th>
                      <th className="px-4 py-2 font-semibold text-right">Potência Elét. [kW]</th>
                      <th className="px-4 py-2 font-semibold text-right">COP</th>
                      <th className="px-4 py-2 font-semibold text-right">
                        <Sym base="η" sub="vol" /> [%]
                      </th>
                      <th className="px-4 py-2 font-semibold text-right">
                        <Sym base="T" sub="descarga" /> [{tUnit}]
                      </th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {compOut.envelope.map((row) => (
                      <tr
                        key={row.tEvapC}
                        style={{
                          borderTop: '1px solid var(--adw-hairline)',
                          backgroundColor: row.tEvapC === compInput.tEvapC ? 'var(--adw-accent-soft)' : 'transparent',
                        }}
                      >
                        <td className="px-4 py-2 text-right font-semibold">
                          {convertTempFromC(row.tEvapC, unitSystem).value.toFixed(0)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          {convertPowerFromKW(row.coolingCapacityKW, unitSystem).value.toFixed(2)}
                        </td>
                        <td className="px-4 py-2 text-right">{row.elecPowerKW.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                          {row.cop.toFixed(2)}
                        </td>
                        <td className="px-4 py-2 text-right">{row.volumetricEfficiencyPct.toFixed(1)}%</td>
                        <td className="px-4 py-2 text-right">
                          {convertTempFromC(row.dischargeTempC, unitSystem).value.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <AdwPreferencesGroup title="Premissas &amp; Escopo do Modelo de Compressor" collapsible defaultOpen={false}>
              <div className="p-3.5 space-y-1.5 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                {compOut.assumptions.map((a) => (
                  <div key={a}>• {a}</div>
                ))}
              </div>
            </AdwPreferencesGroup>
          </div>
        </div>
      ) : (
        seasOut && (
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
              <AdwPreferencesGroup title="Premissas Climáticas &amp; Controle">
                <AdwComboRow
                  id="sea-clim"
                  label="Perfil Climático"
                  value={seasInput.climateId}
                  onChange={(v) => setSeasInput((p) => ({ ...p, climateId: v as ClimatePresetId }))}
                  options={Object.entries(CLIMATE_PROFILES).map(([id, prof]) => ({
                    value: id,
                    label: prof.name,
                  }))}
                />
                <AdwComboRow
                  id="sea-ref"
                  label="Refrigerante"
                  value={seasInput.refrigerantId}
                  onChange={(v) => setSeasInput((p) => ({ ...p, refrigerantId: v }))}
                  options={REFRIGERANT_LIST.map((r) => ({ value: r.id, label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})` }))}
                />
                <AdwUnitSpinRow
                  id="sea-q0"
                  quantity="power"
                  ariaLabel="Q0 de Projeto"
                  label={
                    <span>
                      <Sym base="Q" sub="0" /> de Projeto
                    </span>
                  }
                  step={5}
                  min={1}
                  max={5000}
                  value={seasInput.designCoolingKW}
                  onChange={(v) => setSeasInput((p) => ({ ...p, designCoolingKW: v }))}
                />
                <AdwUnitSpinRow
                  id="sea-te"
                  quantity="temp"
                  ariaLabel="Temperatura de Evaporação"
                  label={
                    <span>
                      <Sym base="T" sub="evap" /> (Evaporação)
                    </span>
                  }
                  step={1}
                  min={-45}
                  max={20}
                  value={seasInput.tEvapC}
                  onChange={(v) => setSeasInput((p) => ({ ...p, tEvapC: v }))}
                />
                <AdwUnitSpinRow
                  id="sea-minc"
                  quantity="temp"
                  label="Mín. Cond. Flutuante"
                  step={1}
                  min={12}
                  max={35}
                  value={seasInput.minCondTempC}
                  onChange={(v) => setSeasInput((p) => ({ ...p, minCondTempC: v }))}
                />
                {seasInput.refrigerantId === 'R744' && (
                  <AdwSpinRow
                    id="sea-pgc"
                    label="Pressão Gas Cooler (CO₂)"
                    unit="bar"
                    step={1}
                    min={78}
                    max={135}
                    value={seasInput.pGasCoolerBar ?? 95}
                    onChange={(v) => setSeasInput((p) => ({ ...p, pGasCoolerBar: v }))}
                  />
                )}
                <AdwSpinRow
                  id="sea-cost"
                  label="Tarifa Energia"
                  unit="R$/kWh"
                  step={0.05}
                  min={0.05}
                  max={5}
                  value={seasInput.electricityCostPerKWh}
                  onChange={(v) => setSeasInput((p) => ({ ...p, electricityCostPerKWh: v }))}
                />
                <AdwSwitchRow
                  id="sea-vfd"
                  label="Inversor de Frequência (VFD)"
                  subtitle="Modulação contínua de rotação em carga parcial"
                  hint={{
                    title: 'Benefício sazonal do VFD + condensação flutuante',
                    body: 'Em vez de ciclar liga/desliga com pressão de condensação fixa alta, o VFD acompanha a carga térmica e aproveita noites e invernos amenos para elevar o COP.',
                  }}
                  checked={seasInput.inverterVfd}
                  onChange={(checked) => setSeasInput((p) => ({ ...p, inverterVfd: checked }))}
                />
              </AdwPreferencesGroup>
            </aside>

            <div className="min-w-0 flex-1 space-y-4">
              <AdwBanner tone="info">
                <strong>Estimativa sazonal por método de bins sintéticos:</strong> os perfis horários de temperatura ambiente representam distribuições típicas ilustrativas (não séries TMY medidas de estação meteorológica).
              </AdwBanner>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <AdwMetricTile
                  highlight
                  label="COP Sazonal (SEER)"
                  value={seasOut.seasonalCop.toFixed(2)}
                  detail={`Economia ${seasOut.energySavingsPct.toFixed(1)}% vs. cabeça fixa`}
                />
                <AdwMetricTile
                  label="Consumo Anual"
                  value={seasOut.totalEnergyMWh.toFixed(1)}
                  unit="MWh"
                  detail={`Fixo ${seasOut.fixedHeadEnergyMWh.toFixed(1)} MWh`}
                />
                <AdwMetricTile
                  label="Custo Anual Energia"
                  value={`R$ ${(seasOut.annualElectricityCost / 1000).toFixed(1)}k`}
                  detail={`${seasOut.totalCoolingMWh.toFixed(0)} MWh térmicos`}
                />
                <AdwMetricTile
                  label="Emissões Indiretas"
                  value={seasOut.annualCo2Tonnes.toFixed(2)}
                  unit="tCO₂"
                  detail={`${seasOut.totalHours} h/ano`}
                />
              </div>

              <div className="adw-card overflow-hidden">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  style={{ borderBottom: '1px solid var(--adw-hairline)' }}
                >
                  <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                    Distribuição Anual por Faixa Climática (Método de Bins)
                  </h3>
                  <button
                    type="button"
                    onClick={handleExportSeasonalCsv}
                    className="adw-no-print adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>CSV</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead
                      style={{
                        backgroundColor: 'var(--adw-card-alt)',
                        borderBottom: '1px solid var(--adw-hairline)',
                        color: 'var(--adw-fg-muted)',
                      }}
                    >
                      <tr>
                        <th className="px-4 py-2 font-semibold text-right">
                          <Sym base="T" sub="amb" /> [{tUnit}]
                        </th>
                        <th className="px-4 py-2 font-semibold text-right">Horas/Ano</th>
                        <th className="px-4 py-2 font-semibold text-right">
                          <Sym base="T" sub="cond" /> [{tUnit}]
                        </th>
                        <th className="px-4 py-2 font-semibold text-right">Fator Carga</th>
                        <th className="px-4 py-2 font-semibold text-right">COP Bin</th>
                        <th className="px-4 py-2 font-semibold text-right">Energia [kWh]</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {seasOut.bins.map((b) => (
                        <tr key={b.ambientTempC} style={{ borderTop: '1px solid var(--adw-hairline)' }}>
                          <td className="px-4 py-2 text-right font-semibold">
                            {convertTempFromC(b.ambientTempC, unitSystem).value.toFixed(0)}
                          </td>
                          <td className="px-4 py-2 text-right">{b.hours}</td>
                          <td className="px-4 py-2 text-right">
                            {convertTempFromC(b.tCondC, unitSystem).value.toFixed(1)}
                          </td>
                          <td className="px-4 py-2 text-right">{(b.loadRatio * 100).toFixed(0)}%</td>
                          <td className="px-4 py-2 text-right font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                            {b.copSystem.toFixed(2)}
                          </td>
                          <td className="px-4 py-2 text-right">{b.energyKWh.toFixed(0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <AdwPreferencesGroup title="Premissas &amp; Escopo da Análise Sazonal" collapsible defaultOpen={false}>
                <div className="p-3.5 space-y-1.5 text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                  {seasOut.assumptions.map((a) => (
                    <div key={a}>• {a}</div>
                  ))}
                </div>
              </AdwPreferencesGroup>
            </div>
          </div>
        )
      )}
    </div>
  );
};
