import {
  REFRIGERANTS,
  getSaturationAtTemp,
  getStateFromPT,
  getStateFromPh,
  getStateFromPs,
  saturationTemperatureC,
} from './refrigerants';

export interface OperationEvalInput {
  refrigerantId: string;
  usePressureInputs: boolean;
  pEvapBar: number;
  tEvapSatC: number;
  tSuctionMeasuredC: number;
  pCondBar: number;
  tCondSatC: number;
  tLiquidMeasuredC: number;
  tDischargeMeasuredC: number;
  tColdSpaceC: number;
  tAmbientC: number;
  coolingCapacityKW: number;
  measuredElecPowerKW: number;
  ratedSweptVolumeM3H: number;
  etaMechElec: number;
  designSuperheatK: number;
  designSubcoolK: number;
  operatingHoursPerYear: number;
  electricityCostPerKWh: number;
}

export type DiagnosticLevel =
  | 'Condição favorável'
  | 'Condição que merece atenção'
  | 'Condição potencialmente inadequada'
  | 'Dados insuficientes para diagnóstico';

export interface DiagnosticFinding {
  severity: 'ok' | 'warning' | 'critical' | 'insufficient';
  level: DiagnosticLevel;
  title: string;
  detail: string;
  supportingMeasurements: string[];
}

export interface OperationEvalResult {
  hasInsufficientData: boolean;
  isTranscritical: boolean;
  tGasCoolerOutC: number | null;
  pGasCoolerBar: number | null;
  tEvapSatC: number;
  tEvapDewC: number;
  tCondSatC: number | null;
  tCondBubbleC: number | null;
  pEvapBar: number;
  pCondBar: number;
  pressureRatio: number;
  actualSuperheatK: number;
  actualSubcoolK: number | null;
  evapApproachK: number;
  condApproachK: number;
  isentropicDischargeC: number;
  dischargeExcessK: number;
  measuredCop: number;
  idealCarnotCop: number | null;
  carnotRatioPct: number | null;
  impliedMassFlowKgS: number | null;
  shaftPowerKW: number | null;
  /** η_is,P = m_dot_inferido * (h2s - h1) / P_eixo (depende de Q0 informado e η_ME) */
  isentropicEffPowerPct: number | null;
  /** η_is,h = (h2s - h1) / (h2 - h1) (depende de T_descarga medida; assume compressão adiabática) */
  isentropicEffEnthalpyPct: number | null;
  /** |η_is,P - η_is,h| em pontos percentuais */
  efficiencyDivergencePct: number | null;
  /** Mantido para compatibilidade: aponta para η_is,P (sem mistura arbitrária) ou null se inválido */
  actualIsentropicEffPct: number | null;
  actualVolumetricEffPct: number | null;
  condenserFoulingPenaltyKW: number | null;
  excessSuperheatPenaltyKW: number | null;
  annualSavingsPotentialCost: number | null;
  annualSavingsPotentialKWh: number | null;
  isPreliminaryEstimate: true;
  savingsUncertaintyNote: string;
  findings: DiagnosticFinding[];
}

export function evaluateSystemOperation(input: OperationEvalInput): OperationEvalResult {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new Error(`Refrigerante inválido: ${input.refrigerantId}`);
  }

  const tCritC = spec.Tc - 273.15;
  const missingOrInvalidReasons: string[] = [];

  if (input.usePressureInputs) {
    if (!Number.isFinite(input.pEvapBar) || input.pEvapBar <= 0) {
      missingOrInvalidReasons.push('Pressão de evaporação inválida (≤ 0 bar)');
    }
    if (!Number.isFinite(input.pCondBar) || input.pCondBar <= 0) {
      missingOrInvalidReasons.push('Pressão de alta inválida (≤ 0 bar)');
    }
  } else {
    if (!Number.isFinite(input.tEvapSatC)) {
      missingOrInvalidReasons.push('Temperatura de evaporação inválida (não finita)');
    }
    if (!Number.isFinite(input.tCondSatC)) {
      missingOrInvalidReasons.push('Temperatura de condensação inválida (não finita)');
    }
  }

  const isTranscriticalR744 =
    spec.id === 'R744' &&
    (input.usePressureInputs
      ? Number.isFinite(input.pCondBar) && input.pCondBar >= spec.Pc * 0.99
      : Number.isFinite(input.tCondSatC) && input.tCondSatC >= tCritC - 1.5);

  let tEvapSatC: number | null = null;
  let tEvapDewC: number | null = null;
  let pEvapBar: number | null = null;
  let evapDomainOk = false;

  try {
    if (input.usePressureInputs) {
      if (Number.isFinite(input.pEvapBar) && input.pEvapBar > 0) {
        const te = saturationTemperatureC(spec.id, input.pEvapBar);
        const satEvap = getSaturationAtTemp(spec.id, te);
        tEvapSatC = te;
        tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
        pEvapBar = input.pEvapBar;
        evapDomainOk = true;
      }
    } else if (Number.isFinite(input.tEvapSatC)) {
      const satEvap = getSaturationAtTemp(spec.id, input.tEvapSatC);
      tEvapSatC = input.tEvapSatC;
      tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
      pEvapBar = satEvap.P_bar;
      evapDomainOk = true;
    }
  } catch (err) {
    missingOrInvalidReasons.push(
      `Condição de evaporação fora do domínio de saturação para ${spec.id}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  let tCondSatC: number | null = null;
  let tCondBubbleC: number | null = null;
  let tGasCoolerOutC: number | null = null;
  let pGasCoolerBar: number | null = null;
  let pCondBar: number | null = null;
  let highSideDomainOk = false;

  if (isTranscriticalR744) {
    tGasCoolerOutC = Number.isFinite(input.tLiquidMeasuredC) ? input.tLiquidMeasuredC : null;
    if (!input.usePressureInputs) {
      missingOrInvalidReasons.push(
        'Avaliação de CO₂ transcrítico requer entrada por pressão medida do gas cooler (P_gc ≥ P_crit).'
      );
    } else if (Number.isFinite(input.pCondBar) && input.pCondBar > 0) {
      pCondBar = input.pCondBar;
      pGasCoolerBar = input.pCondBar;
      if (input.pCondBar < spec.Pc * 1.01) {
        missingOrInvalidReasons.push(
          `Pressão do gas cooler (${input.pCondBar.toFixed(1)} bar) próxima ou abaixo da crítica (${spec.Pc.toFixed(1)} bar).`
        );
      } else {
        highSideDomainOk = tGasCoolerOutC !== null;
      }
    }
  } else {
    try {
      if (input.usePressureInputs) {
        if (Number.isFinite(input.pCondBar) && input.pCondBar > 0) {
          const rawTCond = saturationTemperatureC(spec.id, input.pCondBar);
          if (rawTCond >= tCritC - 1.5) {
            missingOrInvalidReasons.push(
              `Condição de alta pressão (${rawTCond.toFixed(1)} °C) acima do limite subcrítico de ${spec.id} (${(tCritC - 1.5).toFixed(1)} °C).`
            );
          } else {
            const satCond = getSaturationAtTemp(spec.id, rawTCond);
            tCondSatC = rawTCond;
            tCondBubbleC = satCond.T_bubble_C ?? satCond.T_C;
            pCondBar = input.pCondBar;
            highSideDomainOk = true;
          }
        }
      } else if (Number.isFinite(input.tCondSatC)) {
        if (input.tCondSatC >= tCritC - 1.5) {
          missingOrInvalidReasons.push(
            `Temperatura de condensação (${input.tCondSatC.toFixed(1)} °C) acima do limite subcrítico (${(tCritC - 1.5).toFixed(1)} °C) para ${spec.id}.`
          );
        } else {
          const satCond = getSaturationAtTemp(spec.id, input.tCondSatC);
          tCondSatC = input.tCondSatC;
          tCondBubbleC = satCond.T_bubble_C ?? satCond.T_C;
          pCondBar = satCond.P_bar;
          highSideDomainOk = true;
        }
      }
    } catch (err) {
      missingOrInvalidReasons.push(
        `Condição de alta pressão fora do domínio de saturação para ${spec.id}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const pressureRatio =
    pEvapBar !== null && pCondBar !== null && pEvapBar > 0 ? pCondBar / pEvapBar : NaN;

  // Use ACTUAL measured temperatures (zero silent clamping!)
  const actualSuperheatK =
    tEvapDewC !== null && Number.isFinite(input.tSuctionMeasuredC)
      ? input.tSuctionMeasuredC - tEvapDewC
      : null;
  const actualSubcoolK = isTranscriticalR744
    ? null
    : tCondBubbleC !== null && Number.isFinite(input.tLiquidMeasuredC)
      ? tCondBubbleC - input.tLiquidMeasuredC
      : null;
  const evapApproachK =
    tEvapDewC !== null && Number.isFinite(input.tColdSpaceC)
      ? input.tColdSpaceC - tEvapDewC
      : null;
  const condApproachK = isTranscriticalR744
    ? tGasCoolerOutC !== null && Number.isFinite(input.tAmbientC)
      ? tGasCoolerOutC - input.tAmbientC
      : null
    : tCondBubbleC !== null && Number.isFinite(input.tAmbientC)
      ? tCondBubbleC - input.tAmbientC
      : null;

  if (!Number.isFinite(input.coolingCapacityKW) || input.coolingCapacityKW <= 0) {
    missingOrInvalidReasons.push('Capacidade frigorífica estimada (Q_{0} <= 0 ou ausente)');
  }
  if (!Number.isFinite(input.measuredElecPowerKW) || input.measuredElecPowerKW <= 0) {
    missingOrInvalidReasons.push('Potência elétrica medida (P_{elét} <= 0 ou ausente)');
  }
  if (!Number.isFinite(input.ratedSweptVolumeM3H) || input.ratedSweptVolumeM3H <= 0) {
    missingOrInvalidReasons.push('Deslocamento volumétrico nominal do compressor (ausente ou <= 0)');
  }
  if (
    !isTranscriticalR744 &&
    tCondBubbleC !== null &&
    tEvapDewC !== null &&
    tCondBubbleC <= tEvapDewC + 2
  ) {
    missingOrInvalidReasons.push('Temperatura/pressão de condensação menor ou muito próxima à de evaporação');
  }
  if (pCondBar !== null && pEvapBar !== null && pCondBar <= pEvapBar) {
    missingOrInvalidReasons.push('Pressão de descarga informada menor ou igual à pressão de sucção');
  }
  if (actualSuperheatK !== null && actualSuperheatK < 0 && tEvapDewC !== null) {
    missingOrInvalidReasons.push(
      `Sucção úmida/subresfriada medida (T_suc = ${input.tSuctionMeasuredC.toFixed(1)} °C < T_orvalho = ${tEvapDewC.toFixed(1)} °C); não é possível inferir entalpia apenas por P e T na região bifásica.`
    );
  }
  if (!isTranscriticalR744 && actualSubcoolK !== null && actualSubcoolK < 0 && tCondBubbleC !== null) {
    missingOrInvalidReasons.push(
      `Líquido acima da temperatura de bolha medida (T_líq = ${input.tLiquidMeasuredC.toFixed(1)} °C > T_bolha = ${tCondBubbleC.toFixed(1)} °C); possível presença de flash gas.`
    );
  }
  if (
    !isTranscriticalR744 &&
    tCondBubbleC !== null &&
    Number.isFinite(input.tDischargeMeasuredC) &&
    input.tDischargeMeasuredC < tCondBubbleC
  ) {
    missingOrInvalidReasons.push('Temperatura de descarga medida inferior à saturação de condensação');
  }
  if (
    isTranscriticalR744 &&
    tGasCoolerOutC !== null &&
    Number.isFinite(input.tDischargeMeasuredC) &&
    input.tDischargeMeasuredC <= tGasCoolerOutC
  ) {
    missingOrInvalidReasons.push('Temperatura de descarga medida menor ou igual à saída do gas cooler');
  }
  if (!Number.isFinite(input.etaMechElec) || input.etaMechElec <= 0 || input.etaMechElec > 1) {
    missingOrInvalidReasons.push('Rendimento eletromecânico η_ME inválido (esperado entre 0 e 1)');
  }

  let stSuc: ReturnType<typeof getStateFromPT> | null = null;
  let stLiq: ReturnType<typeof getStateFromPT> | null = null;
  let stDis: ReturnType<typeof getStateFromPT> | null = null;
  let stDisIs: ReturnType<typeof getStateFromPs> | null = null;

  if (evapDomainOk && highSideDomainOk && pEvapBar !== null && pCondBar !== null) {
    try {
      stSuc = getStateFromPT(spec.id, pEvapBar, input.tSuctionMeasuredC);
      stLiq = getStateFromPT(spec.id, pCondBar, input.tLiquidMeasuredC);
      stDis = getStateFromPT(spec.id, pCondBar, input.tDischargeMeasuredC);
      stDisIs = getStateFromPs(spec.id, pCondBar, stSuc.s);
    } catch (err) {
      missingOrInvalidReasons.push(
        `Falha ao avaliar propriedades termodinâmicas (P, T) / (P, s): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const hasInsufficientData = missingOrInvalidReasons.length > 0;

  const q0Spec = stSuc && stLiq ? stSuc.h - stLiq.h : NaN;
  const dhIs = stDisIs && stSuc ? stDisIs.h - stSuc.h : NaN;
  const dhMeas = stDis && stSuc ? stDis.h - stSuc.h : NaN;

  const invalidThermo =
    stSuc === null ||
    stLiq === null ||
    stDis === null ||
    stDisIs === null ||
    !Number.isFinite(q0Spec) ||
    q0Spec <= 0 ||
    !Number.isFinite(dhIs) ||
    dhIs <= 0;

  const cannotEvaluate = hasInsufficientData || invalidThermo;
  if (invalidThermo && !hasInsufficientData) {
    missingOrInvalidReasons.push(
      'Variação entálpica inválida (Δh_evap ≤ 0 ou Δh_is ≤ 0) para os pontos medidos'
    );
  }

  const impliedMassFlowKgS =
    !cannotEvaluate ? input.coolingCapacityKW / q0Spec : null;
  const shaftPowerKW =
    !cannotEvaluate ? input.measuredElecPowerKW * input.etaMechElec : null;

  const isentropicEffPowerPct =
    impliedMassFlowKgS !== null && shaftPowerKW !== null && shaftPowerKW > 0
      ? ((impliedMassFlowKgS * dhIs) / shaftPowerKW) * 100
      : null;

  const isentropicEffEnthalpyPct =
    !cannotEvaluate && Number.isFinite(dhMeas) && dhMeas > 0
      ? (dhIs / dhMeas) * 100
      : null;

  const efficiencyDivergencePct =
    isentropicEffPowerPct !== null && isentropicEffEnthalpyPct !== null
      ? Math.abs(isentropicEffPowerPct - isentropicEffEnthalpyPct)
      : null;

  const actualIsentropicEffPct = isentropicEffPowerPct;

  const reqVolM3H =
    impliedMassFlowKgS !== null && stSuc !== null ? impliedMassFlowKgS * stSuc.v * 3600 : null;
  const actualVolumetricEffPct =
    reqVolM3H !== null && input.ratedSweptVolumeM3H > 0
      ? (reqVolM3H / input.ratedSweptVolumeM3H) * 100
      : null;

  const measuredCop =
    input.measuredElecPowerKW > 0 && input.coolingCapacityKW > 0
      ? input.coolingCapacityKW / input.measuredElecPowerKW
      : 0;

  // Carnot COP only applies to subcritical cycles with defined isothermal heat rejection/absorption temperatures
  const idealCarnotCop =
    !isTranscriticalR744 &&
    tEvapSatC !== null &&
    tCondSatC !== null &&
    tCondSatC > tEvapSatC
      ? (tEvapSatC + 273.15) / (tCondSatC - tEvapSatC)
      : null;
  const carnotRatioPct =
    idealCarnotCop !== null && idealCarnotCop > 0 && measuredCop > 0
      ? (measuredCop / idealCarnotCop) * 100
      : null;

  // Preliminary empirical penalty estimates (±35% to ±50% uncertainty — not measured waste)
  const excessCondK = condApproachK !== null ? Math.max(0, condApproachK - 12) : 0;
  const condenserFoulingPenaltyKW = cannotEvaluate
    ? null
    : input.measuredElecPowerKW * Math.min(0.35, excessCondK * 0.026);

  const excessSHK =
    actualSuperheatK !== null ? Math.max(0, actualSuperheatK - (input.designSuperheatK + 3)) : 0;
  const excessSuperheatPenaltyKW = cannotEvaluate
    ? null
    : input.measuredElecPowerKW * Math.min(0.22, excessSHK * 0.011);

  const totalAvoidableKW =
    condenserFoulingPenaltyKW !== null && excessSuperheatPenaltyKW !== null
      ? condenserFoulingPenaltyKW + excessSuperheatPenaltyKW
      : null;
  const annualSavingsPotentialKWh =
    totalAvoidableKW !== null ? totalAvoidableKW * input.operatingHoursPerYear : null;
  const annualSavingsPotentialCost =
    annualSavingsPotentialKWh !== null
      ? annualSavingsPotentialKWh * input.electricityCostPerKWh
      : null;

  const savingsUncertaintyNote =
    'Estimativa preliminar baseada em fatores empíricos (incerteza típica ±35% a ±50%). Não representa economia garantida nem substitui medição direta de potência/vazão.';

  const findings: DiagnosticFinding[] = [];

  if (cannotEvaluate) {
    findings.push({
      severity: 'insufficient',
      level: 'Dados insuficientes para diagnóstico',
      title: 'Medições ausentes ou fisicamente inconsistentes para auditoria completa',
      detail: `Não é possível emitir parecer conclusivo sobre eficiência ou falhas antes de corrigir/informar: ${missingOrInvalidReasons.join('; ')}.`,
      supportingMeasurements: missingOrInvalidReasons,
    });
  } else {
    if (isTranscriticalR744 && pCondBar !== null && tGasCoolerOutC !== null) {
      findings.push({
        severity: 'ok',
        level: 'Condição favorável',
        title: 'Regime transcrítico de CO₂ (gas cooler)',
        detail: `Avaliação executada com propriedades (P, T) supercríticas no gas cooler (P_gc = ${pCondBar.toFixed(1)} bar, T_saída = ${tGasCoolerOutC.toFixed(1)} °C). Sub-resfriamento clássico e COP de Carnot direto (sem temperaturas dos reservatórios externos) não se aplicam acima do ponto crítico.`,
        supportingMeasurements: [
          `P_gc medida = ${pCondBar.toFixed(1)} bar (> P_crit = ${spec.Pc.toFixed(1)} bar)`,
          `T_saída gas cooler = ${tGasCoolerOutC.toFixed(1)} °C`,
        ],
      });
    }

    if (actualSuperheatK !== null && tEvapDewC !== null) {
      const shSupport = [
        `T_{suc} medida = ${input.tSuctionMeasuredC.toFixed(1)} °C`,
        `T_{orvalho} evaporação (${spec.id}) = ${tEvapDewC.toFixed(1)} °C`,
        `SH = ${actualSuperheatK.toFixed(1)} K (meta ~${input.designSuperheatK} K)`,
      ];

      if (actualSuperheatK < 3) {
        findings.push({
          severity: 'critical',
          level: 'Condição potencialmente inadequada',
          title: 'Superaquecimento muito baixo (< 3 K)',
          detail: `SH medido de ${actualSuperheatK.toFixed(1)} K indica potencial risco de retorno de líquido ao compressor; recomenda-se conferir calibração do sensor e abertura da válvula de expansão.`,
          supportingMeasurements: shSupport,
        });
      } else if (actualSuperheatK > input.designSuperheatK + 8) {
        findings.push({
          severity: 'warning',
          level: 'Condição que merece atenção',
          title: 'Superaquecimento elevado na sucção',
          detail: `SH = ${actualSuperheatK.toFixed(1)} K acima da referência de ${input.designSuperheatK} K pode indicar subalimentação da válvula, restrição em filtro secador, perda térmica na linha ou carga insuficiente de fluido.`,
          supportingMeasurements: shSupport,
        });
      } else {
        findings.push({
          severity: 'ok',
          level: 'Condição favorável',
          title: 'Superaquecimento na faixa operacional esperada',
          detail: `SH = ${actualSuperheatK.toFixed(1)} K compatível com evaporação estável sem indícios de retorno líquido.`,
          supportingMeasurements: shSupport,
        });
      }
    }

    if (!isTranscriticalR744 && actualSubcoolK !== null && tCondBubbleC !== null) {
      const scSupport = [
        `T_{líq} medida = ${input.tLiquidMeasuredC.toFixed(1)} °C`,
        `T_{bolha} condensação (${spec.id}) = ${tCondBubbleC.toFixed(1)} °C`,
        `SC = ${actualSubcoolK.toFixed(1)} K (projeto ~${input.designSubcoolK} K)`,
      ];

      if (actualSubcoolK < 1.5) {
        findings.push({
          severity: 'warning',
          level: 'Condição que merece atenção',
          title: 'Subresfriamento reduzido (< 1,5 K)',
          detail: `SC = ${actualSubcoolK.toFixed(1)} K aumenta a suscetibilidade a flash-gas antes do dispositivo de expansão; recomenda-se verificar carga de refrigerante e visor de líquido.`,
          supportingMeasurements: scSupport,
        });
      } else if (actualSubcoolK > 14) {
        findings.push({
          severity: 'warning',
          level: 'Condição que merece atenção',
          title: 'Subresfriamento elevado (> 14 K)',
          detail: `SC = ${actualSubcoolK.toFixed(1)} K pode indicar acúmulo excessivo de líquido no condensador ou sobredimensionamento da carga.`,
          supportingMeasurements: scSupport,
        });
      } else {
        findings.push({
          severity: 'ok',
          level: 'Condição favorável',
          title: 'Subresfriamento adequado',
          detail: `SC = ${actualSubcoolK.toFixed(1)} K contribui para coluna líquida estável na entrada do dispositivo de expansão.`,
          supportingMeasurements: scSupport,
        });
      }
    }

    if (condApproachK !== null) {
      const highSideLabel = isTranscriticalR744 ? 'saída do gas cooler' : 'condensação';
      const condSupport = isTranscriticalR744
        ? [
            `T_{saída,gc} = ${(tGasCoolerOutC ?? input.tLiquidMeasuredC).toFixed(1)} °C`,
            `T_{amb} / meio externo = ${input.tAmbientC.toFixed(1)} °C`,
            `Approach gas cooler = ${condApproachK.toFixed(1)} K`,
          ]
        : [
            `T_{bolha} cond. = ${(tCondBubbleC ?? 0).toFixed(1)} °C`,
            `T_{amb} / água cond. = ${input.tAmbientC.toFixed(1)} °C`,
            `Approach condensador = ${condApproachK.toFixed(1)} K`,
          ];

      if (condApproachK > 16) {
        findings.push({
          severity: 'critical',
          level: 'Condição potencialmente inadequada',
          title: isTranscriticalR744
            ? 'Approach do gas cooler elevado (> 16 K)'
            : 'Approach de condensação elevado (> 16 K)',
          detail: `Diferença de ${condApproachK.toFixed(1)} K entre ${highSideLabel} e meio externo pode indicar incrustação/sujeira no trocador, vazão insuficiente de ar/água ou perda de eficiência de rejeição térmica.`,
          supportingMeasurements: condSupport,
        });
      } else if (condApproachK > 13) {
        findings.push({
          severity: 'warning',
          level: 'Condição que merece atenção',
          title: isTranscriticalR744
            ? 'Approach do gas cooler moderadamente alto (> 13 K)'
            : 'Approach de condensação moderadamente alto (> 13 K)',
          detail: `ΔT de ${condApproachK.toFixed(1)} K sugere possível oportunidade preliminar (~${(condenserFoulingPenaltyKW ?? 0).toFixed(2)} kW estimados, ±35%–50%) após inspeção e limpeza das superfícies de troca.`,
          supportingMeasurements: condSupport,
        });
      } else {
        findings.push({
          severity: 'ok',
          level: 'Condição favorável',
          title: isTranscriticalR744
            ? 'Approach do gas cooler coerente com projeto'
            : 'Approach de condensação coerente com projeto',
          detail: `Approach de ${condApproachK.toFixed(1)} K sugere rejeição térmica adequada no ${isTranscriticalR744 ? 'gas cooler' : 'condensador'}.`,
          supportingMeasurements: condSupport,
        });
      }
    }

    if (input.tDischargeMeasuredC > 125 && stDisIs) {
      findings.push({
        severity: 'critical',
        level: 'Condição potencialmente inadequada',
        title: 'Temperatura de descarga elevada (> 125 °C)',
        detail: `Descarga a ${input.tDischargeMeasuredC.toFixed(1)} °C pode acelerar degradação térmica do óleo lubrificante e exigir revisão do superaquecimento na sucção ou resfriamento de cabeçote.`,
        supportingMeasurements: [
          `T_{descarga} medida = ${input.tDischargeMeasuredC.toFixed(1)} °C`,
          `T_{descarga} isentrópica teórica = ${stDisIs.T_C.toFixed(1)} °C`,
          `Razão de pressões r_{p} = ${pressureRatio.toFixed(2)}`,
        ],
      });
    }

    if (actualVolumetricEffPct !== null && actualVolumetricEffPct < 58) {
      findings.push({
        severity: 'warning',
        level: 'Condição que merece atenção',
        title: 'Eficiência volumétrica aparente reduzida (< 58%)',
        detail: `η_{vol} aparente de ${actualVolumetricEffPct.toFixed(1)}% pode indicar desgaste mecânico/palhetas, recirculação interna ou imprecisão na carga frigorífica estimada.`,
        supportingMeasurements: [
          `Q_{0} informado = ${input.coolingCapacityKW.toFixed(1)} kW`,
          `Deslocamento nominal = ${input.ratedSweptVolumeM3H.toFixed(1)} m³/h`,
          `Vazão volumétrica inferida = ${(reqVolM3H ?? 0).toFixed(1)} m³/h`,
        ],
      });
    }

    if (efficiencyDivergencePct !== null && efficiencyDivergencePct > 12) {
      findings.push({
        severity: 'warning',
        level: 'Condição que merece atenção',
        title: 'Divergência elevada entre η_is,P e η_is,h (> 12 p.p.)',
        detail: `A eficiência estimada pela potência elétrica (${(isentropicEffPowerPct ?? 0).toFixed(1)}%) diverge em ${efficiencyDivergencePct.toFixed(1)} p.p. da estimada pelas entalpias de descarga (${(isentropicEffEnthalpyPct ?? 0).toFixed(1)}%). Isso pode indicar perda térmica na carcaça, erro em Q₀ informado, η_ME incorreto ou leitura de T_descarga fora de regime permanente.`,
        supportingMeasurements: [
          `η_{is,P} (via P_{eixo} e ṁ inferido) = ${(isentropicEffPowerPct ?? 0).toFixed(1)}%`,
          `η_{is,h} (via Δh_{is}/Δh_{real}) = ${(isentropicEffEnthalpyPct ?? 0).toFixed(1)}%`,
          `Diferença absoluta = ${efficiencyDivergencePct.toFixed(1)} p.p.`,
        ],
      });
    }

    if (
      (isentropicEffPowerPct !== null && isentropicEffPowerPct > 100) ||
      (actualVolumetricEffPct !== null && actualVolumetricEffPct > 100)
    ) {
      findings.push({
        severity: 'critical',
        level: 'Condição potencialmente inadequada',
        title: 'Eficiência aparente fisicamente impossível (> 100%)',
        detail:
          'Um ou mais rendimentos calculados excedem 100%. Revise imediatamente Q₀ informado, potência elétrica medida, deslocamento nominal e sensores de pressão/temperatura.',
        supportingMeasurements: [
          `η_{is,P} = ${isentropicEffPowerPct !== null ? `${isentropicEffPowerPct.toFixed(1)}%` : 'N/D'}`,
          `η_{vol} = ${actualVolumetricEffPct !== null ? `${actualVolumetricEffPct.toFixed(1)}%` : 'N/D'}`,
        ],
      });
    }
  }

  return {
    hasInsufficientData: cannotEvaluate,
    isTranscritical: isTranscriticalR744,
    tGasCoolerOutC,
    pGasCoolerBar,
    tEvapSatC: tEvapSatC ?? NaN,
    tEvapDewC: tEvapDewC ?? NaN,
    tCondSatC,
    tCondBubbleC,
    pEvapBar: pEvapBar ?? NaN,
    pCondBar: pCondBar ?? NaN,
    pressureRatio,
    actualSuperheatK: actualSuperheatK ?? NaN,
    actualSubcoolK,
    evapApproachK: evapApproachK ?? NaN,
    condApproachK: condApproachK ?? NaN,
    isentropicDischargeC: stDisIs ? stDisIs.T_C : NaN,
    dischargeExcessK: stDisIs ? input.tDischargeMeasuredC - stDisIs.T_C : NaN,
    measuredCop,
    idealCarnotCop,
    carnotRatioPct,
    impliedMassFlowKgS,
    shaftPowerKW,
    isentropicEffPowerPct,
    isentropicEffEnthalpyPct,
    efficiencyDivergencePct,
    actualIsentropicEffPct,
    actualVolumetricEffPct,
    condenserFoulingPenaltyKW,
    excessSuperheatPenaltyKW,
    annualSavingsPotentialCost,
    annualSavingsPotentialKWh,
    isPreliminaryEstimate: true,
    savingsUncertaintyNote,
    findings,
  };
}

export interface ExpansionValveInput {
  refrigerantId: string;
  coolingCapacityKW: number;
  tEvapC: number;
  tCondC: number;
  subcoolK: number;
  superheatK: number;
  liquidLineDropBar: number;
  evapDistributorDropBar: number;
  /** Opcional: para R744 transcrítico, usar propriedades reais (P, T) do gas cooler */
  pGasCoolerBar?: number;
  tGasCoolerOutC?: number;
}

export interface ExpansionValveResult {
  valid: boolean;
  isTranscritical: boolean;
  unsupportedReason: string | null;
  errors: string[];
  pCondBar: number | null;
  pEvapBar: number | null;
  netDeltaPBar: number | null;
  massFlowKgS: number | null;
  massFlowKgH: number | null;
  liquidDensityKgM3: number | null;
  kvFactorM3H: number | null;
  cvFactorGPM: number | null;
  inletQualityAfterExpansionPct: number | null;
  flashGasRisk: boolean;
  warnings: string[];
}

export function sizeExpansionValve(input: ExpansionValveInput): ExpansionValveResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const spec = REFRIGERANTS[input.refrigerantId];

  const makeInvalid = (
    isTranscritical: boolean,
    unsupportedReason: string | null,
    pEvapBar: number | null = null,
    pCondBar: number | null = null
  ): ExpansionValveResult => ({
    valid: false,
    isTranscritical,
    unsupportedReason,
    errors,
    pCondBar,
    pEvapBar,
    netDeltaPBar: null,
    massFlowKgS: null,
    massFlowKgH: null,
    liquidDensityKgM3: null,
    kvFactorM3H: null,
    cvFactorGPM: null,
    inletQualityAfterExpansionPct: null,
    flashGasRisk: false,
    warnings,
  });

  if (!spec) {
    errors.push(`Refrigerante inválido: ${input.refrigerantId}.`);
    return makeInvalid(false, null);
  }
  if (!Number.isFinite(input.coolingCapacityKW) || input.coolingCapacityKW <= 0) {
    errors.push('Capacidade frigorífica inválida (deve ser finita e > 0 kW).');
  }
  if (!Number.isFinite(input.tEvapC)) {
    errors.push('Temperatura de evaporação inválida (não finita).');
  }
  if (!Number.isFinite(input.subcoolK) || input.subcoolK < 0) {
    errors.push('Subresfriamento inválido (deve ser finito e ≥ 0 K).');
  }
  if (!Number.isFinite(input.superheatK) || input.superheatK < 0) {
    errors.push('Superaquecimento inválido (deve ser finito e ≥ 0 K).');
  }
  if (!Number.isFinite(input.liquidLineDropBar) || input.liquidLineDropBar < 0) {
    errors.push('Perda de carga na linha de líquido inválida (deve ser ≥ 0 bar).');
  }
  if (!Number.isFinite(input.evapDistributorDropBar) || input.evapDistributorDropBar < 0) {
    errors.push('Perda de carga no distribuidor do evaporador inválida (deve ser ≥ 0 bar).');
  }

  const tCritC = spec.Tc - 273.15;
  const hasTranscriticalParams =
    input.pGasCoolerBar !== undefined || input.tGasCoolerOutC !== undefined;
  const isTranscritical =
    spec.id === 'R744' &&
    (hasTranscriticalParams || (Number.isFinite(input.tCondC) && input.tCondC >= tCritC - 0.5));

  if (errors.length > 0) {
    return makeInvalid(isTranscritical, null);
  }

  if (isTranscritical && (input.pGasCoolerBar === undefined || input.tGasCoolerOutC === undefined)) {
    const msg =
      'Não suportado por temperatura de condensação acima da crítica: para CO₂ (R744) transcrítico informe pressão (pGasCoolerBar) e temperatura de saída do gas cooler (tGasCoolerOutC).';
    errors.push(msg);
    return makeInvalid(true, msg);
  }

  let satEvap: ReturnType<typeof getSaturationAtTemp>;
  try {
    satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  } catch (err) {
    errors.push(`Evaporação fora do domínio de saturação: ${err instanceof Error ? err.message : String(err)}`);
    return makeInvalid(isTranscritical, null);
  }

  let pHighBar: number;
  let tHighInC: number;
  let flashGasRisk = false;

  if (isTranscritical) {
    pHighBar = input.pGasCoolerBar as number;
    tHighInC = input.tGasCoolerOutC as number;
    if (!Number.isFinite(pHighBar) || pHighBar <= spec.Pc) {
      errors.push(
        `Pressão do gas cooler inválida para regime transcrítico (${pHighBar} bar; esperado > P_crit = ${spec.Pc.toFixed(1)} bar).`
      );
      return makeInvalid(true, null, satEvap.P_bar, Number.isFinite(pHighBar) ? pHighBar : null);
    }
    if (!Number.isFinite(tHighInC)) {
      errors.push('Temperatura de saída do gas cooler inválida (não finita).');
      return makeInvalid(true, null, satEvap.P_bar, pHighBar);
    }
    warnings.push(
      'Regime transcrítico (R744): a fórmula clássica de Kv líquido é aproximação preliminar (variação de densidade e transição bifásica no bocal exigem seleção do fabricante de HPV).'
    );
  } else {
    if (!Number.isFinite(input.tCondC)) {
      errors.push('Temperatura de condensação inválida (não finita).');
      return makeInvalid(false, null, satEvap.P_bar, null);
    }
    if (input.tCondC <= input.tEvapC) {
      errors.push('Temperatura de condensação deve ser estritamente superior à de evaporação.');
      return makeInvalid(false, null, satEvap.P_bar, null);
    }
    let satCond: ReturnType<typeof getSaturationAtTemp>;
    try {
      satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
    } catch (err) {
      errors.push(`Condensação fora do domínio de saturação: ${err instanceof Error ? err.message : String(err)}`);
      return makeInvalid(false, null, satEvap.P_bar, null);
    }
    pHighBar = satCond.P_bar;
    tHighInC = satCond.T_C - input.subcoolK;
  }

  const pValveIn = pHighBar - input.liquidLineDropBar;
  const netDeltaPBar = pHighBar - satEvap.P_bar - input.liquidLineDropBar - input.evapDistributorDropBar;

  if (pValveIn <= satEvap.P_bar) {
    errors.push(
      `Pressão na entrada da válvula (${pValveIn.toFixed(2)} bar) menor ou igual à pressão de evaporação (${satEvap.P_bar.toFixed(2)} bar) após perda na linha de líquido.`
    );
  }
  if (netDeltaPBar <= 0) {
    errors.push(
      `Diferencial líquido disponível ΔP (${netDeltaPBar.toFixed(2)} bar) é nulo ou negativo. Não é possível calcular Kv/Cv sem diferencial real positivo.`
    );
  }
  if (errors.length > 0) {
    return makeInvalid(isTranscritical, null, satEvap.P_bar, pHighBar);
  }

  let stEvapOut: ReturnType<typeof getStateFromPT>;
  let stLiqIn: ReturnType<typeof getStateFromPT>;
  let stAfter: ReturnType<typeof getStateFromPh>;
  try {
    stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + input.superheatK);
    stLiqIn = getStateFromPT(input.refrigerantId, pValveIn, tHighInC);
    stAfter = getStateFromPh(input.refrigerantId, satEvap.P_bar, stLiqIn.h);
  } catch (err) {
    errors.push(`Falha ao calcular estados termodinâmicos da válvula: ${err instanceof Error ? err.message : String(err)}`);
    return makeInvalid(isTranscritical, null, satEvap.P_bar, pHighBar);
  }

  const q0Spec = stEvapOut.h - stLiqIn.h;
  if (!Number.isFinite(q0Spec) || q0Spec <= 0) {
    errors.push(
      `Efeito frigorífico específico inválido (Δh = ${Number.isFinite(q0Spec) ? q0Spec.toFixed(2) : 'NaN'} kJ/kg ≤ 0). Não é possível dimensionar a válvula.`
    );
    return makeInvalid(isTranscritical, null, satEvap.P_bar, pHighBar);
  }

  const massFlowKgS = input.coolingCapacityKW / q0Spec;
  const massFlowKgH = massFlowKgS * 3600;
  const rho = stLiqIn.rho;
  if (!Number.isFinite(rho) || rho <= 0) {
    errors.push('Densidade do fluido na entrada da válvula inválida (≤ 0).');
    return makeInvalid(isTranscritical, null, satEvap.P_bar, pHighBar);
  }

  // Standard liquid valve Kv [m3/h at 1 bar water]: Kv = (m_kg_h / rho) * sqrt(rho / (1000 * dP_bar))
  const volM3H = massFlowKgH / rho;
  const kvFactorM3H = volM3H * Math.sqrt(rho / (1000 * netDeltaPBar));
  const cvFactorGPM = kvFactorM3H * 1.156;

  if (isTranscritical) {
    if (pValveIn <= spec.Pc) {
      flashGasRisk = true;
      warnings.push(
        `Perda na linha levou P_entrada (${pValveIn.toFixed(1)} bar) abaixo da pressão crítica (${spec.Pc.toFixed(1)} bar), podendo causar mudança de fase antes da válvula de alta pressão.`
      );
    }
  } else {
    try {
      const satAtLiqTemp = getSaturationAtTemp(input.refrigerantId, tHighInC);
      flashGasRisk = pValveIn <= satAtLiqTemp.P_bar + 0.08 || input.subcoolK < 1.0;
      if (flashGasRisk) {
        warnings.push(
          'Risco de vaporização prévia (flash-gas) antes da válvula de expansão. Aumente o subresfriamento ou reduza a perda na linha de líquido.'
        );
      }
    } catch {
      warnings.push(
        'Temperatura do líquido subresfriado abaixo do limite mínimo de saturação para checagem de flash-gas; confirme a pressão mínima.'
      );
    }
  }

  if (netDeltaPBar < 2.0) {
    warnings.push(
      'Diferencial de pressão ΔP reduzido (< 2 bar). Considere válvula com orifício ampliado ou controle eletrônico (EEV).'
    );
  }

  return {
    valid: true,
    isTranscritical,
    unsupportedReason: null,
    errors: [],
    pCondBar: pHighBar,
    pEvapBar: satEvap.P_bar,
    netDeltaPBar,
    massFlowKgS,
    massFlowKgH,
    liquidDensityKgM3: rho,
    kvFactorM3H,
    cvFactorGPM,
    inletQualityAfterExpansionPct: (stAfter.x ?? 0) * 100,
    flashGasRisk,
    warnings,
  };
}

export interface RiserOilCheckInput {
  refrigerantId: string;
  lineType: 'suction' | 'discharge';
  pipeIdMm: number;
  coolingCapacityKW: number;
  minPartLoadPct: number;
  tEvapC: number;
  tCondC: number;
  /** Opcional: para R744 transcrítico, usar propriedades reais (P, T) na descarga/gas cooler */
  pGasCoolerBar?: number;
  tGasCoolerOutC?: number;
}

export interface RiserOilCheckResult {
  valid: boolean;
  isTranscritical: boolean;
  isPreliminaryCriterion: true;
  errors: string[];
  warnings: string[];
  fullLoadVelocityMS: number | null;
  partLoadVelocityMS: number | null;
  minRequiredVelocityMS: number | null;
  fullLoadOk: boolean | null;
  partLoadOk: boolean | null;
  requiresDoubleRiser: boolean | null;
  recommendation: string;
  hypotheses: string[];
  limitations: string[];
}

export function checkRiserOilReturn(input: RiserOilCheckInput): RiserOilCheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const hypotheses = [
    'Critério empírico preliminar de arraste vertical baseado em velocidade mínima escalonada com √D e ρ^(-1/4).',
    'Assume escoamento anular ascendente contínuo em tubo circular liso vertical e superaquecimento nominal de 7 K na saída do evaporador.',
    'Sub-resfriamento nominal de 3 K assumido para estimativa da vazão mássica em regime subcrítico.',
  ];
  const limitations = [
    'Não modela viscosidade real do óleo lubrificante (POE, mineral, PAG ou PAO), miscibilidade com o refrigerante nem formação de bolhas/golfadas.',
    'Não substitui recomendações do fabricante do compressor, verificação de sifões ou normas ASHRAE Handbook — Refrigeration.',
    'Resultados indicam apenas conformidade ou alerta frente ao critério preliminar de velocidade mínima.',
  ];

  const makeInvalid = (isTranscritical: boolean, message: string): RiserOilCheckResult => ({
    valid: false,
    isTranscritical,
    isPreliminaryCriterion: true,
    errors,
    warnings,
    fullLoadVelocityMS: null,
    partLoadVelocityMS: null,
    minRequiredVelocityMS: null,
    fullLoadOk: null,
    partLoadOk: null,
    requiresDoubleRiser: null,
    recommendation: message,
    hypotheses,
    limitations,
  });

  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    errors.push(`Refrigerante inválido: ${input.refrigerantId}.`);
    return makeInvalid(false, errors[0]);
  }
  if (!Number.isFinite(input.pipeIdMm) || input.pipeIdMm <= 0) {
    errors.push('Diâmetro interno da tubulação inválido (deve ser finito e > 0 mm).');
  }
  if (!Number.isFinite(input.coolingCapacityKW) || input.coolingCapacityKW <= 0) {
    errors.push('Capacidade frigorífica inválida (deve ser finita e > 0 kW).');
  }
  if (!Number.isFinite(input.minPartLoadPct) || input.minPartLoadPct <= 0 || input.minPartLoadPct > 100) {
    errors.push('Carga parcial mínima inválida (esperado valor finito entre 0% exclusivo e 100%).');
  }
  if (!Number.isFinite(input.tEvapC)) {
    errors.push('Temperatura de evaporação inválida (não finita).');
  }

  const tCritC = spec.Tc - 273.15;
  const hasTranscriticalParams =
    input.pGasCoolerBar !== undefined || input.tGasCoolerOutC !== undefined;
  const isTranscritical =
    spec.id === 'R744' &&
    (hasTranscriticalParams || (Number.isFinite(input.tCondC) && input.tCondC >= tCritC - 0.5));

  if (errors.length > 0) {
    return makeInvalid(isTranscritical, errors[0]);
  }

  if (isTranscritical && (input.pGasCoolerBar === undefined || input.tGasCoolerOutC === undefined)) {
    const msg =
      'Não suportado sem parâmetros do gas cooler: para R744 transcrítico informe pGasCoolerBar e tGasCoolerOutC.';
    errors.push(msg);
    return makeInvalid(true, msg);
  }

  let satEvap: ReturnType<typeof getSaturationAtTemp>;
  try {
    satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  } catch (err) {
    const msg = `Evaporação fora do domínio de saturação: ${err instanceof Error ? err.message : String(err)}`;
    errors.push(msg);
    return makeInvalid(isTranscritical, msg);
  }

  let stEvapOut: ReturnType<typeof getStateFromPT>;
  let stLiqOut: ReturnType<typeof getStateFromPT>;
  let rho: number;

  if (isTranscritical) {
    const pGc = input.pGasCoolerBar as number;
    const tGcOut = input.tGasCoolerOutC as number;
    if (!Number.isFinite(pGc) || pGc <= spec.Pc) {
      const msg = `Pressão do gas cooler (${pGc} bar) deve ser superior à pressão crítica (${spec.Pc.toFixed(1)} bar).`;
      errors.push(msg);
      return makeInvalid(true, msg);
    }
    if (!Number.isFinite(tGcOut)) {
      const msg = 'Temperatura de saída do gas cooler inválida (não finita).';
      errors.push(msg);
      return makeInvalid(true, msg);
    }
    try {
      stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 7);
      stLiqOut = getStateFromPT(input.refrigerantId, pGc, tGcOut);
      rho =
        input.lineType === 'suction'
          ? stEvapOut.rho
          : getStateFromPT(input.refrigerantId, pGc, Math.max(tGcOut + 35, 85)).rho;
    } catch (err) {
      const msg = `Falha ao obter propriedades transcríticas (P, T): ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      return makeInvalid(true, msg);
    }
    warnings.push(
      'Regime transcrítico (R744): a alta densidade do vapor/fluido supercrítico reduz a velocidade requerida pelo critério empírico; valide especificamente com o fabricante de óleo/compressor.'
    );
  } else {
    if (!Number.isFinite(input.tCondC) || input.tCondC <= input.tEvapC) {
      const msg = 'Temperatura de condensação inválida (deve ser finita e superior à de evaporação).';
      errors.push(msg);
      return makeInvalid(false, msg);
    }
    let satCond: ReturnType<typeof getSaturationAtTemp>;
    try {
      satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
      stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 7);
      stLiqOut = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C - 3);
      rho =
        input.lineType === 'suction'
          ? stEvapOut.rho
          : getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C + 35).rho;
    } catch (err) {
      const msg = `Condição fora do domínio termodinâmico: ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      return makeInvalid(false, msg);
    }
  }

  const q0Spec = stEvapOut.h - stLiqOut.h;
  if (!Number.isFinite(q0Spec) || q0Spec <= 0) {
    const msg = `Efeito frigorífico específico inválido (Δh = ${Number.isFinite(q0Spec) ? q0Spec.toFixed(2) : 'NaN'} kJ/kg ≤ 0).`;
    errors.push(msg);
    return makeInvalid(isTranscritical, msg);
  }
  if (!Number.isFinite(rho) || rho <= 0) {
    const msg = 'Densidade do vapor inválida (≤ 0 kg/m³).';
    errors.push(msg);
    return makeInvalid(isTranscritical, msg);
  }

  if (input.minPartLoadPct < 10) {
    warnings.push(
      `Carga parcial muito baixa (${input.minPartLoadPct.toFixed(1)}%): abaixo de 10% a avaliação preliminar de arraste vertical possui elevada incerteza.`
    );
  }

  const massFlowFull = input.coolingCapacityKW / q0Spec;
  const massFlowMin = massFlowFull * (input.minPartLoadPct / 100);

  const D_m = input.pipeIdMm / 1000;
  const area = (Math.PI * D_m * D_m) / 4;

  const fullLoadVelocityMS = massFlowFull / (rho * area);
  const partLoadVelocityMS = massFlowMin / (rho * area);

  // Preliminary empirical upward riser entrainment criterion scaling with sqrt(D) and rho^(-0.25)
  const baseFactor = input.lineType === 'suction' ? 5.2 : 6.0;
  const minRequiredVelocityMS = Math.max(
    3.8,
    Math.min(9.5, baseFactor * Math.sqrt(D_m / 0.025) * Math.pow(20 / Math.max(2, rho), 0.25))
  );

  const fullLoadOk = fullLoadVelocityMS >= minRequiredVelocityMS;
  const partLoadOk = partLoadVelocityMS >= minRequiredVelocityMS;
  const requiresDoubleRiser = fullLoadOk && !partLoadOk;

  let recommendation =
    'Atende ao critério preliminar de arraste vertical em carga plena e carga parcial (não garante retorno absoluto sem verificação de óleo, miscibilidade e sifões).';
  if (!fullLoadOk) {
    recommendation =
      'Abaixo do critério preliminar de velocidade mesmo em carga plena. Avalie redução do diâmetro da coluna vertical.';
  } else if (requiresDoubleRiser) {
    recommendation =
      'Atende ao critério preliminar em 100% de carga, mas fica abaixo em carga parcial. Avalie duplo riser (coluna dupla com sifão).';
  }

  return {
    valid: true,
    isTranscritical,
    isPreliminaryCriterion: true,
    errors: [],
    warnings,
    fullLoadVelocityMS,
    partLoadVelocityMS,
    minRequiredVelocityMS,
    fullLoadOk,
    partLoadOk,
    requiresDoubleRiser,
    recommendation,
    hypotheses,
    limitations,
  };
}

export interface ChargeEstimateInput {
  refrigerantId: string;
  tEvapC: number;
  tCondC: number;
  /** Opcional: temperatura máxima esperada de armazenamento líquido no reservatório [°C] */
  maxStorageTempC?: number;
  evapVolumeLiters: number;
  evapLiquidFillPct: number;
  condVolumeLiters: number;
  condLiquidFillPct: number;
  receiverVolumeLiters: number;
  receiverFillPct: number;
  liquidLineLengthM: number;
  liquidLineIdMm: number;
  suctionLineLengthM: number;
  suctionLineIdMm: number;
}

export interface ChargeEstimateResult {
  valid: boolean;
  isPreliminaryEstimate: true;
  errors: string[];
  warnings: string[];
  densityConditionLabel: string;
  fillCriterionNote: string;
  evapChargeKg: number | null;
  condChargeKg: number | null;
  receiverChargeKg: number | null;
  liquidLineChargeKg: number | null;
  suctionLineChargeKg: number | null;
  totalChargeKg: number | null;
  maxSafeReceiverCapacityKg: number | null;
  receiverCanHoldPumpdown: boolean | null;
}

export function estimateRefrigerantCharge(input: ChargeEstimateInput): ChargeEstimateResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fillCriterionNote =
    'Fração volumétrica de referência preliminar (80% do volume interno na temperatura máxima de armazenamento líquido informada). Não constitui limite normativo universal — verifique códigos aplicáveis (ASHRAE 15, EN 378, PED/NR-13) e setpoint da válvula de alívio.';

  const makeInvalid = (densityConditionLabel = 'Não avaliada'): ChargeEstimateResult => ({
    valid: false,
    isPreliminaryEstimate: true,
    errors,
    warnings,
    densityConditionLabel,
    fillCriterionNote,
    evapChargeKg: null,
    condChargeKg: null,
    receiverChargeKg: null,
    liquidLineChargeKg: null,
    suctionLineChargeKg: null,
    totalChargeKg: null,
    maxSafeReceiverCapacityKg: null,
    receiverCanHoldPumpdown: null,
  });

  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    errors.push(`Refrigerante inválido: ${input.refrigerantId}.`);
    return makeInvalid();
  }

  const nonNegChecks: Array<[string, number]> = [
    ['Volume do evaporador (L)', input.evapVolumeLiters],
    ['Volume do condensador (L)', input.condVolumeLiters],
    ['Volume do reservatório (L)', input.receiverVolumeLiters],
    ['Comprimento da linha de líquido (m)', input.liquidLineLengthM],
    ['Diâmetro interno da linha de líquido (mm)', input.liquidLineIdMm],
    ['Comprimento da linha de sucção (m)', input.suctionLineLengthM],
    ['Diâmetro interno da linha de sucção (mm)', input.suctionLineIdMm],
  ];
  for (const [label, val] of nonNegChecks) {
    if (!Number.isFinite(val) || val < 0) {
      errors.push(`${label} inválido (${val}): esperado valor finito ≥ 0.`);
    }
  }

  const pctChecks: Array<[string, number]> = [
    ['Percentual de enchimento do evaporador (%)', input.evapLiquidFillPct],
    ['Percentual de enchimento do condensador (%)', input.condLiquidFillPct],
    ['Percentual de enchimento do reservatório (%)', input.receiverFillPct],
  ];
  for (const [label, val] of pctChecks) {
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      errors.push(`${label} fora da faixa física (${val}): esperado entre 0% e 100%.`);
    }
  }

  if (!Number.isFinite(input.tEvapC) || !Number.isFinite(input.tCondC)) {
    errors.push('Temperaturas de evaporação e condensação devem ser finitas.');
  }
  if (input.maxStorageTempC !== undefined && !Number.isFinite(input.maxStorageTempC)) {
    errors.push('Temperatura máxima de armazenamento inválida (não finita).');
  }

  if (errors.length > 0) {
    return makeInvalid();
  }

  const tCritC = spec.Tc - 273.15;
  if (spec.id === 'R744' && input.tCondC >= tCritC - 0.5) {
    errors.push(
      `Não suportado para R744 transcrítico: T_cond = ${input.tCondC.toFixed(1)} °C ≥ próximo/acima do ponto crítico (${tCritC.toFixed(1)} °C). Densidade de líquido saturado não existe acima do ponto crítico.`
    );
    return makeInvalid('Fora do domínio subcrítico (acima do ponto crítico)');
  }

  const effectiveStorageTempC = input.maxStorageTempC ?? input.tCondC;
  if (effectiveStorageTempC >= tCritC - 0.5) {
    errors.push(
      `Temperatura máxima de armazenamento (${effectiveStorageTempC.toFixed(1)} °C) próxima ou acima da temperatura crítica de ${spec.id} (${tCritC.toFixed(1)} °C). Densidade de líquido saturado não se aplica.`
    );
    return makeInvalid('Armazenamento fora do domínio subcrítico');
  }

  let satEvap: ReturnType<typeof getSaturationAtTemp>;
  let satCond: ReturnType<typeof getSaturationAtTemp>;
  let satStorage: ReturnType<typeof getSaturationAtTemp>;
  let stCondLiq: ReturnType<typeof getStateFromPT>;
  let stSucVap: ReturnType<typeof getStateFromPT>;

  try {
    satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
    satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
    satStorage = getSaturationAtTemp(input.refrigerantId, effectiveStorageTempC);
    stCondLiq = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C - 3);
    stSucVap = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 6);
  } catch (err) {
    errors.push(`Condição fora do domínio de saturação: ${err instanceof Error ? err.message : String(err)}`);
    return makeInvalid('Fora do domínio de saturação');
  }

  if (input.receiverFillPct > 80) {
    warnings.push(
      `Enchimento nominal do reservatório (${input.receiverFillPct.toFixed(0)}%) acima da fração de referência preliminar de 80%.`
    );
  }
  if (input.condLiquidFillPct > 90) {
    warnings.push(
      `Enchimento líquido elevado no condensador (${input.condLiquidFillPct.toFixed(0)}%); verifique área disponível para condensação.`
    );
  }
  if (input.maxStorageTempC === undefined) {
    warnings.push(
      `Temperatura máxima de armazenamento não especificada; utilizando T_cond (${input.tCondC.toFixed(1)} °C) como referência para a densidade líquida do reservatório.`
    );
  }

  // Exact fractions without silent clamping
  const evapFill = input.evapLiquidFillPct / 100;
  const rhoEvapAvg = evapFill * satEvap.rhof + (1 - evapFill) * satEvap.rhog;
  const evapChargeKg = (input.evapVolumeLiters / 1000) * rhoEvapAvg;

  const condFill = input.condLiquidFillPct / 100;
  const rhoCondAvg = condFill * satCond.rhof + (1 - condFill) * satCond.rhog;
  const condChargeKg = (input.condVolumeLiters / 1000) * rhoCondAvg;

  const recFill = input.receiverFillPct / 100;
  const receiverChargeKg =
    (input.receiverVolumeLiters / 1000) * (recFill * stCondLiq.rho + (1 - recFill) * satCond.rhog);

  const liqVolM3 = Math.PI * Math.pow(input.liquidLineIdMm / 2000, 2) * input.liquidLineLengthM;
  const sucVolM3 = Math.PI * Math.pow(input.suctionLineIdMm / 2000, 2) * input.suctionLineLengthM;

  const liquidLineChargeKg = liqVolM3 * stCondLiq.rho;
  const suctionLineChargeKg = sucVolM3 * stSucVap.rho;
  const totalChargeKg =
    evapChargeKg + condChargeKg + receiverChargeKg + liquidLineChargeKg + suctionLineChargeKg;

  // Preliminary reference holding limit: 80% liquid volume at specified max storage temperature
  const maxSafeReceiverCapacityKg = (input.receiverVolumeLiters / 1000) * 0.8 * satStorage.rhof;
  const receiverCanHoldPumpdown = maxSafeReceiverCapacityKg >= totalChargeKg;
  const densityConditionLabel = `Líquido saturado a ${effectiveStorageTempC.toFixed(1)} °C (ρ = ${satStorage.rhof.toFixed(1)} kg/m³)`;

  return {
    valid: true,
    isPreliminaryEstimate: true,
    errors: [],
    warnings,
    densityConditionLabel,
    fillCriterionNote,
    evapChargeKg,
    condChargeKg,
    receiverChargeKg,
    liquidLineChargeKg,
    suctionLineChargeKg,
    totalChargeKg,
    maxSafeReceiverCapacityKg,
    receiverCanHoldPumpdown,
  };
}

export type UnitCategory = 'power' | 'pressure' | 'temperature' | 'enthalpy' | 'mass_flow';

export interface UnitConversionRow {
  unit: string;
  label: string;
  value: number;
}

export function convertEngineeringUnits(
  category: UnitCategory,
  fromUnit: string,
  value: number
): UnitConversionRow[] {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Valor inválido para conversão (${value}): esperado número finito.`);
  }

  if (category === 'power') {
    const factorsToKW: Record<string, number> = {
      kW: 1,
      TR: 3.51685,
      kcal_h: 1 / 859.845,
      BTU_h: 1 / 3412.14,
      hp: 0.7457,
    };
    const factor = factorsToKW[fromUnit];
    if (factor === undefined) {
      throw new RangeError(`Unidade de potência desconhecida: "${fromUnit}".`);
    }
    const kw = value * factor;
    return [
      { unit: 'kW', label: 'Quilowatt (kW)', value: kw },
      { unit: 'TR', label: 'Tonelada de Refrigeração (TR)', value: kw / 3.51685 },
      { unit: 'kcal_h', label: 'Quilocalorias/hora (kcal/h)', value: kw * 859.845 },
      { unit: 'BTU_h', label: 'BTU/hora (BTU/h)', value: kw * 3412.14 },
      { unit: 'hp', label: 'Horsepower mecânico (HP)', value: kw / 0.7457 },
    ];
  }

  if (category === 'pressure') {
    const factorsToBar: Record<string, number> = {
      bar: 1,
      kPa: 0.01,
      MPa: 10,
      psi: 0.0689476,
      atm: 1.01325,
    };
    const factor = factorsToBar[fromUnit];
    if (factor === undefined) {
      throw new RangeError(`Unidade de pressão desconhecida: "${fromUnit}".`);
    }
    const bar = value * factor;
    return [
      { unit: 'bar', label: 'Bar absoluto (bar)', value: bar },
      { unit: 'kPa', label: 'Quilopascal (kPa)', value: bar * 100 },
      { unit: 'MPa', label: 'Megapascal (MPa)', value: bar * 0.1 },
      { unit: 'psi', label: 'Libra/pol² abs. (psia)', value: bar / 0.0689476 },
      { unit: 'atm', label: 'Atmosfera padrão (atm)', value: bar / 1.01325 },
    ];
  }

  if (category === 'temperature') {
    let tempC: number;
    if (fromUnit === 'C') tempC = value;
    else if (fromUnit === 'K') tempC = value - 273.15;
    else if (fromUnit === 'F') tempC = (value - 32) * (5 / 9);
    else {
      throw new RangeError(`Unidade de temperatura desconhecida: "${fromUnit}".`);
    }
    return [
      { unit: 'C', label: 'Graus Celsius (°C)', value: tempC },
      { unit: 'K', label: 'Kelvin (K)', value: tempC + 273.15 },
      { unit: 'F', label: 'Graus Fahrenheit (°F)', value: tempC * (9 / 5) + 32 },
    ];
  }

  if (category === 'enthalpy') {
    const factorsToKJKg: Record<string, number> = {
      kJ_kg: 1,
      kcal_kg: 4.184,
      BTU_lb: 2.326,
    };
    const factor = factorsToKJKg[fromUnit];
    if (factor === undefined) {
      throw new RangeError(`Unidade de entalpia desconhecida: "${fromUnit}".`);
    }
    const kjkg = value * factor;
    return [
      { unit: 'kJ_kg', label: 'kJ/kg (SI / IIR)', value: kjkg },
      { unit: 'kcal_kg', label: 'kcal/kg', value: kjkg / 4.184 },
      { unit: 'BTU_lb', label: 'BTU/lb', value: kjkg / 2.326 },
    ];
  }

  if (category === 'mass_flow') {
    const factorsToKgS: Record<string, number> = {
      kg_s: 1,
      kg_h: 1 / 3600,
      lb_min: 0.453592 / 60,
      lb_h: 0.453592 / 3600,
    };
    const factor = factorsToKgS[fromUnit];
    if (factor === undefined) {
      throw new RangeError(`Unidade de vazão mássica desconhecida: "${fromUnit}".`);
    }
    const kgs = value * factor;
    return [
      { unit: 'kg_s', label: 'kg/s', value: kgs },
      { unit: 'kg_h', label: 'kg/h', value: kgs * 3600 },
      { unit: 'lb_min', label: 'lb/min', value: (kgs * 60) / 0.453592 },
      { unit: 'lb_h', label: 'lb/h', value: (kgs * 3600) / 0.453592 },
    ];
  }

  throw new RangeError(`Categoria de conversão desconhecida: "${String(category)}".`);
}
