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
  tEvapSatC: number;
  tEvapDewC: number;
  tCondSatC: number;
  tCondBubbleC: number;
  pEvapBar: number;
  pCondBar: number;
  pressureRatio: number;
  actualSuperheatK: number;
  actualSubcoolK: number;
  evapApproachK: number;
  condApproachK: number;
  isentropicDischargeC: number;
  dischargeExcessK: number;
  measuredCop: number;
  idealCarnotCop: number;
  carnotRatioPct: number;
  impliedMassFlowKgS: number;
  actualIsentropicEffPct: number;
  actualVolumetricEffPct: number;
  condenserFoulingPenaltyKW: number;
  excessSuperheatPenaltyKW: number;
  annualSavingsPotentialCost: number;
  annualSavingsPotentialKWh: number;
  findings: DiagnosticFinding[];
}

export function evaluateSystemOperation(input: OperationEvalInput): OperationEvalResult {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new Error(`Refrigerante inválido: ${input.refrigerantId}`);
  }

  const tCritC = spec.Tc - 273.15;
  const tEvapSatC = input.usePressureInputs
    ? saturationTemperatureC(spec.id, Math.max(0.2, input.pEvapBar))
    : input.tEvapSatC;
  const tCondSatC = input.usePressureInputs
    ? Math.min(tCritC - 1.5, saturationTemperatureC(spec.id, Math.max(1.0, input.pCondBar)))
    : Math.min(tCritC - 1.5, input.tCondSatC);

  const satEvap = getSaturationAtTemp(spec.id, tEvapSatC);
  const satCond = getSaturationAtTemp(spec.id, tCondSatC);
  const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
  const tCondBubbleC = satCond.T_bubble_C ?? satCond.T_C;
  const pEvapBar = satEvap.P_bar;
  const pCondBar = satCond.P_bar;
  const pressureRatio = pCondBar / Math.max(0.05, pEvapBar);

  // Reference superheat to dew temperature and subcooling to bubble temperature (critical for blends)
  const actualSuperheatK = input.tSuctionMeasuredC - tEvapDewC;
  const actualSubcoolK = tCondBubbleC - input.tLiquidMeasuredC;
  const evapApproachK = input.tColdSpaceC - tEvapDewC;
  const condApproachK = tCondBubbleC - input.tAmbientC;

  const missingOrInvalidReasons: string[] = [];
  if (!Number.isFinite(input.coolingCapacityKW) || input.coolingCapacityKW <= 0) {
    missingOrInvalidReasons.push('Capacidade frigorífica estimada (Q_{0} <= 0 ou ausente)');
  }
  if (!Number.isFinite(input.measuredElecPowerKW) || input.measuredElecPowerKW <= 0) {
    missingOrInvalidReasons.push('Potência elétrica medida (P_{elét} <= 0 ou ausente)');
  }
  if (!Number.isFinite(input.ratedSweptVolumeM3H) || input.ratedSweptVolumeM3H <= 0) {
    missingOrInvalidReasons.push('Deslocamento volumétrico nominal do compressor (ausente ou <= 0)');
  }
  if (tCondBubbleC <= tEvapDewC + 2) {
    missingOrInvalidReasons.push('Temperatura/pressão de condensação menor ou muito próxima à de evaporação');
  }
  if (input.usePressureInputs && input.pCondBar <= input.pEvapBar) {
    missingOrInvalidReasons.push('Pressão de descarga informada menor ou igual à pressão de sucção');
  }
  if (input.tDischargeMeasuredC < tCondBubbleC - 2) {
    missingOrInvalidReasons.push('Temperatura de descarga medida inferior à saturação de condensação');
  }

  const hasInsufficientData = missingOrInvalidReasons.length > 0;

  const stSuc = getStateFromPT(spec.id, pEvapBar, Math.max(tEvapDewC + 0.1, input.tSuctionMeasuredC));
  const stLiq = getStateFromPT(spec.id, pCondBar, Math.min(tCondBubbleC - 0.1, input.tLiquidMeasuredC));
  const stDis = getStateFromPT(spec.id, pCondBar, Math.max(tCondBubbleC + 1, input.tDischargeMeasuredC));
  const stDisIs = getStateFromPs(spec.id, pCondBar, stSuc.s);

  const q0Spec = Math.max(15, stSuc.h - stLiq.h);
  const impliedMassFlowKgS = Math.max(0, input.coolingCapacityKW) / q0Spec;
  const shaftPowerKW = Math.max(0.2, Math.max(0, input.measuredElecPowerKW) * input.etaMechElec);
  const dhIs = Math.max(5, stDisIs.h - stSuc.h);
  const dhMeas = Math.max(5, stDis.h - stSuc.h);

  const workRatioEff = ((impliedMassFlowKgS * dhIs) / shaftPowerKW) * 100;
  const thermalEff = (dhIs / dhMeas) * 100;
  const actualIsentropicEffPct = hasInsufficientData
    ? 0
    : Math.max(25, Math.min(95, 0.65 * workRatioEff + 0.35 * thermalEff));

  const reqVolM3H = impliedMassFlowKgS * stSuc.v * 3600;
  const actualVolumetricEffPct = hasInsufficientData
    ? 0
    : Math.max(25, Math.min(98, (reqVolM3H / Math.max(0.5, input.ratedSweptVolumeM3H)) * 100));

  const measuredCop =
    input.measuredElecPowerKW > 0 && input.coolingCapacityKW > 0
      ? input.coolingCapacityKW / input.measuredElecPowerKW
      : 0;
  const idealCarnotCop = (tEvapSatC + 273.15) / Math.max(2, tCondSatC - tEvapSatC);
  const carnotRatioPct = idealCarnotCop > 0 ? (measuredCop / idealCarnotCop) * 100 : 0;

  const excessCondK = Math.max(0, condApproachK - 12);
  const condenserFoulingPenaltyKW = hasInsufficientData
    ? 0
    : input.measuredElecPowerKW * Math.min(0.35, excessCondK * 0.026);

  const excessSHK = Math.max(0, actualSuperheatK - (input.designSuperheatK + 3));
  const excessSuperheatPenaltyKW = hasInsufficientData
    ? 0
    : input.measuredElecPowerKW * Math.min(0.22, excessSHK * 0.011);

  const totalAvoidableKW = condenserFoulingPenaltyKW + excessSuperheatPenaltyKW;
  const annualSavingsPotentialKWh = totalAvoidableKW * input.operatingHoursPerYear;
  const annualSavingsPotentialCost = annualSavingsPotentialKWh * input.electricityCostPerKWh;

  const findings: DiagnosticFinding[] = [];

  if (hasInsufficientData) {
    findings.push({
      severity: 'insufficient',
      level: 'Dados insuficientes para diagnóstico',
      title: 'Medições ausentes ou fisicamente inconsistentes para auditoria completa',
      detail: `Não é possível emitir parecer conclusivo sobre eficiência ou falhas antes de corrigir/informar: ${missingOrInvalidReasons.join('; ')}.`,
      supportingMeasurements: missingOrInvalidReasons,
    });
  } else {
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

    const condSupport = [
      `T_{bolha} cond. = ${tCondBubbleC.toFixed(1)} °C`,
      `T_{amb} / água cond. = ${input.tAmbientC.toFixed(1)} °C`,
      `Approach condensador = ${condApproachK.toFixed(1)} K`,
    ];

    if (condApproachK > 16) {
      findings.push({
        severity: 'critical',
        level: 'Condição potencialmente inadequada',
        title: 'Approach de condensação elevado (> 16 K)',
        detail: `Diferença de ${condApproachK.toFixed(1)} K entre condensação e meio externo pode indicar incrustação/sujeira no condensador, vazão insuficiente de ar/água ou presença de incondensáveis.`,
        supportingMeasurements: condSupport,
      });
    } else if (condApproachK > 13) {
      findings.push({
        severity: 'warning',
        level: 'Condição que merece atenção',
        title: 'Approach de condensação moderadamente alto (> 13 K)',
        detail: `ΔT de ${condApproachK.toFixed(1)} K sugere possível ganho energético (~${condenserFoulingPenaltyKW.toFixed(2)} kW estimados) após inspeção e limpeza das superfícies de troca.`,
        supportingMeasurements: condSupport,
      });
    } else {
      findings.push({
        severity: 'ok',
        level: 'Condição favorável',
        title: 'Approach de condensação coerente com projeto',
        detail: `Approach de ${condApproachK.toFixed(1)} K sugere rejeição térmica adequada no condensador.`,
        supportingMeasurements: condSupport,
      });
    }

    if (input.tDischargeMeasuredC > 125) {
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

    if (actualVolumetricEffPct < 58) {
      findings.push({
        severity: 'warning',
        level: 'Condição que merece atenção',
        title: 'Eficiência volumétrica aparente reduzida (< 58%)',
        detail: `η_{vol} aparente de ${actualVolumetricEffPct.toFixed(1)}% pode indicar desgaste mecânico/palhetas, recirculação interna ou imprecisão na carga frigorífica estimada.`,
        supportingMeasurements: [
          `Q_{0} informado = ${input.coolingCapacityKW.toFixed(1)} kW`,
          `Deslocamento nominal = ${input.ratedSweptVolumeM3H.toFixed(1)} m³/h`,
          `Vazão volumétrica inferida = ${reqVolM3H.toFixed(1)} m³/h`,
        ],
      });
    }
  }

  return {
    hasInsufficientData,
    tEvapSatC,
    tEvapDewC,
    tCondSatC,
    tCondBubbleC,
    pEvapBar,
    pCondBar,
    pressureRatio,
    actualSuperheatK,
    actualSubcoolK,
    evapApproachK,
    condApproachK,
    isentropicDischargeC: stDisIs.T_C,
    dischargeExcessK: input.tDischargeMeasuredC - stDisIs.T_C,
    measuredCop,
    idealCarnotCop,
    carnotRatioPct,
    impliedMassFlowKgS,
    actualIsentropicEffPct,
    actualVolumetricEffPct,
    condenserFoulingPenaltyKW,
    excessSuperheatPenaltyKW,
    annualSavingsPotentialCost,
    annualSavingsPotentialKWh,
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
}

export interface ExpansionValveResult {
  pCondBar: number;
  pEvapBar: number;
  netDeltaPBar: number;
  massFlowKgS: number;
  massFlowKgH: number;
  liquidDensityKgM3: number;
  kvFactorM3H: number;
  cvFactorGPM: number;
  inletQualityAfterExpansionPct: number;
  flashGasRisk: boolean;
  warnings: string[];
}

export function sizeExpansionValve(input: ExpansionValveInput): ExpansionValveResult {
  const satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  const satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
  const stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + input.superheatK);
  const pValveIn = Math.max(satEvap.P_bar + 0.5, satCond.P_bar - input.liquidLineDropBar);
  const tLiqIn = satCond.T_C - input.subcoolK;
  const stLiqIn = getStateFromPT(input.refrigerantId, pValveIn, tLiqIn);

  const stAfter = getStateFromPh(input.refrigerantId, satEvap.P_bar, stLiqIn.h);
  const q0Spec = Math.max(15, stEvapOut.h - stLiqIn.h);
  const massFlowKgS = input.coolingCapacityKW / q0Spec;
  const massFlowKgH = massFlowKgS * 3600;

  const netDeltaPBar = Math.max(
    0.3,
    satCond.P_bar - satEvap.P_bar - input.liquidLineDropBar - input.evapDistributorDropBar
  );

  // Standard liquid valve Kv [m3/h at 1 bar water]: Kv = Q_vol(m3/h) * sqrt(rho / (1000 * dP_bar))
  // Equivalent in mass flow: Kv = (m_kg_h / rho) * sqrt(rho / (1000 * dP_bar))
  const rho = stLiqIn.rho;
  const volM3H = massFlowKgH / rho;
  const kvFactorM3H = volM3H * Math.sqrt(rho / (1000 * netDeltaPBar));
  const cvFactorGPM = kvFactorM3H * 1.156;

  // Check if liquid line pressure drop causes flash gas before valve
  const satAtLiqTemp = getSaturationAtTemp(input.refrigerantId, tLiqIn);
  const flashGasRisk = pValveIn <= satAtLiqTemp.P_bar + 0.08 || input.subcoolK < 1.0;

  const warnings: string[] = [];
  if (flashGasRisk) {
    warnings.push(
      'Risco de vaporização prévia (flash-gas) antes da válvula de expansão. Aumente o subresfriamento ou reduza a perda na linha de líquido.'
    );
  }
  if (netDeltaPBar < 2.0) {
    warnings.push('Diferencial de pressão ΔP reduzido (< 2 bar). Considere válvula com orifício superdimensionado ou controle eletrônico (EEV).');
  }

  return {
    pCondBar: satCond.P_bar,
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
}

export interface RiserOilCheckResult {
  fullLoadVelocityMS: number;
  partLoadVelocityMS: number;
  minRequiredVelocityMS: number;
  fullLoadOk: boolean;
  partLoadOk: boolean;
  requiresDoubleRiser: boolean;
  recommendation: string;
}

export function checkRiserOilReturn(input: RiserOilCheckInput): RiserOilCheckResult {
  const satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  const satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
  const stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 7);
  const stLiqOut = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C - 3);
  const q0Spec = Math.max(20, stEvapOut.h - stLiqOut.h);
  const massFlowFull = input.coolingCapacityKW / q0Spec;
  const massFlowMin = massFlowFull * (Math.max(10, Math.min(100, input.minPartLoadPct)) / 100);

  const rho =
    input.lineType === 'suction'
      ? stEvapOut.rho
      : getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C + 35).rho;

  const D_m = Math.max(0.004, input.pipeIdMm / 1000);
  const area = (Math.PI * D_m * D_m) / 4;

  const fullLoadVelocityMS = massFlowFull / (rho * area);
  const partLoadVelocityMS = massFlowMin / (rho * area);

  // ASHRAE/IPU minimum upward riser entrainment criterion scales gently with sqrt(D) and 1/sqrt(rho)
  // Typical range ~4.5 to 8.0 m/s for suction/discharge risers
  const baseFactor = input.lineType === 'suction' ? 5.2 : 6.0;
  const minRequiredVelocityMS = Math.max(
    3.8,
    Math.min(9.5, baseFactor * Math.sqrt(D_m / 0.025) * Math.pow(20 / Math.max(2, rho), 0.25))
  );

  const fullLoadOk = fullLoadVelocityMS >= minRequiredVelocityMS;
  const partLoadOk = partLoadVelocityMS >= minRequiredVelocityMS;
  const requiresDoubleRiser = fullLoadOk && !partLoadOk;

  let recommendation =
    'Retorno de óleo garantido em carga plena e carga parcial.';
  if (!fullLoadOk) {
    recommendation =
      'Velocidade insuficiente mesmo em carga máxima. Reduza o diâmetro da coluna vertical.';
  } else if (requiresDoubleRiser) {
    recommendation =
      'Retorno adequado em 100% de carga, mas insuficiente em carga parcial. Instale duplo riser (coluna dupla com sifão).';
  }

  return {
    fullLoadVelocityMS,
    partLoadVelocityMS,
    minRequiredVelocityMS,
    fullLoadOk,
    partLoadOk,
    requiresDoubleRiser,
    recommendation,
  };
}

export interface ChargeEstimateInput {
  refrigerantId: string;
  tEvapC: number;
  tCondC: number;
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
  evapChargeKg: number;
  condChargeKg: number;
  receiverChargeKg: number;
  liquidLineChargeKg: number;
  suctionLineChargeKg: number;
  totalChargeKg: number;
  maxSafeReceiverCapacityKg: number;
  receiverCanHoldPumpdown: boolean;
}

export function estimateRefrigerantCharge(input: ChargeEstimateInput): ChargeEstimateResult {
  const satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  const satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
  const stCondLiq = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C - 3);
  const stSucVap = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 6);

  // Average evaporator density combining liquid fill % + vapor
  const evapFill = Math.max(0.05, Math.min(0.95, input.evapLiquidFillPct / 100));
  const rhoEvapAvg = evapFill * satEvap.rhof + (1 - evapFill) * satEvap.rhog;
  const evapChargeKg = (input.evapVolumeLiters / 1000) * rhoEvapAvg;

  const condFill = Math.max(0.05, Math.min(0.9, input.condLiquidFillPct / 100));
  const rhoCondAvg = condFill * satCond.rhof + (1 - condFill) * satCond.rhog;
  const condChargeKg = (input.condVolumeLiters / 1000) * rhoCondAvg;

  const recFill = Math.max(0, Math.min(0.9, input.receiverFillPct / 100));
  const receiverChargeKg = (input.receiverVolumeLiters / 1000) * (recFill * stCondLiq.rho + (1 - recFill) * satCond.rhog);

  const liqVolM3 =
    Math.PI * Math.pow(input.liquidLineIdMm / 2000, 2) * Math.max(0, input.liquidLineLengthM);
  const sucVolM3 =
    Math.PI * Math.pow(input.suctionLineIdMm / 2000, 2) * Math.max(0, input.suctionLineLengthM);

  const liquidLineChargeKg = liqVolM3 * stCondLiq.rho;
  const suctionLineChargeKg = sucVolM3 * stSucVap.rho;
  const totalChargeKg =
    evapChargeKg + condChargeKg + receiverChargeKg + liquidLineChargeKg + suctionLineChargeKg;

  // ASHRAE/PED safe liquid receiver holding limit = 80% liquid at max ambient/condensing density
  const maxSafeReceiverCapacityKg = (input.receiverVolumeLiters / 1000) * 0.8 * satCond.rhof;
  const receiverCanHoldPumpdown = maxSafeReceiverCapacityKg >= totalChargeKg;

  return {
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
  if (category === 'power') {
    const factorsToKW: Record<string, number> = {
      kW: 1,
      TR: 3.51685,
      kcal_h: 1 / 859.845,
      BTU_h: 1 / 3412.14,
      hp: 0.7457,
    };
    const kw = value * (factorsToKW[fromUnit] ?? 1);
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
    const bar = value * (factorsToBar[fromUnit] ?? 1);
    return [
      { unit: 'bar', label: 'Bar absoluto (bar)', value: bar },
      { unit: 'kPa', label: 'Quilopascal (kPa)', value: bar * 100 },
      { unit: 'MPa', label: 'Megapascal (MPa)', value: bar * 0.1 },
      { unit: 'psi', label: 'Libra/pol² abs. (psia)', value: bar / 0.0689476 },
      { unit: 'atm', label: 'Atmosfera padrão (atm)', value: bar / 1.01325 },
    ];
  }

  if (category === 'temperature') {
    let tempC = value;
    if (fromUnit === 'K') tempC = value - 273.15;
    else if (fromUnit === 'F') tempC = (value - 32) * (5 / 9);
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
    const kjkg = value * (factorsToKJKg[fromUnit] ?? 1);
    return [
      { unit: 'kJ_kg', label: 'kJ/kg (SI / IIR)', value: kjkg },
      { unit: 'kcal_kg', label: 'kcal/kg', value: kjkg / 4.184 },
      { unit: 'BTU_lb', label: 'BTU/lb', value: kjkg / 2.326 },
    ];
  }

  // mass_flow
  const factorsToKgS: Record<string, number> = {
    kg_s: 1,
    kg_h: 1 / 3600,
    lb_min: 0.453592 / 60,
    lb_h: 0.453592 / 3600,
  };
  const kgs = value * (factorsToKgS[fromUnit] ?? 1);
  return [
    { unit: 'kg_s', label: 'kg/s', value: kgs },
    { unit: 'kg_h', label: 'kg/h', value: kgs * 3600 },
    { unit: 'lb_min', label: 'lb/min', value: (kgs * 60) / 0.453592 },
    { unit: 'lb_h', label: 'lb/h', value: (kgs * 3600) / 0.453592 },
  ];
}
