import { REFRIGERANTS, getSaturationAtTemp, getStateFromPT } from './refrigerants';

export type LineType = 'suction' | 'discharge' | 'liquid';
export type PipeMaterial = 'copper_acr' | 'steel_sch40';
export type PipeVerdict = 'approved' | 'conditional' | 'rejected';

export interface PipeNominalSize {
  label: string;
  odMm: number;
  idMm: number;
  material: PipeMaterial;
}

export const PIPE_CATALOG: PipeNominalSize[] = [
  // Copper Type L / ACR
  { label: '3/8" OD (9.5 mm)', odMm: 9.53, idMm: 7.8, material: 'copper_acr' },
  { label: '1/2" OD (12.7 mm)', odMm: 12.7, idMm: 10.92, material: 'copper_acr' },
  { label: '5/8" OD (15.9 mm)', odMm: 15.88, idMm: 13.84, material: 'copper_acr' },
  { label: '3/4" OD (19.1 mm)', odMm: 19.05, idMm: 16.92, material: 'copper_acr' },
  { label: '7/8" OD (22.2 mm)', odMm: 22.23, idMm: 19.94, material: 'copper_acr' },
  { label: '1-1/8" OD (28.6 mm)', odMm: 28.58, idMm: 26.04, material: 'copper_acr' },
  { label: '1-3/8" OD (34.9 mm)', odMm: 34.93, idMm: 32.13, material: 'copper_acr' },
  { label: '1-5/8" OD (41.3 mm)', odMm: 41.28, idMm: 38.23, material: 'copper_acr' },
  { label: '2-1/8" OD (54.0 mm)', odMm: 53.98, idMm: 50.42, material: 'copper_acr' },
  { label: '2-5/8" OD (66.7 mm)', odMm: 66.68, idMm: 62.61, material: 'copper_acr' },
  { label: '3-1/8" OD (79.4 mm)', odMm: 79.38, idMm: 74.8, material: 'copper_acr' },
  // Steel Schedule 40 (Industrial Ammonia / CO2)
  { label: 'DN 15 (1/2" Sch 40)', odMm: 21.3, idMm: 15.8, material: 'steel_sch40' },
  { label: 'DN 20 (3/4" Sch 40)', odMm: 26.7, idMm: 20.9, material: 'steel_sch40' },
  { label: 'DN 25 (1" Sch 40)', odMm: 33.4, idMm: 26.6, material: 'steel_sch40' },
  { label: 'DN 32 (1-1/4" Sch 40)', odMm: 42.2, idMm: 35.1, material: 'steel_sch40' },
  { label: 'DN 40 (1-1/2" Sch 40)', odMm: 48.3, idMm: 40.9, material: 'steel_sch40' },
  { label: 'DN 50 (2" Sch 40)', odMm: 60.3, idMm: 52.5, material: 'steel_sch40' },
  { label: 'DN 65 (2-1/2" Sch 40)', odMm: 73.0, idMm: 62.7, material: 'steel_sch40' },
  { label: 'DN 80 (3" Sch 40)', odMm: 88.9, idMm: 77.9, material: 'steel_sch40' },
  { label: 'DN 100 (4" Sch 40)', odMm: 114.3, idMm: 102.3, material: 'steel_sch40' },
];

export interface PipeSizingInput {
  refrigerantId: string;
  lineType: LineType;
  material: PipeMaterial;
  coolingCapacityKW: number;
  tEvapC: number;
  tCondC: number;
  equivalentLengthM: number;
  maxDeltaTK: number; // e.g., 1.0 K for suction/discharge, 0.5 K for liquid
  hasVerticalRiser?: boolean; // default true for suction & discharge
  minPartLoadPct?: number; // default 50% for riser oil-return assessment
}

export interface PipeOilReturnStatus {
  evaluated: boolean;
  fullLoadOk: boolean;
  partLoadOk: boolean;
  minRequiredVelocityMS: number;
  fullLoadVelocityMS: number;
  partLoadVelocityMS: number;
  status: 'ok' | 'conditional_double_riser' | 'rejected_full_load' | 'not_applicable';
  note: string;
}

export interface PipeCandidateResult {
  pipe: PipeNominalSize;
  velocityMS: number;
  reynolds: number;
  frictionFactor: number;
  pressureDropBar: number;
  pressureDropPer100mBar: number;
  deltaTSatK: number;
  verdict: PipeVerdict;
  isRecommended: boolean;
  failedCriteria: string[];
  cautions: string[];
  oilReturn: PipeOilReturnStatus;
  /** Compatibility tag: 'recommended' | 'acceptable' | 'undersized' | 'oversized' */
  status: 'recommended' | 'acceptable' | 'undersized' | 'oversized';
  note: string;
}

export interface PipeReferenceItem {
  title: string;
  source: string;
  note?: string;
}

export interface PipeSizingOutput {
  massFlowKgS: number;
  fluidDensityKgM3: number;
  dynamicViscosityPaS: number;
  viscositySource: 'coolprop' | 'correlacao_estimada';
  dPdTBarPerK: number;
  hasAdequateRecommendation: boolean;
  recommendationMessage: string;
  recommended: PipeCandidateResult | null;
  candidates: PipeCandidateResult[];
  criteriaSummary: {
    maxDeltaTK: number;
    maxVelocityMS: number;
    minHorizontalVelocityMS: number;
    minRiserVelocityMS: number;
    minPartLoadPct: number;
    hasVerticalRiser: boolean;
    roughnessMm: number;
  };
  hypotheses: string[];
  references: PipeReferenceItem[];
}

/**
 * Fator de atrito de Darcy:
 * - Regime laminar (0 < Re <= 2300): equação exata de Hagen-Poiseuille, f = 64 / Re.
 * - Região de transição (2300 < Re < 4000) e turbulento (Re >= 4000): aproximação explícita
 *   de Haaland (1983) para Colebrook-White; a região de transição é sinalizada como aproximada.
 * Lança RangeError para Reynolds inválido (não finito ou <= 0).
 */
export function frictionFactorHaaland(reynolds: number, relRoughness: number): number {
  if (!Number.isFinite(reynolds) || reynolds <= 0) {
    throw new RangeError(`Número de Reynolds inválido (${reynolds}): esperado valor finito > 0.`);
  }
  if (!Number.isFinite(relRoughness) || relRoughness < 0) {
    throw new RangeError(
      `Rugosidade relativa inválida (${relRoughness}): esperado valor finito >= 0.`
    );
  }
  if (reynolds <= 2300) {
    return 64 / reynolds;
  }
  const term = Math.pow(relRoughness / 3.7, 1.11) + 6.9 / reynolds;
  const invSqrtF = -1.8 * Math.log10(term);
  return 1 / (invSqrtF * invSqrtF);
}

/**
 * Minimum gas velocity [m/s] to maintain entrained oil film up a vertical riser
 * Scaled from empirical vapor momentum criterion: v_min proportional to 1 / sqrt(rho_v)
 * anchored to typical R134a/R410A ASHRAE suction/discharge riser ranges (~4.5 to 5.5 m/s).
 */
function estimateMinVerticalOilVelocityMS(lineType: LineType, rhoKgM3: number): number {
  if (lineType === 'liquid') return 0;
  const safeRho = Math.max(1, rhoKgM3);
  if (lineType === 'suction') {
    return Math.min(7.5, Math.max(3.5, 19.5 / Math.sqrt(safeRho)));
  }
  return Math.min(8.5, Math.max(4.5, 25.5 / Math.sqrt(safeRho)));
}

export function sizeRefrigerationPipe(input: PipeSizingInput): PipeSizingOutput {
  if (!Number.isFinite(input.coolingCapacityKW) || input.coolingCapacityKW <= 0) {
    throw new RangeError('Capacidade frigorífica inválida para dimensionamento de tubulação (deve ser > 0 kW).');
  }
  if (!Number.isFinite(input.equivalentLengthM) || input.equivalentLengthM <= 0) {
    throw new RangeError('Comprimento equivalente inválido (deve ser > 0 m).');
  }
  if (!Number.isFinite(input.maxDeltaTK) || input.maxDeltaTK <= 0) {
    throw new RangeError('Queda máxima ΔT_{sat} inválida (deve ser > 0 K).');
  }
  if (!Number.isFinite(input.tEvapC) || !Number.isFinite(input.tCondC) || input.tEvapC >= input.tCondC) {
    throw new RangeError('Temperaturas de saturação inválidas (T_evap deve ser finita e menor que T_cond).');
  }
  const coolingCapacityKW = input.coolingCapacityKW;
  const equivalentLengthM = input.equivalentLengthM;
  const maxDeltaTK = input.maxDeltaTK;
  const hasVerticalRiser =
    input.lineType !== 'liquid' && (input.hasVerticalRiser ?? true);
  const rawPartLoad = input.minPartLoadPct ?? 50;
  if (!Number.isFinite(rawPartLoad) || rawPartLoad < 10 || rawPartLoad > 100) {
    throw new RangeError('Carga parcial mínima inválida (esperado entre 10% e 100%).');
  }
  const minPartLoadPct = rawPartLoad;

  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new RangeError(`Refrigerante inválido: ${input.refrigerantId}.`);
  }
  const tCritC = spec.Tc - 273.15;
  if (input.tCondC >= tCritC - 0.5) {
    throw new RangeError(
      `Não suportado em regime supercrítico/próximo ao ponto crítico (T_cond = ${input.tCondC.toFixed(1)} °C ≥ ${(tCritC - 0.5).toFixed(1)} °C para ${spec.id}): a conversão ΔP → ΔT_sat requer curva de saturação subcrítica.`
    );
  }
  if (input.tEvapC >= tCritC - 0.5) {
    throw new RangeError(
      `Temperatura de evaporação fora do domínio subcrítico (T_evap = ${input.tEvapC.toFixed(1)} °C para ${spec.id}).`
    );
  }

  const satEvap = getSaturationAtTemp(input.refrigerantId, input.tEvapC);
  const satCond = getSaturationAtTemp(input.refrigerantId, input.tCondC);
  const stEvapOut = getStateFromPT(input.refrigerantId, satEvap.P_bar, satEvap.T_C + 7);
  const stCondOut = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C - 3);

  const q0Spec = stEvapOut.h - stCondOut.h;
  if (!Number.isFinite(q0Spec) || q0Spec <= 0) {
    throw new RangeError(`Efeito frigorífico específico inválido (Δh = ${q0Spec.toFixed(2)} kJ/kg <= 0).`);
  }
  const massFlowKgS = coolingCapacityKW / q0Spec;

  let rho = stEvapOut.rho;
  let mu = 1.15e-5;
  let viscositySource: 'coolprop' | 'correlacao_estimada' = 'correlacao_estimada';
  let dPdT_barK = 0.1;

  if (input.lineType === 'suction') {
    rho = stEvapOut.rho;
    if (stEvapOut.muPaS && Number.isFinite(stEvapOut.muPaS) && stEvapOut.muPaS > 0) {
      mu = stEvapOut.muPaS;
      viscositySource = stEvapOut.transportSource === 'coolprop' ? 'coolprop' : 'correlacao_estimada';
    } else {
      mu = 1.12e-5;
    }
    const satPlus = getSaturationAtTemp(input.refrigerantId, Math.min(tCritC - 0.2, input.tEvapC + 0.5));
    const satMinus = getSaturationAtTemp(input.refrigerantId, Math.max(spec.minTempC, input.tEvapC - 0.5));
    dPdT_barK = Math.max(0.01, satPlus.P_bar - satMinus.P_bar);
  } else if (input.lineType === 'discharge') {
    const stDis = getStateFromPT(input.refrigerantId, satCond.P_bar, satCond.T_C + 35);
    rho = stDis.rho;
    if (stDis.muPaS && Number.isFinite(stDis.muPaS) && stDis.muPaS > 0) {
      mu = stDis.muPaS;
      viscositySource = stDis.transportSource === 'coolprop' ? 'coolprop' : 'correlacao_estimada';
    } else {
      mu = 1.38e-5;
    }
    const satPlus = getSaturationAtTemp(input.refrigerantId, Math.min(tCritC - 0.2, input.tCondC + 0.5));
    const satMinus = getSaturationAtTemp(input.refrigerantId, Math.max(spec.minTempC, input.tCondC - 0.5));
    dPdT_barK = Math.max(0.02, satPlus.P_bar - satMinus.P_bar);
  } else {
    rho = stCondOut.rho;
    if (stCondOut.muPaS && Number.isFinite(stCondOut.muPaS) && stCondOut.muPaS > 0) {
      mu = stCondOut.muPaS;
      viscositySource = stCondOut.transportSource === 'coolprop' ? 'coolprop' : 'correlacao_estimada';
    } else {
      mu = 1.55e-4;
    }
    const satPlus = getSaturationAtTemp(input.refrigerantId, Math.min(tCritC - 0.2, input.tCondC + 0.5));
    const satMinus = getSaturationAtTemp(input.refrigerantId, Math.max(spec.minTempC, input.tCondC - 0.5));
    dPdT_barK = Math.max(0.02, satPlus.P_bar - satMinus.P_bar);
  }

  const roughnessM = input.material === 'copper_acr' ? 1.5e-6 : 4.5e-5;
  const maxVelocityMS = input.lineType === 'liquid' ? 1.8 : input.lineType === 'suction' ? 20.0 : 24.0;
  const minHorizontalVelocityMS =
    input.lineType === 'liquid' ? 0.25 : input.lineType === 'suction' ? 2.5 : 3.5;
  const minRiserVelocityMS = estimateMinVerticalOilVelocityMS(input.lineType, rho);

  const catalog = PIPE_CATALOG.filter((p) => p.material === input.material);

  const rawCandidates = catalog.map((pipe): PipeCandidateResult => {
    const D = pipe.idMm / 1000;
    const area = (Math.PI * D * D) / 4;
    const velocityMS = massFlowKgS / (Math.max(0.01, rho) * area);
    const reynolds = (rho * velocityMS * D) / Math.max(1e-7, mu);
    const f =
      Number.isFinite(reynolds) && reynolds > 0
        ? frictionFactorHaaland(reynolds, roughnessM / D)
        : Number.NaN;

    const dpPa = f * (equivalentLengthM / D) * 0.5 * rho * velocityMS * velocityMS;
    const pressureDropBar = dpPa / 1e5;
    const pressureDropPer100mBar = (f * (100 / D) * 0.5 * rho * velocityMS * velocityMS) / 1e5;
    const deltaTSatK = pressureDropBar / dPdT_barK;

    const failedCriteria: string[] = [];
    const cautions: string[] = [];

    if (!Number.isFinite(reynolds) || reynolds <= 0) {
      failedCriteria.push('Escoamento inválido (Re <= 0); verifique vazão e propriedades.');
    } else if (reynolds > 2300 && reynolds < 4000) {
      cautions.push(
        `Região de transição laminar-turbulento (Re = ${Math.round(reynolds)}): correlação de Haaland usada como aproximação.`
      );
    }

    if (deltaTSatK > maxDeltaTK) {
      failedCriteria.push(
        `Queda térmica equivalente ΔT_{sat} (${deltaTSatK.toFixed(2)} K) excede o limite (${maxDeltaTK.toFixed(2)} K)`
      );
    }

    if (velocityMS > maxVelocityMS) {
      failedCriteria.push(
        input.lineType === 'liquid'
          ? `Velocidade (${velocityMS.toFixed(2)} m/s) excede limite máximo de ${maxVelocityMS.toFixed(1)} m/s (risco de golpe de aríete/erosão)`
          : `Velocidade (${velocityMS.toFixed(2)} m/s) excede limite máximo de ${maxVelocityMS.toFixed(1)} m/s (ruído e perda localizada elevados)`
      );
    }

    const partLoadVelocityMS = velocityMS * (minPartLoadPct / 100);
    let oilReturn: PipeOilReturnStatus;

    if (input.lineType === 'liquid') {
      oilReturn = {
        evaluated: false,
        fullLoadOk: true,
        partLoadOk: true,
        minRequiredVelocityMS: 0,
        fullLoadVelocityMS: velocityMS,
        partLoadVelocityMS,
        status: 'not_applicable',
        note: 'Linha de líquido miscível/sub-resfriado; critério de arraste vertical não aplicável.',
      };
      if (velocityMS < minHorizontalVelocityMS) {
        cautions.push(
          `Velocidade reduzida (< ${minHorizontalVelocityMS.toFixed(2)} m/s): eleva carga de refrigerante na linha`
        );
      }
    } else if (hasVerticalRiser) {
      const fullLoadOk = velocityMS >= minRiserVelocityMS;
      const partLoadOk = partLoadVelocityMS >= minRiserVelocityMS;
      if (!fullLoadOk) {
        failedCriteria.push(
          `Retorno de óleo comprometido mesmo em 100% carga (${velocityMS.toFixed(2)} m/s < ${minRiserVelocityMS.toFixed(2)} m/s mínimo vertical)`
        );
        oilReturn = {
          evaluated: true,
          fullLoadOk: false,
          partLoadOk: false,
          minRequiredVelocityMS: minRiserVelocityMS,
          fullLoadVelocityMS: velocityMS,
          partLoadVelocityMS,
          status: 'rejected_full_load',
          note: `Insuficiente em plena carga (< ${minRiserVelocityMS.toFixed(1)} m/s).`,
        };
      } else if (!partLoadOk) {
        cautions.push(
          `A ${minPartLoadPct}% de carga (${partLoadVelocityMS.toFixed(2)} m/s < ${minRiserVelocityMS.toFixed(2)} m/s): requer duplo riser com sifão para retorno de óleo`
        );
        oilReturn = {
          evaluated: true,
          fullLoadOk: true,
          partLoadOk: false,
          minRequiredVelocityMS: minRiserVelocityMS,
          fullLoadVelocityMS: velocityMS,
          partLoadVelocityMS,
          status: 'conditional_double_riser',
          note: `OK em 100%; requer duplo riser abaixo de ${Math.round((minRiserVelocityMS / Math.max(0.01, velocityMS)) * 100)}% carga.`,
        };
      } else {
        oilReturn = {
          evaluated: true,
          fullLoadOk: true,
          partLoadOk: true,
          minRequiredVelocityMS: minRiserVelocityMS,
          fullLoadVelocityMS: velocityMS,
          partLoadVelocityMS,
          status: 'ok',
          note: `Atende ao critério preliminar de velocidade até ${minPartLoadPct}% de carga.`,
        };
      }
    } else {
      // Horizontal only
      oilReturn = {
        evaluated: false,
        fullLoadOk: velocityMS >= minHorizontalVelocityMS,
        partLoadOk: partLoadVelocityMS >= minHorizontalVelocityMS,
        minRequiredVelocityMS: minHorizontalVelocityMS,
        fullLoadVelocityMS: velocityMS,
        partLoadVelocityMS,
        status: velocityMS >= minHorizontalVelocityMS ? 'ok' : 'rejected_full_load',
        note:
          velocityMS >= minHorizontalVelocityMS
            ? `Trecho horizontal ≥ ${minHorizontalVelocityMS.toFixed(1)} m/s.`
            : `Trecho horizontal abaixo de ${minHorizontalVelocityMS.toFixed(1)} m/s.`,
      };
      if (velocityMS < minHorizontalVelocityMS) {
        failedCriteria.push(
          `Velocidade horizontal (${velocityMS.toFixed(2)} m/s) abaixo do mínimo (${minHorizontalVelocityMS.toFixed(1)} m/s) com caimento adequado`
        );
      }
    }

    let verdict: PipeVerdict = 'approved';
    let legacyStatus: PipeCandidateResult['status'] = 'acceptable';
    let note = 'Atende aos critérios preliminares de perda de carga, velocidade e retorno de óleo';

    if (failedCriteria.length > 0) {
      verdict = 'rejected';
      legacyStatus =
        deltaTSatK > maxDeltaTK || velocityMS > maxVelocityMS ? 'undersized' : 'oversized';
      note = failedCriteria[0];
    } else if (cautions.length > 0) {
      verdict = 'conditional';
      legacyStatus = 'oversized';
      note = cautions[0];
    }

    return {
      pipe,
      velocityMS,
      reynolds,
      frictionFactor: f,
      pressureDropBar,
      pressureDropPer100mBar,
      deltaTSatK,
      verdict,
      isRecommended: false,
      failedCriteria,
      cautions,
      oilReturn,
      status: legacyStatus,
      note,
    };
  });

  // Strictly pick smallest APPROVED pipe (no failed criteria and no unresolved cautions).
  // If none is strictly approved, check CONDITIONAL (passes mandatory ΔT/vmax/full-load, but needs double riser or has charge caution)
  // NEVER mark a REJECTED pipe as recommended!
  const bestApproved = rawCandidates.find((c) => c.verdict === 'approved') ?? null;

  const candidates = rawCandidates.map((c) => {
    if (bestApproved && c.pipe.label === bestApproved.pipe.label) {
      return {
        ...c,
        isRecommended: true,
        status: 'recommended' as const,
        note: 'Menor bitola que atende aos critérios preliminares (ΔT_{sat}, velocidade e retorno de óleo)',
      };
    }
    return c;
  });

  const recommended = candidates.find((c) => c.isRecommended) ?? null;
  const conditionalCount = candidates.filter((c) => c.verdict === 'conditional').length;

  let recommendationMessage: string;
  if (recommended) {
    recommendationMessage = `Recomendação preliminar: ${recommended.pipe.label} — atende aos critérios preliminares de ΔT_{sat} ≤ ${maxDeltaTK.toFixed(1)} K, velocidade admissível e retorno de óleo.`;
  } else if (conditionalCount > 0) {
    recommendationMessage = `Nenhuma bitola atendeu plenamente sem ressalvas: há ${conditionalCount} opção(ões) condicional(is) na tabela (ex.: necessidade de duplo riser em carga parcial ou velocidade reduzida na linha de líquido).`;
  } else {
    recommendationMessage =
      'Nenhuma bitola do catálogo selecionado atende simultaneamente aos critérios preliminares de perda de carga, velocidade máxima e retorno de óleo. Revise a capacidade por circuito, reduza o comprimento equivalente, divida em ramais paralelos ou altere o material/faixa de ΔT_{sat}.';
  }

  return {
    massFlowKgS,
    fluidDensityKgM3: rho,
    dynamicViscosityPaS: mu,
    viscositySource,
    dPdTBarPerK: dPdT_barK,
    hasAdequateRecommendation: recommended !== null,
    recommendationMessage,
    recommended,
    candidates,
    criteriaSummary: {
      maxDeltaTK,
      maxVelocityMS,
      minHorizontalVelocityMS,
      minRiserVelocityMS,
      minPartLoadPct,
      hasVerticalRiser,
      roughnessMm: roughnessM * 1000,
    },
    hypotheses: [
      'Escoamento monofásico em regime permanente, incompressível no trecho calculado (propriedades avaliadas na condição nominal da linha).',
      `Fator de atrito de Darcy-Weisbach pela aproximação explícita de Haaland (1983) com rugosidade absoluta ε = ${(roughnessM * 1000).toFixed(4)} mm (${input.material === 'copper_acr' ? 'Cobre ACR' : 'Aço Sch 40'}).`,
      'Conversão ΔP → ΔT_{sat} via gradiente local dP/dT da curva de saturação (±0,5 K) no nível de pressão da linha.',
      input.lineType === 'liquid'
        ? 'Linha de líquido assume sub-resfriamento nominal de 3 K na saída do condensador para evitar flash gas antes da válvula.'
        : `Linha de vapor assume ${input.lineType === 'suction' ? 'superaquecimento de 7 K na saída do evaporador' : 'descarga superaquecida a +35 K acima de T_{cond}'}; arraste de óleo vertical avaliado via critério empírico de quantidade de movimento mínima (∝ 1/√ρ).`,
    ],
    references: [
      {
        title: 'Equação de Darcy-Weisbach & Correlação Explícita de Haaland',
        source: 'Haaland, S. E. (1983), Journal of Fluids Engineering, ASME, 105(1), 89–90.',
      },
      {
        title: 'Critérios de ΔT_{sat} equivalente e projeto de linhas de refrigerante',
        source: 'ASHRAE Handbook — Refrigeration (Capítulo: Refrigerant Piping / System Practices).',
      },
      {
        title: 'Retorno de óleo em colunas verticais (risers) e redução de carga',
        source: 'ASHRAE Handbook — Refrigeration (Oil Return in Suction & Discharge Risers; critério empírico escalonado por √ρ para verificação preliminar).',
        note: 'Recomenda-se validar a miscibilidade específica óleo/refrigerante com o fabricante do compressor.',
      },
    ],
  };
}
