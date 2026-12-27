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
    modelReference: 'Polinômios paramétricos aproximados para água líquida (0,1 a 90 °C; inspirados em ASHRAE Fundamentals, não EOS Helmholtz)',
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
    modelReference: 'Correlação polinomial paramétrica aproximada inspirada em Melinder (2007/2010) e ASHRAE (10%–60% massa; -35 a +40 °C)',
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
    modelReference: 'Correlação polinomial paramétrica aproximada inspirada em Melinder (2007/2010) e ASHRAE (10%–60% massa; -30 a +40 °C)',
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
    modelReference: 'Correlação polinomial paramétrica aproximada para salmoura NaCl aquosa (5%–23% massa; -20 a +30 °C · inspirada em Melinder / ASHRAE)',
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
    modelReference: 'Correlação polinomial paramétrica aproximada para salmoura CaCl₂ aquosa (10%–30% massa; -35 a +30 °C · inspirada em Melinder / ASHRAE)',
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
  valid: boolean;
  freezingPointC: number;
  isFrozen: boolean;
  outOfRange: boolean;
  effectiveConcentrationPct: number;
  effectiveTemperatureC: number;
  rangeWarnings: string[];
  modelReference: string;
  isApproximate: boolean;
  densityKgM3: number;
  cpKJKgK: number;
  viscosityMPaS: number; // cP = mPa*s
  kinematicViscosityMm2S: number; // cSt
  thermalConductivityWMK: number;
  prandtl: number;
  velocityMS: number | null;
  reynolds: number | null;
  regime: 'Laminar' | 'Transição' | 'Turbulento' | 'Indefinido';
  pressureDropKPaPerM: number | null;
  heatCapacityRateKWK: number | null; // m_dot * cp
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
  if (!spec) {
    throw new RangeError(`Fluido secundário desconhecido: ${input.fluidId}`);
  }
  if (!Number.isFinite(input.temperatureC)) {
    throw new RangeError('Temperatura de operação inválida (não finita).');
  }
  if (!Number.isFinite(input.concentrationPct)) {
    throw new RangeError('Concentração inválida (não finita).');
  }
  const rangeWarnings: string[] = [];
  let outOfRange = false;
  let valid = true;

  if (
    input.fluidId !== 'water' &&
    (input.concentrationPct < spec.minConcPct || input.concentrationPct > spec.maxConcPct)
  ) {
    outOfRange = true;
    valid = false;
    rangeWarnings.push(
      `Concentração informada (${input.concentrationPct.toFixed(1)}%) fora da faixa validada (${spec.minConcPct}%–${spec.maxConcPct}%); cálculo polinomial avaliado na fronteira.`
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
    valid = false;
    rangeWarnings.push(
      `Temperatura de operação (${T.toFixed(1)} °C) fora do domínio correlacionado (${spec.minTempC} a +${spec.maxTempC} °C); resultado fora da faixa validada.`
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
  if (tEff !== T && !isFrozen) {
    rangeWarnings.push(`Temperatura efetiva ajustada para ${tEff.toFixed(1)} °C para evitar singularidade próxima ao congelamento.`);
  }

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

  if (
    !Number.isFinite(densityKgM3) ||
    !Number.isFinite(cpKJKgK) ||
    !Number.isFinite(viscosityMPaS) ||
    !Number.isFinite(thermalConductivityWMK) ||
    densityKgM3 <= 0 ||
    cpKJKgK <= 0 ||
    viscosityMPaS <= 0 ||
    thermalConductivityWMK <= 0
  ) {
    valid = false;
    outOfRange = true;
    rangeWarnings.push('Polinômio extrapolado produziu propriedade termofísica não positiva ou não finita.');
  } else {
    if (densityKgM3 < 920 || cpKJKgK < 2.0 || viscosityMPaS < 0.3 || thermalConductivityWMK < 0.25) {
      valid = false;
      outOfRange = true;
      rangeWarnings.push('Propriedade termofísica calculada abaixo da faixa física esperada para solução aquosa.');
    }
  }

  const safeRho = Math.max(1, densityKgM3);
  const safeMu = Math.max(1e-6, viscosityMPaS);
  const safeK = Math.max(1e-6, thermalConductivityWMK);
  const muPaS = safeMu * 1e-3;
  const kinematicViscosityMm2S = (muPaS / safeRho) * 1e6;
  const prandtl = (cpKJKgK * 1000 * muPaS) / safeK;

  let velocityMS: number | null = null;
  let reynolds: number | null = null;
  let regime: SecondaryFluidProperties['regime'] = 'Indefinido';
  let pressureDropKPaPerM: number | null = null;
  let heatCapacityRateKWK: number | null = null;

  if (!Number.isFinite(input.pipeIdMm) || input.pipeIdMm <= 0) {
    valid = false;
    rangeWarnings.push('Diâmetro interno da tubulação inválido (deve ser > 0 mm).');
  } else if (!Number.isFinite(input.flowRateM3H) || input.flowRateM3H <= 0) {
    valid = false;
    rangeWarnings.push('Vazão volumétrica inválida (deve ser > 0 m³/h).');
  } else if (isFrozen) {
    valid = false;
    rangeWarnings.push(
      `Fluido abaixo do ponto de congelamento estimado (${freezingPointC.toFixed(1)} °C): propriedades líquidas e perda de carga não válidas.`
    );
  } else if (densityKgM3 > 0 && viscosityMPaS > 0 && cpKJKgK > 0) {
    const dM = input.pipeIdMm / 1000;
    const area = Math.PI * (dM / 2) ** 2;
    const volFlowM3S = input.flowRateM3H / 3600;
    velocityMS = volFlowM3S / area;
    reynolds = (densityKgM3 * velocityMS * dM) / muPaS;

    regime = reynolds < 2300 ? 'Laminar' : reynolds < 4000 ? 'Transição' : 'Turbulento';

    let f: number;
    if (reynolds < 2300) {
      f = 64 / reynolds;
    } else {
      const relRough = 0.000015 / dM;
      const term = Math.pow(relRough / 3.7, 1.11) + 6.9 / reynolds;
      f = Math.pow(-1.8 * Math.log10(term), -2);
    }

    const dpPaPerM = f * (1 / dM) * 0.5 * densityKgM3 * velocityMS * velocityMS;
    pressureDropKPaPerM = dpPaPerM / 1000;
    const massFlowKgS = volFlowM3S * densityKgM3;
    heatCapacityRateKWK = massFlowKgS * cpKJKgK;
  }

  return {
    valid,
    freezingPointC,
    isFrozen,
    outOfRange,
    effectiveConcentrationPct: conc,
    effectiveTemperatureC: tEff,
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
