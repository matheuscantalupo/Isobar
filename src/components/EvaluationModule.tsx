import React, { useDeferredValue, useMemo, useState } from 'react';
import { REFRIGERANT_LIST } from '../thermo/refrigerants';
import { OperationEvalInput, evaluateSystemOperation } from '../thermo/evaluation';
import { useEngineering } from '../context/EngineeringContext';
import { convertDeltaTFromK, convertPressureFromBar, convertTempFromC } from '../thermo/units';
import { SciText, Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwInfoRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSpinRow,
  AdwSwitchRow,
  AdwUnitSpinRow,
} from './AdwWidgets';

export const EvaluationModule: React.FC = () => {
  const { unitSystem, siPressureUnit, pressureBasis, coolpropTick } = useEngineering();
  const [input, setInput] = useState<OperationEvalInput>({
    refrigerantId: 'R449A',
    usePressureInputs: false,
    pEvapBar: 3.6,
    tEvapSatC: -12,
    tSuctionMeasuredC: 1,
    pCondBar: 19.2,
    tCondSatC: 46,
    tLiquidMeasuredC: 43,
    tDischargeMeasuredC: 102,
    tColdSpaceC: -4,
    tAmbientC: 30,
    coolingCapacityKW: 42,
    measuredElecPowerKW: 19.5,
    ratedSweptVolumeM3H: 68,
    etaMechElec: 0.9,
    designSuperheatK: 7,
    designSubcoolK: 3,
    operatingHoursPerYear: 5200,
    electricityCostPerKWh: 0.85,
  });

  const deferredInput = useDeferredValue(input);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  const out = useMemo(() => evaluateSystemOperation(deferredInput), [deferredInput, coolpropTick]);
  const update = <K extends keyof OperationEvalInput>(k: K, v: OperationEvalInput[K]) =>
    setInput((p) => ({ ...p, [k]: v }));

  const pEvapDisp = convertPressureFromBar(out.pEvapBar, unitSystem, pressureBasis, siPressureUnit);
  const pCondDisp = convertPressureFromBar(out.pCondBar, unitSystem, pressureBasis, siPressureUnit);
  const pDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2;
  const tEvapDisp = Number.isFinite(out.tEvapSatC) ? convertTempFromC(out.tEvapSatC, unitSystem) : null;
  const tHighRefC = out.isTranscritical ? out.tGasCoolerOutC : out.tCondSatC;
  const tCondDisp = tHighRefC !== null && Number.isFinite(tHighRefC) ? convertTempFromC(tHighRefC, unitSystem) : null;
  const dTUnit = unitSystem === 'IP' ? '°R' : 'K';

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
        <AdwPreferencesGroup title="Leituras de Campo">
          <AdwComboRow
            id="ev-ref"
            label="Fluido Instalado"
            value={input.refrigerantId}
            onChange={(v) => update('refrigerantId', v)}
            options={REFRIGERANT_LIST.map((r) => ({ value: r.id, label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})` }))}
          />
          <AdwSwitchRow
            id="ev-pressmode"
            label="Informar Pressões (Manômetro)"
            subtitle={
              <span>
                Converte <Sym base="P" sub="suc" /> / <Sym base="P" sub="desc" /> em{' '}
                <Sym base="T" sub="sat" /> automaticamente
              </span>
            }
            checked={input.usePressureInputs}
            onChange={(v) => update('usePressureInputs', v)}
          />
          {input.usePressureInputs ? (
            <>
              <AdwUnitSpinRow id="ev-pe" quantity="pressure" label={`Pressão Sucção (${pressureBasis === 'gauge' ? 'Man.' : 'Abs.'})`} step={0.2} min={0.3} max={60} value={input.pEvapBar} onChange={(v) => update('pEvapBar', v)} />
              <AdwUnitSpinRow id="ev-pc" quantity="pressure" label={`Pressão Descarga (${pressureBasis === 'gauge' ? 'Man.' : 'Abs.'})`} step={0.5} min={2} max={110} value={input.pCondBar} onChange={(v) => update('pCondBar', v)} />
            </>
          ) : (
            <>
              <AdwUnitSpinRow id="ev-te" quantity="temp" label="T Evaporação (Saturada)" step={1} min={-50} max={20} value={input.tEvapSatC} onChange={(v) => update('tEvapSatC', v)} />
              <AdwUnitSpinRow id="ev-tc" quantity="temp" label="T Condensação (Saturada)" step={1} min={15} max={65} value={input.tCondSatC} onChange={(v) => update('tCondSatC', v)} />
            </>
          )}
          <AdwUnitSpinRow id="ev-tsuc" quantity="temp" label="T Linha de Sucção (Medida)" step={1} min={-45} max={45} value={input.tSuctionMeasuredC} onChange={(v) => update('tSuctionMeasuredC', v)} />
          <AdwUnitSpinRow id="ev-tliq" quantity="temp" label="T Linha de Líquido (Medida)" step={1} min={5} max={65} value={input.tLiquidMeasuredC} onChange={(v) => update('tLiquidMeasuredC', v)} />
          <AdwUnitSpinRow id="ev-tdis" quantity="temp" label="T Descarga Compressor" step={2} min={25} max={180} value={input.tDischargeMeasuredC} onChange={(v) => update('tDischargeMeasuredC', v)} />
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Meio Externo &amp; Potência Medida">
          <AdwUnitSpinRow id="ev-troom" quantity="temp" label="T Câmara / Fluido Frio" step={1} min={-40} max={30} value={input.tColdSpaceC} onChange={(v) => update('tColdSpaceC', v)} />
          <AdwUnitSpinRow id="ev-tamb" quantity="temp" label="T Ambiente / Água Cond." step={1} min={0} max={50} value={input.tAmbientC} onChange={(v) => update('tAmbientC', v)} />
          <AdwUnitSpinRow id="ev-q0" quantity="power" label="Carga Térmica Estimada" step={2} min={1} max={3000} value={input.coolingCapacityKW} onChange={(v) => update('coolingCapacityKW', v)} />
          <AdwSpinRow id="ev-kw" label="Potência Elétrica Medida" unit="kW" step={0.5} min={0.5} max={1500} value={input.measuredElecPowerKW} onChange={(v) => update('measuredElecPowerKW', v)} />
          <AdwUnitSpinRow id="ev-vol" quantity="volFlow" label="Deslocamento Nominal" step={2} min={1} max={3000} value={input.ratedSweptVolumeM3H} onChange={(v) => update('ratedSweptVolumeM3H', v)} />
        </AdwPreferencesGroup>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <AdwMetricTile
            highlight={!out.hasInsufficientData}
            label="COP Real Medido"
            value={out.hasInsufficientData ? 'N/D' : out.measuredCop.toFixed(2)}
            detail={
              out.hasInsufficientData
                ? 'Dados insuficientes para cálculo'
                : out.carnotRatioPct !== null && out.idealCarnotCop !== null
                  ? `Carnot ${out.carnotRatioPct.toFixed(1)}% · Ideal ${out.idealCarnotCop.toFixed(2)}`
                  : 'Carnot N/A — regime transcrítico'
            }
          />
          <AdwMetricTile
            label={out.isTranscritical ? 'Superaquecimento / Gas Cooler' : 'Superaquecimento / Subresf.'}
            value={
              Number.isFinite(out.actualSuperheatK)
                ? `${convertDeltaTFromK(out.actualSuperheatK, unitSystem).value.toFixed(1)} ${dTUnit}`
                : 'N/D'
            }
            detail={
              out.isTranscritical || out.actualSubcoolK === null
                ? 'Subresfriamento: N/A (gas cooler)'
                : `Subresfriamento ${convertDeltaTFromK(out.actualSubcoolK, unitSystem).value.toFixed(1)} ${dTUnit}`
            }
          />
          <AdwMetricTile
            label="Eficiências Compressor"
            value={
              out.isentropicEffPowerPct !== null
                ? `${out.isentropicEffPowerPct.toFixed(1)}%`
                : 'N/D'
            }
            detail={
              out.hasInsufficientData || out.isentropicEffPowerPct === null ? (
                <span>
                  Requer Q₀, <Sym base="P" sub="elét" /> e <Sym base="V" sub="varrido" /> consistentes
                </span>
              ) : (
                <span>
                  <Sym base="η" sub="is,h" />{' '}
                  {out.isentropicEffEnthalpyPct !== null
                    ? `${out.isentropicEffEnthalpyPct.toFixed(1)}%`
                    : 'N/D'}{' '}
                  · <Sym base="η" sub="vol" />{' '}
                  {out.actualVolumetricEffPct !== null
                    ? `${out.actualVolumetricEffPct.toFixed(0)}%`
                    : 'N/D'}{' '}
                  · <Sym base="r" sub="p" /> {out.pressureRatio.toFixed(2)}
                </span>
              )
            }
          />
          <AdwMetricTile
            label="Economia Preliminar"
            value={
              out.annualSavingsPotentialCost !== null
                ? `R$ ${(out.annualSavingsPotentialCost / 1000).toFixed(1)}k`
                : 'N/D'
            }
            unit={out.annualSavingsPotentialCost !== null ? '/ano' : undefined}
            detail={
              out.annualSavingsPotentialKWh !== null
                ? `~${out.annualSavingsPotentialKWh.toFixed(0)} kWh/ano (est. ±35%–50%)`
                : 'Sem estimativa financeira confiável'
            }
          />
        </div>

        {out.efficiencyDivergencePct !== null && out.efficiencyDivergencePct > 12 && (
          <AdwBanner tone="warning">
            Divergência elevada entre métodos isentrópicos (|η_is,P − η_is,h| ={' '}
            {out.efficiencyDivergencePct.toFixed(1)} pp). Verifique perda de calor na carcaça, precisão de Q₀ estimado ou calibração do sensor de descarga.
          </AdwBanner>
        )}

        <AdwBanner tone="info">{out.savingsUncertaintyNote}</AdwBanner>

        <AdwPreferencesGroup title="Diagnóstico Operacional (Auditoria em Campo)">
          {out.findings.map((f) => {
            const tone =
              f.severity === 'critical'
                ? 'error'
                : f.severity === 'warning'
                  ? 'warning'
                  : f.severity === 'insufficient'
                    ? 'info'
                    : 'success';
            return (
              <div key={f.title} className="p-3">
                <AdwBanner tone={tone}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-black/10 dark:bg-white/15">
                      {f.level}
                    </span>
                    <span className="font-semibold">
                      <SciText text={f.title} />
                    </span>
                  </div>
                  <div className="mt-1 font-normal opacity-90">
                    <SciText text={f.detail} />
                  </div>
                  {f.supportingMeasurements.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10.5px]">
                      {f.supportingMeasurements.map((m) => (
                        <span
                          key={m}
                          className="rounded px-1.5 py-0.5 bg-black/10 dark:bg-white/10"
                        >
                          <SciText text={m} />
                        </span>
                      ))}
                    </div>
                  )}
                </AdwBanner>
              </div>
            );
          })}
        </AdwPreferencesGroup>

        <AdwPreferencesGroup title="Resumo Termodinâmico da Inspeção">
          <AdwInfoRow
            label="Pressão / Temp. Evaporação (Orvalho)"
            value={
              Number.isFinite(out.pEvapBar) && tEvapDisp
                ? `${pEvapDisp.value.toFixed(pDecimals)} ${pEvapDisp.unit} · ${tEvapDisp.value.toFixed(1)} ${tEvapDisp.unit}`
                : 'N/D'
            }
          />
          <AdwInfoRow
            label={out.isTranscritical ? 'Pressão / Saída do Gas Cooler' : 'Pressão / Temp. Condensação (Bolha)'}
            value={
              Number.isFinite(out.pCondBar) && tCondDisp
                ? `${pCondDisp.value.toFixed(pDecimals)} ${pCondDisp.unit} · ${tCondDisp.value.toFixed(1)} ${tCondDisp.unit}`
                : 'N/D'
            }
          />
          <AdwInfoRow
            label={
              <span>
                Approach Evaporador (<Sym base="T" sub="câmara" /> − <Sym base="T" sub="orv,evap" />)
              </span>
            }
            value={
              Number.isFinite(out.evapApproachK)
                ? `${convertDeltaTFromK(out.evapApproachK, unitSystem).value.toFixed(1)} ${dTUnit}`
                : 'N/D'
            }
          />
          <AdwInfoRow
            label={
              out.isTranscritical ? (
                <span>
                  Approach Gas Cooler (<Sym base="T" sub="saída,gc" /> − <Sym base="T" sub="amb" />)
                </span>
              ) : (
                <span>
                  Approach Condensador (<Sym base="T" sub="bolha,cond" /> − <Sym base="T" sub="amb" />)
                </span>
              )
            }
            value={
              Number.isFinite(out.condApproachK)
                ? `${convertDeltaTFromK(out.condApproachK, unitSystem).value.toFixed(1)} ${dTUnit}`
                : 'N/D'
            }
          />
          <AdwInfoRow
            label={
              <span>
                Eficiência Isentrópica por Potência (<Sym base="η" sub="is,P" />)
              </span>
            }
            value={out.isentropicEffPowerPct !== null ? `${out.isentropicEffPowerPct.toFixed(1)}%` : 'N/D'}
          />
          <AdwInfoRow
            label={
              <span>
                Eficiência Isentrópica por Entalpia (<Sym base="η" sub="is,h" />)
              </span>
            }
            value={out.isentropicEffEnthalpyPct !== null ? `${out.isentropicEffEnthalpyPct.toFixed(1)}%` : 'N/D'}
          />
          <AdwInfoRow
            label="Penalidade por Condensador Alto (Preliminar)"
            value={
              out.condenserFoulingPenaltyKW !== null
                ? `${out.condenserFoulingPenaltyKW.toFixed(2)} kW`
                : 'N/D'
            }
            accent
          />
          <AdwInfoRow
            label="Penalidade por Superaquecimento Extra (Preliminar)"
            value={
              out.excessSuperheatPenaltyKW !== null
                ? `${out.excessSuperheatPenaltyKW.toFixed(2)} kW`
                : 'N/D'
            }
          />
        </AdwPreferencesGroup>
      </div>
    </div>
  );
};
