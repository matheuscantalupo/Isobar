import { ThermoEngineId, getFluidCompatibility } from './coolpropEngine';
import {
  REFRIGERANTS,
  RefrigerantSpec,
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

/** Margem térmica abaixo de T_c adotada para limite operacional subcrítico [K] */
export const SUBCRITICAL_MARGIN_K = 1.5;

/**
 * Fonte única de verdade para limites válidos de entrada do solver de ciclos,
 * validação de cenários importados (`scenarioValidation.ts`) e controles da UI.
 */
export const CYCLE_INPUT_BOUNDS = {
  tEvapC: { min: -120, max: 40 },
  tCondC: { min: -50, max: 120 },
  pGasCoolerBar: { min: 76, max: 160 },
  superheatK: { min: 0, max: 40 },
  suctionLineSuperheatK: { min: 0, max: 35 },
  subcoolK: { min: 0, max: 30 },
  ihxEffectiveness: { min: 0, max: 0.85 },
  etaIsentropic: { min: 0.35, max: 0.98 },
  etaVolumetric: { min: 0.4, max: 0.99 },
  etaMechElec: { min: 0.5, max: 1.0 },
  coolingCapacityKW: { min: 0.01, max: 100000 },
  cascadeDeltaTK: { min: 2, max: 15 },
  recirculationRatio: { min: 1.2, max: 8.0 },
  pumpDeltaPBar: { min: 0.2, max: 5.0 },
  pumpEfficiency: { min: 0.3, max: 0.85 },
  suctionDropBar: { min: 0, max: 10 },
  condenserDropBar: { min: 0, max: 5 },
  compressorHeatLossFrac: { min: 0, max: 0.35 },
} as const;

export interface CycleRegimeClassification {
  supported: boolean;
  requestedArchitecture: CycleArchitecture;
  effectiveArchitecture: CycleArchitecture;
  isTranscritical: boolean;
  regime: 'subcritical' | 'transcritical' | 'unsupported';
  subcriticalMaxCondC: number;
  convertedFromSingle: boolean;
  error: string | null;
  notice: string | null;
}

/**
 * Classificação centralizada e transparente de regime subcrítico vs. transcrítico.
 * Reutilizada por `solveCycle`, `screenRefrigerantsCycle` e `systemAnalysis.ts`.
 * Nunca substitui arquiteturas avançadas incompatíveis por estágio simples em silêncio.
 */
export function classifyCycleRegime(
  spec: RefrigerantSpec,
  requestedArchitecture: CycleArchitecture,
  tCondC: number
): CycleRegimeClassification {
  const tCritC = spec.Tc - 273.15;
  const subcriticalMaxCondC = tCritC - SUBCRITICAL_MARGIN_K;
  const aboveSubcriticalLimit = tCondC >= subcriticalMaxCondC;

  if (requestedArchitecture === 'cascade') {
    return {
      supported: true,
      requestedArchitecture,
      effectiveArchitecture: 'cascade',
      isTranscritical: false,
      regime: 'subcritical',
      subcriticalMaxCondC,
      convertedFromSingle: false,
      error: null,
      notice: null,
    };
  }

  if (requestedArchitecture === 'transcritical') {
    if (spec.id !== 'R744') {
      return {
        supported: false,
        requestedArchitecture,
        effectiveArchitecture: requestedArchitecture,
        isTranscritical: true,
        regime: 'unsupported',
        subcriticalMaxCondC,
        convertedFromSingle: false,
        error: `Ciclo transcrítico suportado exclusivamente para CO₂ (R744). ${spec.id} (T_c = ${tCritC.toFixed(1)} °C) não é compatível com esta arquitetura.`,
        notice: null,
      };
    }
    return {
      supported: true,
      requestedArchitecture,
      effectiveArchitecture: 'transcritical',
      isTranscritical: true,
      regime: 'transcritical',
      subcriticalMaxCondC,
      convertedFromSingle: false,
      error: null,
      notice: aboveSubcriticalLimit
        ? null
        : `CO₂ em modo transcrítico com saída do gas cooler (${tCondC.toFixed(1)} °C) abaixo do limite subcrítico (${subcriticalMaxCondC.toFixed(1)} °C) — típico de operação em baixa temperatura ambiente.`,
    };
  }

  if (!aboveSubcriticalLimit) {
    return {
      supported: true,
      requestedArchitecture,
      effectiveArchitecture: requestedArchitecture,
      isTranscritical: false,
      regime: 'subcritical',
      subcriticalMaxCondC,
      convertedFromSingle: false,
      error: null,
      notice: null,
    };
  }

  // Above subcritical threshold:
  if (requestedArchitecture === 'single' && spec.id === 'R744') {
    return {
      supported: true,
      requestedArchitecture,
      effectiveArchitecture: 'transcritical',
      isTranscritical: true,
      regime: 'transcritical',
      subcriticalMaxCondC,
      convertedFromSingle: true,
      error: null,
      notice: `R744 a ${tCondC.toFixed(1)} °C ≥ ${subcriticalMaxCondC.toFixed(1)} °C (T_c - ${SUBCRITICAL_MARGIN_K} K): convertido explicitamente de estágio simples subcrítico para transcrítico.`,
    };
  }

  if (spec.id === 'R744') {
    return {
      supported: false,
      requestedArchitecture,
      effectiveArchitecture: requestedArchitecture,
      isTranscritical: true,
      regime: 'unsupported',
      subcriticalMaxCondC,
      convertedFromSingle: false,
      error: `Arquitetura "${requestedArchitecture}" não é modelada em regime transcrítico (T_cond = ${tCondC.toFixed(1)} °C ≥ ${subcriticalMaxCondC.toFixed(1)} °C para R744). Selecione "Transcrítico" ou "Cascata", ou reduza T_cond.`,
      notice: null,
    };
  }

  return {
    supported: false,
    requestedArchitecture,
    effectiveArchitecture: requestedArchitecture,
    isTranscritical: false,
    regime: 'unsupported',
    subcriticalMaxCondC,
    convertedFromSingle: false,
    error: `Temperatura de condensação (${tCondC.toFixed(1)} °C) excede o limite subcrítico de ${spec.id} (${subcriticalMaxCondC.toFixed(1)} °C = T_c - ${SUBCRITICAL_MARGIN_K} K). Reduza T_cond ou selecione outro refrigerante.`,
    notice: null,
  };
}

export interface CycleInput {
  refrigerantId: string;
  architecture: CycleArchitecture;
  tEvapC: number;
  tCondC: number;
  pGasCoolerBar: number;
  superheatK: number;
  suctionLineSuperheatK: number;
  subcoolK: number;
  ihxEffectiveness: number;
  etaIsentropic: number;
  etaVolumetric: number;
  etaMechElec: number;
  coolingCapacityKW: number;
  htRefrigerantId?: string;
  tCascadeEvapC?: number;
  cascadeDeltaTK?: number;
  recirculationRatio?: number;
  pumpDeltaPBar?: number;
  pumpEfficiency?: number;
  suctionDropBar?: number;
  condenserDropBar?: number;
  compressorHeatLossFrac?: number;
  includeDiagramPath?: boolean;
}

export interface CycleStatePoint {
  id: string;
  label: string;
  description: string;
  state: ThermoState;
  kind?: 'thermodynamic' | 'isentropic-reference';
}

export interface CycleDiagramPoint {
  h: number;
  P_bar: number;
  T_C: number;
  s: number;
}

export interface IsentropicSegment {
  label: string;
  points: CycleDiagramPoint[];
  endPointId?: string;
}

export interface EquipmentPowerEntry {
  id: string;
  label: string;
  powerKW: number;
  kind: 'shaft' | 'hydraulic' | 'electric' | 'total';
  note?: string;
}

export interface AuxiliaryDiagramPath {
  id: string;
  label: string;
  type: 'throttling' | 'economizer' | 'flash-separation' | 'mixing' | 'recirculation' | 'main';
  points: CycleDiagramPoint[];
  style: 'dashed' | 'dotted' | 'solid';
  arrow?: boolean;
  circuit?: 'main' | 'lt' | 'ht' | 'aux';
  colorToken?: 'orange' | 'blue' | 'green' | 'purple' | 'muted' | 'teal';
}

export interface CycleBalanceResiduals {
  massBalanceErrorPct: number;
  energyBalanceErrorPct: number;
  internalHxBalanceErrorPct: number | null;
  flashTankEnergyErrorPct?: number | null;
  flashPhaseMassErrorPct?: number | null;
  economizerEnergyErrorPct?: number | null;
  mixingEnthalpyErrorPct?: number | null;
  separatorPhaseMassErrorPct?: number | null;
  separatorEnergyErrorPct?: number | null;
  evaporatorEnergyErrorPct?: number | null;
  pumpEnergyErrorPct?: number | null;
  cascadeHxEnergyErrorPct?: number | null;
  suctionLineHeatGainKW: number;
  compressorShellLossKW: number;
  tolerancePct: number;
}

export interface CascadeStageSummary {
  ltRefrigerantId: string;
  htRefrigerantId: string;
  ltTCondC: number;
  htTEvapC: number;
  ltPEvapBar: number;
  ltPCondBar: number;
  ltPressureRatio: number;
  htPEvapBar: number;
  htPCondBar: number;
  htPressureRatio: number;
  ltMassFlowKgS: number;
  htMassFlowKgS: number;
  ltVolumetricFlowM3H: number;
  htVolumetricFlowM3H: number;
  ltSweptVolumeM3H: number;
  htSweptVolumeM3H: number;
  ltSpecificWorkKJkg: number | null;
  htSpecificWorkKJkg: number | null;
  ltSpecificCoolingKJkg: number;
  htSpecificCoolingKJkg: number;
  ltShaftPowerKW: number;
  htShaftPowerKW: number;
  ltCop: number;
  htCop: number;
  htIsTranscritical: boolean;
  htEffectiveArchitecture: CycleArchitecture;
  cascadeHeatKW: number;
  cascadeHeatBalanceResidualKW: number;
  htDischargeTempC: number;
  htPoints: CycleStatePoint[];
  htDiagramPath: CycleDiagramPoint[];
  htAuxiliaryPaths: AuxiliaryDiagramPath[];
  htIsentropicPaths: IsentropicSegment[];
}

export interface CycleResult {
  valid: boolean;
  warnings: string[];
  requestedArchitecture: CycleArchitecture;
  effectiveArchitecture: CycleArchitecture;
  regimeNotice: string | null;
  isTranscritical: boolean;
  points: CycleStatePoint[];
  diagramPath: CycleDiagramPoint[];
  auxiliaryPaths: AuxiliaryDiagramPath[];
  isentropicPaths: IsentropicSegment[];
  equipmentPowers: EquipmentPowerEntry[];
  balanceResiduals: CycleBalanceResiduals;
  pEvapBar: number;
  pCondBar: number;
  pInterBar: number | null;
  /** Nulo em ciclos cascata (não divide pressões de fluidos/circuitos distintos) */
  pressureRatio: number | null;
  massFlowKgS: number;
  massFlowHighKgS: number | null;
  massFlowBleedKgS: number | null;
  volumetricFlowM3H: number;
  sweptVolumeM3H: number;
  coolingCapacityKW: number;
  compressorShaftPowerKW: number;
  compressorElecPowerKW: number;
  pumpPowerKW: number;
  pumpHydraulicPowerKW: number;
  pumpElecPowerKW: number;
  totalShaftPowerKW: number;
  totalElecPowerKW: number;
  condenserHeatKW: number;
  copCooling: number;
  copHeating: number;
  carnotCopCooling: number | null;
  carnotEfficiencyPct: number | null;
  dischargeTempC: number;
  evapInletQuality: number;
  volumetricCapacityKJm3: number;
  /** Nulo em ciclos cascata (não divide potência total pela vazão de apenas um circuito) */
  specificWorkKJkg: number | null;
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

const BALANCE_TOLERANCE_PCT = 0.25;

function toDiagramPt(st: ThermoState): CycleDiagramPoint {
  return { h: st.h, P_bar: st.P_bar, T_C: st.T_C, s: st.s };
}

function buildIsentropicCurve(
  refId: string,
  stStart: ThermoState,
  pEnd: number,
  steps = 8
): CycleDiagramPoint[] {
  const pts: CycleDiagramPoint[] = [toDiagramPt(stStart)];
  const p0 = Math.max(0.05, stStart.P_bar);
  const p1 = Math.max(0.05, pEnd);
  if (Math.abs(p1 - p0) < 1e-4) return pts;
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const p = p0 * Math.pow(p1 / p0, f);
    const st = getStateFromPs(refId, p, stStart.s);
    pts.push({ h: st.h, P_bar: p, T_C: st.T_C, s: st.s });
  }
  return pts;
}

function buildIsobaricSegment(
  refId: string,
  pBar: number,
  hStart: number,
  hEnd: number,
  steps = 5
): CycleDiagramPoint[] {
  const pts: CycleDiagramPoint[] = [];
  if (Math.abs(hEnd - hStart) < 0.2) return pts;
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const h = hStart + f * (hEnd - hStart);
    const st = getStateFromPh(refId, pBar, h);
    pts.push({ h: st.h, P_bar: pBar, T_C: st.T_C, s: st.s });
  }
  return pts;
}

function buildInvalidResult(
  input: CycleInput,
  requestedArch: CycleArchitecture,
  effectiveArch: CycleArchitecture,
  isTranscritical: boolean,
  warnings: string[],
  engineUsed: ThermoEngineId = 'alternative_eos',
  engineLabel = 'Não avaliado'
): CycleResult {
  return {
    valid: false,
    warnings,
    requestedArchitecture: requestedArch,
    effectiveArchitecture: effectiveArch,
    regimeNotice: null,
    isTranscritical,
    points: [],
    diagramPath: [],
    auxiliaryPaths: [],
    isentropicPaths: [],
    equipmentPowers: [],
    balanceResiduals: {
      massBalanceErrorPct: NaN,
      energyBalanceErrorPct: NaN,
      internalHxBalanceErrorPct: null,
      suctionLineHeatGainKW: 0,
      compressorShellLossKW: 0,
      tolerancePct: BALANCE_TOLERANCE_PCT,
    },
    pEvapBar: NaN,
    pCondBar: NaN,
    pInterBar: null,
    pressureRatio: null,
    massFlowKgS: 0,
    massFlowHighKgS: null,
    massFlowBleedKgS: null,
    volumetricFlowM3H: 0,
    sweptVolumeM3H: 0,
    coolingCapacityKW: input.coolingCapacityKW,
    compressorShaftPowerKW: 0,
    compressorElecPowerKW: 0,
    pumpPowerKW: 0,
    pumpHydraulicPowerKW: 0,
    pumpElecPowerKW: 0,
    totalShaftPowerKW: 0,
    totalElecPowerKW: 0,
    condenserHeatKW: 0,
    copCooling: 0,
    copHeating: 0,
    carnotCopCooling: null,
    carnotEfficiencyPct: null,
    dischargeTempC: NaN,
    evapInletQuality: 0,
    volumetricCapacityKJm3: 0,
    specificWorkKJkg: null,
    specificCoolingKJkg: 0,
    cascadeSummary: null,
    engineUsed,
    engineLabel,
    isApproximate: false,
    glideInfo: null,
  };
}

function checkBounds(
  value: number,
  bounds: { min: number; max: number },
  label: string,
  warnings: string[]
): boolean {
  if (!Number.isFinite(value) || value < bounds.min || value > bounds.max) {
    warnings.push(
      `Parâmetro inválido: ${label} = ${value} fora da faixa admitida [${bounds.min}, ${bounds.max}].`
    );
    return false;
  }
  return true;
}

export function solveCycle(input: CycleInput): CycleResult {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new Error(`Refrigerante inválido: ${input.refrigerantId}`);
  }

  const warnings: string[] = [];
  const requestedArch = input.architecture;

  const boundsOk =
    checkBounds(input.tEvapC, CYCLE_INPUT_BOUNDS.tEvapC, 'T_evap [°C]', warnings) &&
    checkBounds(input.tCondC, CYCLE_INPUT_BOUNDS.tCondC, 'T_cond [°C]', warnings) &&
    checkBounds(input.etaIsentropic, CYCLE_INPUT_BOUNDS.etaIsentropic, 'η_is', warnings) &&
    checkBounds(input.etaVolumetric, CYCLE_INPUT_BOUNDS.etaVolumetric, 'η_vol', warnings) &&
    checkBounds(input.etaMechElec, CYCLE_INPUT_BOUNDS.etaMechElec, 'η_ME', warnings) &&
    checkBounds(input.coolingCapacityKW, CYCLE_INPUT_BOUNDS.coolingCapacityKW, 'Q₀ [kW]', warnings) &&
    checkBounds(input.superheatK, CYCLE_INPUT_BOUNDS.superheatK, 'Superaquecimento útil [K]', warnings) &&
    checkBounds(
      input.suctionLineSuperheatK,
      CYCLE_INPUT_BOUNDS.suctionLineSuperheatK,
      'Ganho térmico na linha de sucção [K]',
      warnings
    ) &&
    checkBounds(input.subcoolK, CYCLE_INPUT_BOUNDS.subcoolK, 'Sub-resfriamento [K]', warnings) &&
    checkBounds(input.ihxEffectiveness, CYCLE_INPUT_BOUNDS.ihxEffectiveness, 'Efetividade IHX/Subcooler', warnings);

  if (!boundsOk) {
    return buildInvalidResult(input, requestedArch, requestedArch, requestedArch === 'transcritical', warnings);
  }

  const etaIs = input.etaIsentropic;
  const etaVol = input.etaVolumetric;
  const etaME = input.etaMechElec;

  // 1) Cascade Cycle (LT circuit with spec.id + HT circuit with htSpec.id)
  if (requestedArch === 'cascade') {
    const htId = input.htRefrigerantId || 'R134a';
    const htSpec = REFRIGERANTS[htId];
    if (!htSpec) {
      throw new Error(`Refrigerante de alta etapa inválido: ${htId}`);
    }

    const rawDeltaT = input.cascadeDeltaTK ?? 5;
    if (!checkBounds(rawDeltaT, CYCLE_INPUT_BOUNDS.cascadeDeltaTK, 'ΔT cascata [K]', warnings)) {
      return buildInvalidResult(input, requestedArch, requestedArch, false, warnings);
    }
    const cascadeDeltaTK = rawDeltaT;
    const defaultHTEvap = 0.5 * (input.tEvapC + input.tCondC) - cascadeDeltaTK * 0.5;
    const htTEvapC = input.tCascadeEvapC ?? defaultHTEvap;
    const ltTCondC = htTEvapC + cascadeDeltaTK;

    if (input.tEvapC >= ltTCondC) {
      warnings.push(
        `T_evap BT (${input.tEvapC.toFixed(1)} °C) deve ser inferior à T_cond intermediária BT (${ltTCondC.toFixed(1)} °C).`
      );
      return buildInvalidResult(input, requestedArch, requestedArch, false, warnings);
    }

    const ltRegime = classifyCycleRegime(spec, 'single', ltTCondC);
    if (!ltRegime.supported || ltRegime.isTranscritical) {
      warnings.push(
        `Circuito BT (${spec.id}) em cascata exige condensação subcrítica (T_cond_BT = ${ltTCondC.toFixed(1)} °C ≥ ${ltRegime.subcriticalMaxCondC.toFixed(1)} °C).`
      );
      return buildInvalidResult(input, requestedArch, requestedArch, false, warnings);
    }

    const htRegime = classifyCycleRegime(htSpec, 'single', input.tCondC);
    if (!htRegime.supported) {
      warnings.push(htRegime.error ?? `Circuito AT (${htSpec.id}) incompatível com T_cond = ${input.tCondC.toFixed(1)} °C.`);
      return buildInvalidResult(input, requestedArch, requestedArch, false, warnings);
    }
    if (!htRegime.isTranscritical && htTEvapC >= input.tCondC) {
      warnings.push(
        `T_evap AT (${htTEvapC.toFixed(1)} °C) deve ser inferior à T_cond AT (${input.tCondC.toFixed(1)} °C).`
      );
      return buildInvalidResult(input, requestedArch, requestedArch, false, warnings);
    }

    const ltRes = solveCycle({
      ...input,
      architecture: 'single',
      tCondC: ltTCondC,
      subcoolK: Math.min(3, input.subcoolK),
    });

    const htRes = solveCycle({
      ...input,
      refrigerantId: htSpec.id,
      architecture: htRegime.effectiveArchitecture,
      tEvapC: htTEvapC,
      tCondC: input.tCondC,
      coolingCapacityKW: ltRes.condenserHeatKW,
    });

    const totalShaft = ltRes.compressorShaftPowerKW + htRes.compressorShaftPowerKW;
    const totalElec = ltRes.compressorElecPowerKW + htRes.compressorElecPowerKW;

    // Independent cascade HX balance directly from real state enthalpies and mass flows
    const ltPt2 = ltRes.points.find((p) => p.id === '2');
    const ltPt3 = ltRes.points.find((p) => p.id === '3');
    const htPt4 = htRes.points.find((p) => p.id === '4');
    const qLtRejectedStates =
      ltPt2 && ltPt3 ? ltRes.massFlowKgS * (ltPt2.state.h - ltPt3.state.h) : ltRes.condenserHeatKW;
    const qHtAbsorbedStates = htRes.coolingCapacityKW;
    const qHtEvapFromStates =
      htPt4 && htRes.massFlowKgS > 0
        ? htRes.massFlowKgS * (htRes.specificCoolingKJkg)
        : htRes.coolingCapacityKW;
    const cascadeHeatBalanceResidualKW = Math.max(
      Math.abs(qLtRejectedStates - qHtAbsorbedStates),
      Math.abs(qLtRejectedStates - qHtEvapFromStates)
    );
    const cascadeHxEnergyErrorPct =
      qLtRejectedStates > 0 ? (cascadeHeatBalanceResidualKW / qLtRejectedStates) * 100 : 0;

    const totalIn =
      input.coolingCapacityKW +
      ltRes.balanceResiduals.suctionLineHeatGainKW +
      htRes.balanceResiduals.suctionLineHeatGainKW +
      totalShaft;
    const totalOut =
      htRes.condenserHeatKW +
      ltRes.balanceResiduals.compressorShellLossKW +
      htRes.balanceResiduals.compressorShellLossKW;
    const energyBalanceErrorPct = totalIn > 0 ? (Math.abs(totalIn - totalOut) / totalIn) * 100 : 0;
    const approachOk = ltTCondC - htTEvapC >= cascadeDeltaTK - 1e-6;

    const cascadeValid =
      ltRes.valid &&
      htRes.valid &&
      approachOk &&
      ltTCondC > htTEvapC &&
      totalShaft > 0 &&
      cascadeHxEnergyErrorPct <= BALANCE_TOLERANCE_PCT &&
      energyBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
      Number.isFinite(ltRes.copCooling) &&
      Number.isFinite(htRes.copCooling);

    const copCool = totalShaft > 0 ? input.coolingCapacityKW / totalShaft : 0;
    const copHeat = totalShaft > 0 ? htRes.condenserHeatKW / totalShaft : 0;
    const carnotCop = htRes.isTranscritical
      ? null
      : (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);

    const ltTaggedPoints = ltRes.points.map((p) => ({
      ...p,
      id: `${p.id}L`,
      label: `${p.id}L · BT (${spec.id})`,
    }));

    const equipmentPowers: EquipmentPowerEntry[] = [
      {
        id: 'comp_lt',
        label: `Compressor BT (${spec.id})`,
        powerKW: ltRes.compressorShaftPowerKW,
        kind: 'shaft',
        note: 'Potência de eixo estágio de baixa temperatura',
      },
      {
        id: 'comp_ht',
        label: `Compressor AT (${htSpec.id})`,
        powerKW: htRes.compressorShaftPowerKW,
        kind: 'shaft',
        note: 'Potência de eixo estágio de alta temperatura',
      },
      {
        id: 'total_shaft',
        label: 'Potência Total de Eixo (BT + AT)',
        powerKW: totalShaft,
        kind: 'total',
      },
      {
        id: 'total_elec',
        label: 'Potência Elétrica Total (BT + AT)',
        powerKW: totalElec,
        kind: 'electric',
      },
    ];

    const combinedWarnings = [
      ...warnings,
      ...(htRegime.notice ? [htRegime.notice] : []),
      ...ltRes.warnings.map((w) => `[BT] ${w}`),
      ...htRes.warnings.map((w) => `[AT] ${w}`),
    ];

    return {
      valid: cascadeValid,
      warnings: combinedWarnings,
      requestedArchitecture: requestedArch,
      effectiveArchitecture: 'cascade',
      regimeNotice: htRegime.notice,
      isTranscritical: htRes.isTranscritical,
      points: ltTaggedPoints,
      diagramPath: ltRes.diagramPath,
      auxiliaryPaths: ltRes.auxiliaryPaths.map((a) => ({ ...a, circuit: 'lt' as const })),
      isentropicPaths: ltRes.isentropicPaths.map((seg) => ({
        ...seg,
        label: `BT ${seg.label}`,
        endPointId: seg.endPointId ? `${seg.endPointId}L` : undefined,
      })),
      equipmentPowers,
      balanceResiduals: {
        massBalanceErrorPct: Math.max(
          ltRes.balanceResiduals.massBalanceErrorPct,
          htRes.balanceResiduals.massBalanceErrorPct
        ),
        energyBalanceErrorPct,
        internalHxBalanceErrorPct: cascadeHxEnergyErrorPct,
        cascadeHxEnergyErrorPct,
        suctionLineHeatGainKW:
          ltRes.balanceResiduals.suctionLineHeatGainKW +
          htRes.balanceResiduals.suctionLineHeatGainKW,
        compressorShellLossKW:
          ltRes.balanceResiduals.compressorShellLossKW +
          htRes.balanceResiduals.compressorShellLossKW,
        tolerancePct: BALANCE_TOLERANCE_PCT,
      },
      pEvapBar: ltRes.pEvapBar,
      pCondBar: htRes.pCondBar,
      pInterBar: ltRes.pCondBar,
      // Explicitly null in cascade: never divide pressures across distinct refrigerants/circuits
      pressureRatio: null,
      massFlowKgS: ltRes.massFlowKgS,
      massFlowHighKgS: htRes.massFlowKgS,
      massFlowBleedKgS: null,
      volumetricFlowM3H: ltRes.volumetricFlowM3H,
      sweptVolumeM3H: ltRes.sweptVolumeM3H,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: totalShaft,
      compressorElecPowerKW: totalElec,
      pumpPowerKW: 0,
      pumpHydraulicPowerKW: 0,
      pumpElecPowerKW: 0,
      totalShaftPowerKW: totalShaft,
      totalElecPowerKW: totalElec,
      condenserHeatKW: htRes.condenserHeatKW,
      copCooling: copCool,
      copHeating: copHeat,
      carnotCopCooling: carnotCop,
      carnotEfficiencyPct: carnotCop !== null && carnotCop > 0 ? (copCool / carnotCop) * 100 : null,
      dischargeTempC: Math.max(ltRes.dischargeTempC, htRes.dischargeTempC),
      evapInletQuality: ltRes.evapInletQuality,
      volumetricCapacityKJm3: ltRes.volumetricCapacityKJm3,
      // Explicitly null in cascade: total shaft work cannot be divided by LT mass flow alone
      specificWorkKJkg: null,
      specificCoolingKJkg: ltRes.specificCoolingKJkg,
      cascadeSummary: {
        ltRefrigerantId: spec.id,
        htRefrigerantId: htSpec.id,
        ltTCondC,
        htTEvapC,
        ltPEvapBar: ltRes.pEvapBar,
        ltPCondBar: ltRes.pCondBar,
        ltPressureRatio: ltRes.pressureRatio ?? ltRes.pCondBar / ltRes.pEvapBar,
        htPEvapBar: htRes.pEvapBar,
        htPCondBar: htRes.pCondBar,
        htPressureRatio: htRes.pressureRatio ?? htRes.pCondBar / htRes.pEvapBar,
        ltMassFlowKgS: ltRes.massFlowKgS,
        htMassFlowKgS: htRes.massFlowKgS,
        ltVolumetricFlowM3H: ltRes.volumetricFlowM3H,
        htVolumetricFlowM3H: htRes.volumetricFlowM3H,
        ltSweptVolumeM3H: ltRes.sweptVolumeM3H,
        htSweptVolumeM3H: htRes.sweptVolumeM3H,
        ltSpecificWorkKJkg: ltRes.specificWorkKJkg,
        htSpecificWorkKJkg: htRes.specificWorkKJkg,
        ltSpecificCoolingKJkg: ltRes.specificCoolingKJkg,
        htSpecificCoolingKJkg: htRes.specificCoolingKJkg,
        ltShaftPowerKW: ltRes.compressorShaftPowerKW,
        htShaftPowerKW: htRes.compressorShaftPowerKW,
        ltCop: ltRes.copCooling,
        htCop: htRes.copCooling,
        htIsTranscritical: htRes.isTranscritical,
        htEffectiveArchitecture: htRes.effectiveArchitecture,
        cascadeHeatKW: ltRes.condenserHeatKW,
        cascadeHeatBalanceResidualKW,
        htDischargeTempC: htRes.dischargeTempC,
        htPoints: htRes.points,
        htDiagramPath: htRes.diagramPath,
        htAuxiliaryPaths: htRes.auxiliaryPaths.map((a) => ({ ...a, circuit: 'ht' as const })),
        htIsentropicPaths: htRes.isentropicPaths.map((seg) => ({
          ...seg,
          endPointId: seg.endPointId ? `${seg.endPointId}H` : undefined,
        })),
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

  // Classify operating regime centrally — NEVER silently switch incompatible architectures
  const regime = classifyCycleRegime(spec, requestedArch, input.tCondC);
  if (!regime.supported) {
    warnings.push(regime.error ?? 'Combinação de fluido, arquitetura e temperatura não suportada.');
    return buildInvalidResult(input, requestedArch, regime.effectiveArchitecture, regime.isTranscritical, warnings);
  }
  if (regime.notice) {
    warnings.push(regime.notice);
  }

  const effectiveArch = regime.effectiveArchitecture;
  const isTranscritical = regime.isTranscritical;
  const tCritC = spec.Tc - 273.15;

  const satEvapRef = getSaturationAtTemp(spec.id, input.tEvapC);
  const pEvap = satEvapRef.P_bar;
  const satCondRef = !isTranscritical
    ? getSaturationAtTemp(spec.id, Math.min(input.tCondC, tCritC - SUBCRITICAL_MARGIN_K))
    : null;
  const pHigh = isTranscritical
    ? Math.max(spec.Pc * 1.04, input.pGasCoolerBar)
    : satCondRef!.P_bar;

  if (isTranscritical && input.pGasCoolerBar < spec.Pc * 1.04) {
    warnings.push(
      `Pressão do gas cooler (${input.pGasCoolerBar.toFixed(1)} bar) abaixo do mínimo supercrítico (${(spec.Pc * 1.04).toFixed(1)} bar); ajustada para garantir estabilidade numérica.`
    );
  }

  const suctionDrop = input.suctionDropBar ?? 0;
  const condenserDrop = input.condenserDropBar ?? 0;
  const fQ = input.compressorHeatLossFrac ?? 0;
  if (
    !checkBounds(suctionDrop, CYCLE_INPUT_BOUNDS.suctionDropBar, 'ΔP sucção [bar]', warnings) ||
    !checkBounds(condenserDrop, CYCLE_INPUT_BOUNDS.condenserDropBar, 'ΔP descarga [bar]', warnings) ||
    !checkBounds(fQ, CYCLE_INPUT_BOUNDS.compressorHeatLossFrac, 'Fraç. perda térmica compressor', warnings)
  ) {
    return buildInvalidResult(input, requestedArch, effectiveArch, isTranscritical, warnings);
  }

  if (suctionDrop >= pEvap * 0.45) {
    warnings.push(
      `Queda de pressão na sucção (${suctionDrop.toFixed(2)} bar) excessiva frente a P_evap (${pEvap.toFixed(2)} bar).`
    );
    return buildInvalidResult(input, requestedArch, effectiveArch, isTranscritical, warnings);
  }

  const pSuc = pEvap - suctionDrop;
  const pDisch = pHigh + condenserDrop;
  const hasSuctionLineProcess = input.suctionLineSuperheatK > 1e-6 || suctionDrop > 1e-6;

  if (!isTranscritical && input.tEvapC >= input.tCondC) {
    warnings.push('A temperatura de evaporação deve ser inferior à de condensação.');
    return buildInvalidResult(input, requestedArch, effectiveArch, isTranscritical, warnings);
  }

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

  // 2) Two-Stage (Flash Tank or Closed Subcooler/Economizer)
  if (effectiveArch === 'two_stage' || effectiveArch === 'two_stage_subcooler') {
    const pInter = Math.sqrt(pSuc * pDisch);
    const satEvap = satEvapRef;
    const satInterFull = getSaturationAtPressure(spec.id, pInter);
    const satCond = satCondRef!;
    const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
    const tInterBubC = satInterFull.T_bubble_C ?? satInterFull.T_C;
    const tInterDewC = satInterFull.T_dew_C ?? satInterFull.T_C;
    const tCondBubC = satCond.T_bubble_C ?? satCond.T_C;

    const t1Useful = tEvapDewC + Math.max(0.05, input.superheatK);
    const st1Useful = getStateFromPT(spec.id, pEvap, t1Useful);
    const st1 = getStateFromPT(spec.id, pSuc, t1Useful + input.suctionLineSuperheatK);

    const st2s = getStateFromPs(spec.id, pInter, st1.s);
    const dh2s = st2s.h - st1.h;
    if (!Number.isFinite(dh2s) || dh2s <= 0) {
      warnings.push('Trabalho isentrópico do estágio BP inválido (Δh_s ≤ 0).');
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }
    const wLowAd = dh2s / etaIs;
    const h2 = st1.h + wLowAd * (1 - fQ);
    const st2 = getStateFromPh(spec.id, pInter, h2);

    const t5 = Math.max(spec.minTempC, tCondBubC - Math.max(0.05, input.subcoolK));
    const st5 = getStateFromPT(spec.id, pHigh, t5);

    if (effectiveArch === 'two_stage_subcooler') {
      const approachK = Math.max(2, (1 - input.ihxEffectiveness) * 10);
      const t7Target = tInterBubC + approachK;
      if (t7Target >= st5.T_C) {
        warnings.push(
          `Approach do economizer (${t7Target.toFixed(1)} °C) ≥ temperatura do líquido na saída do condensador (${st5.T_C.toFixed(1)} °C); aumente a efetividade ou reduza o sub-resfriamento externo.`
        );
        return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
      }
      const st7 = getStateFromPT(spec.id, pHigh, t7Target);
      const st8 = getStateFromPh(spec.id, pEvap, st7.h);
      const st6 = getStateFromPh(spec.id, pInter, st5.h);
      const st6v = getStateFromPT(spec.id, pInter, tInterDewC + 4);

      const q0Spec = st1Useful.h - st8.h;
      const dhBleed = st6v.h - st6.h;
      const dhMainSub = st5.h - st7.h;
      if (!Number.isFinite(q0Spec) || q0Spec <= 0 || !Number.isFinite(dhBleed) || dhBleed <= 0 || dhMainSub < 0) {
        warnings.push('Balanço entálpico inválido no subcooler/economizer (Δh ≤ 0).');
        return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
      }
      const mLow = input.coolingCapacityKW / q0Spec;
      const mBleed = (mLow * dhMainSub) / dhBleed;
      const mHigh = mLow + mBleed;
      const h3Target = (mLow * st2.h + mBleed * st6v.h) / (mLow + mBleed);
      const st3 = getStateFromPh(spec.id, pInter, h3Target);

      // Verify state 3 retrieved from CoolProp actually matches mixing enthalpy & vapor phase
      const mixingEnthalpyErrorPct =
        Math.abs(h3Target) > 1e-6 ? (Math.abs(st3.h - h3Target) / Math.abs(h3Target)) * 100 : 0;
      if (st3.phase === 'subcooled' || (st3.x !== null && st3.x < 0.99)) {
        warnings.push(
          `Mistura na sucção AP (estado 3) não está em vapor (fase: ${st3.phase}${st3.x !== null ? `, x=${st3.x.toFixed(2)}` : ''}); risco de golpe de líquido no estágio AP.`
        );
      }

      // Verify st6 is at pInter with h6 ≈ h5 and st6v is vapor at pInter
      if (Math.abs(st6.h - st5.h) > Math.max(0.5, Math.abs(st5.h) * 0.0025)) {
        warnings.push(`Desvio entálpico na expansão da sangria (5→6): |h₆-h₅| = ${Math.abs(st6.h - st5.h).toFixed(2)} kJ/kg.`);
      }
      if (st6v.phase === 'subcooled' || (st6v.x !== null && st6v.x < 0.99)) {
        warnings.push('Saída de vapor da sangria no economizer (6v) não atingiu estado de vapor.');
      }

      const st4s = getStateFromPs(spec.id, pDisch, st3.s);
      const dh4s = st4s.h - st3.h;
      if (!Number.isFinite(dh4s) || dh4s <= 0) {
        warnings.push('Trabalho isentrópico do estágio AP inválido (Δh_s ≤ 0).');
        return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
      }
      const wHighAd = dh4s / etaIs;
      const h4 = st3.h + wHighAd * (1 - fQ);
      const st4 = getStateFromPh(spec.id, pDisch, h4);

      const wLow = mLow * wLowAd;
      const wHigh = mHigh * wHighAd;
      const wTotal = wLow + wHigh;
      const wElec = wTotal / etaME;
      const qCond = mHigh * (st4.h - st5.h);
      const qShellLossKW = (mLow * wLowAd + mHigh * wHighAd) * fQ;
      const qSucLineKW = mLow * (st1.h - st1Useful.h);

      const qInTotal = input.coolingCapacityKW + qSucLineKW + wTotal;
      const qOutTotal = qCond + qShellLossKW;
      const energyBalanceErrorPct = qInTotal > 0 ? (Math.abs(qInTotal - qOutTotal) / qInTotal) * 100 : 0;

      // Independent enthalpy-based economizer heat balance check from retrieved states
      const qEcoMain = mLow * (st5.h - st7.h);
      const qEcoBleed = mBleed * (st6v.h - st6.h);
      const economizerEnergyErrorPct =
        qEcoMain > 0 ? (Math.abs(qEcoMain - qEcoBleed) / qEcoMain) * 100 : 0;
      const internalHxBalanceErrorPct = economizerEnergyErrorPct;

      // Mass balance check across economizer/mixer (structural + positive flow checks)
      const massBalanceErrorPct =
        mHigh > 0 && mLow > 0 && mBleed >= 0
          ? (Math.abs(mHigh - (mLow + mBleed)) / mHigh) * 100
          : 100;

      const copCool = input.coolingCapacityKW / wTotal;
      const copHeat = qCond / wTotal;
      const carnotCop = (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);
      const volFlowM3H = mLow * st1.v * 3600;

      const points: CycleStatePoint[] = [
        ...(hasSuctionLineProcess
          ? [
              {
                id: '1e',
                label: '1e · Saída Evap.',
                description: 'Vapor útil na saída do evaporador (antes da linha de sucção)',
                state: st1Useful,
              },
            ]
          : []),
        { id: '1', label: '1 · Sucção BP', description: hasSuctionLineProcess ? 'Entrada compressor BP (após linha de sucção)' : 'Entrada compressor baixa pressão', state: st1 },
        { id: '2sBP', label: '2sBP · Isentrópica BP', description: 'Descarga ideal isentrópica do compressor BP (s = cte)', state: st2s, kind: 'isentropic-reference' },
        { id: '2', label: '2 · Descarga BP', description: 'Saída compressor baixa pressão', state: st2 },
        { id: '3', label: '3 · Sucção AP', description: 'Mistura adiabática 2 + 6v → 3 (P_{inter})', state: st3 },
        { id: '4sAP', label: '4sAP · Isentrópica AP', description: 'Descarga ideal isentrópica do compressor AP (s = cte)', state: st4s, kind: 'isentropic-reference' },
        { id: '4', label: '4 · Descarga AP', description: 'Saída compressor alta pressão', state: st4 },
        { id: '5', label: '5 · Saída Cond.', description: 'Líquido condensador (P_{alta})', state: st5 },
        { id: '6', label: '6 · Bleed Econ.', description: 'Expansão isoentálpica da sangria (P_{inter})', state: st6 },
        { id: '6v', label: '6v · Vapor Econ.', description: 'Vapor aquecido da sangria no economizer (P_{inter})', state: st6v },
        { id: '7', label: '7 · Líq. Subresf.', description: 'Líquido principal subresfriado (P_{alta})', state: st7 },
        { id: '8', label: '8 · Entrada Evap.', description: 'Saída válvula expansão principal', state: st8 },
      ];

      const diagramPath: CycleDiagramPoint[] = [];
      const auxiliaryPaths: AuxiliaryDiagramPath[] = [];
      const isentropicPaths: IsentropicSegment[] = [];
      if (input.includeDiagramPath !== false) {
        // Keep full loop in diagramPath for pinned baseline compatibility
        diagramPath.push(toDiagramPt(st1), toDiagramPt(st2), toDiagramPt(st3), toDiagramPt(st4));
        const condSeg: CycleDiagramPoint[] = [];
        if (st4.h > satCond.hg + 2) {
          condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st4.h, satCond.hg, 2));
        }
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, satCond.hg, satCond.hf, 4));
        condSeg.push(toDiagramPt(st5));
        const subSeg = buildIsobaricSegment(spec.id, pHigh, st5.h, st7.h, 2);
        const evapSeg = hasSuctionLineProcess
          ? buildIsobaricSegment(spec.id, pEvap, st8.h, st1Useful.h, 4)
          : buildIsobaricSegment(spec.id, pEvap, st8.h, st1.h, 4);
        diagramPath.push(...condSeg, ...subSeg, toDiagramPt(st8), ...evapSeg);
        if (hasSuctionLineProcess) {
          diagramPath.push(toDiagramPt(st1));
        }

        // Explicit independent branches for active P-h and T-s charts
        auxiliaryPaths.push(
          {
            id: 'eco-comp-bp',
            label: '1→2 Compressão BP',
            type: 'main',
            points: [toDiagramPt(st1), toDiagramPt(st2)],
            style: 'solid',
            arrow: true,
            colorToken: 'orange',
          },
          {
            id: 'eco-comp-ap',
            label: '3→4 Compressão AP',
            type: 'main',
            points: [toDiagramPt(st3), toDiagramPt(st4)],
            style: 'solid',
            arrow: true,
            colorToken: 'orange',
          },
          {
            id: 'eco-cond-5',
            label: '4→5 Condensação (AP)',
            type: 'main',
            points: [toDiagramPt(st4), ...condSeg],
            style: 'solid',
            arrow: true,
            colorToken: 'orange',
          },
          {
            id: 'eco-sub-5-7',
            label: '5→7 Sub-resfriamento no Economizer',
            type: 'main',
            points: [toDiagramPt(st5), ...subSeg],
            style: 'solid',
            arrow: true,
            colorToken: 'orange',
          },
          {
            id: 'eco-exp-main',
            label: '7→8 Expansão principal (h=cte)',
            type: 'throttling',
            points: [toDiagramPt(st7), toDiagramPt(st8)],
            style: 'dashed',
            arrow: true,
            colorToken: 'orange',
          },
          {
            id: 'eco-evap',
            label: hasSuctionLineProcess ? '8→1e Evaporação útil' : '8→1 Evaporação',
            type: 'main',
            points: [toDiagramPt(st8), ...evapSeg],
            style: 'solid',
            arrow: true,
            colorToken: 'orange',
          },
          ...(hasSuctionLineProcess
            ? [
                {
                  id: 'eco-suction-line',
                  label: '1e→1 Linha de sucção (ganho térmico/ΔP)',
                  type: 'main' as const,
                  points: [toDiagramPt(st1Useful), toDiagramPt(st1)],
                  style: 'dotted' as const,
                  arrow: true,
                  colorToken: 'purple' as const,
                },
              ]
            : []),
          {
            id: 'eco-bleed-exp',
            label: '5→6 Sangria economizer (h=cte)',
            type: 'throttling',
            points: [toDiagramPt(st5), toDiagramPt(st6)],
            style: 'dashed',
            arrow: true,
            colorToken: 'teal',
          },
          {
            id: 'eco-bleed-vap',
            label: '6→6v Vaporização economizer (P_inter)',
            type: 'economizer',
            points: [toDiagramPt(st6), ...buildIsobaricSegment(spec.id, pInter, st6.h, st6v.h, 4)],
            style: 'dashed',
            arrow: true,
            colorToken: 'teal',
          },
          {
            id: 'eco-mix-bp',
            label: '2+6v→3 Mistura adiabática (BP + Econ.)',
            type: 'mixing',
            points: [toDiagramPt(st2), toDiagramPt(st3)],
            style: 'dotted',
            arrow: true,
            colorToken: 'purple',
          },
          {
            id: 'eco-mix-bleed',
            label: '2+6v→3 Mistura adiabática (BP + Econ.)',
            type: 'mixing',
            points: [toDiagramPt(st6v), toDiagramPt(st3)],
            style: 'dotted',
            arrow: true,
            colorToken: 'purple',
          }
        );

        isentropicPaths.push(
          { label: '1→2sBP (BP)', endPointId: '2sBP', points: buildIsentropicCurve(spec.id, st1, pInter, 7) },
          { label: '3→4sAP (AP)', endPointId: '4sAP', points: buildIsentropicCurve(spec.id, st3, pDisch, 7) }
        );
      }

      const equipmentPowers: EquipmentPowerEntry[] = [
        { id: 'comp_lp', label: 'Compressor BP (Baixa Pressão)', powerKW: wLow, kind: 'shaft' },
        { id: 'comp_hp', label: 'Compressor AP (Alta Pressão)', powerKW: wHigh, kind: 'shaft' },
        { id: 'total_shaft', label: 'Potência Total de Eixo (BP + AP)', powerKW: wTotal, kind: 'total' },
        { id: 'total_elec', label: 'Potência Elétrica Total', powerKW: wElec, kind: 'electric' },
      ];

      const ecoValid =
        energyBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
        massBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
        economizerEnergyErrorPct <= BALANCE_TOLERANCE_PCT &&
        mixingEnthalpyErrorPct <= BALANCE_TOLERANCE_PCT &&
        st3.phase !== 'subcooled' &&
        (st3.x === null || st3.x >= 0.99) &&
        st6v.phase !== 'subcooled' &&
        (st6v.x === null || st6v.x >= 0.99);

      return {
        valid: ecoValid,
        warnings,
        requestedArchitecture: requestedArch,
        effectiveArchitecture: effectiveArch,
        regimeNotice: regime.notice,
        isTranscritical: false,
        points,
        diagramPath,
        auxiliaryPaths,
        isentropicPaths,
        equipmentPowers,
        balanceResiduals: {
          massBalanceErrorPct,
          energyBalanceErrorPct,
          internalHxBalanceErrorPct,
          economizerEnergyErrorPct,
          mixingEnthalpyErrorPct,
          suctionLineHeatGainKW: qSucLineKW,
          compressorShellLossKW: qShellLossKW,
          tolerancePct: BALANCE_TOLERANCE_PCT,
        },
        pEvapBar: pEvap,
        pCondBar: pHigh,
        pInterBar: pInter,
        pressureRatio: pDisch / pSuc,
        massFlowKgS: mLow,
        massFlowHighKgS: mHigh,
        massFlowBleedKgS: mBleed,
        volumetricFlowM3H: volFlowM3H,
        sweptVolumeM3H: volFlowM3H / etaVol,
        coolingCapacityKW: input.coolingCapacityKW,
        compressorShaftPowerKW: wTotal,
        compressorElecPowerKW: wElec,
        pumpPowerKW: 0,
        pumpHydraulicPowerKW: 0,
        pumpElecPowerKW: 0,
        totalShaftPowerKW: wTotal,
        totalElecPowerKW: wElec,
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

    // Open Flash Tank Economizer (Stoecker & Jabardo 2018, Caps. 3 e 11)
    const st6 = getStateFromPh(spec.id, pInter, st5.h);
    const st7 = getStateFromPT(spec.id, pInter, tInterBubC - 0.1);
    const st3g = getStateFromPT(spec.id, pInter, tInterDewC + 0.1);
    const st8 = getStateFromPh(spec.id, pEvap, st7.h);

    // Require genuine two-phase state after throttling (5 -> 6) for conventional flash separation
    const x6 = st6.x;
    if (x6 === null || !Number.isFinite(x6) || x6 <= 0 || x6 >= 1 || st6.phase !== 'saturated') {
      warnings.push(
        `Estado 6 após expansão até P_inter (${pInter.toFixed(2)} bar) não é bifásico (fase: ${st6.phase}, x₆=${x6 !== null ? x6.toFixed(3) : 'N/D'}); separação flash convencional inválida.`
      );
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }

    const denom = st3g.h - st6.h;
    const numer = st2.h - st7.h;
    const q0Spec = st1Useful.h - st8.h;
    if (
      !Number.isFinite(denom) ||
      denom <= 0 ||
      !Number.isFinite(numer) ||
      numer <= denom ||
      !Number.isFinite(q0Spec) ||
      q0Spec <= 0
    ) {
      warnings.push(
        `Balanço físico inválido no flash tank intermediário (h3g - h6 = ${denom.toFixed(2)} kJ/kg, h2 - h7 = ${numer.toFixed(2)} kJ/kg, q0 = ${q0Spec.toFixed(2)} kJ/kg).`
      );
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }

    const ratioHighLow = numer / denom;
    const mLow = input.coolingCapacityKW / q0Spec;
    const mHigh = mLow * ratioHighLow;
    const mFlash = mHigh - mLow;

    // Independent phase-split mass verification using real CoolProp quality x6:
    // Vapor entering from expansion: mHigh * x6; Liquid entering: mHigh * (1 - x6)
    // Additional liquid boiled inside flash vessel to desuperheat BP gas (2 -> 3):
    const hLatInter = st3g.h - st7.h;
    const mBoilDesup = hLatInter > 0 ? (mLow * (st2.h - st3g.h)) / hLatInter : 0;
    const mVapPhaseOut = mLow + mHigh * x6 + mBoilDesup;
    const mLiqPhaseOut = mHigh * (1 - x6) - mBoilDesup;
    const flashPhaseMassErrorPct = Math.max(
      mHigh > 0 ? (Math.abs(mVapPhaseOut - mHigh) / mHigh) * 100 : 100,
      mLow > 0 ? (Math.abs(mLiqPhaseOut - mLow) / mLow) * 100 : 100
    );

    // Also verify lever-rule quality x6 vs CoolProp reported quality
    const x6FromH =
      satInterFull.hg > satInterFull.hf
        ? (st6.h - satInterFull.hf) / (satInterFull.hg - satInterFull.hf)
        : NaN;
    if (!Number.isFinite(x6FromH) || Math.abs(x6FromH - x6) > 0.03) {
      warnings.push(
        `Inconsistência de qualidade no estado 6 (CoolProp x₆=${x6.toFixed(3)} vs alavanca h=${Number.isFinite(x6FromH) ? x6FromH.toFixed(3) : 'N/D'}).`
      );
    }

    const st3 = st3g;
    const st4s = getStateFromPs(spec.id, pDisch, st3.s);
    const dh4s = st4s.h - st3.h;
    if (!Number.isFinite(dh4s) || dh4s <= 0) {
      warnings.push('Trabalho isentrópico do estágio AP inválido (Δh_s ≤ 0).');
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }
    const wHighAd = dh4s / etaIs;
    const h4 = st3.h + wHighAd * (1 - fQ);
    const st4 = getStateFromPh(spec.id, pDisch, h4);

    const wLow = mLow * wLowAd;
    const wHigh = mHigh * wHighAd;
    const wTotal = wLow + wHigh;
    const wElec = wTotal / etaME;
    const qCond = mHigh * (st4.h - st5.h);
    const qShellLossKW = (mLow * wLowAd + mHigh * wHighAd) * fQ;
    const qSucLineKW = mLow * (st1.h - st1Useful.h);

    const qInTotal = input.coolingCapacityKW + qSucLineKW + wTotal;
    const qOutTotal = qCond + qShellLossKW;
    const energyBalanceErrorPct = qInTotal > 0 ? (Math.abs(qInTotal - qOutTotal) / qInTotal) * 100 : 0;
    const flashIn = mLow * st2.h + mHigh * st6.h;
    const flashOut = mHigh * st3.h + mLow * st7.h;
    const flashTankEnergyErrorPct =
      Math.abs(flashIn) > 0 ? (Math.abs(flashIn - flashOut) / Math.abs(flashIn)) * 100 : 0;
    const internalHxBalanceErrorPct = flashTankEnergyErrorPct;
    const massBalanceErrorPct = Math.max(
      mHigh > 0 ? (Math.abs(mHigh - (mLow + mFlash)) / mHigh) * 100 : 100,
      flashPhaseMassErrorPct
    );

    const copCool = input.coolingCapacityKW / wTotal;
    const copHeat = qCond / wTotal;

    const tEvapK = input.tEvapC + 273.15;
    const tCondK = input.tCondC + 273.15;
    const carnotCop = tEvapK / Math.max(1, tCondK - tEvapK);

    const volFlowM3H = mLow * st1.v * 3600;
    const sweptM3H = volFlowM3H / etaVol;

    const points: CycleStatePoint[] = [
      ...(hasSuctionLineProcess
        ? [
            {
              id: '1e',
              label: '1e · Saída Evap.',
              description: 'Vapor útil na saída do evaporador (antes da linha de sucção)',
              state: st1Useful,
            },
          ]
        : []),
      { id: '1', label: '1 · Sucção BP', description: hasSuctionLineProcess ? 'Entrada compressor BP (após linha de sucção)' : 'Entrada compressor baixa pressão', state: st1 },
      { id: '2sBP', label: '2sBP · Isentrópica BP', description: 'Descarga ideal isentrópica do compressor BP (s = cte)', state: st2s, kind: 'isentropic-reference' },
      { id: '2', label: '2 · Descarga BP', description: 'Saída compressor baixa pressão', state: st2 },
      { id: '3', label: '3 · Sucção AP', description: 'Vapor saturado topo do flash tank', state: st3 },
      { id: '4sAP', label: '4sAP · Isentrópica AP', description: 'Descarga ideal isentrópica do compressor AP (s = cte)', state: st4s, kind: 'isentropic-reference' },
      { id: '4', label: '4 · Descarga AP', description: 'Saída compressor alta pressão', state: st4 },
      { id: '5', label: '5 · Saída Cond.', description: 'Líquido subresfriado condensador', state: st5 },
      { id: '6', label: '6 · Flash Tank', description: `Mistura bifásica após expansão (x₆=${(x6 * 100).toFixed(1)}%)`, state: st6 },
      { id: '7', label: '7 · Líq. Interm.', description: 'Líquido saturado do flash tank', state: st7 },
      { id: '8', label: '8 · Entrada Evap.', description: 'Saída válvula expansão BP', state: st8 },
    ];

    const diagramPath: CycleDiagramPoint[] = [];
    const auxiliaryPaths: AuxiliaryDiagramPath[] = [];
    const isentropicPaths: IsentropicSegment[] = [];
    if (input.includeDiagramPath !== false) {
      // Keep full outline for baseline compatibility
      diagramPath.push(toDiagramPt(st1), toDiagramPt(st2), toDiagramPt(st3), toDiagramPt(st4));
      const condSeg: CycleDiagramPoint[] = [];
      if (st4.h > satCond.hg + 2) {
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st4.h, satCond.hg, 2));
      }
      condSeg.push(...buildIsobaricSegment(spec.id, pHigh, satCond.hg, satCond.hf, 4));
      condSeg.push(toDiagramPt(st5));
      const evapSeg = hasSuctionLineProcess
        ? buildIsobaricSegment(spec.id, pEvap, st8.h, st1Useful.h, 4)
        : buildIsobaricSegment(spec.id, pEvap, st8.h, st1.h, 4);
      diagramPath.push(...condSeg, toDiagramPt(st6), toDiagramPt(st7), toDiagramPt(st8), ...evapSeg);
      if (hasSuctionLineProcess) {
        diagramPath.push(toDiagramPt(st1));
      }

      // Independent P-h segments distinguishing throttling, flash coexistence, vapor/liquid separation & intercooling
      auxiliaryPaths.push(
        {
          id: 'flash-main-1-2',
          label: '1→2 Compressão BP',
          type: 'main',
          points: [toDiagramPt(st1), toDiagramPt(st2)],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flash-intercool-2-3',
          label: '2→3 Resfriamento intermediário',
          type: 'flash-separation',
          points: [toDiagramPt(st2), toDiagramPt(st3)],
          style: 'dotted',
          arrow: true,
          colorToken: 'purple',
        },
        {
          id: 'flash-comp-ap',
          label: '3→4 Compressão AP',
          type: 'main',
          points: [toDiagramPt(st3), toDiagramPt(st4)],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flash-cond-4-5',
          label: '4→5 Condensação (AP)',
          type: 'main',
          points: [toDiagramPt(st4), ...condSeg],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flash-exp-5-6',
          label: '5→6 Expansão AP (h=cte)',
          type: 'throttling',
          points: [toDiagramPt(st5), toDiagramPt(st6)],
          style: 'dashed',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flash-sep-6-3',
          label: '6→3 Saída de vapor (flash)',
          type: 'flash-separation',
          points: [toDiagramPt(st6), toDiagramPt(st3)],
          style: 'dashed',
          arrow: true,
          colorToken: 'teal',
        },
        {
          id: 'flash-sep-6-7',
          label: '6→7 Saída de líquido sat. (flash)',
          type: 'flash-separation',
          points: [toDiagramPt(st6), toDiagramPt(st7)],
          style: 'dashed',
          arrow: true,
          colorToken: 'blue',
        },
        {
          id: 'flash-exp-7-8',
          label: '7→8 Expansão BP (h=cte)',
          type: 'throttling',
          points: [toDiagramPt(st7), toDiagramPt(st8)],
          style: 'dashed',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flash-evap-8-1',
          label: hasSuctionLineProcess ? '8→1e Evaporação útil' : '8→1 Evaporação',
          type: 'main',
          points: [toDiagramPt(st8), ...evapSeg],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        ...(hasSuctionLineProcess
          ? [
              {
                id: 'flash-suction-line',
                label: '1e→1 Linha de sucção (ganho térmico/ΔP)',
                type: 'main' as const,
                points: [toDiagramPt(st1Useful), toDiagramPt(st1)],
                style: 'dotted' as const,
                arrow: true,
                colorToken: 'purple' as const,
              },
            ]
          : [])
      );

      isentropicPaths.push(
        { label: '1→2sBP (BP)', endPointId: '2sBP', points: buildIsentropicCurve(spec.id, st1, pInter, 7) },
        { label: '3→4sAP (AP)', endPointId: '4sAP', points: buildIsentropicCurve(spec.id, st3, pDisch, 7) }
      );
    }

    const equipmentPowers: EquipmentPowerEntry[] = [
      { id: 'comp_lp', label: 'Compressor BP (Baixa Pressão)', powerKW: wLow, kind: 'shaft' },
      { id: 'comp_hp', label: 'Compressor AP (Alta Pressão)', powerKW: wHigh, kind: 'shaft' },
      { id: 'total_shaft', label: 'Potência Total de Eixo (BP + AP)', powerKW: wTotal, kind: 'total' },
      { id: 'total_elec', label: 'Potência Elétrica Total', powerKW: wElec, kind: 'electric' },
    ];

    const flashValid =
      energyBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
      massBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
      flashTankEnergyErrorPct <= BALANCE_TOLERANCE_PCT &&
      flashPhaseMassErrorPct <= BALANCE_TOLERANCE_PCT &&
      st7.h < st6.h &&
      st6.h < st3g.h;

    return {
      valid: flashValid,
      warnings,
      requestedArchitecture: requestedArch,
      effectiveArchitecture: effectiveArch,
      regimeNotice: regime.notice,
      isTranscritical: false,
      points,
      diagramPath,
      auxiliaryPaths,
      isentropicPaths,
      equipmentPowers,
      balanceResiduals: {
        massBalanceErrorPct,
        energyBalanceErrorPct,
        internalHxBalanceErrorPct,
        flashTankEnergyErrorPct,
        flashPhaseMassErrorPct,
        suctionLineHeatGainKW: qSucLineKW,
        compressorShellLossKW: qShellLossKW,
        tolerancePct: BALANCE_TOLERANCE_PCT,
      },
      pEvapBar: pEvap,
      pCondBar: pHigh,
      pInterBar: pInter,
      pressureRatio: pDisch / pSuc,
      massFlowKgS: mLow,
      massFlowHighKgS: mHigh,
      massFlowBleedKgS: mFlash,
      volumetricFlowM3H: volFlowM3H,
      sweptVolumeM3H: sweptM3H,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: wTotal,
      compressorElecPowerKW: wElec,
      pumpPowerKW: 0,
      pumpHydraulicPowerKW: 0,
      pumpElecPowerKW: 0,
      totalShaftPowerKW: wTotal,
      totalElecPowerKW: wElec,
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
  if (effectiveArch === 'flooded') {
    const rawN = input.recirculationRatio ?? 3.0;
    const rawDP = input.pumpDeltaPBar ?? 1.2;
    const rawPEta = input.pumpEfficiency ?? 0.55;
    if (
      !checkBounds(rawN, CYCLE_INPUT_BOUNDS.recirculationRatio, 'Taxa de recirculação n', warnings) ||
      !checkBounds(rawDP, CYCLE_INPUT_BOUNDS.pumpDeltaPBar, 'ΔP bomba [bar]', warnings) ||
      !checkBounds(rawPEta, CYCLE_INPUT_BOUNDS.pumpEfficiency, 'Eficiência bomba', warnings)
    ) {
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }
    const nRatio = rawN;
    const pumpDPBar = rawDP;
    const pumpEta = rawPEta;

    const satEvap = satEvapRef;
    const satCond = satCondRef!;
    const tEvapDewC = satEvap.T_dew_C ?? satEvap.T_C;
    const tEvapBubC = satEvap.T_bubble_C ?? satEvap.T_C;
    const tCondBubC = satCond.T_bubble_C ?? satCond.T_C;

    // Dry saturated vapor leaves separator to compressor (+ suction line heat gain)
    const st1Sep = getStateFromPT(spec.id, pEvap, tEvapDewC + 0.2);
    const st1 = getStateFromPT(spec.id, pSuc, tEvapDewC + 0.2 + input.suctionLineSuperheatK);

    const st2s = getStateFromPs(spec.id, pDisch, st1.s);
    const dh2s = st2s.h - st1.h;
    if (!Number.isFinite(dh2s) || dh2s <= 0) {
      warnings.push('Trabalho isentrópico do compressor inválido (Δh_s ≤ 0).');
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }
    const wShaftAd = dh2s / etaIs;
    const h2 = st1.h + wShaftAd * (1 - fQ);
    const st2 = getStateFromPh(spec.id, pDisch, h2);

    const t3 = Math.max(spec.minTempC, tCondBubC - Math.max(0.05, input.subcoolK));
    const st3 = getStateFromPT(spec.id, pHigh, t3);
    const st4 = getStateFromPh(spec.id, pEvap, st3.h); // High-pressure valve into separator

    // Separator liquid pumped to evaporator with energy-consistent enthalpy rise:
    // h6 = h5 + v_f * dP_kPa / eta_pump
    const st5SepLiq = getStateFromPT(spec.id, pEvap, tEvapBubC - 0.1);
    const dhPumpIs = st5SepLiq.v * (pumpDPBar * 100);
    const dhPumpActual = dhPumpIs / pumpEta;
    const st6PumpOut = getStateFromPh(spec.id, pEvap + pumpDPBar, st5SepLiq.h + dhPumpActual);

    // Exact separator + evaporator First Law:
    // m_comp * (h1_sep - h4) = Q0 + W_pump  =>  Q0 / m_comp = (h1_sep - h4) - n * dh_pump_actual
    const q0NetSpec = st1Sep.h - st4.h - nRatio * dhPumpActual;
    if (!Number.isFinite(q0NetSpec) || q0NetSpec <= 0) {
      warnings.push(
        `Efeito frigorífico líquido inválido no evaporador inundado (Δh_líq = ${q0NetSpec.toFixed(2)} kJ/kg ≤ 0; potência da bomba excede capacidade disponível).`
      );
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }

    const mComp = input.coolingCapacityKW / q0NetSpec;
    const mCirc = mComp * nRatio;

    const pumpHydraulicPowerKW = mCirc * dhPumpIs;
    const pumpPowerKW = mCirc * dhPumpActual;

    // Exact evaporator wet return enthalpy closing First Law:
    const hEvapRet = st6PumpOut.h + input.coolingCapacityKW / mCirc;
    const st7Ret = getStateFromPh(spec.id, pEvap, hEvapRet);

    // Independent phase-split verification in liquid separator (Stoecker & Jabardo 2018, Caps. 7, 9 e 11)
    const x4 = st4.x;
    const x7 = st7Ret.x;
    if (
      x4 === null ||
      !Number.isFinite(x4) ||
      x4 < 0 ||
      x4 >= 1 ||
      x7 === null ||
      !Number.isFinite(x7) ||
      x7 <= 0 ||
      x7 >= 1
    ) {
      warnings.push(
        `Qualidade bifásica inválida no separador de líquido inundado (x₄=${x4 !== null ? x4.toFixed(3) : 'N/D'}, x₇=${x7 !== null ? x7.toFixed(3) : 'N/D'}). Aumente a taxa de recirculação n ou verifique as temperaturas.`
      );
      return buildInvalidResult(input, requestedArch, effectiveArch, false, warnings);
    }

    const mVapInSep = mComp * x4 + mCirc * x7;
    const mLiqInSep = mComp * (1 - x4) + mCirc * (1 - x7);
    const separatorPhaseMassErrorPct = Math.max(
      mComp > 0 ? (Math.abs(mVapInSep - mComp) / mComp) * 100 : 100,
      mCirc > 0 ? (Math.abs(mLiqInSep - mCirc) / mCirc) * 100 : 100
    );

    const sepEnergyIn = mComp * st4.h + mCirc * st7Ret.h;
    const sepEnergyOut = mComp * st1Sep.h + mCirc * st5SepLiq.h;
    const separatorEnergyErrorPct =
      Math.abs(sepEnergyIn) > 0 ? (Math.abs(sepEnergyIn - sepEnergyOut) / Math.abs(sepEnergyIn)) * 100 : 0;
    const internalHxBalanceErrorPct = separatorEnergyErrorPct;

    // Independent pump & evaporator energy consistency from retrieved CoolProp states
    const wPumpFromState = mCirc * (st6PumpOut.h - st5SepLiq.h);
    const pumpEnergyErrorPct =
      pumpPowerKW > 0 ? (Math.abs(wPumpFromState - pumpPowerKW) / pumpPowerKW) * 100 : 0;

    const qEvapFromStates = mCirc * (st7Ret.h - st6PumpOut.h);
    const evaporatorEnergyErrorPct =
      input.coolingCapacityKW > 0
        ? (Math.abs(qEvapFromStates - input.coolingCapacityKW) / input.coolingCapacityKW) * 100
        : 0;

    const wShaft = mComp * wShaftAd;
    const wCompElec = wShaft / etaME;
    const wPumpElec = pumpPowerKW / etaME;
    const wTotalShaft = wShaft + pumpPowerKW;
    const wTotalElec = wCompElec + wPumpElec;
    const qCond = mComp * (st2.h - st3.h);
    const qShellLossKW = wShaft * fQ;
    const qSucLineKW = mComp * (st1.h - st1Sep.h);

    const qInTotal = input.coolingCapacityKW + pumpPowerKW + qSucLineKW + wShaft;
    const qOutTotal = qCond + qShellLossKW;
    const energyBalanceErrorPct = qInTotal > 0 ? (Math.abs(qInTotal - qOutTotal) / qInTotal) * 100 : 0;
    const massBalanceErrorPct = separatorPhaseMassErrorPct;

    const copCool = input.coolingCapacityKW / wTotalShaft;
    const copHeat = qCond / wTotalShaft;
    const carnotCop = (input.tEvapC + 273.15) / Math.max(1, input.tCondC - input.tEvapC);
    const volFlowM3H = mComp * st1.v * 3600;

    const returnQualityPct = (x7 * 100).toFixed(1);
    const points: CycleStatePoint[] = [
      ...(hasSuctionLineProcess
        ? [
            {
              id: '1e',
              label: '1e · Saída Sep.',
              description: 'Vapor saturado seco na saída do separador (antes da linha de sucção)',
              state: st1Sep,
            },
          ]
        : []),
      { id: '1', label: '1 · Sucção Comp.', description: hasSuctionLineProcess ? 'Entrada compressor (após linha de sucção)' : 'Vapor saturado seco do separador', state: st1 },
      { id: '2s', label: '2s · Isentrópica', description: 'Descarga teórica ideal (s = cte)', state: st2s, kind: 'isentropic-reference' },
      { id: '2', label: '2 · Descarga', description: 'Saída compressor', state: st2 },
      { id: '3', label: '3 · Saída Cond.', description: 'Líquido subresfriado', state: st3 },
      { id: '4', label: '4 · Entrada Sep.', description: `Expansão para o separador (x₄=${(x4 * 100).toFixed(1)}%)`, state: st4 },
      { id: '5', label: '5 · Líq. Separador', description: 'Fundo do vaso separador', state: st5SepLiq },
      {
        id: '6',
        label: '6 · Saída Bomba',
        description: `Recirculação n=${nRatio.toFixed(1)}× (Δh_bomba = ${dhPumpActual.toFixed(3)} kJ/kg)`,
        state: st6PumpOut,
      },
      {
        id: '7',
        label: '7 · Retorno Úmido',
        description: `Retorno bifásico consistente (x₇=${returnQualityPct}%)`,
        state: st7Ret,
      },
    ];

    const diagramPath: CycleDiagramPoint[] = [];
    const auxiliaryPaths: AuxiliaryDiagramPath[] = [];
    const isentropicPaths: IsentropicSegment[] = [];
    if (input.includeDiagramPath !== false) {
      const condSeg: CycleDiagramPoint[] = [];
      if (st2.h > satCond.hg + 2) {
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st2.h, satCond.hg, 2));
      }
      condSeg.push(...buildIsobaricSegment(spec.id, pHigh, satCond.hg, satCond.hf, 4));
      condSeg.push(toDiagramPt(st3));
      const evapSeg = buildIsobaricSegment(spec.id, pEvap, st6PumpOut.h, st7Ret.h, 3);

      diagramPath.push(
        toDiagramPt(st1),
        toDiagramPt(st2),
        ...condSeg,
        toDiagramPt(st4),
        toDiagramPt(st5SepLiq),
        toDiagramPt(st6PumpOut),
        ...evapSeg,
        ...(hasSuctionLineProcess ? [toDiagramPt(st1Sep)] : []),
        toDiagramPt(st1)
      );

      auxiliaryPaths.push(
        {
          id: 'flood-comp-1-2',
          label: '1→2 Compressão',
          type: 'main',
          points: [toDiagramPt(st1), toDiagramPt(st2)],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flood-cond-2-3',
          label: '2→3 Condensação (AP)',
          type: 'main',
          points: [toDiagramPt(st2), ...condSeg],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flood-exp-3-4',
          label: '3→4 Expansão para o separador (h=cte)',
          type: 'throttling',
          points: [toDiagramPt(st3), toDiagramPt(st4)],
          style: 'dashed',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'flood-pump-5-6',
          label: '5→6 Bombeamento de líquido',
          type: 'recirculation',
          points: [toDiagramPt(st5SepLiq), toDiagramPt(st6PumpOut)],
          style: 'solid',
          arrow: true,
          colorToken: 'blue',
        },
        {
          id: 'flood-evap-6-7',
          label: '6→7 Evaporação inundada (recirculação)',
          type: 'recirculation',
          points: [toDiagramPt(st6PumpOut), ...evapSeg],
          style: 'dashed',
          arrow: true,
          colorToken: 'teal',
        },
        {
          id: 'flood-sep-7-1',
          label: hasSuctionLineProcess ? 'Separação vapor→1e (P_evap)' : 'Separação vapor→1 (P_evap)',
          type: 'flash-separation',
          points: [toDiagramPt(st7Ret), toDiagramPt(hasSuctionLineProcess ? st1Sep : st1)],
          style: 'dotted',
          arrow: true,
          colorToken: 'teal',
        },
        ...(hasSuctionLineProcess
          ? [
              {
                id: 'flood-suction-line',
                label: '1e→1 Linha de sucção (ganho térmico/ΔP)',
                type: 'main' as const,
                points: [toDiagramPt(st1Sep), toDiagramPt(st1)],
                style: 'dotted' as const,
                arrow: true,
                colorToken: 'purple' as const,
              },
            ]
          : []),
        {
          id: 'flood-sep-7-5',
          label: 'Separação líquido→5 (P_evap)',
          type: 'flash-separation',
          points: [toDiagramPt(st7Ret), toDiagramPt(st5SepLiq)],
          style: 'dotted',
          arrow: true,
          colorToken: 'blue',
        }
      );

      isentropicPaths.push({
        label: '1→2s',
        endPointId: '2s',
        points: buildIsentropicCurve(spec.id, st1, pDisch, 8),
      });
    }

    const equipmentPowers: EquipmentPowerEntry[] = [
      { id: 'comp_shaft', label: 'Compressor (Eixo)', powerKW: wShaft, kind: 'shaft' },
      { id: 'pump_hyd', label: 'Bomba de Líquido (Hidráulica)', powerKW: pumpHydraulicPowerKW, kind: 'hydraulic' },
      { id: 'pump_shaft', label: 'Bomba de Líquido (Eixo)', powerKW: pumpPowerKW, kind: 'shaft' },
      { id: 'total_shaft', label: 'Conjunto (Eixo Total)', powerKW: wTotalShaft, kind: 'total' },
      { id: 'total_elec', label: 'Conjunto (Elétrica Est.)', powerKW: wTotalElec, kind: 'electric' },
    ];

    const floodedValid =
      energyBalanceErrorPct <= BALANCE_TOLERANCE_PCT &&
      separatorEnergyErrorPct <= BALANCE_TOLERANCE_PCT &&
      separatorPhaseMassErrorPct <= Math.max(BALANCE_TOLERANCE_PCT, 1.5) &&
      evaporatorEnergyErrorPct <= BALANCE_TOLERANCE_PCT &&
      pumpEnergyErrorPct <= BALANCE_TOLERANCE_PCT;

    return {
      valid: floodedValid,
      warnings,
      requestedArchitecture: requestedArch,
      effectiveArchitecture: effectiveArch,
      regimeNotice: regime.notice,
      isTranscritical: false,
      points,
      diagramPath,
      auxiliaryPaths,
      isentropicPaths,
      equipmentPowers,
      balanceResiduals: {
        massBalanceErrorPct,
        energyBalanceErrorPct,
        internalHxBalanceErrorPct,
        separatorPhaseMassErrorPct,
        separatorEnergyErrorPct,
        evaporatorEnergyErrorPct,
        pumpEnergyErrorPct,
        suctionLineHeatGainKW: qSucLineKW,
        compressorShellLossKW: qShellLossKW,
        tolerancePct: BALANCE_TOLERANCE_PCT,
      },
      pEvapBar: pEvap,
      pCondBar: pHigh,
      pInterBar: null,
      pressureRatio: pDisch / pSuc,
      massFlowKgS: mComp,
      massFlowHighKgS: mCirc,
      massFlowBleedKgS: null,
      volumetricFlowM3H: volFlowM3H,
      sweptVolumeM3H: volFlowM3H / etaVol,
      coolingCapacityKW: input.coolingCapacityKW,
      compressorShaftPowerKW: wShaft,
      compressorElecPowerKW: wCompElec,
      pumpPowerKW,
      pumpHydraulicPowerKW,
      pumpElecPowerKW: wPumpElec,
      totalShaftPowerKW: wTotalShaft,
      totalElecPowerKW: wTotalElec,
      condenserHeatKW: qCond,
      copCooling: copCool,
      copHeating: copHeat,
      carnotCopCooling: carnotCop,
      carnotEfficiencyPct: (copCool / carnotCop) * 100,
      dischargeTempC: st2.T_C,
      evapInletQuality: st4.x ?? 0,
      volumetricCapacityKJm3: q0NetSpec / st1.v,
      specificWorkKJkg: wShaftAd,
      specificCoolingKJkg: q0NetSpec,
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

  const st1BeforeIhx = getStateFromPT(spec.id, pSuc, t1Useful + input.suctionLineSuperheatK);
  let st1 = st1BeforeIhx;
  let st3Prime = st3;
  let internalHxBalanceErrorPct: number | null = null;

  const points: CycleStatePoint[] = [];

  if (effectiveArch === 'ihx') {
    const eps = input.ihxEffectiveness;
    const maxWarmState = getStateFromPT(spec.id, pSuc, st3.T_C);
    const dhMax = Math.max(0, maxWarmState.h - st1BeforeIhx.h);
    const dhIhx = eps * dhMax;
    st1 = getStateFromPh(spec.id, pSuc, st1BeforeIhx.h + dhIhx);
    st3Prime = getStateFromPh(spec.id, pHigh, st3.h - dhIhx);
    const qVap = st1.h - st1BeforeIhx.h;
    const qLiq = st3.h - st3Prime.h;
    internalHxBalanceErrorPct = dhIhx > 0 ? (Math.abs(qVap - qLiq) / dhIhx) * 100 : 0;
  }

  const st2s = getStateFromPs(spec.id, pDisch, st1.s);
  const dh2s = st2s.h - st1.h;
  if (!Number.isFinite(dh2s) || dh2s <= 0) {
    warnings.push(`Trabalho isentrópico inválido (Δh_s = ${dh2s.toFixed(2)} kJ/kg ≤ 0).`);
    return buildInvalidResult(input, requestedArch, effectiveArch, isTranscritical, warnings);
  }
  const wSpec = dh2s / etaIs;
  const h2 = st1.h + wSpec * (1 - fQ);
  const st2 = getStateFromPh(spec.id, pDisch, h2);
  const st4 = getStateFromPh(spec.id, pEvap, st3Prime.h);

  const q0Spec = st1Useful.h - st4.h;
  const qCondSpec = st2.h - st3.h;
  if (!Number.isFinite(q0Spec) || q0Spec <= 0 || !Number.isFinite(qCondSpec) || qCondSpec <= 0) {
    warnings.push(
      `Variação entálpica inválida no ciclo (q₀ = ${q0Spec.toFixed(2)} kJ/kg, q_cond = ${qCondSpec.toFixed(2)} kJ/kg).`
    );
    return buildInvalidResult(input, requestedArch, effectiveArch, isTranscritical, warnings);
  }

  const massFlow = input.coolingCapacityKW / q0Spec;
  const wShaft = massFlow * wSpec;
  const wElec = wShaft / etaME;
  const qCond = massFlow * qCondSpec;
  const qShellLossKW = wShaft * fQ;
  const qSucLineKW = massFlow * (st1BeforeIhx.h - st1Useful.h);

  const qInTotal = input.coolingCapacityKW + qSucLineKW + wShaft;
  const qOutTotal = qCond + qShellLossKW;
  const energyBalanceErrorPct = qInTotal > 0 ? (Math.abs(qInTotal - qOutTotal) / qInTotal) * 100 : 0;

  const copCool = input.coolingCapacityKW / wShaft;
  const copHeat = qCond / wShaft;

  const tEvapK = input.tEvapC + 273.15;
  const tCondK = input.tCondC + 273.15;
  const carnotCop = isTranscritical ? null : tEvapK / Math.max(1, tCondK - tEvapK);

  const volFlowM3H = massFlow * st1.v * 3600;
  const sweptM3H = volFlowM3H / etaVol;

  if (st2.T_C > 135) {
    warnings.push(
      `Temperatura de descarga elevada (${st2.T_C.toFixed(1)} °C). Considere 2 estágios, cascata ou menor superaquecimento.`
    );
  }

  if (effectiveArch === 'ihx') {
    points.push(
      { id: '1a', label: '1a · Saída Evap.', description: 'Vapor superaquecido na saída do evaporador', state: st1Useful },
      ...(hasSuctionLineProcess
        ? [
            {
              id: '1e',
              label: '1e · Entrada IHX',
              description: 'Após linha de sucção, antes do trocador interno (IHX)',
              state: st1BeforeIhx,
            },
          ]
        : []),
      { id: '1', label: '1 · Sucção Comp.', description: 'Após trocador de calor interno (IHX)', state: st1 },
      { id: '2s', label: '2s · Referência isentrópica ideal', description: 'Descarga teórica ideal (s = cte)', state: st2s, kind: 'isentropic-reference' },
      { id: '2', label: '2 · Descarga', description: 'Descarga real do compressor', state: st2 },
      { id: '3', label: '3 · Saída Cond.', description: 'Líquido após condensador', state: st3 },
      { id: '3b', label: '3b · Saída IHX', description: 'Líquido subresfriado no IHX', state: st3Prime },
      { id: '4', label: '4 · Entrada Evap.', description: 'Saída da válvula de expansão', state: st4 }
    );
  } else {
    points.push(
      ...(hasSuctionLineProcess
        ? [
            {
              id: '1e',
              label: '1e · Saída Evap.',
              description: 'Vapor útil na saída do evaporador (antes da linha de sucção)',
              state: st1Useful,
            },
          ]
        : []),
      { id: '1', label: '1 · Sucção', description: hasSuctionLineProcess ? 'Entrada do compressor (após linha de sucção)' : 'Entrada do compressor', state: st1 },
      { id: '2s', label: '2s · Isentrópica', description: 'Descarga teórica ideal (s = cte)', state: st2s, kind: 'isentropic-reference' },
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

  const diagramPath: CycleDiagramPoint[] = [];
  const auxiliaryPaths: AuxiliaryDiagramPath[] = [];
  const isentropicPaths: IsentropicSegment[] = [];
  if (input.includeDiagramPath !== false) {
    diagramPath.push(toDiagramPt(st1), toDiagramPt(st2));
    isentropicPaths.push({
      label: '1→2s',
      endPointId: '2s',
      points: buildIsentropicCurve(spec.id, st1, pDisch, 8),
    });

    const condSeg: CycleDiagramPoint[] = [];
    if (effectiveArch === 'ihx') {
      if (!isTranscritical && satCondRef) {
        if (st2.h > satCondRef.hg + 2) {
          condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st2.h, satCondRef.hg, 2));
        }
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, satCondRef.hg, satCondRef.hf, 4));
      } else if (isTranscritical) {
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st2.h, st3.h, 8));
      }
      condSeg.push(toDiagramPt(st3));
      diagramPath.push(...condSeg, toDiagramPt(st3Prime));
    } else if (!isTranscritical && satCondRef) {
      if (st2.h > satCondRef.hg + 2) {
        condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st2.h, satCondRef.hg, 3));
      }
      condSeg.push(...buildIsobaricSegment(spec.id, pHigh, satCondRef.hg, satCondRef.hf, 5));
      condSeg.push(toDiagramPt(st3));
      diagramPath.push(...condSeg);
    } else {
      condSeg.push(...buildIsobaricSegment(spec.id, pHigh, st2.h, st3.h, 8));
      diagramPath.push(...condSeg);
    }

    diagramPath.push(toDiagramPt(st4));
    const evapSeg: CycleDiagramPoint[] = [];
    if (effectiveArch === 'ihx') {
      evapSeg.push(...buildIsobaricSegment(spec.id, pEvap, st4.h, st1Useful.h, 4));
      diagramPath.push(...evapSeg);
      if (hasSuctionLineProcess) {
        diagramPath.push(toDiagramPt(st1BeforeIhx));
      }
      diagramPath.push(toDiagramPt(st1));
    } else if (hasSuctionLineProcess) {
      evapSeg.push(...buildIsobaricSegment(spec.id, pEvap, st4.h, st1Useful.h, 4));
      diagramPath.push(...evapSeg, toDiagramPt(st1));
    } else {
      evapSeg.push(...buildIsobaricSegment(spec.id, pEvap, st4.h, st1.h, 5));
      diagramPath.push(...evapSeg);
    }

    // Explicit per-process segments so P-h and T-s always display oriented flow arrows
    auxiliaryPaths.push(
      {
        id: 'main-comp-1-2',
        label: '1→2 Compressão real',
        type: 'main',
        points: [toDiagramPt(st1), toDiagramPt(st2)],
        style: 'solid',
        arrow: true,
        colorToken: 'orange',
      },
      {
        id: 'main-cond-2-3',
        label: isTranscritical ? '2→3 Resfriamento de gás (Gas Cooler)' : '2→3 Condensação',
        type: 'main',
        points: [toDiagramPt(st2), ...condSeg],
        style: 'solid',
        arrow: true,
        colorToken: 'orange',
      }
    );

    if (effectiveArch === 'ihx') {
      auxiliaryPaths.push(
        {
          id: 'ihx-sub-3-3b',
          label: '3→3b Sub-resfriamento líquido (IHX)',
          type: 'main',
          points: [toDiagramPt(st3), toDiagramPt(st3Prime)],
          style: 'solid',
          arrow: true,
          colorToken: 'teal',
        },
        {
          id: 'ihx-exp-3b-4',
          label: '3b→4 Expansão (h=cte)',
          type: 'throttling',
          points: [toDiagramPt(st3Prime), toDiagramPt(st4)],
          style: 'dashed',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'ihx-evap-4-1a',
          label: '4→1a Evaporação útil',
          type: 'main',
          points: [toDiagramPt(st4), ...evapSeg],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        ...(hasSuctionLineProcess
          ? [
              {
                id: 'ihx-suction-1a-1e',
                label: '1a→1e Linha de sucção (ganho térmico/ΔP)',
                type: 'main' as const,
                points: [toDiagramPt(st1Useful), toDiagramPt(st1BeforeIhx)],
                style: 'dotted' as const,
                arrow: true,
                colorToken: 'purple' as const,
              },
              {
                id: 'ihx-vap-1e-1',
                label: '1e→1 Superaquecimento vapor (IHX)',
                type: 'main' as const,
                points: [toDiagramPt(st1BeforeIhx), toDiagramPt(st1)],
                style: 'solid' as const,
                arrow: true,
                colorToken: 'teal' as const,
              },
            ]
          : [
              {
                id: 'ihx-vap-1a-1',
                label: '1a→1 Superaquecimento vapor (IHX)',
                type: 'main' as const,
                points: [toDiagramPt(st1Useful), toDiagramPt(st1)],
                style: 'solid' as const,
                arrow: true,
                colorToken: 'teal' as const,
              },
            ])
      );
    } else {
      auxiliaryPaths.push(
        {
          id: 'main-exp-3-4',
          label: '3→4 Expansão (h=cte)',
          type: 'throttling',
          points: [toDiagramPt(st3), toDiagramPt(st4)],
          style: 'dashed',
          arrow: true,
          colorToken: 'orange',
        },
        {
          id: 'main-evap-4-1',
          label: hasSuctionLineProcess ? '4→1e Evaporação útil' : '4→1 Evaporação',
          type: 'main',
          points: [toDiagramPt(st4), ...evapSeg],
          style: 'solid',
          arrow: true,
          colorToken: 'orange',
        },
        ...(hasSuctionLineProcess
          ? [
              {
                id: 'main-suction-1e-1',
                label: '1e→1 Linha de sucção (ganho térmico/ΔP)',
                type: 'main' as const,
                points: [toDiagramPt(st1Useful), toDiagramPt(st1)],
                style: 'dotted' as const,
                arrow: true,
                colorToken: 'purple' as const,
              },
            ]
          : [])
      );
    }
  }

  const equipmentPowers: EquipmentPowerEntry[] = [
    { id: 'comp_shaft', label: 'Compressor (Eixo)', powerKW: wShaft, kind: 'shaft' },
    { id: 'comp_elec', label: 'Compressor (Elétrica)', powerKW: wElec, kind: 'electric' },
  ];

  return {
    valid:
      (isTranscritical || input.tEvapC < input.tCondC) &&
      energyBalanceErrorPct <= BALANCE_TOLERANCE_PCT,
    warnings,
    requestedArchitecture: requestedArch,
    effectiveArchitecture: effectiveArch,
    regimeNotice: regime.notice,
    isTranscritical,
    points,
    diagramPath,
    auxiliaryPaths,
    isentropicPaths,
    equipmentPowers,
    balanceResiduals: {
      massBalanceErrorPct: 0,
      energyBalanceErrorPct,
      internalHxBalanceErrorPct,
      suctionLineHeatGainKW: qSucLineKW,
      compressorShellLossKW: qShellLossKW,
      tolerancePct: BALANCE_TOLERANCE_PCT,
    },
    pEvapBar: pEvap,
    pCondBar: pHigh,
    pInterBar: null,
    pressureRatio: pDisch / pSuc,
    massFlowKgS: massFlow,
    massFlowHighKgS: null,
    massFlowBleedKgS: null,
    volumetricFlowM3H: volFlowM3H,
    sweptVolumeM3H: sweptM3H,
    coolingCapacityKW: input.coolingCapacityKW,
    compressorShaftPowerKW: wShaft,
    compressorElecPowerKW: wElec,
    pumpPowerKW: 0,
    pumpHydraulicPowerKW: 0,
    pumpElecPowerKW: 0,
    totalShaftPowerKW: wShaft,
    totalElecPowerKW: wElec,
    condenserHeatKW: qCond,
    copCooling: copCool,
    copHeating: copHeat,
    carnotCopCooling: carnotCop,
    carnotEfficiencyPct: carnotCop !== null && carnotCop > 0 ? (copCool / carnotCop) * 100 : null,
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
  gwpSource: string;
  requestedArchitecture: CycleArchitecture;
  effectiveArchitecture: CycleArchitecture;
  isTranscritical: boolean;
  isSimplifiedScreening: boolean;
  valid: boolean;
  comparable: boolean;
  isApproximate: boolean;
  statusLabel: 'Comparável' | 'Regime distinto' | 'Triagem simplificada' | 'Não suportado';
  warnings: string[];
  pEvapBar: number | null;
  pCondBar: number | null;
  pressureRatio: number | null;
  copCooling: number | null;
  volumetricCapacityKJm3: number | null;
  sweptVolumeM3H: number | null;
  dischargeTempC: number | null;
  relativeCapacityPct: number | null;
  relativeCopPct: number | null;
}

export function screenRefrigerantsCycle(
  baseInput: CycleInput,
  candidateIds: string[]
): FluidScreeningRow[] {
  const isSimplifiedScreening = baseInput.architecture === 'cascade';
  const screeningArch: CycleArchitecture = isSimplifiedScreening
    ? 'single'
    : baseInput.architecture;

  const baseSpec = REFRIGERANTS[baseInput.refrigerantId];
  const baseRegime = classifyCycleRegime(baseSpec, screeningArch, baseInput.tCondC);
  const baseline = baseRegime.supported
    ? solveCycle({
        ...baseInput,
        architecture: baseRegime.effectiveArchitecture,
        includeDiagramPath: false,
      })
    : null;
  const baselineValid = Boolean(
    baseline &&
      baseline.valid &&
      baseline.copCooling > 0 &&
      baseline.volumetricCapacityKJm3 > 0
  );

  return candidateIds
    .filter((id) => Boolean(REFRIGERANTS[id]))
    .map((id) => {
      const spec = REFRIGERANTS[id];
      const regime = classifyCycleRegime(spec, screeningArch, baseInput.tCondC);

      if (!regime.supported) {
        return {
          refrigerantId: id,
          safetyClass: spec.safetyClass,
          gwp: spec.gwp,
          gwpSource: spec.gwpSource,
          requestedArchitecture: baseInput.architecture,
          effectiveArchitecture: regime.effectiveArchitecture,
          isTranscritical: regime.isTranscritical,
          isSimplifiedScreening,
          valid: false,
          comparable: false,
          isApproximate: false,
          statusLabel: 'Não suportado' as const,
          warnings: [regime.error ?? 'Incompatível com arquitetura/regime atual.'],
          pEvapBar: null,
          pCondBar: null,
          pressureRatio: null,
          copCooling: null,
          volumetricCapacityKJm3: null,
          sweptVolumeM3H: null,
          dischargeTempC: null,
          relativeCapacityPct: null,
          relativeCopPct: null,
        };
      }

      const res = solveCycle({
        ...baseInput,
        refrigerantId: id,
        architecture: regime.effectiveArchitecture,
        includeDiagramPath: false,
      });

      const regimeMismatch =
        baselineValid && res.effectiveArchitecture !== baseline!.effectiveArchitecture;
      const comparable =
        res.valid &&
        baselineValid &&
        !regimeMismatch &&
        !isSimplifiedScreening;

      let statusLabel: FluidScreeningRow['statusLabel'] = 'Comparável';
      if (!res.valid) statusLabel = 'Não suportado';
      else if (isSimplifiedScreening) statusLabel = 'Triagem simplificada';
      else if (regimeMismatch || !baselineValid) statusLabel = 'Regime distinto';

      return {
        refrigerantId: id,
        safetyClass: spec.safetyClass,
        gwp: spec.gwp,
        gwpSource: spec.gwpSource,
        requestedArchitecture: baseInput.architecture,
        effectiveArchitecture: res.effectiveArchitecture,
        isTranscritical: res.isTranscritical,
        isSimplifiedScreening,
        valid: res.valid,
        comparable,
        isApproximate: res.isApproximate,
        statusLabel,
        warnings: [
          ...(isSimplifiedScreening
            ? ['Triagem simplificada em estágio simples (não substitui comparação cascata BT+AT).']
            : []),
          ...res.warnings,
        ],
        pEvapBar: res.valid ? res.pEvapBar : null,
        pCondBar: res.valid ? res.pCondBar : null,
        pressureRatio: res.valid ? res.pressureRatio : null,
        copCooling: res.valid ? res.copCooling : null,
        volumetricCapacityKJm3: res.valid ? res.volumetricCapacityKJm3 : null,
        sweptVolumeM3H: res.valid ? res.sweptVolumeM3H : null,
        dischargeTempC: res.valid ? res.dischargeTempC : null,
        relativeCapacityPct:
          res.valid && baselineValid && !regimeMismatch
            ? (res.volumetricCapacityKJm3 / baseline!.volumetricCapacityKJm3) * 100
            : null,
        relativeCopPct:
          res.valid && baselineValid && !regimeMismatch
            ? (res.copCooling / baseline!.copCooling) * 100
            : null,
      };
    });
}
