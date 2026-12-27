import React, { useDeferredValue, useMemo, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import {
  REFRIGERANT_LIST,
  REFRIGERANTS,
  getSaturationAtTemp,
  getStateFromPT,
  getStateFromPh,
  getTwoPhaseAtTx,
} from '../thermo/refrigerants';
import { getAllFluidCompatibility, getFluidCompatibility } from '../thermo/coolpropEngine';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertEnthalpyFromKJkg,
  convertEntropyFromKJkgK,
  convertPressureFromBar,
  convertTempFromC,
  downloadCsvFile,
  getDatumOffset,
  toSiEnthalpyKJkg,
} from '../thermo/units';
import { DiagramMode, ThermoChart } from './ThermoChart';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwInfoRow,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwSpinRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

type PointInputMode = 'PT' | 'Ph' | 'Tx';

export const PropertiesModule: React.FC = () => {
  const { unitSystem, siPressureUnit, pressureBasis, enthalpyDatum, coolpropStatus, coolpropTick } =
    useEngineering();
  const [refrigerantId, setRefrigerantId] = useState('R134a');
  const [diagramMode, setDiagramMode] = useState<DiagramMode>('ph');
  const [showIsotherms, setShowIsotherms] = useState(true);
  const [pointMode, setPointMode] = useState<PointInputMode>('PT');
  const [compatOpen, setCompatOpen] = useState(false);

  const [pBar, setPBar] = useState(10.17);
  const [tC, setTC] = useState(45);
  const [hVal, setHVal] = useState(420);
  const [xVal, setXVal] = useState(0.5);

  const dPBar = useDeferredValue(pBar);
  const dTC = useDeferredValue(tC);
  const dHVal = useDeferredValue(hVal);
  const dXVal = useDeferredValue(xVal);

  const spec = REFRIGERANTS[refrigerantId];
  const compat = useMemo(() => getFluidCompatibility(refrigerantId), [refrigerantId]);
  const allCompat = useMemo(() => getAllFluidCompatibility(), []);

  const datumOffset = useMemo(
    () => getDatumOffset(refrigerantId, enthalpyDatum),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [refrigerantId, enthalpyDatum, coolpropTick]
  );

  const singleStateRes = useMemo(() => {
    try {
      const state =
        pointMode === 'PT'
          ? getStateFromPT(refrigerantId, Math.max(0.1, dPBar), dTC)
          : pointMode === 'Ph'
            ? getStateFromPh(refrigerantId, Math.max(0.1, dPBar), dHVal)
            : getTwoPhaseAtTx(refrigerantId, dTC, dXVal);
      return { state, error: null as string | null };
    } catch (err) {
      return { state: null, error: err instanceof Error ? err.message : String(err) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [refrigerantId, pointMode, dPBar, dTC, dHVal, dXVal, coolpropTick]);
  const singleState = singleStateRes.state;

  const satRows = useMemo(() => {
    const tCrit = spec.Tc - 273.15;
    const rows = [];
    const startT = Math.max(-50, Math.ceil(spec.minTempC / 5) * 5);
    for (let t = startT; t <= tCrit - 2; t += 5) {
      try {
        rows.push(getSaturationAtTemp(refrigerantId, t));
      } catch {
        // Ignora pontos fora do domínio válido de saturação
      }
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [refrigerantId, spec, coolpropTick]);

  const pointOverlay = useMemo(
    () => (singleState ? [{ id: 'P', label: 'Estado Calculado', description: 'Ponto único', state: singleState }] : []),
    [singleState]
  );

  const pDisp = singleState ? convertPressureFromBar(singleState.P_bar, unitSystem, pressureBasis, siPressureUnit) : null;
  const tDisp = singleState ? convertTempFromC(singleState.T_C, unitSystem) : null;
  const hDisp = singleState ? convertEnthalpyFromKJkg(singleState.h, unitSystem, datumOffset.hOffsetKJkg) : null;
  const sDisp = singleState ? convertEntropyFromKJkgK(singleState.s, unitSystem, datumOffset.sOffsetKJkgK) : null;

  const pUnit = pDisp?.unit ?? (unitSystem === 'IP' ? 'psia' : siPressureUnit);
  const pDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 1 : 3;
  const tUnit = tDisp?.unit ?? (unitSystem === 'IP' ? '°F' : '°C');
  const hUnit = hDisp?.unit ?? (unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg');

  const formatMoleFractions = (fracs: number[] | null | undefined) => {
    if (!fracs || fracs.length !== compat.components.length) return null;
    return compat.components
      .map((c, idx) => `${c.fluid} ${(fracs[idx] * 100).toFixed(1)}%`)
      .join(' · ');
  };

  const handleExportSatCsv = () => {
    const rhoUnit = unitSystem === 'IP' ? 'lb/ft3' : 'kg/m3';
    const rhoFactor = unitSystem === 'IP' ? 0.062428 : 1;
    downloadCsvFile(
      `isobar-saturacao-${spec.id}.csv`,
      [
        `T [${tUnit}]`,
        `Psat [${pUnit}]`,
        `rho_l [${rhoUnit}]`,
        `rho_v [${rhoUnit}]`,
        `h_l [${hUnit}]`,
        `h_v [${hUnit}]`,
        `h_lv [${hUnit}]`,
        'Motor',
      ],
      satRows.map((row) => [
        convertTempFromC(row.T_C, unitSystem).value.toFixed(1),
        convertPressureFromBar(row.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals),
        (row.rhof * rhoFactor).toFixed(2),
        (row.rhog * rhoFactor).toFixed(3),
        convertEnthalpyFromKJkg(row.hf, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(2),
        convertEnthalpyFromKJkg(row.hg, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(2),
        (row.hfg * (unitSystem === 'IP' ? 0.4299226 : 1)).toFixed(2),
        row.engineUsed,
      ])
    );
  };

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup
          title="Fluido &amp; Coordenadas"
          description={`${spec.name} · M = ${spec.molarMass.toFixed(2)} g/mol · NBP = ${convertTempFromC(spec.nbpC, unitSystem).value.toFixed(2)} ${tUnit}`}
        >
          <AdwComboRow
            id="prop-refrigerant"
            label="Fluido Refrigerante"
            value={refrigerantId}
            onChange={setRefrigerantId}
            options={REFRIGERANT_LIST.map((r) => ({
              value: r.id,
              label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})`,
            }))}
          />
          <div className="adw-row">
            <span className="text-[13px] font-medium" style={{ color: 'var(--adw-fg)' }}>
              Variáveis de Entrada
            </span>
            <AdwViewSwitcher
              value={pointMode}
              onChange={(v) => setPointMode(v as PointInputMode)}
              items={[
                { id: 'PT', label: '(P, T)' },
                { id: 'Ph', label: '(P, h)' },
                { id: 'Tx', label: '(T, x)' },
              ]}
            />
          </div>
          {(pointMode === 'PT' || pointMode === 'Ph') && (
            <AdwUnitSpinRow
              id="prop-p"
              quantity="pressure"
              label={`Pressão ${pressureBasis === 'gauge' ? 'Manométrica' : 'Absoluta'} P`}
              step={0.2}
              min={0.2}
              max={140}
              value={pBar}
              onChange={setPBar}
            />
          )}
          {(pointMode === 'PT' || pointMode === 'Tx') && (
            <AdwUnitSpinRow
              id="prop-t"
              quantity="temp"
              label="Temperatura T"
              step={1}
              min={spec.minTempC}
              max={150}
              value={tC}
              onChange={setTC}
            />
          )}
          {pointMode === 'Ph' && (
            <AdwSpinRow
              id="prop-h"
              label="Entalpia h"
              unit={hUnit}
              step={unitSystem === 'IP' ? 2 : 5}
              min={Number(convertEnthalpyFromKJkg(20, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1))}
              max={Number(convertEnthalpyFromKJkg(2000, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1))}
              value={Number(convertEnthalpyFromKJkg(hVal, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1))}
              onChange={(dispH) => setHVal(toSiEnthalpyKJkg(dispH, unitSystem, datumOffset.hOffsetKJkg))}
            />
          )}
          {pointMode === 'Tx' && (
            <AdwSliderRow
              id="prop-x"
              label="Título de Vapor (x)"
              hint={{
                title: 'Título na região bifásica',
                body: 'Fração mássica de vapor em equilíbrio com líquido saturado (0% = líquido saturado, 100% = vapor saturado seco).',
              }}
              valueLabel={`${(xVal * 100).toFixed(0)}%`}
              min={0}
              max={1}
              step={0.05}
              value={xVal}
              onChange={setXVal}
            />
          )}
        </AdwPreferencesGroup>

        <AdwPreferencesGroup
          title="Estado Termodinâmico Calculado"
          description={
            singleState
              ? `Motor ativo: ${singleState.engineLabel}${coolpropStatus.version ? ` (CoolProp ${coolpropStatus.version})` : ''}`
              : 'Consulta fora do domínio válido'
          }
        >
          {singleState && pDisp && tDisp && hDisp && sDisp ? (
            <>
              <AdwInfoRow label="Pressão" value={`${pDisp.value.toFixed(pDecimals)} ${pUnit}`} />
              <AdwInfoRow label="Temperatura" value={`${tDisp.value.toFixed(2)} ${tUnit}`} />
              <AdwInfoRow label="Entalpia específica (h)" value={`${hDisp.value.toFixed(2)} ${hUnit}`} accent />
              <AdwInfoRow label="Entropia específica (s)" value={`${sDisp.value.toFixed(4)} ${sDisp.unit}`} />
              <AdwInfoRow
                label="Massa específica (ρ)"
                value={
                  unitSystem === 'IP'
                    ? `${(singleState.rho * 0.062428).toFixed(3)} lb/ft³`
                    : `${singleState.rho.toFixed(2)} kg/m³`
                }
              />
              <AdwInfoRow
                label="Volume específico (v)"
                value={
                  unitSystem === 'IP'
                    ? `${(singleState.v * 16.0185).toFixed(4)} ft³/lb`
                    : `${singleState.v.toFixed(5)} m³/kg`
                }
              />
              {singleState.cp !== undefined && (
                <AdwInfoRow
                  label={
                    <span>
                      Calor específico <Sym base="c" sub="p" />
                    </span>
                  }
                  value={
                    unitSystem === 'IP'
                      ? `${(singleState.cp * 0.238846).toFixed(3)} BTU/(lb·°F)`
                      : `${singleState.cp.toFixed(3)} kJ/(kg·K)`
                  }
                />
              )}
              {singleState.muPaS !== undefined && (
                <AdwInfoRow
                  label="Viscosidade (μ)"
                  value={`${(singleState.muPaS * 1e6).toFixed(2)} µPa·s`}
                />
              )}
              {singleState.kWMK !== undefined && (
                <AdwInfoRow
                  label="Condutividade (k)"
                  value={`${(singleState.kWMK * 1000).toFixed(2)} mW/(m·K)`}
                />
              )}
              {compat.isZeotropic &&
                singleState.T_bubble_C !== null &&
                singleState.T_bubble_C !== undefined &&
                singleState.T_dew_C !== null &&
                singleState.T_dew_C !== undefined && (
                  <AdwInfoRow
                    label="Bolha / Orvalho (P)"
                    value={`${convertTempFromC(singleState.T_bubble_C, unitSystem).value.toFixed(1)} / ${convertTempFromC(singleState.T_dew_C, unitSystem).value.toFixed(1)} ${tUnit} (glide ${(singleState.glideK ?? 0).toFixed(2)} K)`}
                  />
                )}
            </>
          ) : (
            <div className="p-3">
              <AdwBanner tone="error">
                {singleStateRes.error ?? 'Estado inválido para as coordenadas informadas.'}
              </AdwBanner>
            </div>
          )}
        </AdwPreferencesGroup>

        {singleState && compat.components.length > 1 && (
          <AdwPreferencesGroup title="Composição da Mistura" collapsible defaultOpen>
            <div className="p-3 space-y-1.5 text-[11.5px]">
              <div style={{ color: 'var(--adw-fg)' }}>
                <strong>Nominal (massa):</strong>{' '}
                <span className="font-mono">
                  {compat.components.map((c) => `${c.fluid} ${c.massPct.toFixed(1)}%`).join(' · ')}
                </span>
              </div>
              {formatMoleFractions(singleState.liquidMoleFractions) && (
                <div style={{ color: 'var(--adw-fg-muted)' }}>
                  <strong>Fase Líq. (molar):</strong>{' '}
                  <span className="font-mono">
                    {formatMoleFractions(singleState.liquidMoleFractions)}
                  </span>
                </div>
              )}
              {formatMoleFractions(singleState.vaporMoleFractions) && (
                <div style={{ color: 'var(--adw-fg-muted)' }}>
                  <strong>Fase Vap. (molar):</strong>{' '}
                  <span className="font-mono">
                    {formatMoleFractions(singleState.vaporMoleFractions)}
                  </span>
                </div>
              )}
            </div>
          </AdwPreferencesGroup>
        )}
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        {coolpropStatus.error && (
          <AdwBanner tone="warning">
            CoolProp WASM não pôde ser carregado ({coolpropStatus.error}). Cálculos em modo aproximado alternativo.
          </AdwBanner>
        )}
        {singleState && (singleState.isApproximate || singleState.validationNotice) && (
          <AdwBanner tone="warning">
            {singleState.validationNotice ??
              `Resultado calculado por modelo aproximado (${singleState.engineLabel}). Não atribuído à equação de estado completa do CoolProp.`}
          </AdwBanner>
        )}

        <ThermoChart
          refrigerantId={refrigerantId}
          mode={diagramMode}
          onModeChange={setDiagramMode}
          cyclePoints={pointOverlay}
          showIsotherms={showIsotherms}
          onToggleIsotherms={() => setShowIsotherms((v) => !v)}
        />

        <div className="adw-card overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
            style={{ borderBottom: '1px solid var(--adw-hairline)' }}
          >
            <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
              Tabela de Saturação — {spec.id} ({enthalpyDatum})
            </h3>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                {satRows[0]?.engineLabel ?? singleState?.engineLabel ?? 'Fora do domínio'}
              </span>
              <button
                type="button"
                onClick={handleExportSatCsv}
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
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead
                className="sticky top-0"
                style={{
                  backgroundColor: 'var(--adw-card-alt)',
                  borderBottom: '1px solid var(--adw-hairline)',
                  color: 'var(--adw-fg-muted)',
                }}
              >
                <tr>
                  <th className="px-3.5 py-2 font-semibold text-right">T [{tUnit}]</th>
                  <th className="px-3.5 py-2 font-semibold text-right">
                    <Sym base="P" sub="sat" /> [{pUnit}]
                  </th>
                  <th className="hidden px-3.5 py-2 font-semibold text-right sm:table-cell">
                    <Sym base="ρ" sub="l" /> [{unitSystem === 'IP' ? 'lb/ft³' : 'kg/m³'}]
                  </th>
                  <th className="hidden px-3.5 py-2 font-semibold text-right md:table-cell">
                    <Sym base="ρ" sub="v" /> [{unitSystem === 'IP' ? 'lb/ft³' : 'kg/m³'}]
                  </th>
                  <th className="px-3.5 py-2 font-semibold text-right">
                    <Sym base="h" sub="l" /> [{hUnit}]
                  </th>
                  <th className="px-3.5 py-2 font-semibold text-right">
                    <Sym base="h" sub="v" /> [{hUnit}]
                  </th>
                  <th className="px-3.5 py-2 font-semibold text-right">
                    <Sym base="h" sub="lv" /> [{hUnit}]
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {satRows.map((row) => (
                  <tr key={row.T_C.toFixed(1)} style={{ borderTop: '1px solid var(--adw-hairline)' }}>
                    <td className="px-3.5 py-1.5 text-right font-semibold">
                      {convertTempFromC(row.T_C, unitSystem).value.toFixed(0)}
                    </td>
                    <td className="px-3.5 py-1.5 text-right">
                      {convertPressureFromBar(row.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)}
                    </td>
                    <td className="hidden px-3.5 py-1.5 text-right sm:table-cell">
                      {(row.rhof * (unitSystem === 'IP' ? 0.062428 : 1)).toFixed(1)}
                    </td>
                    <td className="hidden px-3.5 py-1.5 text-right md:table-cell">
                      {(row.rhog * (unitSystem === 'IP' ? 0.062428 : 1)).toFixed(unitSystem === 'IP' ? 3 : 2)}
                    </td>
                    <td className="px-3.5 py-1.5 text-right">
                      {convertEnthalpyFromKJkg(row.hf, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1)}
                    </td>
                    <td className="px-3.5 py-1.5 text-right">
                      {convertEnthalpyFromKJkg(row.hg, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1)}
                    </td>
                    <td className="px-3.5 py-1.5 text-right font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                      {(row.hfg * (unitSystem === 'IP' ? 0.4299226 : 1)).toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Fluid Compatibility Registry Table */}
        <div className="adw-card overflow-hidden">
          <button
            type="button"
            onClick={() => setCompatOpen((v) => !v)}
            aria-expanded={compatOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-opacity hover:opacity-85"
            style={{ borderBottom: compatOpen ? '1px solid var(--adw-hairline)' : undefined }}
          >
            <div className="flex items-center gap-2">
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${compatOpen ? 'rotate-0' : '-rotate-90'}`}
                aria-hidden="true"
              />
              <span className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                Tabela de Compatibilidade Termodinâmica (22 Fluidos — CoolProp {coolpropStatus.version ?? 'Offline'})
              </span>
            </div>
            <span className="font-mono text-[11px]" style={{ color: 'var(--adw-accent-text)' }}>
              {coolpropStatus.ready ? 'Motor HEOS Ativo' : 'Fallback'}
            </span>
          </button>

          {compatOpen && (
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-[11.5px]">
                <thead
                  className="sticky top-0"
                  style={{
                    backgroundColor: 'var(--adw-card-alt)',
                    borderBottom: '1px solid var(--adw-hairline)',
                    color: 'var(--adw-fg-muted)',
                  }}
                >
                  <tr>
                    <th className="px-3 py-2 font-semibold">Fluido</th>
                    <th className="px-3 py-2 font-semibold">Motor / Modelo</th>
                    <th className="px-3 py-2 font-semibold">VLE</th>
                    <th className="px-3 py-2 font-semibold">Transporte (μ, k)</th>
                    <th className="px-3 py-2 font-semibold">Observação Técnica</th>
                  </tr>
                </thead>
                <tbody>
                  {allCompat.map((entry) => {
                    const isCurrent = entry.id === refrigerantId;
                    const badgeStyle =
                      entry.validationStatus === 'validado_eos'
                        ? { bg: 'var(--adw-success-soft)', fg: 'var(--adw-success)', text: 'Validado EOS' }
                        : entry.validationStatus === 'parcial_transporte_estimado'
                          ? { bg: 'var(--adw-warning-soft)', fg: 'var(--adw-warning)', text: 'Transporte estimado' }
                          : { bg: 'var(--adw-error-soft)', fg: 'var(--adw-error)', text: 'Alternativo' };
                    return (
                      <tr
                        key={entry.id}
                        style={{
                          borderTop: '1px solid var(--adw-hairline)',
                          backgroundColor: isCurrent ? 'var(--adw-accent-soft)' : 'transparent',
                        }}
                      >
                        <td className="px-3 py-1.5 font-mono font-semibold" style={{ color: 'var(--adw-fg)' }}>
                          {entry.id}
                        </td>
                        <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--adw-fg-muted)' }}>
                          {entry.modelType === 'pure_heos'
                            ? `HEOS Pura (${entry.coolpropName})`
                            : entry.modelType === 'predefined_mixture_heos'
                              ? `HEOS Mistura (${entry.coolpropName})`
                              : 'Correlação PR'}
                        </td>
                        <td className="px-3 py-1.5">
                          {entry.isZeotropic ? 'Zeotrópico (Bolha/Orvalho)' : 'Puro / Quase-az.'}
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className="inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
                            style={{ backgroundColor: badgeStyle.bg, color: badgeStyle.fg }}
                          >
                            {badgeStyle.text}
                          </span>
                        </td>
                        <td className="px-3 py-1.5" style={{ color: 'var(--adw-fg-muted)' }}>
                          {entry.notes}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
