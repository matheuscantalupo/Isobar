export type SecondaryFluidId = 'water' | 'eg' | 'pg' | 'nacl' | 'cacl2';

export interface SecondaryFluidSpec {
  id: SecondaryFluidId;
  name: string;
  formula: string;
  minConcPct: number;
  maxConcPct: number;
  defaultConcPct: number;
  minTempC: number;
  maxTempC: number;
  modelReference: string;
  description: string;
}

export const SECONDARY_FLUIDS: Record<SecondaryFluidId, SecondaryFluidSpec> = {
  water: {
    id: 'water',
    name: 'Água Pura (H₂O)',
    formula: 'H₂O',
    minConcPct: 0,
    maxConcPct: 0,
    defaultConcPct: 0,
    minTempC: 0.1,
    maxTempC: 90,
    modelReference: 'Polinômios termofísicos para água saturada líquida (0,1 a 90 °C · ASHRAE Fundamentals)',
    description: 'Fluido secundário ideal para chillers e fancoils acima de +4 °C.',
  },
  eg: {
    id: 'eg',
    name: 'Etilenoglicol / Água',
    formula: 'C₂H₆O₂ (aq)',
    minConcPct: 10,
    maxConcPct: 60,
    defaultConcPct: 35,
    minTempC: -35,
    maxTempC: 40,
    modelReference: 'Correlação polinomial inspirada em Melinder (2007/2010) e ASHRAE Fundamentals (10%–60% massa; -35 a +40 °C)',
    description: 'Menor viscosidade e maior condutividade para sistemas industriais sem contato alimentar.',
  },
  pg: {
    id: 'pg',
    name: 'Propilenoglicol / Água',
    formula: 'C₃H₈O₂ (aq)',
    minConcPct: 10,
    maxConcPct: 60,
    defaultConcPct: 35,
    minTempC: -30,
    maxTempC: 40,
    modelReference: 'Correlação polinomial inspirada em Melinder (2007/2010) e ASHRAE Fundamentals (10%–60% massa; -30 a +40 °C)',
    description: 'Fluido atóxico aprovado para processos alimentícios, bebidas e laticínios.',
  },
  nacl: {
    id: 'nacl',
    name: 'Salmoura Cloreto de Sódio (NaCl)',
    formula: 'NaCl (aq)',
    minConcPct: 5,
    maxConcPct: 23,
    defaultConcPct: 18,
    minTempC: -20,
    maxTempC: 30,
    modelReference: 'Correlação polinomial para salmoura NaCl aquosa (5%–23% massa; -20 a +30 °C · Melinder / ASHRAE)',
    description: 'Baixa viscosidade até -21 °C (ponto eutético a 23,3%); requer proteção anticorrosiva.',
  },
  cacl2: {
    id: 'cacl2',
    name: 'Salmoura Cloreto de Cálcio (CaCl₂)',
    formula: 'CaCl₂ (aq)',
    minConcPct: 10,
    maxConcPct: 30,
    defaultConcPct: 26,
    minTempC: -35,
    maxTempC: 30,
    modelReference: 'Correlação polinomial para salmoura CaCl₂ aquosa (10%–30% massa; -35 a +30 °C · Melinder / ASHRAE)',
    description: 'Salmoura clássica para baixas temperaturas industriais até -35 °C.',
  },
};

export const SECONDARY_FLUID_LIST = Object.values(SECONDARY_FLUIDS);

export interface SecondaryFluidInput {
  fluidId: SecondaryFluidId;
  concentrationPct: number;
  temperatureC: number;
  flowRateM3H: number;
  pipeIdMm: number;
}

export interface SecondaryFluidProperties {
  freezingPointC: number;
  isFrozen: boolean;
  outOfRange: boolean;
  rangeWarnings: string[];
  modelReference: string;
  isApproximate: boolean;
  densityKgM3: number;
  cpKJKgK: number;
  viscosityMPaS: number; // cP = mPa*s
  kinematicViscosityMm2S: number; // cSt
  thermalConductivityWMK: number;
  prandtl: number;
  velocityMS: number;
  reynolds: number;
  regime: 'Laminar' | 'Transição' | 'Turbulento';
  pressureDropKPaPerM: number;
  heatCapacityRateKWK: number; // m_dot * cp
}

export interface SecondaryFluidCurvePoint {
  temperatureC: number;
  densityKgM3: number;
  cpKJKgK: number;
  viscosityMPaS: number;
  thermalConductivityWMK: number;
}

export function getFreezingPointC(
  fluidId: SecondaryFluidId,
  concPct: number
): number {
  const c = Math.max(0, concPct);
  switch (fluidId) {
    case 'water':
      return 0;
    case 'eg': {
      const w = Math.min(60, c);
      return -(0.28 * w + 0.0115 * w * w);
    }
    case 'pg': {
      const w = Math.min(60, c);
      return -(0.24 * w + 0.0095 * w * w);
    }
    case 'nacl': {
      const w = Math.min(23.3, c);
      return -(0.54 * w + 0.016 * w * w);
    }
    case 'cacl2': {
      const w = Math.min(30, c);
      return -(0.35 * w + 0.036 * w * w);
    }
  }
}

export function computeSecondaryFluidProperties(
  input: SecondaryFluidInput
): SecondaryFluidProperties {
  const spec = SECONDARY_FLUIDS[input.fluidId];
  const rangeWarnings: string[] = [];
  let outOfRange = false;

  if (
    input.fluidId !== 'water' &&
    (input.concentrationPct < spec.minConcPct || input.concentrationPct > spec.maxConcPct)
  ) {
    outOfRange = true;
    rangeWarnings.push(
      `Concentração informada (${input.concentrationPct.toFixed(1)}%) fora da faixa validada (${spec.minConcPct}%–${spec.maxConcPct}%); aplicada limitação de fronteira.`
    );
  }

  const conc =
    input.fluidId === 'water'
      ? 0
      : Math.min(spec.maxConcPct, Math.max(spec.minConcPct, input.concentrationPct));
  const w = conc / 100;
  const T = input.temperatureC;

  if (T < spec.minTempC || T > spec.maxTempC) {
    outOfRange = true;
    rangeWarnings.push(
      `Temperatura de operação (${T.toFixed(1)} °C) fora do domínio correlacionado (${spec.minTempC} a +${spec.maxTempC} °C); resultado extrapolado.`
    );
  }

  const freezingPointC = getFreezingPointC(input.fluidId, conc);
  const isFrozen = T <= freezingPointC;

  if (!isFrozen && T <= freezingPointC + 3) {
    rangeWarnings.push(
      `Margem de segurança térmica estreita: temperatura a ${(T - freezingPointC).toFixed(1)} K do ponto de congelamento (${freezingPointC.toFixed(1)} °C).`
    );
  }

  const tEff = Math.max(freezingPointC + 0.5, T);

  // Base water correlations (0..90 °C)
  const rhoW = 1000 - 0.0045 * Math.pow(tEff - 4, 2);
  const cpW = 4.217 - 0.0022 * tEff + 0.00003 * tEff * tEff;
  const muW = 1.792 * Math.exp(-0.032 * tEff + 0.00022 * tEff * tEff); // mPa*s
  const kW = 0.561 + 0.0019 * tEff - 0.000008 * tEff * tEff;

  let densityKgM3 = rhoW;
  let cpKJKgK = cpW;
  let viscosityMPaS = muW;
  let thermalConductivityWMK = kW;

  if (input.fluidId === 'eg') {
    densityKgM3 = rhoW * (1 + 0.145 * w) - 0.42 * w * tEff;
    cpKJKgK = cpW * (1 - 0.41 * w) + 0.0045 * w * tEff;
    viscosityMPaS = muW * Math.exp(2.85 * w + 2.4 * w * w - 0.018 * w * tEff);
    thermalConductivityWMK = kW * (1 - 0.52 * w + 0.0012 * w * tEff);
  } else if (input.fluidId === 'pg') {
    densityKgM3 = rhoW * (1 + 0.055 * w) - 0.48 * w * tEff;
    cpKJKgK = cpW * (1 - 0.34 * w) + 0.0048 * w * tEff;
    viscosityMPaS = muW * Math.exp(3.75 * w + 3.4 * w * w - 0.025 * w * tEff);
    thermalConductivityWMK = kW * (1 - 0.57 * w + 0.0011 * w * tEff);
  } else if (input.fluidId === 'nacl') {
    densityKgM3 = rhoW + 720 * w - 0.25 * w * tEff;
    cpKJKgK = cpW * (1 - 1.05 * w + 0.35 * w * w);
    viscosityMPaS = muW * (1 + 1.9 * w + 6.5 * w * w);
    thermalConductivityWMK = kW * (1 - 0.25 * w);
  } else if (input.fluidId === 'cacl2') {
    densityKgM3 = rhoW + 860 * w - 0.28 * w * tEff;
    cpKJKgK = cpW * (1 - 1.25 * w + 0.45 * w * w);
    viscosityMPaS = muW * (1 + 2.3 * w + 12.0 * w * w);
    thermalConductivityWMK = kW * (1 - 0.28 * w);
  }

  densityKgM3 = Math.max(920, densityKgM3);
  cpKJKgK = Math.max(2.0, cpKJKgK);
  viscosityMPaS = Math.max(0.3, viscosityMPaS);
  thermalConductivityWMK = Math.max(0.25, thermalConductivityWMK);

  const muPaS = viscosityMPaS * 1e-3;
  const kinematicViscosityMm2S = (muPaS / densityKgM3) * 1e6;
  const prandtl = (cpKJKgK * 1000 * muPaS) / thermalConductivityWMK;

  const dM = Math.max(0.006, input.pipeIdMm / 1000);
  const area = Math.PI * (dM / 2) ** 2;
  const volFlowM3S = Math.max(0.00001, input.flowRateM3H / 3600);
  const velocityMS = volFlowM3S / area;
  const reynolds = (densityKgM3 * velocityMS * dM) / muPaS;

  const regime: SecondaryFluidProperties['regime'] =
    reynolds < 2300 ? 'Laminar' : reynolds < 4000 ? 'Transição' : 'Turbulento';

  let f = 0.025;
  if (reynolds < 2300) {
    f = 64 / Math.max(10, reynolds);
  } else {
    const relRough = 0.000015 / dM;
    const term = Math.pow(relRough / 3.7, 1.11) + 6.9 / reynolds;
    f = Math.pow(-1.8 * Math.log10(term), -2);
  }

  const dpPaPerM = f * (1 / dM) * 0.5 * densityKgM3 * velocityMS * velocityMS;
  const pressureDropKPaPerM = dpPaPerM / 1000;
  const massFlowKgS = volFlowM3S * densityKgM3;
  const heatCapacityRateKWK = massFlowKgS * cpKJKgK;

  return {
    freezingPointC,
    isFrozen,
    outOfRange,
    rangeWarnings,
    modelReference: spec.modelReference,
    isApproximate: true, // Parametric engineering polynomials (not full Helmholtz EOS for aqueous mixtures)
    densityKgM3,
    cpKJKgK,
    viscosityMPaS,
    kinematicViscosityMm2S,
    thermalConductivityWMK,
    prandtl,
    velocityMS,
    reynolds,
    regime,
    pressureDropKPaPerM,
    heatCapacityRateKWK,
  };
}

export function generateSecondaryFluidCurve(
  fluidId: SecondaryFluidId,
  concentrationPct: number
): SecondaryFluidCurvePoint[] {
  const spec = SECONDARY_FLUIDS[fluidId];
  const freezeC = getFreezingPointC(fluidId, concentrationPct);
  const startT = Math.max(spec.minTempC, Math.ceil(freezeC + 1));
  const endT = Math.min(40, spec.maxTempC);
  const pts: SecondaryFluidCurvePoint[] = [];
  for (let t = startT; t <= endT; t += 2.5) {
    const props = computeSecondaryFluidProperties({
      fluidId,
      concentrationPct,
      temperatureC: t,
      flowRateM3H: 5,
      pipeIdMm: 35,
    });
    pts.push({
      temperatureC: t,
      densityKgM3: props.densityKgM3,
      cpKJKgK: props.cpKJKgK,
      viscosityMPaS: props.viscosityMPaS,
      thermalConductivityWMK: props.thermalConductivityWMK,
    });
  }
  return pts;
}
