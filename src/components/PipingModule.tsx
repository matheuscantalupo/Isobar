import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, XCircle } from 'lucide-react';
import { REFRIGERANT_LIST } from '../thermo/refrigerants';
import {
  LineType,
  PIPE_CATALOG,
  PipeMaterial,
  PipeSizingInput,
  sizeRefrigerationPipe,
} from '../thermo/piping';
import { checkRiserOilReturn } from '../thermo/evaluation';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertDeltaPFromBar,
  convertDeltaTFromK,
  convertDiameterFromMm,
  convertMassFlowFromKgH,
  convertVelocityFromMS,
  downloadCsvFile,
} from '../thermo/units';
import { SciText, Sym } from './MathText';
import {
  AdwActionRow,
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSliderRow,
  AdwSwitchRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

const LINE_LABELS: Record<LineType, string> = {
  suction: 'Linha de Sucção (Vapor BP)',
  discharge: 'Linha de Descarga (Vapor AP)',
  liquid: 'Linha de Líquido (Subresfriado)',
};

export const PipingModule: React.FC = () => {
  const { unitSystem, siPressureUnit, pipingSeed, coolpropTick } = useEngineering();
  const [subMode, setSubMode] = useState<'sizing' | 'riser'>('sizing');

  const [input, setInput] = useState<PipeSizingInput>({
    refrigerantId: 'R410A',
    lineType: 'suction',
    material: 'copper_acr',
    coolingCapacityKW: 18,
    tEvapC: 5,
    tCondC: 45,
    equivalentLengthM: 25,
    maxDeltaTK: 1.0,
    hasVerticalRiser: true,
    minPartLoadPct: 50,
  });

  useEffect(() => {
    if (!pipingSeed) return;
    setInput((prev) => ({
      ...prev,
      refrigerantId: pipingSeed.refrigerantId,
      coolingCapacityKW: Number(Math.max(0.5, pipingSeed.coolingCapacityKW).toFixed(2)),
      tEvapC: pipingSeed.tEvapC,
      tCondC: pipingSeed.tCondC,
    }));
  }, [pipingSeed]);

  const [riserPipeIdMm, setRiserPipeIdMm] = useState(26.04);
  const [minPartLoadPct, setMinPartLoadPct] = useState(35);

  const deferredInput = useDeferredValue(input);
  const deferredRiserId = useDeferredValue(riserPipeIdMm);
  const deferredMinPart = useDeferredValue(minPartLoadPct);

  const sizingState = useMemo(() => {
    if (subMode !== 'sizing') return { output: null, error: null as string | null };
    try {
      return { output: sizeRefrigerationPipe(deferredInput), error: null as string | null };
    } catch (err) {
      return { output: null, error: err instanceof Error ? err.message : String(err) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [subMode, deferredInput, coolpropTick]);
  const output = sizingState.output;
  const riserCheck = useMemo(
    () =>
      subMode === 'riser'
        ? checkRiserOilReturn({
            refrigerantId: deferredInput.refrigerantId,
            lineType: deferredInput.lineType === 'discharge' ? 'discharge' : 'suction',
            pipeIdMm: deferredRiserId,
            coolingCapacityKW: deferredInput.coolingCapacityKW,
            minPartLoadPct: deferredMinPart,
            tEvapC: deferredInput.tEvapC,
            tCondC: deferredInput.tCondC,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [subMode, deferredInput, deferredRiserId, deferredMinPart, coolpropTick]
  );

  const update = <K extends keyof PipeSizingInput>(key: K, val: PipeSizingInput[K]) =>
    setInput((prev) => ({ ...prev, [key]: val }));

  const pipeChoices = useMemo(
    () => PIPE_CATALOG.filter((p) => p.material === input.material),
    [input.material]
  );

  const dTUnit = unitSystem === 'IP' ? '°R' : 'K';
  const dpUnit = convertDeltaPFromBar(0, unitSystem, siPressureUnit).unit;
  const dpDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 1 : 3;

  const handleExportCsv = () => {
    if (!output) return;
    const diaUnit = convertDiameterFromMm(0, unitSystem).unit;
    const velUnit = convertVelocityFromMS(0, unitSystem).unit;
    downloadCsvFile(
      `isobar-tubulacao-${deferredInput.refrigerantId}-${deferredInput.lineType}.csv`,
      [
        'Bitola Nominal',
        `DI [${diaUnit}]`,
        `Velocidade [${velUnit}]`,
        `DeltaP [${dpUnit}]`,
        `DeltaT_sat [${dTUnit}]`,
        'Veredito',
        'Retorno de Oleo',
        'Critérios Não Atendidos / Ressalvas',
      ],
      output.candidates.map((c) => [
        c.pipe.label,
        convertDiameterFromMm(c.pipe.idMm, unitSystem).value.toFixed(2),
        convertVelocityFromMS(c.velocityMS, unitSystem).value.toFixed(unitSystem === 'IP' ? 0 : 2),
        convertDeltaPFromBar(c.pressureDropBar, unitSystem, siPressureUnit).value.toFixed(dpDecimals),
        convertDeltaTFromK(c.deltaTSatK, unitSystem).value.toFixed(2),
        c.isRecommended
          ? 'RECOMENDACAO PRELIMINAR'
          : c.verdict === 'approved'
            ? 'ATENDE AOS CRITERIOS PRELIMINARES'
            : c.verdict === 'conditional'
              ? 'CONDICIONAL'
              : 'REPROVADO',
        c.oilReturn.note,
        [...c.failedCriteria, ...c.cautions].join(' | ') || c.note,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdwViewSwitcher
          value={subMode}
          onChange={(v) => setSubMode(v as 'sizing' | 'riser')}
          items={[
            { id: 'sizing', label: 'Dimensionamento de Bitolas (Darcy-Weisbach)' },
            { id: 'riser', label: 'Retorno de Óleo & Duplo Riser Vertical' },
          ]}
        />
      </div>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
          <AdwPreferencesGroup title="Fluido &amp; Linha">
            <AdwComboRow
              id="pipe-ref"
              label="Fluido Refrigerante"
              value={input.refrigerantId}
              onChange={(v) => update('refrigerantId', v)}
              options={REFRIGERANT_LIST.map((r) => ({
                value: r.id,
                label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})`,
              }))}
            />
            <AdwComboRow
              id="pipe-line"
              label="Trecho da Rede"
              value={input.lineType}
              onChange={(v) => {
                const lt = v as LineType;
                setInput((prev) => ({
                  ...prev,
                  lineType: lt,
                  maxDeltaTK: lt === 'liquid' ? 0.5 : 1.0,
                }));
              }}
              options={(Object.keys(LINE_LABELS) as LineType[]).map((lt) => ({
                value: lt,
                label: LINE_LABELS[lt],
              }))}
            />
            <AdwComboRow
              id="pipe-mat"
              label="Material do Tubo"
              value={input.material}
              onChange={(v) => {
                const nextMat = v as PipeMaterial;
                update('material', nextMat);
                const candidates = PIPE_CATALOG.filter((p) => p.material === nextMat);
                if (candidates.length > 0 && !candidates.some((p) => p.idMm === riserPipeIdMm)) {
                  const closest = candidates.reduce((best, cur) =>
                    Math.abs(cur.idMm - riserPipeIdMm) < Math.abs(best.idMm - riserPipeIdMm)
                      ? cur
                      : best
                  );
                  setRiserPipeIdMm(closest.idMm);
                }
              }}
              options={[
                { value: 'copper_acr', label: 'Cobre ACR (Tipo L)' },
                { value: 'steel_sch40', label: 'Aço Carbono Schedule 40' },
              ]}
            />
          </AdwPreferencesGroup>

          <AdwPreferencesGroup title="Regime &amp; Critérios">
            <AdwUnitSpinRow
              id="pipe-q0"
              quantity="power"
              ariaLabel="Capacidade Frigorífica Q0"
              label={
                <span>
                  Capacidade Frigorífica <Sym base="Q" sub="0" />
                </span>
              }
              step={2}
              min={0.5}
              max={2000}
              value={input.coolingCapacityKW}
              onChange={(v) => update('coolingCapacityKW', v)}
            />
            <AdwUnitSpinRow
              id="pipe-te"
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
              value={input.tEvapC}
              onChange={(v) => update('tEvapC', v)}
            />
            <AdwUnitSpinRow
              id="pipe-tc"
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
              value={input.tCondC}
              onChange={(v) => update('tCondC', v)}
            />
            {subMode === 'sizing' ? (
              <>
                <AdwUnitSpinRow
                  id="pipe-len"
                  quantity="length"
                  label="Comprimento Equivalente"
                  step={5}
                  min={1}
                  max={500}
                  value={input.equivalentLengthM}
                  onChange={(v) => update('equivalentLengthM', v)}
                />
                <AdwSliderRow
                  id="pipe-dt"
                  label={
                    <span>
                      Perda Máxima Admissível (Δ<Sym base="T" sub="sat" />)
                    </span>
                  }
                  hint={{
                    title: 'Critério ASHRAE de perda de carga',
                    body: 'Queda equivalente da temperatura de saturação provocada pelo atrito na tubulação. Recomenda-se ≤ 1,0 K na sucção/descarga e ≤ 0,5 K na linha de líquido para evitar flash gas.',
                  }}
                  valueLabel={`${convertDeltaTFromK(input.maxDeltaTK, unitSystem).value.toFixed(1)} ${dTUnit}`}
                  min={0.2}
                  max={2.5}
                  step={0.1}
                  value={input.maxDeltaTK}
                  onChange={(v) => update('maxDeltaTK', v)}
                />
                {input.lineType !== 'liquid' && (
                  <>
                    <AdwSwitchRow
                      id="pipe-vertical-riser"
                      label="Trecho com Coluna Ascendente (Riser)"
                      subtitle="Avalia arraste mínimo de óleo em plena e parcial carga"
                      checked={input.hasVerticalRiser ?? true}
                      onChange={(checked) => update('hasVerticalRiser', checked)}
                    />
                    {(input.hasVerticalRiser ?? true) && (
                      <AdwSliderRow
                        id="pipe-min-partload"
                        label="Carga Parcial Mínima (Riser)"
                        valueLabel={`${input.minPartLoadPct ?? 50}%`}
                        min={15}
                        max={100}
                        step={5}
                        value={input.minPartLoadPct ?? 50}
                        onChange={(v) => update('minPartLoadPct', v)}
                      />
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <AdwComboRow
                  id="riser-pipe"
                  label="Diâmetro da Coluna Vertical"
                  value={String(riserPipeIdMm)}
                  onChange={(v) => setRiserPipeIdMm(Number(v))}
                  options={pipeChoices.map((p) => ({
                    value: String(p.idMm),
                    label: `${p.label} (DI ${convertDiameterFromMm(p.idMm, unitSystem).value.toFixed(unitSystem === 'IP' ? 2 : 1)} ${convertDiameterFromMm(p.idMm, unitSystem).unit})`,
                  }))}
                />
                <AdwSliderRow
                  id="riser-partload"
                  label="Carga Parcial Mínima"
                  hint={{
                    title: 'Arraste de óleo em carga parcial',
                    body: 'Em sistemas com VFD ou estágios, a redução de vazão na coluna vertical pode impedir o arraste do filme de óleo lubrificante de volta ao cárter, exigindo duplo riser.',
                  }}
                  valueLabel={`${minPartLoadPct}%`}
                  min={15}
                  max={100}
                  step={5}
                  value={minPartLoadPct}
                  onChange={setMinPartLoadPct}
                />
              </>
            )}
          </AdwPreferencesGroup>
        </aside>

        <div className="min-w-0 flex-1 space-y-4">
          {subMode === 'sizing' && output ? (
            <>
              <AdwBanner
                tone={
                  output.hasAdequateRecommendation
                    ? 'success'
                    : output.candidates.some((c) => c.verdict === 'conditional')
                      ? 'warning'
                      : 'error'
                }
              >
                <SciText text={output.recommendationMessage} />
              </AdwBanner>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <AdwMetricTile
                  highlight={Boolean(output.recommended)}
                  label="Diâmetro Recomendado"
                  value={output.recommended ? output.recommended.pipe.label : 'Nenhum adequado'}
                  detail={
                    output.recommended
                      ? `DI = ${convertDiameterFromMm(output.recommended.pipe.idMm, unitSystem).value.toFixed(2)} ${convertDiameterFromMm(output.recommended.pipe.idMm, unitSystem).unit} · Vazão ${convertMassFlowFromKgH(output.massFlowKgS * 3600, unitSystem).value.toFixed(0)} ${unitSystem === 'IP' ? 'lb/h' : 'kg/h'}`
                      : `Vazão ${convertMassFlowFromKgH(output.massFlowKgS * 3600, unitSystem).value.toFixed(0)} ${unitSystem === 'IP' ? 'lb/h' : 'kg/h'} · Nenhum diâmetro do catálogo passou sem ressalvas`
                  }
                />
                <AdwMetricTile
                  label={output.recommended ? 'Velocidade na Bitola Recomendada' : 'Propriedades do Escoamento'}
                  value={
                    output.recommended
                      ? convertVelocityFromMS(output.recommended.velocityMS, unitSystem).value.toFixed(unitSystem === 'IP' ? 0 : 2)
                      : `${(unitSystem === 'IP' ? output.fluidDensityKgM3 * 0.062428 : output.fluidDensityKgM3).toFixed(1)}`
                  }
                  unit={
                    output.recommended
                      ? convertVelocityFromMS(output.recommended.velocityMS, unitSystem).unit
                      : unitSystem === 'IP'
                        ? 'lb/ft³'
                        : 'kg/m³'
                  }
                  detail={
                    output.recommended
                      ? `Re = ${(output.recommended.reynolds / 1000).toFixed(1)}k · μ = ${(output.dynamicViscosityPaS * 1e6).toFixed(1)} μPa·s (${output.viscositySource === 'coolprop' ? 'CoolProp' : 'Estimado'})`
                      : `μ = ${(output.dynamicViscosityPaS * 1e6).toFixed(1)} μPa·s · Máx ${output.criteriaSummary.maxVelocityMS.toFixed(1)} m/s`
                  }
                />
                <AdwMetricTile
                  label={
                    <span>
                      Perda de Carga (Δ<Sym base="T" sub="sat" />)
                    </span>
                  }
                  value={
                    output.recommended
                      ? convertDeltaTFromK(output.recommended.deltaTSatK, unitSystem).value.toFixed(2)
                      : `≤ ${convertDeltaTFromK(output.criteriaSummary.maxDeltaTK, unitSystem).value.toFixed(1)}`
                  }
                  unit={dTUnit}
                  detail={
                    output.recommended ? (
                      <span>
                        ΔP = {convertDeltaPFromBar(output.recommended.pressureDropBar, unitSystem, siPressureUnit).value.toFixed(dpDecimals)} {dpUnit} ·{' '}
                        <SciText text={output.recommended.oilReturn.note} />
                      </span>
                    ) : (
                      <span>
                        Critério exigido: Δ<Sym base="T" sub="sat" /> ≤ {convertDeltaTFromK(output.criteriaSummary.maxDeltaTK, unitSystem).value.toFixed(2)} {dTUnit}
                      </span>
                    )
                  }
                />
              </div>

              <div className="adw-card overflow-hidden">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  style={{ borderBottom: '1px solid var(--adw-hairline)' }}
                >
                  <div>
                    <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                      Matriz Comparativa de Bitolas Nominais
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                      Classificação preliminar: Atende aos critérios preliminares, Condicional (atenção operacional) ou Reprovado (critérios listados).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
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
                        <th className="px-3.5 py-2 font-semibold">Bitola Nominal</th>
                        <th className="px-3.5 py-2 font-semibold text-right">
                          DI [{unitSystem === 'IP' ? 'in' : 'mm'}]
                        </th>
                        <th className="px-3.5 py-2 font-semibold text-right">
                          Vel. [{unitSystem === 'IP' ? 'fpm' : 'm/s'}]
                        </th>
                        <th className="px-3.5 py-2 font-semibold text-right">ΔP [{dpUnit}]</th>
                        <th className="px-3.5 py-2 font-semibold text-right">
                          Δ<Sym base="T" sub="sat" /> [{dTUnit}]
                        </th>
                        <th className="px-3.5 py-2 font-semibold">Retorno de Óleo</th>
                        <th className="px-3.5 py-2 font-semibold">Classificação &amp; Critérios</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {output.candidates.map((c) => {
                        const isRec = c.isRecommended;
                        const statusColor = isRec
                          ? 'var(--adw-accent-text)'
                          : c.verdict === 'approved'
                            ? 'var(--adw-success)'
                            : c.verdict === 'conditional'
                              ? 'var(--adw-warning)'
                              : 'var(--adw-error)';

                        const statusBadge = isRec
                          ? 'Recomendação Preliminar'
                          : c.verdict === 'approved'
                            ? 'Atende aos critérios preliminares'
                            : c.verdict === 'conditional'
                              ? 'Condicional'
                              : 'Reprovado';

                        const StatusIcon =
                          c.verdict === 'approved'
                            ? CheckCircle2
                            : c.verdict === 'conditional'
                              ? AlertTriangle
                              : XCircle;

                        const detailsList =
                          c.failedCriteria.length > 0
                            ? c.failedCriteria
                            : c.cautions.length > 0
                              ? c.cautions
                              : [c.note];

                        return (
                          <tr
                            key={c.pipe.label}
                            style={{
                              borderTop: '1px solid var(--adw-hairline)',
                              backgroundColor: isRec ? 'var(--adw-accent-soft)' : 'transparent',
                            }}
                          >
                            <td className="px-3.5 py-2 font-sans font-medium" style={{ color: 'var(--adw-fg)' }}>
                              {c.pipe.label}
                            </td>
                            <td className="px-3.5 py-2 text-right">
                              {convertDiameterFromMm(c.pipe.idMm, unitSystem).value.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-2 text-right">
                              {convertVelocityFromMS(c.velocityMS, unitSystem).value.toFixed(
                                unitSystem === 'IP' ? 0 : 2
                              )}
                            </td>
                            <td className="px-3.5 py-2 text-right">
                              {convertDeltaPFromBar(c.pressureDropBar, unitSystem, siPressureUnit).value.toFixed(
                                dpDecimals
                              )}
                            </td>
                            <td className="px-3.5 py-2 text-right font-semibold">
                              {convertDeltaTFromK(c.deltaTSatK, unitSystem).value.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-2 font-sans text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                              <SciText text={c.oilReturn.note} />
                            </td>
                            <td className="px-3.5 py-2 font-sans">
                              <div className="flex items-center gap-1.5 font-semibold" style={{ color: statusColor }}>
                                <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{statusBadge}</span>
                              </div>
                              <ul className="mt-0.5 space-y-0.5 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                                {detailsList.map((item, idx) => (
                                  <li key={idx}>
                                    <SciText text={item} />
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <AdwPreferencesGroup title="Hipóteses de Cálculo">
                  {output.hypotheses.map((h, i) => (
                    <AdwActionRow key={i} title={<SciText text={h} />} />
                  ))}
                </AdwPreferencesGroup>

                <AdwPreferencesGroup title="Referências Técnicas Utilizadas">
                  {output.references.map((ref, i) => (
                    <AdwActionRow
                      key={i}
                      title={<SciText text={ref.title} />}
                      subtitle={
                        <SciText text={ref.note ? `${ref.source} — ${ref.note}` : ref.source} />
                      }
                      suffix={<Info className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />}
                    />
                  ))}
                </AdwPreferencesGroup>
              </div>
            </>
          ) : (
            riserCheck && (
              <>
                {!riserCheck.valid && riserCheck.errors.length > 0 && (
                  <AdwBanner tone="error">{riserCheck.errors.join(' ')}</AdwBanner>
                )}
                {riserCheck.warnings.length > 0 && (
                  <AdwBanner tone="warning">{riserCheck.warnings.join(' ')}</AdwBanner>
                )}
                {riserCheck.valid && (
                  <AdwBanner
                    tone={
                      riserCheck.fullLoadOk === false
                        ? 'error'
                        : riserCheck.requiresDoubleRiser
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {riserCheck.recommendation}
                  </AdwBanner>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <AdwMetricTile
                    highlight={riserCheck.fullLoadOk === true}
                    label="Velocidade a 100% Carga"
                    value={
                      riserCheck.fullLoadVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.fullLoadVelocityMS, unitSystem).value.toFixed(
                            unitSystem === 'IP' ? 0 : 2
                          )
                        : 'N/D'
                    }
                    unit={
                      riserCheck.fullLoadVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.fullLoadVelocityMS, unitSystem).unit
                        : undefined
                    }
                    detail={
                      !riserCheck.valid
                        ? 'Não avaliado'
                        : riserCheck.fullLoadOk
                          ? 'Atende critério preliminar (100%)'
                          : 'Abaixo do critério preliminar'
                    }
                  />
                  <AdwMetricTile
                    label={`Velocidade a ${minPartLoadPct}% Carga`}
                    value={
                      riserCheck.partLoadVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.partLoadVelocityMS, unitSystem).value.toFixed(
                            unitSystem === 'IP' ? 0 : 2
                          )
                        : 'N/D'
                    }
                    unit={
                      riserCheck.partLoadVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.partLoadVelocityMS, unitSystem).unit
                        : undefined
                    }
                    detail={
                      !riserCheck.valid
                        ? 'Não avaliado'
                        : riserCheck.partLoadOk
                          ? 'Atende critério preliminar (parcial)'
                          : 'Avaliar duplo riser / sifão'
                    }
                  />
                  <AdwMetricTile
                    label="Critério Mínimo Vertical"
                    value={
                      riserCheck.minRequiredVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.minRequiredVelocityMS, unitSystem).value.toFixed(
                            unitSystem === 'IP' ? 0 : 2
                          )
                        : 'N/D'
                    }
                    unit={
                      riserCheck.minRequiredVelocityMS !== null
                        ? convertVelocityFromMS(riserCheck.minRequiredVelocityMS, unitSystem).unit
                        : undefined
                    }
                    detail={`DI = ${convertDiameterFromMm(riserPipeIdMm, unitSystem).value.toFixed(2)} ${convertDiameterFromMm(riserPipeIdMm, unitSystem).unit} · ${input.lineType === 'discharge' ? 'Descarga' : 'Sucção'}`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <AdwPreferencesGroup title="Hipóteses do Critério Preliminar">
                    {riserCheck.hypotheses.map((h, i) => (
                      <AdwActionRow key={i} title={<SciText text={h} />} />
                    ))}
                  </AdwPreferencesGroup>
                  <AdwPreferencesGroup title="Limitações &amp; Domínio">
                    {riserCheck.limitations.map((l, i) => (
                      <AdwActionRow key={i} title={<SciText text={l} />} />
                    ))}
                  </AdwPreferencesGroup>
                </div>
              </>
            )
          )}
          {subMode === 'sizing' && !output && sizingState.error && (
            <AdwBanner tone="error">{sizingState.error}</AdwBanner>
          )}
        </div>
      </div>
    </div>
  );
};
