import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import {
  PsychroInput,
  PsychroProcessInput,
  PsychroProcessType,
  solvePsychrometricProcess,
  solvePsychrometrics,
  waterSaturationPressureKPa,
} from '../thermo/psychrometrics';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertEnthalpyFromKJkg,
  convertMassFlowFromKgH,
  convertPowerFromKW,
  convertTempFromC,
  convertVolFlowFromM3H,
  downloadCsvFile,
} from '../thermo/units';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwInfoRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwSpinRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';
import {
  ArrowPlacementResult,
  DiagramObstacle,
  arrowToObstacle,
  estimateLabelWidth,
  placeDiagramLabels,
  placeFlowArrowsWithDiagnostics,
} from './diagram/flowArrows';

const W = 820;
const H = 440;
const PAD = { top: 24, right: 56, bottom: 48, left: 48 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const T_MIN = -10;
const T_MAX = 50;
const W_MIN = 0;
const W_MAX = 32;

const PROCESS_LABELS: Record<PsychroProcessType, string> = {
  mixing: 'Mistura Adiabática de 2 Fluxos',
  cooling_coil: 'Serpentina (Resfriamento + Desumidificação)',
  heating: 'Aquecimento Sensível',
  humidification: 'Umidificação Adiabática',
};

export const PsychroModule: React.FC = () => {
  const { unitSystem, coolpropTick } = useEngineering();
  const [subMode, setSubMode] = useState<'point' | 'process'>('point');

  const [input, setInput] = useState<PsychroInput>({
    dryBulbC: 25,
    relativeHumidityPct: 50,
    altitudeM: 0,
  });

  const [procInput, setProcInput] = useState<PsychroProcessInput>({
    processType: 'cooling_coil',
    altitudeM: 0,
    air1DryBulbC: 28,
    air1RhPct: 60,
    air1FlowM3H: 4500,
    air2DryBulbC: 34,
    air2RhPct: 70,
    air2FlowM3H: 1200,
    coilAdpC: 9,
    coilBypassFactor: 0.15,
    heatingDeltaTK: 12,
    humidifierEffectiveness: 0.75,
  });

  const deferredInput = useDeferredValue(input);
  const deferredProcInput = useDeferredValue(procInput);

  const state = useMemo(
    () => (subMode === 'point' ? solvePsychrometrics(deferredInput) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [subMode, deferredInput, coolpropTick]
  );
  const proc = useMemo(
    () => (subMode === 'process' ? solvePsychrometricProcess(deferredProcInput) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [subMode, deferredProcInput, coolpropTick]
  );

  const activePressure = state ? state.pressureKPa : proc ? proc.state1.pressureKPa : 101.325;

  const mapX = (t: number) => PAD.left + ((t - T_MIN) / (T_MAX - T_MIN)) * PLOT_W;
  const mapY = (w: number) => PAD.top + PLOT_H - ((w - W_MIN) / (W_MAX - W_MIN)) * PLOT_H;

  const rhCurves = useMemo(() => {
    return [100, 80, 60, 40, 20].map((rh) => {
      const pts: string[] = [];
      let labelPt: { x: number; y: number } | null = null;
      for (let t = T_MIN; t <= T_MAX; t += 1) {
        const pws = waterSaturationPressureKPa(t);
        const pw = (rh / 100) * pws;
        const w = 0.621945 * (pw / Math.max(0.5, activePressure - pw)) * 1000;
        if (w <= W_MAX) {
          const x = mapX(t);
          const y = mapY(w);
          pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
          if (t === 46 && rh <= 60) labelPt = { x: x - 4, y: y - 5 };
          else if (t === 28 && rh === 80) labelPt = { x: x + 4, y: y - 4 };
        }
      }
      return { rh, d: pts.join(' '), labelPt };
    });
  }, [activePressure]);

  const enthalpyLines = useMemo(() => {
    return [20, 40, 60, 80, 100].map((hTarget) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let t = T_MIN; t <= T_MAX; t += 2) {
        const w = ((hTarget - 1.006 * t) / (2501 + 1.86 * t)) * 1000;
        const pws = waterSaturationPressureKPa(t);
        const wSat = 0.621945 * (pws / Math.max(0.5, activePressure - pws)) * 1000;
        if (w >= W_MIN && w <= Math.min(W_MAX, wSat + 0.2)) {
          pts.push({ x: mapX(t), y: mapY(w) });
        }
      }
      if (pts.length < 2) return null;
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const midIdx = Math.min(pts.length - 1, Math.max(1, Math.floor(pts.length * 0.55)));
      return { hTarget, d, labelPt: pts[midIdx] };
    });
  }, [activePressure]);

  const [psyProbe, setPsyProbe] = useState<{
    svgX: number;
    svgY: number;
    tdbC: number;
    wGKg: number;
    rhPct: number;
    enthalpyKJkg: number;
    wetBulbC: number;
    dewPointC: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const px = state ? mapX(state.dryBulbC) : 0;
  const py = state ? mapY(Math.min(W_MAX, state.humidityRatioGKg)) : 0;

  const evalChartProbe = (clientX: number, clientY: number) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - rect.left) * W) / Math.max(1, rect.width);
    const svgY = ((clientY - rect.top) * H) / Math.max(1, rect.height);
    if (svgX < PAD.left || svgX > PAD.left + PLOT_W || svgY < PAD.top || svgY > PAD.top + PLOT_H) {
      return null;
    }
    const tdbC = T_MIN + ((svgX - PAD.left) / PLOT_W) * (T_MAX - T_MIN);
    const wGKg = W_MIN + (1 - (svgY - PAD.top) / PLOT_H) * (W_MAX - W_MIN);
    const wRatio = Math.max(0.0002, wGKg / 1000);
    const pw = (wRatio * activePressure) / (0.621945 + wRatio);
    const pws = waterSaturationPressureKPa(tdbC);
    const rhPct = Math.max(5, Math.min(100, (pw / Math.max(0.05, pws)) * 100));
    const altM = subMode === 'point' ? deferredInput.altitudeM : deferredProcInput.altitudeM;
    const st = solvePsychrometrics({
      dryBulbC: Number(tdbC.toFixed(1)),
      relativeHumidityPct: Number(rhPct.toFixed(1)),
      altitudeM: altM,
    });
    return {
      svgX,
      svgY: mapY(Math.min(W_MAX, st.humidityRatioGKg)),
      tdbC: st.dryBulbC,
      wGKg: st.humidityRatioGKg,
      rhPct: st.relativeHumidityPct,
      enthalpyKJkg: st.enthalpyKJkg,
      wetBulbC: st.wetBulbC,
      dewPointC: st.dewPointC,
    };
  };

  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const handleExportProcessCsv = () => {
    if (!proc) return;
    const wUnit = unitSystem === 'IP' ? 'gr/lb' : 'g/kg';
    const wFactor = unitSystem === 'IP' ? 7.0 : 1;
    downloadCsvFile(
      `isobar-psicrometria-${procInput.processType}.csv`,
      ['Ponto', `Tbs [${tUnit}]`, 'UR [%]', `W [${wUnit}]`, `h [${unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}]`, `Tbu [${tUnit}]`, `Tpo [${tUnit}]`],
      proc.markers.map((m) => [
        m.id,
        convertTempFromC(m.state.dryBulbC, unitSystem).value.toFixed(2),
        m.state.relativeHumidityPct.toFixed(1),
        (m.state.humidityRatioGKg * wFactor).toFixed(2),
        convertEnthalpyFromKJkg(m.state.enthalpyKJkg, unitSystem).value.toFixed(2),
        convertTempFromC(m.state.wetBulbC, unitSystem).value.toFixed(2),
        Number.isFinite(m.state.dewPointC) ? convertTempFromC(m.state.dewPointC, unitSystem).value.toFixed(2) : 'N/D',
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdwViewSwitcher
          value={subMode}
          onChange={(v) => setSubMode(v as 'point' | 'process')}
          items={[
            { id: 'point', label: 'Estado do Ar Úmido' },
            { id: 'process', label: 'Processos Psicrométricos (Mistura & Serpentina)' },
          ]}
        />
        <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--adw-fg-muted)' }}>
          {state?.engineLabel ?? proc?.engineLabel ?? ''} ·{' '}
          <Sym base="P" sub="atm" /> ={' '}
          {unitSystem === 'IP'
            ? `${(activePressure * 0.1450377).toFixed(2)} psia`
            : `${activePressure.toFixed(2)} kPa`}
        </span>
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
          {subMode === 'point' && state ? (
            <>
              <AdwPreferencesGroup title="Condições Medidas">
                <AdwSliderRow
                  id="psy-tdb"
                  label={
                    <span>
                      Bulbo Seco (<Sym base="T" sub="bs" />)
                    </span>
                  }
                  valueLabel={`${convertTempFromC(input.dryBulbC, unitSystem).value.toFixed(1)} ${tUnit}`}
                  min={-10}
                  max={50}
                  step={0.5}
                  value={input.dryBulbC}
                  onChange={(v) => setInput((p) => ({ ...p, dryBulbC: v }))}
                />
                <AdwSliderRow
                  id="psy-rh"
                  label="Umidade Relativa (φ)"
                  valueLabel={`${input.relativeHumidityPct.toFixed(0)} %`}
                  min={5}
                  max={100}
                  step={1}
                  value={input.relativeHumidityPct}
                  onChange={(v) => setInput((p) => ({ ...p, relativeHumidityPct: v }))}
                />
                <AdwUnitSpinRow
                  id="psy-alt"
                  quantity="length"
                  label="Altitude Local"
                  step={50}
                  min={0}
                  max={4000}
                  value={input.altitudeM}
                  onChange={(v) => setInput((p) => ({ ...p, altitudeM: v }))}
                />
              </AdwPreferencesGroup>

              <AdwPreferencesGroup title="Propriedades do Ar Úmido">
                <AdwInfoRow
                  label={
                    <span>
                      Bulbo Úmido (<Sym base="T" sub="bu" />)
                    </span>
                  }
                  value={`${convertTempFromC(state.wetBulbC, unitSystem).value.toFixed(2)} ${tUnit}`}
                />
                <AdwInfoRow
                  label={
                    <span>
                      Ponto de Orvalho (<Sym base="T" sub="po" />)
                    </span>
                  }
                  value={Number.isFinite(state.dewPointC) ? `${convertTempFromC(state.dewPointC, unitSystem).value.toFixed(2)} ${tUnit}` : 'N/D'}
                />
                <AdwInfoRow
                  label="Umidade Absoluta (W)"
                  value={
                    unitSystem === 'IP'
                      ? `${(state.humidityRatioGKg * 7.0).toFixed(1)} gr/lb`
                      : `${state.humidityRatioGKg.toFixed(2)} g/kg`
                  }
                  accent
                />
                <AdwInfoRow
                  label="Entalpia específica (h)"
                  value={`${convertEnthalpyFromKJkg(state.enthalpyKJkg, unitSystem).value.toFixed(2)} ${unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}`}
                />
                <AdwInfoRow
                  label="Volume específico (v)"
                  value={
                    unitSystem === 'IP'
                      ? `${(state.specificVolumeM3Kg * 16.0185).toFixed(3)} ft³/lb`
                      : `${state.specificVolumeM3Kg.toFixed(4)} m³/kg`
                  }
                />
                <AdwInfoRow
                  label="Massa específica (ρ)"
                  value={
                    unitSystem === 'IP'
                      ? `${(state.densityKgM3 * 0.062428).toFixed(4)} lb/ft³`
                      : `${state.densityKgM3.toFixed(3)} kg/m³`
                  }
                />
              </AdwPreferencesGroup>
            </>
          ) : (
            <>
              <AdwPreferencesGroup title="Tipo de Processo &amp; Fluxo Principal">
                <AdwComboRow
                  id="proc-type"
                  label="Processo"
                  value={procInput.processType}
                  onChange={(v) =>
                    setProcInput((p) => ({ ...p, processType: v as PsychroProcessType }))
                  }
                  options={(Object.keys(PROCESS_LABELS) as PsychroProcessType[]).map((k) => ({
                    value: k,
                    label: PROCESS_LABELS[k],
                  }))}
                />
                <AdwUnitSpinRow
                  id="proc-t1"
                  quantity="temp"
                  ariaLabel="Temperatura de Bulbo Seco Entrada Ar 1"
                  label={
                    <span>
                      <Sym base="T" sub="bs" /> Entrada (Ar 1)
                    </span>
                  }
                  step={0.5}
                  min={-5}
                  max={48}
                  value={procInput.air1DryBulbC}
                  onChange={(v) => setProcInput((p) => ({ ...p, air1DryBulbC: v }))}
                />
                <AdwSpinRow
                  id="proc-rh1"
                  label="Umidade Rel. (Ar 1)"
                  unit="%"
                  step={5}
                  min={10}
                  max={100}
                  value={procInput.air1RhPct}
                  onChange={(v) => setProcInput((p) => ({ ...p, air1RhPct: v }))}
                />
                <AdwUnitSpinRow
                  id="proc-flow1"
                  quantity="volFlow"
                  label="Vazão de Ar 1"
                  step={250}
                  min={100}
                  max={50000}
                  value={procInput.air1FlowM3H}
                  onChange={(v) => setProcInput((p) => ({ ...p, air1FlowM3H: v }))}
                />
              </AdwPreferencesGroup>

              <AdwPreferencesGroup title="Parâmetros do Equipamento">
                {procInput.processType === 'mixing' && (
                  <>
                    <AdwUnitSpinRow
                      id="proc-t2"
                      quantity="temp"
                      ariaLabel="Temperatura de Bulbo Seco Fluxo 2"
                      label={
                        <span>
                          <Sym base="T" sub="bs" /> Fluxo 2 (Externo)
                        </span>
                      }
                      step={0.5}
                      min={-5}
                      max={48}
                      value={procInput.air2DryBulbC}
                      onChange={(v) => setProcInput((p) => ({ ...p, air2DryBulbC: v }))}
                    />
                    <AdwSpinRow
                      id="proc-rh2"
                      label="Umidade Rel. Fluxo 2"
                      unit="%"
                      step={5}
                      min={10}
                      max={100}
                      value={procInput.air2RhPct}
                      onChange={(v) => setProcInput((p) => ({ ...p, air2RhPct: v }))}
                    />
                    <AdwUnitSpinRow
                      id="proc-flow2"
                      quantity="volFlow"
                      label="Vazão Fluxo 2"
                      step={200}
                      min={100}
                      max={50000}
                      value={procInput.air2FlowM3H}
                      onChange={(v) => setProcInput((p) => ({ ...p, air2FlowM3H: v }))}
                    />
                  </>
                )}

                {procInput.processType === 'cooling_coil' && (
                  <>
                    <AdwUnitSpinRow
                      id="proc-adp"
                      quantity="temp"
                      label="Orvalho do Aparato (ADP)"
                      hint={{
                        title: 'Apparatus Dew Point (ADP)',
                        body: 'Temperatura efetiva média da superfície úmida da serpentina (φ = 100%). Quanto menor o ADP relativo ao ponto de orvalho do ar, maior a remoção de calor latente.',
                      }}
                      step={0.5}
                      min={-5}
                      max={22}
                      value={procInput.coilAdpC}
                      onChange={(v) => setProcInput((p) => ({ ...p, coilAdpC: v }))}
                    />
                    <AdwSliderRow
                      id="proc-bf"
                      label="Fator de Bypass (BF)"
                      hint={{
                        title: 'Fator de Bypass da Serpentina',
                        body: 'Fração do fluxo de ar que atravessa a serpentina sem trocar calor diretamente com as aletas (tipicamente 0,05 a 0,25 conforme número de fileiras e espaçamento).',
                      }}
                      valueLabel={`${(procInput.coilBypassFactor * 100).toFixed(0)}%`}
                      min={0.05}
                      max={0.5}
                      step={0.01}
                      value={procInput.coilBypassFactor}
                      onChange={(v) => setProcInput((p) => ({ ...p, coilBypassFactor: v }))}
                    />
                  </>
                )}

                {procInput.processType === 'heating' && (
                  <AdwUnitSpinRow
                    id="proc-heat"
                    quantity="deltaT"
                    label="Aquecimento Sensível (ΔT)"
                    step={1}
                    min={1}
                    max={40}
                    value={procInput.heatingDeltaTK}
                    onChange={(v) => setProcInput((p) => ({ ...p, heatingDeltaTK: v }))}
                  />
                )}

                {procInput.processType === 'humidification' && (
                  <AdwSliderRow
                    id="proc-hum"
                    label="Efetividade Saturação Adiabática"
                    valueLabel={`${(procInput.humidifierEffectiveness * 100).toFixed(0)}%`}
                    min={0.1}
                    max={0.95}
                    step={0.05}
                    value={procInput.humidifierEffectiveness}
                    onChange={(v) => setProcInput((p) => ({ ...p, humidifierEffectiveness: v }))}
                  />
                )}

                <AdwUnitSpinRow
                  id="proc-alt"
                  quantity="length"
                  label="Altitude"
                  step={50}
                  min={0}
                  max={4000}
                  value={procInput.altitudeM}
                  onChange={(v) => setProcInput((p) => ({ ...p, altitudeM: v }))}
                />
              </AdwPreferencesGroup>
            </>
          )}
        </aside>

        <div className="min-w-0 flex-1 space-y-4">
          {((subMode === 'point' && state && state.warnings.length > 0) ||
            (subMode === 'process' && proc && proc.warnings.length > 0)) && (
            <AdwBanner tone="warning">
              {subMode === 'point' ? state?.warnings.join(' ') : proc?.warnings.join(' ')}
            </AdwBanner>
          )}
          {subMode === 'process' && proc && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <AdwMetricTile
                  highlight
                  label="Estado de Saída"
                  value={`${convertTempFromC(proc.stateOut.dryBulbC, unitSystem).value.toFixed(1)} ${tUnit}`}
                  detail={`φ = ${proc.stateOut.relativeHumidityPct.toFixed(0)}% · W = ${unitSystem === 'IP' ? `${(proc.stateOut.humidityRatioGKg * 7).toFixed(1)} gr/lb` : `${proc.stateOut.humidityRatioGKg.toFixed(2)} g/kg`}`}
                />
                <AdwMetricTile
                  label="Carga Térmica Total"
                  value={convertPowerFromKW(Math.abs(proc.totalHeatKW), unitSystem).value.toFixed(2)}
                  unit={unitSystem === 'IP' ? 'TR' : 'kW'}
                  detail={`Sensível ${convertPowerFromKW(Math.abs(proc.sensibleHeatKW), unitSystem).value.toFixed(2)} · Latente ${convertPowerFromKW(Math.abs(proc.latentHeatKW), unitSystem).value.toFixed(2)}`}
                />
                <AdwMetricTile
                  label="Fator de Calor Sensível (SHR)"
                  value={proc.sensibleHeatRatio !== null ? proc.sensibleHeatRatio.toFixed(2) : 'N/A'}
                  detail={
                    unitSystem === 'IP'
                      ? `Vazão mássica ${convertMassFlowFromKgH(proc.totalMassFlowKgS * 3600, unitSystem).value.toFixed(0)} lb/h · ${convertVolFlowFromM3H(procInput.air1FlowM3H, unitSystem).value.toFixed(0)} CFM`
                      : `Vazão mássica ${proc.totalMassFlowKgS.toFixed(2)} kg/s`
                  }
                />
                <AdwMetricTile
                  label={procInput.processType === 'humidification' ? 'Água Evaporada' : 'Condensado Drenado'}
                  value={convertMassFlowFromKgH(proc.condensateOrWaterKgH, unitSystem).value.toFixed(1)}
                  unit={unitSystem === 'IP' ? 'lb/h' : 'kg/h'}
                  detail={
                    <span>
                      <Sym base="h" sub="saída" /> ={' '}
                      {convertEnthalpyFromKJkg(proc.stateOut.enthalpyKJkg, unitSystem).value.toFixed(1)}{' '}
                      {unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}
                    </span>
                  }
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--adw-fg-muted)' }}>
                Resíduo de balanço energético: {proc.energyBalanceResidualKW.toExponential(2)} kW
                {proc.isApproximate ? ' · Modelo aproximado (Arden Buck / gás ideal)' : ''}
              </div>
            </div>
          )}

          <div className="adw-card overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              style={{ borderBottom: '1px solid var(--adw-hairline)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
                Carta Psicrométrica (ASHRAE)
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono tabular-nums" style={{ color: 'var(--adw-fg-muted)' }}>
                  {subMode === 'point' && state ? (
                    <span>
                      <Sym base="T" sub="bs" /> {convertTempFromC(state.dryBulbC, unitSystem).value.toFixed(1)} {tUnit} ·
                      W {unitSystem === 'IP' ? `${(state.humidityRatioGKg * 7).toFixed(1)} gr/lb` : `${state.humidityRatioGKg.toFixed(2)} g/kg`} · h{' '}
                      {convertEnthalpyFromKJkg(state.enthalpyKJkg, unitSystem).value.toFixed(1)}{' '}
                      {unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}
                    </span>
                  ) : (
                    PROCESS_LABELS[procInput.processType]
                  )}
                </span>
                {subMode === 'process' && proc && (
                  <button
                    type="button"
                    onClick={handleExportProcessCsv}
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
                )}
              </div>
            </div>

            <div className="p-2.5 sm:p-3.5">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${W} ${H}`}
                onMouseMove={(e) => setPsyProbe(evalChartProbe(e.clientX, e.clientY))}
                onMouseLeave={() => setPsyProbe(null)}
                onClick={(e) => {
                  if (subMode !== 'point') return;
                  const p = evalChartProbe(e.clientX, e.clientY);
                  if (p) {
                    setInput((prev) => ({
                      ...prev,
                      dryBulbC: p.tdbC,
                      relativeHumidityPct: p.rhPct,
                    }));
                  }
                }}
                className={`h-auto w-full select-none ${subMode === 'point' ? 'cursor-pointer' : 'cursor-crosshair'}`}
                role="img"
                aria-label="Carta psicrométrica de ar úmido"
              >
                {[-10, 0, 10, 20, 30, 40, 50].map((t) => (
                  <g key={`pt-${t}`}>
                    <line x1={mapX(t)} y1={PAD.top} x2={mapX(t)} y2={PAD.top + PLOT_H} stroke="var(--adw-hairline)" />
                    <text x={mapX(t)} y={PAD.top + PLOT_H + 18} textAnchor="middle" fill="var(--adw-fg-muted)" className="font-mono text-[11px]">
                      {Math.round(convertTempFromC(t, unitSystem).value)}
                    </text>
                  </g>
                ))}

                {[0, 5, 10, 15, 20, 25, 30].map((w) => (
                  <g key={`pw-${w}`}>
                    <line x1={PAD.left} y1={mapY(w)} x2={PAD.left + PLOT_W} y2={mapY(w)} stroke="var(--adw-hairline)" />
                    <text x={PAD.left + PLOT_W + 8} y={mapY(w) + 4} fill="var(--adw-fg-muted)" className="font-mono text-[11px]">
                      {unitSystem === 'IP' ? Math.round(w * 7) : w}
                    </text>
                  </g>
                ))}

                {enthalpyLines.map((line) => {
                  if (!line) return null;
                  const hDisp = convertEnthalpyFromKJkg(line.hTarget, unitSystem);
                  return (
                    <g key={`h-${line.hTarget}`}>
                      <path d={line.d} fill="none" stroke="var(--adw-success)" strokeOpacity={0.35} strokeDasharray="3 3" />
                      <text
                        data-property-label="enthalpy"
                        x={line.labelPt.x + 2}
                        y={line.labelPt.y - 4}
                        fill="var(--adw-success)"
                        fillOpacity={0.85}
                        className="font-mono text-[9.5px]"
                      >
                        {hDisp.value.toFixed(0)} {hDisp.unit}
                      </text>
                    </g>
                  );
                })}

                {rhCurves.map((c) => (
                  <g key={`rh-${c.rh}`}>
                    <path
                      d={c.d}
                      fill="none"
                      stroke={c.rh === 100 ? 'var(--adw-accent-text)' : 'var(--adw-border)'}
                      strokeWidth={c.rh === 100 ? 2.2 : 1.1}
                    />
                    {c.labelPt && (
                      <text
                        data-property-label="rh"
                        x={c.labelPt.x}
                        y={c.labelPt.y}
                        fill="var(--adw-fg-muted)"
                        className="font-mono text-[9.5px]"
                      >
                        {c.rh}%
                      </text>
                    )}
                  </g>
                ))}

                {subMode === 'point' && state ? (
                  <>
                    <line x1={px} y1={PAD.top} x2={px} y2={PAD.top + PLOT_H} stroke="var(--adw-orange)" strokeOpacity={0.6} strokeDasharray="4 3" />
                    <line x1={PAD.left} y1={py} x2={PAD.left + PLOT_W} y2={py} stroke="var(--adw-orange)" strokeOpacity={0.6} strokeDasharray="4 3" />
                    <circle cx={px} cy={py} r={6} fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth={2} />
                  </>
                ) : (
                  proc && (() => {
                    const plotBounds = { x: PAD.left + 4, y: PAD.top + 4, w: PLOT_W - 8, h: PLOT_H - 8 };
                    const PSY_ARROW_POLYGON = [
                      { x: -6.2, y: -4.6 },
                      { x: 6.6, y: 0 },
                      { x: -6.2, y: 4.6 },
                      { x: -3.6, y: 0 },
                    ] as const;
                    const propertyObstacles: DiagramObstacle[] = [];
                    for (const line of enthalpyLines) {
                      if (!line) continue;
                      const hDisp = convertEnthalpyFromKJkg(line.hTarget, unitSystem);
                      const txt = `${hDisp.value.toFixed(0)} ${hDisp.unit}`;
                      const w = estimateLabelWidth(txt, 9.5);
                      propertyObstacles.push({
                        kind: 'rect',
                        x: line.labelPt.x + 2,
                        y: line.labelPt.y - 13.5,
                        w,
                        h: 11.5,
                        id: `psy-h-${line.hTarget}`,
                      });
                    }
                    for (const c of rhCurves) {
                      if (!c.labelPt) continue;
                      const txt = `${c.rh}%`;
                      const w = estimateLabelWidth(txt, 9.5);
                      propertyObstacles.push({
                        kind: 'rect',
                        x: c.labelPt.x,
                        y: c.labelPt.y - 9.5,
                        w,
                        h: 11.5,
                        id: `psy-rh-${c.rh}`,
                      });
                    }
                    const markerObstacles: DiagramObstacle[] = proc.markers.map((m) => ({
                      kind: 'circle',
                      x: mapX(m.state.dryBulbC),
                      y: mapY(Math.min(W_MAX, m.state.humidityRatioGKg)),
                      r: 8.5,
                      id: `psy-m-${m.id}`,
                    }));
                    const arrowObstacles: DiagramObstacle[] = [...markerObstacles, ...propertyObstacles];
                    const arrowDiagnostics: ArrowPlacementResult[] = [];
                    const lineSegs: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> = [];
                    const segArrows = proc.processSegments.map((seg, i) => {
                      const from = { x: mapX(seg.from.T), y: mapY(Math.min(W_MAX, seg.from.W)) };
                      const to = { x: mapX(seg.to.T), y: mapY(Math.min(W_MAX, seg.to.W)) };
                      lineSegs.push({ a: from, b: to });
                      const res = placeFlowArrowsWithDiagnostics([from, to], arrowObstacles, {
                        id: `psy-seg-${i}`,
                        bounds: plotBounds,
                        maxArrows: 1,
                        endPadding: 8,
                        symbolPolygon: PSY_ARROW_POLYGON,
                        strokeWidth: 2.4,
                        haloPad: 0.45,
                        fullScale: 1.0,
                        compactScale: 0.78,
                        minReadableScale: 0.62,
                        minClearance: 0.05,
                        minSegmentLength: 16,
                        allowCallout: true,
                      });
                      arrowDiagnostics.push(res);
                      for (const a of res.arrows) {
                        arrowObstacles.push(arrowToObstacle(a, `psy-arr-${i}`, 0.6));
                      }
                      return { i, seg, from, to, arrs: res.arrows };
                    });
                    const failedDiagCount = arrowDiagnostics.filter((d) => d.status !== 'placed').length;
                    const placedLabels = placeDiagramLabels(
                      proc.markers.map((m) => ({
                        id: m.id,
                        text: m.id,
                        anchorX: mapX(m.state.dryBulbC),
                        anchorY: mapY(Math.min(W_MAX, m.state.humidityRatioGKg)),
                        fontSize: 11,
                        markerRadius: 6.5,
                        preferredSide: 'top-right' as const,
                      })),
                      plotBounds,
                      arrowObstacles,
                      lineSegs
                    );
                    const lblById = new Map(placedLabels.map((l) => [l.id, l]));
                    return (
                      <g
                        data-psychro-diagnostics-failed={failedDiagCount}
                        data-psychro-diagnostics-ids={arrowDiagnostics
                          .filter((d) => d.status !== 'placed')
                          .map((d) => d.pipeOrProcessId ?? '?')
                          .join(',')}
                      >
                        {segArrows.map(({ i, seg, from, to }) => (
                          <line
                            key={`seg-${i}`}
                            data-psychro-segment={i}
                            data-process-id={`psy-seg-${i}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke="var(--adw-orange)"
                            strokeWidth={seg.dashed ? 1.8 : 2.8}
                            strokeDasharray={seg.dashed ? '4 4' : undefined}
                            pointerEvents="none"
                          />
                        ))}
                        {segArrows.flatMap(({ i, arrs }) =>
                          arrs
                            .filter((a) => a.placement === 'callout' && a.leaderFrom && a.leaderTo)
                            .map((a, ai) => (
                              <line
                                key={`psy-arr-leader-${i}-${ai}`}
                                data-arrow-callout-leader={`psy-seg-${i}`}
                                x1={a.leaderFrom!.x.toFixed(1)}
                                y1={a.leaderFrom!.y.toFixed(1)}
                                x2={a.leaderTo!.x.toFixed(1)}
                                y2={a.leaderTo!.y.toFixed(1)}
                                stroke="var(--adw-orange)"
                                strokeWidth={0.95}
                                strokeOpacity={0.62}
                                strokeDasharray="2.5 2.5"
                                pointerEvents="none"
                              />
                            ))
                        )}
                        {segArrows.flatMap(({ i, arrs }) =>
                          arrs.map((a, ai) => (
                            <g
                              key={`psy-arr-${i}-${ai}`}
                              data-psychro-arrow={i}
                              data-flow-arrow={`psy-seg-${i}`}
                              data-process-id={`psy-seg-${i}`}
                              data-arrow-kind="psychro-process"
                              data-arrow-placement={a.placement}
                              data-arrow-angle={a.angleDeg.toFixed(1)}
                              data-arrow-scale={a.scale.toFixed(2)}
                              data-arrow-compact={a.compact ? 'true' : 'false'}
                              data-arrow-status="placed"
                              transform={`translate(${a.x.toFixed(1)},${a.y.toFixed(1)}) rotate(${a.angleDeg.toFixed(1)}) scale(${a.scale.toFixed(2)})`}
                              pointerEvents="none"
                            >
                              <polygon
                                points="-6.2,-4.6 6.6,0 -6.2,4.6 -3.6,0"
                                fill="var(--adw-orange)"
                                stroke="var(--adw-card-bg)"
                                strokeWidth={2.4}
                                strokeLinejoin="round"
                                paintOrder="stroke"
                              />
                            </g>
                          ))
                        )}
                        {placedLabels
                          .filter((l) => l.needsLeader)
                          .map((l) => (
                            <line
                              key={`psy-leader-${l.id}`}
                              x1={l.anchorX.toFixed(1)}
                              y1={l.anchorY.toFixed(1)}
                              x2={l.leaderEndX.toFixed(1)}
                              y2={l.leaderEndY.toFixed(1)}
                              stroke="var(--adw-fg-subtle)"
                              strokeWidth={0.9}
                              strokeOpacity={0.75}
                              pointerEvents="none"
                            />
                          ))}
                        {proc.markers.map((m) => {
                          const cx = mapX(m.state.dryBulbC);
                          const cy = mapY(Math.min(W_MAX, m.state.humidityRatioGKg));
                          const lbl = lblById.get(m.id);
                          return (
                            <g key={m.id} data-psychro-marker={m.id}>
                              <circle
                                cx={cx}
                                cy={cy}
                                r={5.5}
                                fill={m.id === 'M' || m.id === '2' ? 'var(--adw-orange)' : 'var(--adw-accent)'}
                                stroke="var(--adw-card-bg)"
                                strokeWidth={2}
                              />
                              {lbl && (
                                <text
                                  data-psychro-label={m.id}
                                  x={lbl.x.toFixed(1)}
                                  y={lbl.y.toFixed(1)}
                                  textAnchor={lbl.textAnchor}
                                  fill="var(--adw-fg)"
                                  stroke="var(--adw-card-bg)"
                                  strokeWidth={3}
                                  paintOrder="stroke"
                                  className="font-mono text-[11px] font-bold"
                                >
                                  {m.id}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })()
                )}

                {psyProbe && (
                  <g>
                    <line x1={psyProbe.svgX} y1={PAD.top} x2={psyProbe.svgX} y2={PAD.top + PLOT_H} stroke="var(--adw-fg-subtle)" strokeDasharray="3 3" />
                    <line x1={PAD.left} y1={psyProbe.svgY} x2={PAD.left + PLOT_W} y2={psyProbe.svgY} stroke="var(--adw-fg-subtle)" strokeDasharray="3 3" />
                    <circle cx={psyProbe.svgX} cy={psyProbe.svgY} r={4} fill="var(--adw-accent)" stroke="var(--adw-card-bg)" strokeWidth={1.5} />
                  </g>
                )}

                <rect x={PAD.left} y={PAD.top} width={PLOT_W} height={PLOT_H} fill="none" stroke="var(--adw-border)" />

                <text x={PAD.left + PLOT_W / 2} y={H - 10} textAnchor="middle" fill="var(--adw-fg-muted)" className="text-xs font-medium">
                  Temperatura de Bulbo Seco T
                  <tspan dy="2.5" fontSize="8.5">bs</tspan>
                  <tspan dy="-2.5"> [{tUnit}]</tspan>
                </text>
                <text
                  x={W - 14}
                  y={PAD.top + PLOT_H / 2}
                  textAnchor="middle"
                  transform={`rotate(-90 ${W - 14} ${PAD.top + PLOT_H / 2})`}
                  fill="var(--adw-fg-muted)"
                  className="text-xs font-medium"
                >
                  {unitSystem === 'IP' ? 'Umidade Absoluta W [gr/lb ar seco]' : 'Umidade Absoluta W [g/kg ar seco]'}
                </text>
              </svg>

              <div
                className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums"
                style={{ borderTop: '1px solid var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
              >
                {psyProbe ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                      <Sym base="T" sub="bs" /> = {convertTempFromC(psyProbe.tdbC, unitSystem).value.toFixed(1)} {tUnit}
                    </span>
                    <span>φ = {psyProbe.rhPct.toFixed(0)}%</span>
                    <span>
                      W = {unitSystem === 'IP' ? `${(psyProbe.wGKg * 7).toFixed(1)} gr/lb` : `${psyProbe.wGKg.toFixed(2)} g/kg`}
                    </span>
                    <span>
                      <Sym base="T" sub="bu" /> = {convertTempFromC(psyProbe.wetBulbC, unitSystem).value.toFixed(1)} {tUnit}
                    </span>
                    <span>
                      <Sym base="T" sub="po" /> = {Number.isFinite(psyProbe.dewPointC) ? `${convertTempFromC(psyProbe.dewPointC, unitSystem).value.toFixed(1)} ${tUnit}` : 'N/D'}
                    </span>
                    <span>
                      h = {convertEnthalpyFromKJkg(psyProbe.enthalpyKJkg, unitSystem).value.toFixed(1)} {unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}
                    </span>
                  </div>
                ) : (
                  <span className="font-sans text-[11.5px]">
                    {subMode === 'point'
                      ? 'Passe o cursor para ler o estado do ar úmido ou clique na carta para posicionar o ponto.'
                      : 'Passe o cursor sobre a carta ASHRAE para consultar propriedades instantâneas.'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
