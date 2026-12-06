import { ThermoEngineId, getFluidCompatibility } from './coolpropEngine';
import {
  REFRIGERANTS,
  ThermoState,
  getBubbleDewAtPressure,
  getSaturationAtPressure,
  getSaturationAtTemp,
  getStateFromPT,
  getStateFromPh,
  getStateFromPs,
} from './refrigerants';

export type CycleArchitecture =
  | 'single'
  | 'ihx'
  | 'two_stage'
  | 'two_stage_subcooler'
  | 'cascade'
  | 'flooded'
  | 'transcritical';

export interface CycleInput {
  refrigerantId: string;
  architecture: CycleArchitecture;
  tEvapC: number; // Evaporating temperature [°C]
  tCondC: number; // Condensing temp [°C] (or Gas Cooler outlet temp for transcritical)
  pGasCoolerBar: number; // Used when architecture === 'transcritical' or T_cond >= Tc
  superheatK: number; // Useful superheat in evaporator [K]
  suctionLineSuperheatK: number; // Non-useful suction line heat gain [K]
  subcoolK: number; // Subcooling in condenser [K]
  ihxEffectiveness: number; // 0..0.85 for IHX cycle / subcooler effectiveness
  etaIsentropic: number; // 0.4..0.95
  etaVolumetric: number; // 0.5..0.98
  etaMechElec: number; // 0.7..0.98
  coolingCapacityKW: number; // Desired cooling load Q0 [kW]
  // Cascade cycle options (LT uses refrigerantId, HT uses htRefrigerantId)
  htRefrigerantId?: string;
  tCascadeEvapC?: number; // HT evaporating temperature [°C]
  cascadeDeltaTK?: number; // Cascade HX ΔT = T_cond_LT - T_evap_HT [K]
  // Flooded / liquid overfeed circulation options
  recirculationRatio?: number; // n = 1.5 .. 6.0
  pumpDeltaPBar?: number; // Liquid overfeed pump head [bar]
  pumpEfficiency?: number; // 0.35 .. 0.85
  // Advanced pressure drops & non-adiabatic compressor heat loss (industrial reference parity)
  suctionDropBar?: number; // Suction line pressure drop ΔP_suc [bar]
  condenserDropBar?: number; // Discharge/condenser pressure drop ΔP_desc [bar]
  compressorHeatLossFrac?: number; // Shell heat loss fraction f_Q (0 .. 0.35)
  includeDiagramPath?: boolean; // Set false for fast parametric/seasonal sweeps
}

export interface CycleStatePoint {
  id: string;
  label: string;
  description: string;
  state: ThermoState;
}

export interface CascadeStageSummary {
  ltRefrigerantId: string;
  htRefrigerantId: string;
  ltTCondC: number;
  htTEvapC: number;
  ltMassFlowKgS: number;
  htMassFlowKgS: number;
  ltShaftPowerKW: number;
  htShaftPowerKW: number;
  ltCop: number;
  htCop: number;
  cascadeHeatKW: number;
  htDischargeTempC: number;
  htPoints: CycleStatePoint[];
  htDiagramPath: Array<{ h: number; P_bar: number; T_C: number; s: number }>;
}

export interface CycleResult {
  valid: boolean;
  warnings: string[];
  isTranscritical: boolean;
  points: CycleStatePoint[];
  diagramPath: Array<{ h: number; P_bar: number; T_C: number; s: number }>;
  pEvapBar: number;
  pCondBar: number;
  pInterBar: number | null;
  pressureRatio: number;
  massFlowKgS: number;
  massFlowHighKgS: number | null;
  volumetricFlowM3H: number;
  sweptVolumeM3H: number;
  coolingCapacityKW: number;
  compressorShaftPowerKW: number;
  compressorElecPowerKW: number;
  pumpPowerKW: number;
  condenserHeatKW: number;
  copCooling: number;
  copHeating: number;
  carnotCopCooling: number;
  carnotEfficiencyPct: number;
  dischargeTempC: number;
  evapInletQuality: number;
  volumetricCapacityKJm3: number;
  specificWorkKJkg: number;
  specificCoolingKJkg: number;
  cascadeSummary: CascadeStageSummary | null;
  engineUsed: ThermoEngineId;
  engineLabel: string;
  isApproximate: boolean;
  glideInfo: {
    glideK: number;
    condGlideK: number;
    evapBubbleC: number;
    evapDewC: number;
    condBubbleC: number;
    condDewC: number;
    compositionSummary: string;
    evapLiquidMoleFractions: number[] | null;
    evapVaporMoleFractions: number[] | null;
    condLiquidMoleFractions: number[] | null;
    condVaporMoleFractions: number[] | null;
    isApproximate: boolean;
  } | null;
}

export function solveCycle(input: CycleInput): CycleResult {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new Error(`Refrigerante inválido: ${input.refrigerantId}`);
  }

  const warnings: string[] = [];
  const tCritC = spec.Tc - 273.15;
  const etaIs = Math.max(0.35, Math.min(0.98, input.etaIsentropic));
  const etaVol = Math.max(0.4, Math.min(0.99, input.etaVolumetric));
  const etaME = Math.max(0.5, Math.min(1.0, input.etaMechElec));

  // 1) Cascade Cycle (LT circuit with spec.id + HT circuit with htSpec.id)
  if (input.architecture === 'cascade') {
    const htId = input.htRefrigerantId || 'R134a';
    const htSpec = REFRIGERANTS[htId];
    if (!htSpec) {
      throw new Error(`Refrigerante de alta etapa inválido: ${htId}`);
    }

    const cascadeDeltaTK = Math.max(2, Math.min(15, input.cascadeDeltaTK ?? 5));
    const defaultHTEvap = 0.5 * (input.tEvapC + input.tCondC) - cascadeDeltaTK * 0.5;
    const htTEvapC = Math.min(
      input.tCondC - 6,
      Math.max(input.tEvapC + 6, input.tCascadeEvapC ?? defaultHTEvap)
    );
    const ltTCondC = Math.min(tCritC - 3, htTEvapC + cascadeDeltaTK);

    if (input.tEvapC >= ltTCondC) {
      warnings.push('T_{evap} (BT) deve ser inferior à T_{cond} intermediária do trocador em cascata.');
    }

    // Solve LT loop independently
    const ltRes = solveCycle({
      ...input,
      architecture: 'single',
      tCondC: ltTCondC,
      subcoolK: Math.min(3, input.subcoolK),
    });

    // Solve HT loop rejecting LT condenser heat
    const htRes = solveCycle({
      ...input,
      refrigerantId: htSpec.id,
      architecture: htSpec.id === 'R744' && input.tCondC >= 29 ? 'transcritical' : 'single',
      tEvapC: htTEvapC,
      tCondC: input.tCondC,
      coolingCapacityKW: ltRes.condenserHeatKW,
    });

    const totalShaft = ltRes.compressorShaftPowerKW + htRes.compressorShaftPowerKW;
    const totalElec = ltRes.compressorElecPowerKW + htRes.compressorElecPowerKW;
    const copCool = input.coolingCapacityKW / Math.max(1e-6, totalShaft);
    const copHeat = htRes.condenserHeatKW / Math.max(1e-6, totalShaft);
    const carnotCop = (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);

    const ltTaggedPoints = ltRes.points.map((p) => ({
      ...p,
      id: `${p.id}L`,
      label: `${p.id}L · BT (${spec.id})`,
    }));

    const ltValid = input.tEvapC < ltTCondC;
    const htValid = htTEvapC < input.tCondC || htRes.isTranscritical;

    return {
      valid: ltValid && htValid,
      warnings: [...warnings, ...ltRes.warnings, ...htRes.warnings],
      isTranscritical: htRes.isTranscritical,
      points: ltTaggedPoints,
      diagramPath: ltRes.diagramPath,
      pEvapBar: ltRes.pEvapBar,
      pCondBar: htRes.pCondBar,
      pInterBar: ltRes.pCondBar,
      pressureRatio: htRes.pCondBar / Math.max(0.05, ltRes.pEvapBar),
      massFlowKgS: ltRes.massFlowKgS,
      massFlowHighKgS: htRes.massFlowKgS,
      volumetricFlowM3H: ltRes.volumetricFlowM3H,
      sweptVolumeM3H: ltRes.sweptVolumeM3H,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: totalShaft,
      compressorElecPowerKW: totalElec,
      pumpPowerKW: 0,
      condenserHeatKW: htRes.condenserHeatKW,
      copCooling: copCool,
      copHeating: copHeat,
      carnotCopCooling: carnotCop,
      carnotEfficiencyPct: (copCool / carnotCop) * 100,
      dischargeTempC: Math.max(ltRes.dischargeTempC, htRes.dischargeTempC),
      evapInletQuality: ltRes.evapInletQuality,
      volumetricCapacityKJm3: ltRes.volumetricCapacityKJm3,
      specificWorkKJkg: totalShaft / Math.max(1e-6, ltRes.massFlowKgS),
      specificCoolingKJkg: ltRes.specificCoolingKJkg,
        cascadeSummary: {
        ltRefrigerantId: spec.id,
        htRefrigerantId: htSpec.id,
        ltTCondC,
        htTEvapC,
        ltMassFlowKgS: ltRes.massFlowKgS,
        htMassFlowKgS: htRes.massFlowKgS,
        ltShaftPowerKW: ltRes.compressorShaftPowerKW,
        htShaftPowerKW: htRes.compressorShaftPowerKW,
        ltCop: ltRes.copCooling,
        htCop: htRes.copCooling,
        cascadeHeatKW: ltRes.condenserHeatKW,
        htDischargeTempC: htRes.dischargeTempC,
        htPoints: htRes.points,
        htDiagramPath: htRes.diagramPath,
      },
      engineUsed: ltRes.engineUsed,
      engineLabel:
        ltRes.engineUsed === htRes.engineUsed
          ? ltRes.engineLabel
          : `${ltRes.engineLabel} + ${htRes.engineLabel}`,
      isApproximate: ltRes.isApproximate || htRes.isApproximate,
      glideInfo: ltRes.glideInfo,
    };
  }

  const isTranscritical =
    input.architecture === 'transcritical' || input.tCondC >= tCritC - 1.5;

  const satEvapRef = getSaturationAtTemp(spec.id, input.tEvapC);
  const pEvap = satEvapRef.P_bar;
  const satCondRef = !isTranscritical
    ? getSaturationAtTemp(spec.id, Math.min(input.tCondC, tCritC - 1.5))
    : null;
  const pHigh = isTranscritical
    ? Math.max(spec.Pc * 1.04, input.pGasCoolerBar)
    : satCondRef!.P_bar;

  const suctionDrop = Math.max(0, Math.min(pEvap * 0.45, input.suctionDropBar ?? 0));
  const condenserDrop = Math.max(0, Math.min(5, input.condenserDropBar ?? 0));
  const fQ = Math.max(0, Math.min(0.35, input.compressorHeatLossFrac ?? 0));
  const pSuc = Math.max(0.15, pEvap - suctionDrop);
  const pDisch = pHigh + condenserDrop;

  const compat = getFluidCompatibility(spec.id);
  const evapVle = getBubbleDewAtPressure(spec.id, pEvap);
  const condVle = !isTranscritical ? getBubbleDewAtPressure(spec.id, pHigh) : null;

  const glideInfo =
    compat.isZeotropic || evapVle.glideK >= 0.2 || spec.glideK >= 0.2
      ? {
          glideK: evapVle.glideK,
          condGlideK: condVle ? condVle.glideK : 0,
          evapBubbleC: evapVle.bubbleC,
          evapDewC: evapVle.dewC,
          condBubbleC: condVle ? condVle.bubbleC : input.tCondC,
          condDewC: condVle ? condVle.dewC : input.tCondC,
          compositionSummary: evapVle.compositionSummary,
          evapLiquidMoleFractions: evapVle.liquidMoleFractions,
          evapVaporMoleFractions: evapVle.vaporMoleFractions,
          condLiquidMoleFractions: condVle ? condVle.liquidMoleFractions : null,
          condVaporMoleFractions: condVle ? condVle.vaporMoleFractions : null,
          isApproximate: evapVle.isApproximate || (condVle?.isApproximate ?? false),
        }
      : null;

  if (glideInfo && glideInfo.isApproximate) {
    warnings.push(
      `Mistura zeotrópica ${spec.id}: equilíbrio líquido-vapor aproximado (motor alternativo ativo).`
    );
  }

  if (input.tEvapC >= input.tCondC && !isTranscritical) {
    warnings.push('A temperatura de evaporação deve ser inferior à de condensação.');
  }
  if (isTranscritical && spec.id !== 'R744') {
    warnings.push(`Operação acima do ponto crítico (${tCritC.toFixed(1)} °C) para ${spec.id}.`);
  }

  // 2) Two-Stage (Flash Tank or Closed Subcooler/Economizer)
  if ((input.architecture === 'two_stage' || input.architecture === 'two_stage_subcooler') && !isTranscritical) {
    const pInter = Math.sqrt(pSuc * pDisch);
    const satEvap = satEvapRef;
    const satInterFull = getSaturationAtPressure(spec.id, pInter);
    const satCond = satCondRef!;
    const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
    const tInterBubC = satInterFull.T_bubble_C ?? satInterFull.T_C;
    const tInterDewC = satInterFull.T_dew_C ?? satInterFull.T_C;
    const tCondBubC = satCond.T_bubble_C ?? satCond.T_C;

    const t1 = tEvapDewC + Math.max(0.05, input.superheatK) + input.suctionLineSuperheatK;
    const st1 = getStateFromPT(spec.id, pSuc, t1);

    const st2s = getStateFromPs(spec.id, pInter, st1.s);
    const wLowAd = (st2s.h - st1.h) / etaIs;
    const h2 = st1.h + wLowAd * (1 - fQ);
    const st2 = getStateFromPh(spec.id, pInter, h2);

    const t5 = Math.max(spec.minTempC, tCondBubC - Math.max(0.05, input.subcoolK));
    const st5 = getStateFromPT(spec.id, pHigh, t5);

    if (input.architecture === 'two_stage_subcooler') {
      // Closed subcooler/economizer: main liquid stays at P_high, cooled toward T_inter_bub + approach
      const approachK = Math.max(2, Math.round((1 - Math.min(0.85, input.ihxEffectiveness)) * 10));
      const t7 = Math.min(st5.T_C - 1, Math.max(tInterBubC + approachK, tEvapDewC + 2));
      const st7 = getStateFromPT(spec.id, pHigh, t7); // Subcooled main liquid at P_high
      const st8 = getStateFromPh(spec.id, pEvap, st7.h); // Main expansion to P_evap
      const st6 = getStateFromPh(spec.id, pInter, st5.h); // Economizer bleed expansion to P_inter
      const st6v = getStateFromPT(spec.id, pInter, tInterDewC + 4); // Bleed vapor out of subcooler

      const t1Useful = tEvapDewC + Math.max(0.05, input.superheatK);
      const st1Useful = getStateFromPT(spec.id, pEvap, t1Useful);
      const q0Spec = Math.max(10, st1Useful.h - st8.h);
      const mLow = input.coolingCapacityKW / q0Spec;

      // Energy balance on closed subcooler: m_bleed * (h6v - h6) = m_low * (h5 - h7)
      const mBleed = (mLow * Math.max(0, st5.h - st7.h)) / Math.max(5, st6v.h - st6.h);
      const mHigh = mLow + mBleed;
      const h3 = (mLow * st2.h + mBleed * st6v.h) / mHigh;
      const st3 = getStateFromPh(spec.id, pInter, h3);

      const st4s = getStateFromPs(spec.id, pDisch, st3.s);
      const wHighAd = (st4s.h - st3.h) / etaIs;
      const h4 = st3.h + wHighAd * (1 - fQ);
      const st4 = getStateFromPh(spec.id, pDisch, h4);

      const wLow = mLow * wLowAd;
      const wHigh = mHigh * wHighAd;
      const wTotal = wLow + wHigh;
      const wElec = wTotal / etaME;
      const qCond = mHigh * (st4.h - st5.h);
      const copCool = input.coolingCapacityKW / Math.max(1e-6, wTotal);
      const copHeat = qCond / Math.max(1e-6, wTotal);
      const carnotCop = (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);
      const volFlowM3H = mLow * st1.v * 3600;

      const points: CycleStatePoint[] = [
        { id: '1', label: '1 · Sucção BP', description: 'Entrada compressor baixa pressão', state: st1 },
        { id: '2', label: '2 · Descarga BP', description: 'Saída compressor baixa pressão', state: st2 },
        { id: '3', label: '3 · Sucção AP', description: 'Mistura economizer + descarga BP', state: st3 },
        { id: '4', label: '4 · Descarga AP', description: 'Saída compressor alta pressão', state: st4 },
        { id: '5', label: '5 · Saída Cond.', description: 'Líquido condensador (P_{alta})', state: st5 },
        { id: '6', label: '6 · Bleed Econ.', description: 'Expansão fração economizer', state: st6 },
        { id: '7', label: '7 · Líq. Subresf.', description: 'Líquido principal subresfriado (P_{alta})', state: st7 },
        { id: '8', label: '8 · Entrada Evap.', description: 'Saída válvula expansão principal', state: st8 },
      ];

      const diagramPath = [st1, st2, st3, st4, st5, st7, st8, st1].map((s) => ({
        h: s.h,
        P_bar: s.P_bar,
        T_C: s.T_C,
        s: s.s,
      }));

      return {
        valid: warnings.length === 0,
        warnings,
        isTranscritical: false,
        points,
        diagramPath,
        pEvapBar: pEvap,
        pCondBar: pHigh,
        pInterBar: pInter,
        pressureRatio: pHigh / pEvap,
        massFlowKgS: mLow,
        massFlowHighKgS: mHigh,
        volumetricFlowM3H: volFlowM3H,
        sweptVolumeM3H: volFlowM3H / etaVol,
        coolingCapacityKW: input.coolingCapacityKW,
        compressorShaftPowerKW: wTotal,
        compressorElecPowerKW: wElec,
        pumpPowerKW: 0,
        condenserHeatKW: qCond,
        copCooling: copCool,
        copHeating: copHeat,
        carnotCopCooling: carnotCop,
        carnotEfficiencyPct: (copCool / carnotCop) * 100,
        dischargeTempC: st4.T_C,
        evapInletQuality: st8.x ?? 0,
        volumetricCapacityKJm3: q0Spec / st1.v,
        specificWorkKJkg: wTotal / mLow,
        specificCoolingKJkg: q0Spec,
        cascadeSummary: null,
        engineUsed: st1.engineUsed,
        engineLabel: st1.engineLabel,
        isApproximate: st1.isApproximate || st4.isApproximate,
        glideInfo,
      };
    }

    // Open Flash Tank Economizer
    const st6 = getStateFromPh(spec.id, pInter, st5.h);
    const st7 = getStateFromPT(spec.id, pInter, tInterBubC - 0.1);
    const st3g = getStateFromPT(spec.id, pInter, tInterDewC + 0.1);
    const st8 = getStateFromPh(spec.id, pEvap, st7.h);

    const denom = Math.max(5, st3g.h - st6.h);
    const ratioHighLow = Math.max(1.02, (st2.h - st7.h) / denom);

    const t1Useful = tEvapDewC + Math.max(0.05, input.superheatK);
    const st1Useful = getStateFromPT(spec.id, pEvap, t1Useful);
    const q0Spec = Math.max(10, st1Useful.h - st8.h);
    const mLow = input.coolingCapacityKW / q0Spec;
    const mHigh = mLow * ratioHighLow;

    const st3 = st3g;
    const st4s = getStateFromPs(spec.id, pDisch, st3.s);
    const wHighAd = (st4s.h - st3.h) / etaIs;
    const h4 = st3.h + wHighAd * (1 - fQ);
    const st4 = getStateFromPh(spec.id, pDisch, h4);

    const wLow = mLow * wLowAd;
    const wHigh = mHigh * wHighAd;
    const wTotal = wLow + wHigh;
    const wElec = wTotal / etaME;
    const qCond = mHigh * (st4.h - st5.h);
    const copCool = input.coolingCapacityKW / Math.max(1e-6, wTotal);
    const copHeat = qCond / Math.max(1e-6, wTotal);

    const tEvapK = input.tEvapC + 273.15;
    const tCondK = input.tCondC + 273.15;
    const carnotCop = tEvapK / Math.max(1, tCondK - tEvapK);

    const volFlowM3H = mLow * st1.v * 3600;
    const sweptM3H = volFlowM3H / etaVol;

    const points: CycleStatePoint[] = [
      { id: '1', label: '1 · Sucção BP', description: 'Entrada compressor baixa pressão', state: st1 },
      { id: '2', label: '2 · Descarga BP', description: 'Saída compressor baixa pressão', state: st2 },
      { id: '3', label: '3 · Sucção AP', description: 'Vapor saturado topo do flash tank', state: st3 },
      { id: '4', label: '4 · Descarga AP', description: 'Saída compressor alta pressão', state: st4 },
      { id: '5', label: '5 · Saída Cond.', description: 'Líquido subresfriado condensador', state: st5 },
      { id: '6', label: '6 · Flash Tank', description: 'Expansão estágio intermediário', state: st6 },
      { id: '7', label: '7 · Líq. Interm.', description: 'Líquido saturado do flash tank', state: st7 },
      { id: '8', label: '8 · Entrada Evap.', description: 'Saída válvula expansão BP', state: st8 },
    ];

    const diagramPath = [st1, st2, st3, st4, st5, st6, st7, st8, st1].map((s) => ({
      h: s.h,
      P_bar: s.P_bar,
      T_C: s.T_C,
      s: s.s,
    }));

    return {
      valid: warnings.length === 0,
      warnings,
      isTranscritical: false,
      points,
      diagramPath,
      pEvapBar: pEvap,
      pCondBar: pHigh,
      pInterBar: pInter,
      pressureRatio: pHigh / pEvap,
      massFlowKgS: mLow,
      massFlowHighKgS: mHigh,
      volumetricFlowM3H: volFlowM3H,
      sweptVolumeM3H: sweptM3H,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: wTotal,
      compressorElecPowerKW: wElec,
      pumpPowerKW: 0,
      condenserHeatKW: qCond,
      copCooling: copCool,
      copHeating: copHeat,
      carnotCopCooling: carnotCop,
      carnotEfficiencyPct: (copCool / carnotCop) * 100,
      dischargeTempC: st4.T_C,
      evapInletQuality: st8.x ?? 0,
      volumetricCapacityKJm3: q0Spec / st1.v,
      specificWorkKJkg: wTotal / mLow,
      specificCoolingKJkg: q0Spec,
      cascadeSummary: null,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      isApproximate: st1.isApproximate || st4.isApproximate,
      glideInfo,
    };
  }

  // 3) Flooded Evaporator / Liquid Overfeed Pump Circulation
  if (input.architecture === 'flooded' && !isTranscritical) {
    const nRatio = Math.max(1.2, Math.min(8, input.recirculationRatio ?? 3.0));
    const pumpDPBar = Math.max(0.2, Math.min(5, input.pumpDeltaPBar ?? 1.2));
    const pumpEta = Math.max(0.3, Math.min(0.85, input.pumpEfficiency ?? 0.55));

    const satEvap = satEvapRef;
    const satCond = satCondRef!;
    const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
    const tEvapBubC = satEvap.T_bubble_C ?? satEvap.T_C;
    const tCondBubC = satCond.T_bubble_C ?? satCond.T_C;
    // Dry saturated vapor leaves separator to compressor (+ suction line heat gain)
    const st1Sep = getStateFromPT(spec.id, pEvap, tEvapDewC + 0.2);
    const st1 = getStateFromPT(spec.id, pSuc, tEvapDewC + 0.2 + input.suctionLineSuperheatK);

    const st2s = getStateFromPs(spec.id, pDisch, st1.s);
    const wShaftAd = (st2s.h - st1.h) / etaIs;
    const h2 = st1.h + wShaftAd * (1 - fQ);
    const st2 = getStateFromPh(spec.id, pDisch, h2);

    const t3 = Math.max(spec.minTempC, tCondBubC - Math.max(0.05, input.subcoolK));
    const st3 = getStateFromPT(spec.id, pHigh, t3);
    const st4 = getStateFromPh(spec.id, pEvap, st3.h); // High-pressure valve into separator

    // Separator liquid pumped to evaporator
    const st5SepLiq = getStateFromPT(spec.id, pEvap, tEvapBubC - 0.1);
    const st6PumpOut = getStateFromPT(spec.id, pEvap + pumpDPBar, tEvapBubC + 0.05);

    const q0Spec = Math.max(5, st1Sep.h - st4.h);
    const mComp = input.coolingCapacityKW / q0Spec;
    const mCirc = mComp * nRatio;

    // Pump hydraulic + shaft power [kW]: m_circ * v_f * dP_kPa / eta_pump
    const pumpPowerKW = (mCirc * satEvap.vf * (pumpDPBar * 100)) / pumpEta;
    // Wet return from evaporator with exit quality x = 1 / n
    const hEvapRet = satEvap.hf + (1 / nRatio) * satEvap.hfg;
    const st7Ret = getStateFromPh(spec.id, pEvap, hEvapRet);

    const wShaft = mComp * wShaftAd;
    const wTotalShaft = wShaft + pumpPowerKW;
    const wElec = wShaft / etaME + pumpPowerKW;
    const qCond = mComp * (st2.h - st3.h);
    const copCool = input.coolingCapacityKW / Math.max(1e-6, wTotalShaft);
    const copHeat = qCond / Math.max(1e-6, wTotalShaft);
    const carnotCop = (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);
    const volFlowM3H = mComp * st1.v * 3600;

    const points: CycleStatePoint[] = [
      { id: '1', label: '1 · Sucção Comp.', description: 'Vapor saturado seco do separador', state: st1 },
      { id: '2', label: '2 · Descarga', description: 'Saída compressor', state: st2 },
      { id: '3', label: '3 · Saída Cond.', description: 'Líquido subresfriado', state: st3 },
      { id: '4', label: '4 · Entrada Sep.', description: 'Expansão para o separador de líquido', state: st4 },
      { id: '5', label: '5 · Líq. Separador', description: 'Fundo do vaso separador', state: st5SepLiq },
      { id: '6', label: '6 · Saída Bomba', description: `Recirculação n=${nRatio.toFixed(1)}× para evaporador`, state: st6PumpOut },
      { id: '7', label: '7 · Retorno Úmido', description: `Retorno bifásico x=${(100 / nRatio).toFixed(0)}%`, state: st7Ret },
    ];

    const diagramPath = [st1, st2, st3, st4, st5SepLiq, st6PumpOut, st7Ret, st1].map((s) => ({
      h: s.h,
      P_bar: s.P_bar,
      T_C: s.T_C,
      s: s.s,
    }));

    return {
      valid: warnings.length === 0,
      warnings,
      isTranscritical: false,
      points,
      diagramPath,
      pEvapBar: pEvap,
      pCondBar: pHigh,
      pInterBar: null,
      pressureRatio: pHigh / pEvap,
      massFlowKgS: mComp,
      massFlowHighKgS: mCirc,
      volumetricFlowM3H: volFlowM3H,
      sweptVolumeM3H: volFlowM3H / etaVol,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: wShaft,
      compressorElecPowerKW: wElec,
      pumpPowerKW,
      condenserHeatKW: qCond,
      copCooling: copCool,
      copHeating: copHeat,
      carnotCopCooling: carnotCop,
      carnotEfficiencyPct: (copCool / carnotCop) * 100,
      dischargeTempC: st2.T_C,
      evapInletQuality: st4.x ?? 0,
      volumetricCapacityKJm3: q0Spec / st1.v,
      specificWorkKJkg: wTotalShaft / mComp,
      specificCoolingKJkg: q0Spec,
      cascadeSummary: null,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      isApproximate: st1.isApproximate || st2.isApproximate,
      glideInfo,
    };
  }

  // 4) Single-stage, IHX, or Transcritical CO2 cycle
  const satEvap = satEvapRef;
  const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
  const t1Useful = tEvapDewC + Math.max(0.05, input.superheatK);
  const st1Useful = getStateFromPT(spec.id, pEvap, t1Useful);

  const tCondSatOrGC = isTranscritical
    ? input.tCondC
    : Math.max(
        spec.minTempC,
        (satCondRef!.T_bubble_C ?? satCondRef!.T_C) - Math.max(0.05, input.subcoolK)
      );
  const st3 = getStateFromPT(spec.id, pHigh, tCondSatOrGC);

  let st1 = getStateFromPT(spec.id, pSuc, t1Useful + input.suctionLineSuperheatK);
  let st3Prime = st3;

  const points: CycleStatePoint[] = [];

  if (input.architecture === 'ihx') {
    const eps = Math.max(0, Math.min(0.85, input.ihxEffectiveness));
    const maxWarmState = getStateFromPT(spec.id, pSuc, st3.T_C);
    const dhMax = Math.max(0, maxWarmState.h - st1.h);
    const dhIhx = eps * dhMax;
    st1 = getStateFromPh(spec.id, pSuc, st1.h + dhIhx);
    st3Prime = getStateFromPh(spec.id, pHigh, st3.h - dhIhx);
  }

  const st2s = getStateFromPs(spec.id, pDisch, st1.s);
  const wSpec = Math.max(1, (st2s.h - st1.h) / etaIs);
  const h2 = st1.h + wSpec * (1 - fQ);
  const st2 = getStateFromPh(spec.id, pDisch, h2);
  const st4 = getStateFromPh(spec.id, pEvap, st3Prime.h);

  const q0Spec = Math.max(5, st1Useful.h - st4.h);
  const qCondSpec = Math.max(5, st2.h - st3.h);

  const massFlow = input.coolingCapacityKW / q0Spec;
  const wShaft = massFlow * wSpec;
  const wElec = wShaft / etaME;
  const qCond = massFlow * qCondSpec;
  const copCool = input.coolingCapacityKW / wShaft;
  const copHeat = qCond / wShaft;

  const tEvapK = input.tEvapC + 273.15;
  const tCondK = input.tCondC + 273.15;
  const carnotCop = tEvapK / Math.max(1, tCondK - tEvapK);

  const volFlowM3H = massFlow * st1.v * 3600;
  const sweptM3H = volFlowM3H / etaVol;

  if (st2.T_C > 135) {
    warnings.push(
      `Temperatura de descarga elevada (${st2.T_C.toFixed(1)} °C). Considere 2 estágios, cascata ou menor superaquecimento.`
    );
  }

  if (input.architecture === 'ihx') {
    points.push(
      { id: '1a', label: '1a · Saída Evap.', description: 'Vapor superaquecido na saída do evaporador', state: st1Useful },
      { id: '1', label: '1 · Sucção Comp.', description: 'Após trocador de calor interno (IHX)', state: st1 },
      { id: '2', label: '2 · Descarga', description: 'Descarga real do compressor', state: st2 },
      { id: '3', label: '3 · Saída Cond.', description: 'Líquido após condensador', state: st3 },
      { id: '3b', label: '3b · Saída IHX', description: 'Líquido subresfriado no IHX', state: st3Prime },
      { id: '4', label: '4 · Entrada Evap.', description: 'Saída da válvula de expansão', state: st4 }
    );
  } else {
    points.push(
      { id: '1', label: '1 · Sucção', description: 'Entrada do compressor', state: st1 },
      { id: '2s', label: '2s · Isentrópica', description: 'Descarga teórica ideal (s = cte)', state: st2s },
      { id: '2', label: '2 · Descarga', description: 'Descarga real do compressor', state: st2 },
      {
        id: '3',
        label: isTranscritical ? '3 · Saída Gas Cooler' : '3 · Saída Cond.',
        description: isTranscritical ? 'Fluido supercrítico na saída do resfriador' : 'Líquido subresfriado na saída do condensador',
        state: st3,
      },
      { id: '4', label: '4 · Entrada Evap.', description: 'Saída da válvula de expansão (isoentálpica)', state: st4 }
    );
  }

  const diagramPath: Array<{ h: number; P_bar: number; T_C: number; s: number }> = [];
  if (input.includeDiagramPath !== false) {
    const compressionSteps = 6;
    for (let i = 0; i <= compressionSteps; i++) {
      const f = i / compressionSteps;
      const p = pSuc * Math.pow(pDisch / pSuc, f);
      const s = st1.s + f * (st2.s - st1.s);
      const h = st1.h + f * (st2.h - st1.h);
      const t = st1.T_C + f * (st2.T_C - st1.T_C);
      diagramPath.push({ h, P_bar: p, T_C: t, s });
    }
    if (input.architecture === 'ihx') {
      diagramPath.push({ h: st3.h, P_bar: st3.P_bar, T_C: st3.T_C, s: st3.s });
      diagramPath.push({ h: st3Prime.h, P_bar: st3Prime.P_bar, T_C: st3Prime.T_C, s: st3Prime.s });
    } else if (!isTranscritical && satCondRef) {
      if (st2.h > satCondRef.hg + 5) {
        const midSup = getStateFromPh(spec.id, pHigh, 0.5 * (st2.h + satCondRef.hg));
        diagramPath.push({ h: midSup.h, P_bar: pHigh, T_C: midSup.T_C, s: midSup.s });
      }
      diagramPath.push({
        h: satCondRef.hg,
        P_bar: pHigh,
        T_C: satCondRef.T_dew_C ?? satCondRef.T_C,
        s: satCondRef.sg,
      });
      diagramPath.push({
        h: satCondRef.hf,
        P_bar: pHigh,
        T_C: satCondRef.T_bubble_C ?? satCondRef.T_C,
        s: satCondRef.sf,
      });
      diagramPath.push({ h: st3.h, P_bar: st3.P_bar, T_C: st3.T_C, s: st3.s });
    } else {
      const rejSteps = 5;
      for (let i = 1; i <= rejSteps; i++) {
        const f = i / rejSteps;
        const h = st2.h + f * (st3.h - st2.h);
        const st = getStateFromPh(spec.id, pHigh, h);
        diagramPath.push({ h: st.h, P_bar: pHigh, T_C: st.T_C, s: st.s });
      }
    }
    diagramPath.push({ h: st4.h, P_bar: st4.P_bar, T_C: st4.T_C, s: st4.s });
    if (input.architecture === 'ihx') {
      diagramPath.push({ h: st1Useful.h, P_bar: st1Useful.P_bar, T_C: st1Useful.T_C, s: st1Useful.s });
    }
    diagramPath.push({ h: st1.h, P_bar: st1.P_bar, T_C: st1.T_C, s: st1.s });
  }

  return {
    valid: isTranscritical || input.tEvapC < input.tCondC,
    warnings,
    isTranscritical,
    points,
    diagramPath,
    pEvapBar: pEvap,
    pCondBar: pHigh,
    pInterBar: null,
    pressureRatio: pDisch / pSuc,
    massFlowKgS: massFlow,
    massFlowHighKgS: null,
    volumetricFlowM3H: volFlowM3H,
    sweptVolumeM3H: sweptM3H,
    coolingCapacityKW: input.coolingCapacityKW,
    compressorShaftPowerKW: wShaft,
    compressorElecPowerKW: wElec,
    pumpPowerKW: 0,
    condenserHeatKW: qCond,
    copCooling: copCool,
    copHeating: copHeat,
    carnotCopCooling: carnotCop,
    carnotEfficiencyPct: (copCool / carnotCop) * 100,
    dischargeTempC: st2.T_C,
    evapInletQuality: st4.x ?? 0,
    volumetricCapacityKJm3: q0Spec / st1.v,
    specificWorkKJkg: wSpec,
    specificCoolingKJkg: q0Spec,
    cascadeSummary: null,
    engineUsed: st1.engineUsed,
    engineLabel: st1.engineLabel,
    isApproximate: st1.isApproximate || st2.isApproximate || st3.isApproximate,
    glideInfo,
  };
}

export interface FluidScreeningRow {
  refrigerantId: string;
  safetyClass: string;
  gwp: number;
  pEvapBar: number;
  pCondBar: number;
  pressureRatio: number;
  copCooling: number;
  volumetricCapacityKJm3: number;
  sweptVolumeM3H: number;
  dischargeTempC: number;
  relativeCapacityPct: number;
  relativeCopPct: number;
}

export function screenRefrigerantsCycle(
  baseInput: CycleInput,
  candidateIds: string[]
): FluidScreeningRow[] {
  const baseArch: CycleArchitecture =
    baseInput.architecture === 'cascade' ? 'single' : baseInput.architecture;
  const baseline = solveCycle({
    ...baseInput,
    architecture:
      baseInput.refrigerantId === 'R744' && baseInput.tCondC >= 29 ? 'transcritical' : baseArch,
    includeDiagramPath: false,
  });

  return candidateIds
    .filter((id) => Boolean(REFRIGERANTS[id]))
    .map((id) => {
      const spec = REFRIGERANTS[id];
      const tCritC = spec.Tc - 273.15;
      const arch: CycleArchitecture =
        id === 'R744' && baseInput.tCondC >= tCritC - 1.5 ? 'transcritical' : baseArch;
      const res = solveCycle({
        ...baseInput,
        refrigerantId: id,
        architecture: arch,
        includeDiagramPath: false,
      });
      return {
        refrigerantId: id,
        safetyClass: spec.safetyClass,
        gwp: spec.gwp,
        pEvapBar: res.pEvapBar,
        pCondBar: res.pCondBar,
        pressureRatio: res.pressureRatio,
        copCooling: res.copCooling,
        volumetricCapacityKJm3: res.volumetricCapacityKJm3,
        sweptVolumeM3H: res.sweptVolumeM3H,
        dischargeTempC: res.dischargeTempC,
        relativeCapacityPct:
          (res.volumetricCapacityKJm3 / Math.max(1, baseline.volumetricCapacityKJm3)) * 100,
        relativeCopPct: (res.copCooling / Math.max(0.1, baseline.copCooling)) * 100,
      };
    });
}
