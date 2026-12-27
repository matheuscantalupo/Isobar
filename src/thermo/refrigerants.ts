import {
  cpSaturationAtPressure,
  cpSaturationAtTemp,
  cpStateFromPT,
  cpStateFromPh,
  cpStateFromPs,
  getFluidCompatibility,
  isCoolPropReady,
  subscribeCoolPropStatus,
  ThermoEngineId,
} from './coolpropEngine';

export type SafetyClass = 'A1' | 'A2L' | 'A3' | 'B2L';

export const GWP_METHODOLOGY_SOURCE = 'IPCC AR4 (100 anos)';
export const GWP_METHODOLOGY_NOTE =
  'Valores GWP₁₀₀ padronizados no IPCC AR4 (horizonte de 100 anos) para compatibilidade regulatória com bases legadas. Edições IPCC AR5/AR6 reportam valores distintos — em particular para HFOs como R1234yf (AR4: 4; AR5/AR6: < 1) e R1234ze(E) (AR4: 7; AR5/AR6: ~1).';

export interface RefrigerantSpec {
  id: string;
  name: string;
  formula: string;
  molarMass: number; // g/mol
  Tc: number; // K
  Pc: number; // bar
  rhoc: number; // kg/m3
  omega: number; // acentric factor
  zra: number; // Rackett compressibility parameter
  nbpC: number; // Normal boiling point °C
  minTempC: number; // Minimum valid temp °C
  safetyClass: SafetyClass;
  gwp: number;
  gwpSource: string;
  odp: number;
  glideK: number; // Approximate temperature glide at 1 atm
  // Ideal gas heat capacity polynomial Cp_ig [kJ/(kg*K)] = c0 + c1*(T/100) + c2*(T/100)^2
  cpIg: [number, number, number];
  // Liquid heat capacity tuning factor around 273.15 K [kJ/(kg*K)]
  cpLiq0: number;
  category: 'HFC' | 'HFO' | 'HCFC' | 'Natural' | 'Blend';
  description: string;
}

export interface SaturationState {
  T_C: number;
  T_K: number;
  P_bar: number;
  T_bubble_C?: number;
  T_dew_C?: number;
  glideK?: number;
  hf: number; // kJ/kg (IIR: 200 at 0°C)
  hg: number; // kJ/kg
  hfg: number; // kJ/kg
  sf: number; // kJ/(kg*K) (IIR: 1.0 at 0°C)
  sg: number; // kJ/(kg*K)
  vf: number; // m3/kg
  vg: number; // m3/kg
  rhof: number; // kg/m3
  rhog: number; // kg/m3
  cpLiq?: number;
  cpVap?: number;
  muLiqPaS?: number;
  muVapPaS?: number;
  kLiqWMK?: number;
  kVapWMK?: number;
  liquidMoleFractions?: number[] | null;
  vaporMoleFractions?: number[] | null;
  engineUsed: ThermoEngineId;
  engineLabel: string;
  transportSource: 'coolprop' | 'correlacao_estimada';
  isApproximate: boolean;
  validationNotice?: string;
}

export interface ThermoState {
  T_C: number;
  T_K: number;
  P_bar: number;
  h: number; // kJ/kg
  s: number; // kJ/(kg*K)
  v: number; // m3/kg
  rho: number; // kg/m3
  x: number | null; // Quality 0..1 in two-phase, null outside
  phase: 'subcooled' | 'saturated' | 'superheated' | 'supercritical';
  T_sat_C: number | null;
  T_bubble_C?: number | null;
  T_dew_C?: number | null;
  glideK?: number;
  cp?: number; // kJ/(kg*K)
  muPaS?: number; // Pa*s
  kWMK?: number; // W/(m*K)
  prandtl?: number;
  speedSoundMS?: number;
  liquidMoleFractions?: number[] | null;
  vaporMoleFractions?: number[] | null;
  engineUsed: ThermoEngineId;
  engineLabel: string;
  transportSource: 'coolprop' | 'correlacao_estimada';
  isApproximate: boolean;
  validationNotice?: string;
}

const RAW_REFRIGERANTS: Record<string, Omit<RefrigerantSpec, 'gwpSource'>> = {
  R134a: {
    id: 'R134a',
    name: 'R134a (1,1,1,2-Tetrafluoroetano)',
    formula: 'CF₃CH₂F',
    molarMass: 102.032,
    Tc: 374.21,
    Pc: 40.593,
    rhoc: 511.9,
    omega: 0.3268,
    zra: 0.2602,
    nbpC: -26.07,
    minTempC: -60,
    safetyClass: 'A1',
    gwp: 1430,
    odp: 0,
    glideK: 0,
    cpIg: [0.365, 0.220, -0.016],
    cpLiq0: 1.34,
    category: 'HFC',
    description: 'Fluido padrão para refrigeração comercial média temperatura, chillers e automotivo.',
  },
  R22: {
    id: 'R22',
    name: 'R22 (Clorodifluorometano)',
    formula: 'CHClF₂',
    molarMass: 86.468,
    Tc: 369.295,
    Pc: 49.90,
    rhoc: 523.84,
    omega: 0.2208,
    zra: 0.2685,
    nbpC: -40.81,
    minTempC: -75,
    safetyClass: 'A1',
    gwp: 1810,
    odp: 0.055,
    glideK: 0,
    cpIg: [0.390, 0.110, -0.006],
    cpLiq0: 1.17,
    category: 'HCFC',
    description: 'HCFC clássico de referência em climatização e refrigeração legada (em substituição/retrofit).',
  },
  R410A: {
    id: 'R410A',
    name: 'R410A (Mistura Quase-Azeotrópica R32/R125)',
    formula: 'CH₂F₂ / CHF₂CF₃ (50/50)',
    molarMass: 72.585,
    Tc: 344.49,
    Pc: 49.012,
    rhoc: 459.5,
    omega: 0.296,
    zra: 0.2585,
    nbpC: -51.44,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 2088,
    odp: 0,
    glideK: 0.1,
    cpIg: [0.395, 0.215, -0.014],
    cpLiq0: 1.48,
    category: 'Blend',
    description: 'Alta pressão volumétrica para ar condicionado residencial, VRF e bombas de calor.',
  },
  R32: {
    id: 'R32',
    name: 'R32 (Difluorometano)',
    formula: 'CH₂F₂',
    molarMass: 52.024,
    Tc: 351.26,
    Pc: 57.82,
    rhoc: 424.0,
    omega: 0.2769,
    zra: 0.244,
    nbpC: -51.65,
    minTempC: -75,
    safetyClass: 'A2L',
    gwp: 675,
    odp: 0,
    glideK: 0,
    cpIg: [0.515, 0.175, -0.008],
    cpLiq0: 1.72,
    category: 'HFC',
    description: 'Substituto de menor GWP para R410A em climatização e bombas de calor modernas.',
  },
  R404A: {
    id: 'R404A',
    name: 'R404A (R125/R143a/R134a)',
    formula: 'Mistura 44/52/4%',
    molarMass: 97.604,
    Tc: 345.2,
    Pc: 37.289,
    rhoc: 486.5,
    omega: 0.335,
    zra: 0.259,
    nbpC: -46.22,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 3922,
    odp: 0,
    glideK: 0.5,
    cpIg: [0.360, 0.225, -0.015],
    cpLiq0: 1.38,
    category: 'Blend',
    description: 'Baixa e média temperatura em supermercados e câmaras frigoríficas comerciais.',
  },
  R290: {
    id: 'R290',
    name: 'R290 (Propano Grau Refrigerante)',
    formula: 'C₃H₈',
    molarMass: 44.096,
    Tc: 369.89,
    Pc: 42.512,
    rhoc: 220.48,
    omega: 0.1521,
    zra: 0.2763,
    nbpC: -42.11,
    minTempC: -80,
    safetyClass: 'A3',
    gwp: 3,
    odp: 0,
    glideK: 0,
    cpIg: [0.640, 0.425, -0.026],
    cpLiq0: 2.38,
    category: 'Natural',
    description: 'Hidrocarboneto natural de altíssimo desempenho termodinâmico e GWP ultrabaixo.',
  },
  R717: {
    id: 'R717',
    name: 'R717 (Amônia Anidra)',
    formula: 'NH₃',
    molarMass: 17.031,
    Tc: 405.4,
    Pc: 113.33,
    rhoc: 225.0,
    omega: 0.256,
    zra: 0.246,
    nbpC: -33.33,
    minTempC: -65,
    safetyClass: 'B2L',
    gwp: 0,
    odp: 0,
    glideK: 0,
    cpIg: [1.62, 0.230, -0.005],
    cpLiq0: 4.62,
    category: 'Natural',
    description: 'Padrão ouro em refrigeração industrial de grande porte pelo altíssimo calor latente.',
  },
  R744: {
    id: 'R744',
    name: 'R744 (Dióxido de Carbono — CO₂)',
    formula: 'CO₂',
    molarMass: 44.01,
    Tc: 304.128,
    Pc: 73.773,
    rhoc: 467.6,
    omega: 0.2239,
    zra: 0.2735,
    nbpC: -56.56,
    minTempC: -55,
    safetyClass: 'A1',
    gwp: 1,
    odp: 0,
    glideK: 0,
    cpIg: [0.512, 0.145, -0.012],
    cpLiq0: 2.45,
    category: 'Natural',
    description: 'Refrigerante natural transcrítico e subcrítico para sistemas booster e bombas de calor.',
  },
  R1234yf: {
    id: 'R1234yf',
    name: 'R1234yf (2,3,3,3-Tetrafluoropropeno)',
    formula: 'CF₃CF=CH₂',
    molarMass: 114.042,
    Tc: 367.85,
    Pc: 33.822,
    rhoc: 475.55,
    omega: 0.276,
    zra: 0.264,
    nbpC: -29.48,
    minTempC: -60,
    safetyClass: 'A2L',
    gwp: 4,
    odp: 0,
    glideK: 0,
    cpIg: [0.390, 0.215, -0.015],
    cpLiq0: 1.28,
    category: 'HFO',
    description:
      'HFO de 4ª geração de baixíssimo GWP (AR4: 4; AR5/AR6: < 1) para substituição direta de R134a.',
  },
  R1234ze: {
    id: 'R1234ze',
    name: 'R1234ze(E) (trans-1,3,3,3-Tetrafluoropropeno)',
    formula: 'CHF=CHCF₃',
    molarMass: 114.042,
    Tc: 382.52,
    Pc: 36.349,
    rhoc: 489.24,
    omega: 0.313,
    zra: 0.261,
    nbpC: -18.97,
    minTempC: -55,
    safetyClass: 'A2L',
    gwp: 7,
    odp: 0,
    glideK: 0,
    cpIg: [0.385, 0.212, -0.014],
    cpLiq0: 1.31,
    category: 'HFO',
    description: 'HFO de baixíssimo GWP amplamente usado em chillers centrífugos, parafuso e bombas de calor.',
  },
  R407C: {
    id: 'R407C',
    name: 'R407C (R32/R125/R134a)',
    formula: 'Mistura 23/25/52%',
    molarMass: 86.204,
    Tc: 359.35,
    Pc: 46.298,
    rhoc: 484.2,
    omega: 0.262,
    zra: 0.262,
    nbpC: -43.63,
    minTempC: -65,
    safetyClass: 'A1',
    gwp: 1774,
    odp: 0,
    glideK: 6.1,
    cpIg: [0.395, 0.205, -0.014],
    cpLiq0: 1.41,
    category: 'Blend',
    description: 'Mistura zeotrópica de retrofit para R22 em ar-condicionado e chillers (glide ~6 K).',
  },
  R448A: {
    id: 'R448A',
    name: 'R448A (Solstice N40)',
    formula: 'R32/125/1234yf/134a/1234ze',
    molarMass: 86.28,
    Tc: 355.85,
    Pc: 46.60,
    rhoc: 480.0,
    omega: 0.295,
    zra: 0.261,
    nbpC: -45.9,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 1387,
    odp: 0,
    glideK: 4.5,
    cpIg: [0.405, 0.200, -0.013],
    cpLiq0: 1.43,
    category: 'Blend',
    description: 'Blend HFO/HFC A1 para substituição de R404A/R22 em supermercados com menor GWP.',
  },
  R449A: {
    id: 'R449A',
    name: 'R449A (Opteon XP40)',
    formula: 'R32/125/1234yf/134a',
    molarMass: 87.21,
    Tc: 354.65,
    Pc: 44.47,
    rhoc: 478.0,
    omega: 0.305,
    zra: 0.260,
    nbpC: -46.0,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 1397,
    odp: 0,
    glideK: 4.2,
    cpIg: [0.400, 0.202, -0.013],
    cpLiq0: 1.42,
    category: 'Blend',
    description: 'Substituto A1 de alta eficiência para R404A e R507A em média e baixa temperatura.',
  },
  R507A: {
    id: 'R507A',
    name: 'R507A (Mistura Azeotrópica R125/R143a)',
    formula: 'CHF₂CF₃ / CH₃CF₃ (50/50)',
    molarMass: 98.859,
    Tc: 343.77,
    Pc: 37.05,
    rhoc: 490.8,
    omega: 0.338,
    zra: 0.258,
    nbpC: -46.74,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 3985,
    odp: 0,
    glideK: 0,
    cpIg: [0.355, 0.228, -0.015],
    cpLiq0: 1.39,
    category: 'Blend',
    description: 'Mistura azeotrópica clássica de baixa temperatura para túneis e câmaras de congelados.',
  },
  R454B: {
    id: 'R454B',
    name: 'R454B (Opteon XL41)',
    formula: 'R32 / R1234yf (68.9/31.1%)',
    molarMass: 62.61,
    Tc: 351.25,
    Pc: 52.67,
    rhoc: 448.0,
    omega: 0.278,
    zra: 0.253,
    nbpC: -50.9,
    minTempC: -70,
    safetyClass: 'A2L',
    gwp: 466,
    odp: 0,
    glideK: 1.3,
    cpIg: [0.470, 0.188, -0.010],
    cpLiq0: 1.58,
    category: 'Blend',
    description: 'Substituto de baixo GWP para R410A em chillers, VRF e bombas de calor.',
  },
  R513A: {
    id: 'R513A',
    name: 'R513A (Opteon XP10)',
    formula: 'R1234yf / R134a (56/44%)',
    molarMass: 108.4,
    Tc: 369.65,
    Pc: 37.66,
    rhoc: 496.0,
    omega: 0.305,
    zra: 0.262,
    nbpC: -29.2,
    minTempC: -60,
    safetyClass: 'A1',
    gwp: 631,
    odp: 0,
    glideK: 0,
    cpIg: [0.378, 0.216, -0.015],
    cpLiq0: 1.31,
    category: 'Blend',
    description: 'Mistura azeotrópica A1 de médio GWP para substituição direta do R134a em chillers.',
  },
  R600a: {
    id: 'R600a',
    name: 'R600a (Isobutano)',
    formula: 'CH(CH₃)₃',
    molarMass: 58.122,
    Tc: 407.81,
    Pc: 36.29,
    rhoc: 225.5,
    omega: 0.184,
    zra: 0.275,
    nbpC: -11.75,
    minTempC: -70,
    safetyClass: 'A3',
    gwp: 3,
    odp: 0,
    glideK: 0,
    cpIg: [0.585, 0.395, -0.022],
    cpLiq0: 2.30,
    category: 'Natural',
    description: 'Hidrocarboneto natural de baixíssimo GWP padrão em refrigeração doméstica e expositores.',
  },
  R1270: {
    id: 'R1270',
    name: 'R1270 (Propeno / Propileno)',
    formula: 'C₃H₆',
    molarMass: 42.08,
    Tc: 364.21,
    Pc: 45.55,
    rhoc: 229.6,
    omega: 0.146,
    zra: 0.278,
    nbpC: -47.62,
    minTempC: -80,
    safetyClass: 'A3',
    gwp: 2,
    odp: 0,
    glideK: 0,
    cpIg: [0.610, 0.375, -0.020],
    cpLiq0: 2.34,
    category: 'Natural',
    description: 'Refrigerante natural de alta capacidade volumétrica próximo ao R22/R404A.',
  },
  R452A: {
    id: 'R452A',
    name: 'R452A (Opteon XP44)',
    formula: 'R32 / R125 / R1234yf (11/59/30%)',
    molarMass: 103.5,
    Tc: 348.05,
    Pc: 40.02,
    rhoc: 495.0,
    omega: 0.328,
    zra: 0.260,
    nbpC: -47.0,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 2140,
    odp: 0,
    glideK: 3.7,
    cpIg: [0.382, 0.214, -0.014],
    cpLiq0: 1.36,
    category: 'Blend',
    description: 'Substituto A1 para transporte refrigerado e baixa temperatura em R404A com menor temperatura de descarga.',
  },
  R407F: {
    id: 'R407F',
    name: 'R407F (Performax LT)',
    formula: 'R32 / R125 / R134a (30/30/40%)',
    molarMass: 82.06,
    Tc: 355.8,
    Pc: 47.54,
    rhoc: 475.0,
    omega: 0.282,
    zra: 0.260,
    nbpC: -46.1,
    minTempC: -70,
    safetyClass: 'A1',
    gwp: 1825,
    odp: 0,
    glideK: 6.4,
    cpIg: [0.408, 0.205, -0.013],
    cpLiq0: 1.44,
    category: 'Blend',
    description: 'Mistura zeotrópica de alta eficiência para supermercados e câmaras comerciais.',
  },
  R1233zd: {
    id: 'R1233zd',
    name: 'R1233zd(E) (Solstice zd)',
    formula: 'CF₃CH=CHCl',
    molarMass: 130.5,
    Tc: 439.6,
    Pc: 36.24,
    rhoc: 480.2,
    omega: 0.303,
    zra: 0.264,
    nbpC: 18.26,
    minTempC: -20,
    safetyClass: 'A1',
    gwp: 1,
    odp: 0.00034,
    glideK: 0,
    cpIg: [0.415, 0.195, -0.011],
    cpLiq0: 1.24,
    category: 'HFO',
    description: 'HFO de baixa pressão e GWP ~1 para chillers centrífugos, bombas de calor de alta temperatura e ciclos ORC.',
  },
  R245fa: {
    id: 'R245fa',
    name: 'R245fa (Pentafluoropropano)',
    formula: 'CF₃CH₂CHF₂',
    molarMass: 134.05,
    Tc: 427.16,
    Pc: 36.51,
    rhoc: 516.08,
    omega: 0.378,
    zra: 0.261,
    nbpC: 15.14,
    minTempC: -25,
    safetyClass: 'A1',
    gwp: 1030,
    odp: 0,
    glideK: 0,
    cpIg: [0.430, 0.210, -0.013],
    cpLiq0: 1.32,
    category: 'HFC',
    description: 'Fluido clássico para bombas de calor industriais de alta temperatura e recuperação de calor (ORC).',
  },
};

export const REFRIGERANTS: Record<string, RefrigerantSpec> = Object.fromEntries(
  Object.entries(RAW_REFRIGERANTS).map(([id, spec]) => [
    id,
    { ...spec, gwpSource: GWP_METHODOLOGY_SOURCE },
  ])
);

export const REFRIGERANT_LIST = Object.values(REFRIGERANTS);

const R_UNIVERSAL = 8.314462618; // kJ/(kmol*K)

function getSpec(refId: string): RefrigerantSpec {
  const spec = REFRIGERANTS[refId];
  if (!spec) {
    throw new Error(`Refrigerante desconhecido: ${refId}`);
  }
  return spec;
}

/**
 * Specific gas constant R [kJ/(kg*K)]
 */
export function getRSpecific(spec: RefrigerantSpec): number {
  return R_UNIVERSAL / spec.molarMass;
}

/**
 * Ideal gas isobaric specific heat cp_ig [kJ/(kg*K)] at T_K
 */
export function cpIdealGas(spec: RefrigerantSpec, T_K: number): number {
  const x = T_K / 100;
  const [c0, c1, c2] = spec.cpIg;
  return Math.max(0.25, c0 + c1 * x + c2 * x * x);
}

/**
 * Integral of cp_ig dT from T1 to T2 [kJ/kg]
 */
function integralCpIg(spec: RefrigerantSpec, T1: number, T2: number): number {
  const [c0, c1, c2] = spec.cpIg;
  const F = (T: number) => {
    const x = T / 100;
    return 100 * (c0 * x + (c1 / 2) * x * x + (c2 / 3) * x * x * x);
  };
  return F(T2) - F(T1);
}

/**
 * Integral of (cp_ig / T) dT from T1 to T2 [kJ/(kg*K)]
 */
function integralCpIgOverT(spec: RefrigerantSpec, T1: number, T2: number): number {
  const [c0, c1, c2] = spec.cpIg;
  const F = (T: number) => {
    const x = T / 100;
    return c0 * Math.log(T) + c1 * x + (c2 / 2) * x * x;
  };
  return F(T2) - F(T1);
}

/**
 * Ambrose-Walton vapor pressure equation [bar] and derivative dP/dT [bar/K]
 */
export function saturationPressureAndDeriv(
  spec: RefrigerantSpec,
  T_K: number
): { P_bar: number; dPdT_barK: number } {
  const Tr = Math.min(0.9995, Math.max(0.25, T_K / spec.Tc));
  const tau = 1 - Tr;

  const f0 =
    (-5.97616 * tau +
      1.29874 * Math.pow(tau, 1.5) -
      0.60394 * Math.pow(tau, 2.5) -
      1.06841 * Math.pow(tau, 5)) /
    Tr;

  const f1 =
    (-5.03365 * tau +
      1.11505 * Math.pow(tau, 1.5) -
      5.41217 * Math.pow(tau, 2.5) -
      7.46628 * Math.pow(tau, 5)) /
    Tr;

  const lnPr = f0 + spec.omega * f1;
  const P_bar = spec.Pc * Math.exp(lnPr);

  // Analytical derivative d(lnPr)/dTr
  const g0 =
    -5.97616 * tau +
    1.29874 * Math.pow(tau, 1.5) -
    0.60394 * Math.pow(tau, 2.5) -
    1.06841 * Math.pow(tau, 5);
  const dg0_dtau =
    -5.97616 +
    1.5 * 1.29874 * Math.pow(tau, 0.5) -
    2.5 * 0.60394 * Math.pow(tau, 1.5) -
    5 * 1.06841 * Math.pow(tau, 4);
  const df0_dTr = (-dg0_dtau * Tr - g0) / (Tr * Tr);

  const g1 =
    -5.03365 * tau +
    1.11505 * Math.pow(tau, 1.5) -
    5.41217 * Math.pow(tau, 2.5) -
    7.46628 * Math.pow(tau, 5);
  const dg1_dtau =
    -5.03365 +
    1.5 * 1.11505 * Math.pow(tau, 0.5) -
    2.5 * 5.41217 * Math.pow(tau, 1.5) -
    5 * 7.46628 * Math.pow(tau, 4);
  const df1_dTr = (-dg1_dtau * Tr - g1) / (Tr * Tr);

  const dlnPr_dTr = df0_dTr + spec.omega * df1_dTr;
  const dPdT_barK = (P_bar * dlnPr_dTr) / spec.Tc;

  return { P_bar, dPdT_barK };
}

export function validateSaturationTemp(spec: RefrigerantSpec, T_C: number): void {
  if (!Number.isFinite(T_C)) {
    throw new RangeError(`Temperatura de saturação inválida (não finita) para ${spec.id}.`);
  }
  const tCritC = spec.Tc - 273.15;
  if (T_C >= tCritC) {
    throw new RangeError(
      `Temperatura (${T_C.toFixed(2)} °C) igual ou superior à crítica de ${spec.id} (T_crit = ${tCritC.toFixed(2)} °C): não existe equilíbrio líquido-vapor convencional.`
    );
  }
  if (T_C < spec.minTempC) {
    throw new RangeError(
      `Temperatura (${T_C.toFixed(2)} °C) abaixo do domínio suportado para ${spec.id} (T_mín = ${spec.minTempC.toFixed(1)} °C).`
    );
  }
}

export function getMinSaturationPressureBar(spec: RefrigerantSpec): number {
  const pMinEst = saturationPressureAndDeriv(spec, spec.minTempC + 273.15).P_bar;
  return Math.max(0.01, pMinEst * 0.85);
}

export function validateSaturationPressure(spec: RefrigerantSpec, P_bar: number): void {
  if (!Number.isFinite(P_bar)) {
    throw new RangeError(`Pressão de saturação inválida (não finita) para ${spec.id}.`);
  }
  if (P_bar <= 0) {
    throw new RangeError(
      `Pressão de saturação inválida (${P_bar} bar) para ${spec.id}: esperado P > 0 bar.`
    );
  }
  if (P_bar >= spec.Pc) {
    throw new RangeError(
      `Pressão (${P_bar.toFixed(3)} bar) igual ou superior à crítica de ${spec.id} (P_crit = ${spec.Pc.toFixed(3)} bar): não existe equilíbrio líquido-vapor convencional.`
    );
  }
  const pMinBar = getMinSaturationPressureBar(spec);
  if (P_bar < pMinBar) {
    throw new RangeError(
      `Pressão (${P_bar.toFixed(4)} bar) abaixo do domínio de saturação suportado para ${spec.id} (P_mín ≈ ${pMinBar.toFixed(4)} bar em ${spec.minTempC.toFixed(0)} °C).`
    );
  }
}

export function saturationPressureBar(refId: string, T_C: number): number {
  const spec = getSpec(refId);
  validateSaturationTemp(spec, T_C);
  if (isCoolPropReady()) {
    const cp = getSaturationAtTempCached(refId, T_C);
    if (cp && !cp.isApproximate) return cp.P_bar;
  }
  return saturationPressureAndDeriv(spec, T_C + 273.15).P_bar;
}

/**
 * Inverse of saturation pressure via CoolProp PQ or bisection [°C]
 */
export function saturationTemperatureC(refId: string, P_bar: number): number {
  const spec = getSpec(refId);
  validateSaturationPressure(spec, P_bar);

  if (isCoolPropReady()) {
    const cp = getSaturationAtPressureCached(refId, P_bar);
    if (cp && !cp.isApproximate) return cp.T_C;
  }

  let lo = Math.max(-130, spec.minTempC - 10);
  let hi = spec.Tc - 273.15 - 0.001;
  for (let i = 0; i < 56; i++) {
    const mid = 0.5 * (lo + hi);
    const pMid = saturationPressureAndDeriv(spec, mid + 273.15).P_bar;
    if (pMid < P_bar) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Peng-Robinson EOS compressibility factor Z, specific volume v [m3/kg],
 * enthalpy departure (h - h_ig) [kJ/kg], entropy departure (s - s_ig) [kJ/(kg*K)]
 */
function pengRobinsonGas(
  spec: RefrigerantSpec,
  T_K: number,
  P_bar: number,
  phaseRoot: 'vapor' | 'liquid' = 'vapor'
): { Z: number; v: number; hDep: number; sDep: number } {
  const R_mass = getRSpecific(spec); // kJ/(kg*K)
  const R_bar = 0.083144626; // (bar * m3) / (kmol * K)
  const P = Math.max(1e-4, P_bar);
  const T = Math.max(100, T_K);

  const kappa = 0.37464 + 1.54226 * spec.omega - 0.26992 * spec.omega * spec.omega;
  const Tr = T / spec.Tc;
  const sqrtTr = Math.sqrt(Tr);
  const alpha = Math.pow(1 + kappa * (1 - sqrtTr), 2);
  const dalpha_dT =
    -kappa * (1 + kappa * (1 - sqrtTr)) / Math.sqrt(T * spec.Tc);

  const a_c = 0.45724 * (R_bar * R_bar * spec.Tc * spec.Tc) / spec.Pc;
  const a = a_c * alpha;
  const da_dT = a_c * dalpha_dT;
  const b = 0.07780 * (R_bar * spec.Tc) / spec.Pc;

  const A = (a * P) / (R_bar * R_bar * T * T);
  const B = (b * P) / (R_bar * T);

  // Cubic: Z^3 - (1 - B)Z^2 + (A - 3B^2 - 2B)Z - (AB - B^2 - B^3) = 0
  const c2 = -(1 - B);
  const c1 = A - 3 * B * B - 2 * B;
  const c0 = -(A * B - B * B - B * B * B);

  const Q = (3 * c1 - c2 * c2) / 9;
  const R_cub = (9 * c2 * c1 - 27 * c0 - 2 * c2 * c2 * c2) / 54;
  const D = Q * Q * Q + R_cub * R_cub;

  let Z: number;
  if (D >= 0) {
    const sqrtD = Math.sqrt(D);
    const S = Math.cbrt(R_cub + sqrtD);
    const T_root = Math.cbrt(R_cub - sqrtD);
    Z = S + T_root - c2 / 3;
  } else {
    const theta = Math.acos(Math.max(-1, Math.min(1, R_cub / Math.sqrt(-Q * Q * Q))));
    const twoSqrtNegQ = 2 * Math.sqrt(-Q);
    const roots = [
      twoSqrtNegQ * Math.cos(theta / 3) - c2 / 3,
      twoSqrtNegQ * Math.cos((theta + 2 * Math.PI) / 3) - c2 / 3,
      twoSqrtNegQ * Math.cos((theta + 4 * Math.PI) / 3) - c2 / 3,
    ].filter((r) => r > B + 1e-6);
    if (roots.length === 0) {
      Z = Math.max(B + 1e-4, 0.05);
    } else {
      Z = phaseRoot === 'vapor' ? Math.max(...roots) : Math.min(...roots);
    }
  }

  Z = Math.max(B + 1e-5, Z);
  const v = (Z * R_mass * T) / (P * 100); // 1 bar = 100 kPa -> m3/kg

  const sqrt2 = Math.SQRT2;
  const logArg = Math.max(1e-9, (Z + (1 + sqrt2) * B) / (Z + (1 - sqrt2) * B));
  const logTerm = Math.log(logArg);

  // Molar departure in (bar*m3/kmol) -> multiply by 100 for kJ/kmol, divide by M for kJ/kg
  const hDepMolar =
    R_bar * T * (Z - 1) +
    ((T * da_dT - a) / (2 * sqrt2 * b)) * logTerm;
  const hDep = (hDepMolar * 100) / spec.molarMass;

  const sDepMolar =
    R_bar * Math.log(Math.max(1e-9, Z - B)) +
    (da_dT / (2 * sqrt2 * b)) * logTerm;
  const sDep = (sDepMolar * 100) / spec.molarMass;

  return { Z, v, hDep, sDep };
}

/**
 * Saturated liquid density via Rackett correlation [kg/m3]
 */
function saturatedLiquidDensity(spec: RefrigerantSpec, T_K: number): number {
  const Tr = Math.min(0.999, Math.max(0.25, T_K / spec.Tc));
  const exponent = Math.pow(1 - Tr, 2 / 7);
  const Z_ratio = Math.pow(spec.zra, exponent - Math.pow(1 - 0.7, 2 / 7));
  // Anchor using critical density and Rackett scaling
  const rho = spec.rhoc / Math.pow(spec.zra, exponent - 1 + 0.0);
  // Standard Rackett: rho_f = rho_c * Z_RA^(-(1 - Tr)^(2/7))
  // Note: at Tr -> 1, exponent -> 0 -> rho_f -> rho_c.
  void Z_ratio;
  void rho;
  return spec.rhoc * Math.pow(spec.zra, -Math.pow(1 - Tr, 2 / 7));
}

const SAT_TEMP_CACHE = new Map<string, SaturationState>();
const SAT_PRES_CACHE = new Map<string, SaturationState>();
const STATE_PT_CACHE = new Map<string, ThermoState>();
const STATE_PH_CACHE = new Map<string, ThermoState>();
const STATE_PS_CACHE = new Map<string, ThermoState>();
const DOME_CACHE = new Map<string, SaturationDomeResult>();
const ISOTHERM_CACHE = new Map<string, Array<{ h: number; P_bar: number }>>();
const ISENTROPE_CACHE = new Map<string, Array<{ h: number; P_bar: number }>>();
const ISOBAR_TS_CACHE = new Map<string, Array<{ s: number; T_C: number }>>();

export function clearThermoCaches(): void {
  SAT_TEMP_CACHE.clear();
  SAT_PRES_CACHE.clear();
  STATE_PT_CACHE.clear();
  STATE_PH_CACHE.clear();
  STATE_PS_CACHE.clear();
  DOME_CACHE.clear();
  ISOTHERM_CACHE.clear();
  ISENTROPE_CACHE.clear();
  ISOBAR_TS_CACHE.clear();
}

subscribeCoolPropStatus(() => {
  clearThermoCaches();
});

function estimateTransportProps(
  phase: 'liquid' | 'vapor' | 'supercritical',
  T_K: number,
  spec: RefrigerantSpec
): { muPaS: number; kWMK: number } {
  const Tr = Math.min(0.99, Math.max(0.3, T_K / spec.Tc));
  if (phase === 'liquid') {
    const mu = 1.6e-4 * Math.exp(1.15 * (0.65 - Tr));
    const k = 0.088 * (1 + 0.35 * (1 - Tr));
    return { muPaS: Math.max(4e-5, mu), kWMK: Math.max(0.035, k) };
  }
  const mu = 1.15e-5 * Math.pow(T_K / 273.15, 0.85);
  const k = 0.012 * Math.pow(T_K / 273.15, 1.05);
  return { muPaS: mu, kWMK: k };
}

function getEngineLabel(engine: ThermoEngineId): string {
  switch (engine) {
    case 'coolprop_heos':
      return 'CoolProp HEOS';
    case 'coolprop_mix':
      return 'CoolProp Mistura VLE (HEOS)';
    case 'alternative_eos':
      return 'Correlação Alternativa (PR / Ambrose-Walton)';
    case 'estimado':
      return 'Estimado';
  }
}

function computeFallbackSaturationAtTemp(refId: string, T_C: number): SaturationState {
  const spec = getSpec(refId);
  validateSaturationTemp(spec, T_C);
  const T_K = T_C + 273.15;

  const { P_bar, dPdT_barK } = saturationPressureAndDeriv(spec, T_K);
  const rhof = saturatedLiquidDensity(spec, T_K);
  const vf = 1 / rhof;

  const prVap = pengRobinsonGas(spec, T_K, P_bar, 'vapor');
  const vg = Math.max(vf * 1.02, prVap.v);
  const rhog = 1 / vg;

  const hfg = Math.max(0, T_K * (vg - vf) * dPdT_barK * 100);
  const T_ref = 273.15;
  const cpLiqAt = (Tk: number) => {
    const tr = Math.min(0.985, Tk / spec.Tc);
    const tr0 = Math.min(0.985, T_ref / spec.Tc);
    const factor = Math.pow((1 - tr0) / Math.max(0.015, 1 - tr), 0.35);
    return spec.cpLiq0 * (0.85 + 0.15 * factor);
  };

  const steps = 8;
  const dt = (T_K - T_ref) / steps;
  let dh_liq = 0;
  let ds_liq = 0;
  for (let i = 0; i < steps; i++) {
    const tA = T_ref + i * dt;
    const tM = tA + 0.5 * dt;
    const tB = tA + dt;
    const cpA = cpLiqAt(tA);
    const cpM = cpLiqAt(tM);
    const cpB = cpLiqAt(tB);
    dh_liq += (dt / 6) * (cpA + 4 * cpM + cpB);
    ds_liq += (dt / 6) * (cpA / tA + (4 * cpM) / tM + cpB / tB);
  }

  const P_ref = saturationPressureAndDeriv(spec, 273.15).P_bar;
  const hf = 200.0 + dh_liq + vf * (P_bar - P_ref) * 100 * 0.15;
  const sf = 1.0 + ds_liq;
  const hg = hf + hfg;
  const sg = sf + hfg / T_K;

  const liqEst = estimateTransportProps('liquid', T_K, spec);
  const vapEst = estimateTransportProps('vapor', T_K, spec);

  return {
    T_C,
    T_K,
    P_bar,
    T_bubble_C: T_C,
    T_dew_C: T_C + spec.glideK,
    glideK: spec.glideK,
    hf,
    hg,
    hfg,
    sf,
    sg,
    vf,
    vg,
    rhof,
    rhog,
    cpLiq: cpLiqAt(T_K),
    cpVap: cpIdealGas(spec, T_K),
    muLiqPaS: liqEst.muPaS,
    muVapPaS: vapEst.muPaS,
    kLiqWMK: liqEst.kWMK,
    kVapWMK: vapEst.kWMK,
    engineUsed: 'alternative_eos',
    engineLabel: getEngineLabel('alternative_eos'),
    transportSource: 'correlacao_estimada',
    isApproximate: true,
    validationNotice:
      'Resultado obtido por correlação alternativa (Ambrose-Walton + Peng-Robinson / Rackett); valores aproximados.',
  };
}

function getSaturationAtTempCached(refId: string, T_C: number): SaturationState {
  const spec = getSpec(refId);
  validateSaturationTemp(spec, T_C);

  const key = `${refId}:${T_C.toFixed(4)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const hit = SAT_TEMP_CACHE.get(key);
  if (hit) return hit;

  if (isCoolPropReady()) {
    const cp = cpSaturationAtTemp(refId, T_C);
    if (cp) {
      const liqEst = estimateTransportProps('liquid', cp.T_K, spec);
      const vapEst = estimateTransportProps('vapor', cp.T_K, spec);
      const res: SaturationState = {
        ...cp,
        muLiqPaS: cp.muLiqPaS ?? liqEst.muPaS,
        muVapPaS: cp.muVapPaS ?? vapEst.muPaS,
        kLiqWMK: cp.kLiqWMK ?? liqEst.kWMK,
        kVapWMK: cp.kVapWMK ?? vapEst.kWMK,
        engineLabel: getEngineLabel(cp.engineUsed),
        isApproximate: false,
        validationNotice:
          cp.transportSource !== 'coolprop'
            ? 'Propriedades termodinâmicas via CoolProp HEOS; viscosidade ou condutividade complementadas por estimativa documentada.'
            : undefined,
      };
      SAT_TEMP_CACHE.set(key, res);
      return res;
    }
  }

  const fb = computeFallbackSaturationAtTemp(refId, T_C);
  SAT_TEMP_CACHE.set(key, fb);
  return fb;
}

function getSaturationAtPressureCached(refId: string, P_bar: number): SaturationState {
  const spec = getSpec(refId);
  validateSaturationPressure(spec, P_bar);

  const key = `${refId}:${P_bar.toFixed(5)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const hit = SAT_PRES_CACHE.get(key);
  if (hit) return hit;

  if (isCoolPropReady()) {
    const cp = cpSaturationAtPressure(refId, P_bar);
    if (cp) {
      const liqEst = estimateTransportProps('liquid', cp.T_K, spec);
      const vapEst = estimateTransportProps('vapor', cp.T_K, spec);
      const res: SaturationState = {
        ...cp,
        muLiqPaS: cp.muLiqPaS ?? liqEst.muPaS,
        muVapPaS: cp.muVapPaS ?? vapEst.muPaS,
        kLiqWMK: cp.kLiqWMK ?? liqEst.kWMK,
        kVapWMK: cp.kVapWMK ?? vapEst.kWMK,
        engineLabel: getEngineLabel(cp.engineUsed),
        isApproximate: false,
        validationNotice:
          cp.transportSource !== 'coolprop'
            ? 'Propriedades termodinâmicas via CoolProp HEOS; transporte complementado por estimativa.'
            : undefined,
      };
      SAT_PRES_CACHE.set(key, res);
      return res;
    }
  }

  // Fallback bisection strictly within subcritical validated domain
  let lo = spec.minTempC;
  let hi = spec.Tc - 273.15 - 0.001;
  for (let i = 0; i < 56; i++) {
    const mid = 0.5 * (lo + hi);
    const pMid = saturationPressureAndDeriv(spec, mid + 273.15).P_bar;
    if (pMid < P_bar) lo = mid;
    else hi = mid;
  }
  const T_C = 0.5 * (lo + hi);
  const fb = computeFallbackSaturationAtTemp(refId, T_C);
  SAT_PRES_CACHE.set(key, fb);
  return fb;
}

/**
 * Compute full saturation properties at T_C using IIR anchor (hf=200 kJ/kg, sf=1.0 at 0°C)
 */
export function getSaturationAtTemp(refId: string, T_C: number): SaturationState {
  return getSaturationAtTempCached(refId, T_C);
}

export function getSaturationAtPressure(refId: string, P_bar: number): SaturationState {
  return getSaturationAtPressureCached(refId, P_bar);
}

/**
 * Reference offsets so ideal-gas + PR departure matches IIR saturated vapor at 0°C (or T_ref_C)
 */
function getGasReferenceOffsets(spec: RefrigerantSpec): { h0: number; s0: number } {
  const T_anchor_C = Math.min(0, spec.Tc - 273.15 - 15);
  const sat = computeFallbackSaturationAtTemp(spec.id, T_anchor_C);
  const pr = pengRobinsonGas(spec, sat.T_K, sat.P_bar, 'vapor');
  const R_mass = getRSpecific(spec);
  const T_ref = 273.15;
  const P_ref = 1.0;

  const h_raw = integralCpIg(spec, T_ref, sat.T_K) + pr.hDep;
  const s_raw =
    integralCpIgOverT(spec, T_ref, sat.T_K) -
    R_mass * Math.log(sat.P_bar / P_ref) +
    pr.sDep;

  return {
    h0: sat.hg - h_raw,
    s0: sat.sg - s_raw,
  };
}

function computeFallbackStateFromPT(refId: string, P_bar: number, T_C: number): ThermoState {
  const spec = getSpec(refId);
  const T_K = T_C + 273.15;
  const R_mass = getRSpecific(spec);
  const T_ref = 273.15;
  const P_ref = 1.0;

  if (P_bar >= spec.Pc || T_K >= spec.Tc) {
    const { h0, s0 } = getGasReferenceOffsets(spec);
    const pr = pengRobinsonGas(spec, T_K, P_bar, P_bar > spec.Pc && T_K < spec.Tc ? 'liquid' : 'vapor');
    const h = h0 + integralCpIg(spec, T_ref, T_K) + pr.hDep;
    const s =
      s0 +
      integralCpIgOverT(spec, T_ref, T_K) -
      R_mass * Math.log(P_bar / P_ref) +
      pr.sDep;
    const est = estimateTransportProps('supercritical', T_K, spec);
    return {
      T_C,
      T_K,
      P_bar,
      h,
      s,
      v: pr.v,
      rho: 1 / pr.v,
      x: null,
      phase: 'supercritical',
      T_sat_C: null,
      T_bubble_C: null,
      T_dew_C: null,
      glideK: 0,
      cp: cpIdealGas(spec, T_K),
      muPaS: est.muPaS,
      kWMK: est.kWMK,
      engineUsed: 'alternative_eos',
      engineLabel: getEngineLabel('alternative_eos'),
      transportSource: 'correlacao_estimada',
      isApproximate: true,
      validationNotice: 'Estado avaliado por equação cúbica alternativa (Peng-Robinson); valor aproximado.',
    };
  }

  let lo = Math.max(-130, spec.minTempC - 40);
  let hi = spec.Tc - 273.15 - 0.05;
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (lo + hi);
    if (saturationPressureAndDeriv(spec, mid + 273.15).P_bar < P_bar) lo = mid;
    else hi = mid;
  }
  const sat = computeFallbackSaturationAtTemp(refId, 0.5 * (lo + hi));

  if (T_C < sat.T_C - 0.001) {
    const satAtT = computeFallbackSaturationAtTemp(refId, T_C);
    const h = satAtT.hf + satAtT.vf * (P_bar - satAtT.P_bar) * 100 * 0.85;
    const s = satAtT.sf;
    const est = estimateTransportProps('liquid', T_K, spec);
    return {
      T_C,
      T_K,
      P_bar,
      h,
      s,
      v: satAtT.vf,
      rho: satAtT.rhof,
      x: null,
      phase: 'subcooled',
      T_sat_C: sat.T_C,
      T_bubble_C: sat.T_C,
      T_dew_C: sat.T_C + spec.glideK,
      glideK: spec.glideK,
      cp: satAtT.cpLiq,
      muPaS: est.muPaS,
      kWMK: est.kWMK,
      engineUsed: 'alternative_eos',
      engineLabel: getEngineLabel('alternative_eos'),
      transportSource: 'correlacao_estimada',
      isApproximate: true,
      validationNotice: 'Líquido sub-resfriado via correlação alternativa; valor aproximado.',
    };
  }

  const pr = pengRobinsonGas(spec, T_K, P_bar, 'vapor');
  const prSat = pengRobinsonGas(spec, sat.T_K, sat.P_bar, 'vapor');
  const h = sat.hg + integralCpIg(spec, sat.T_K, T_K) + (pr.hDep - prSat.hDep);
  const s = sat.sg + integralCpIgOverT(spec, sat.T_K, T_K) + (pr.sDep - prSat.sDep);
  const est = estimateTransportProps('vapor', T_K, spec);

  return {
    T_C,
    T_K,
    P_bar,
    h,
    s,
    v: pr.v,
    rho: 1 / pr.v,
    x: null,
    phase: 'superheated',
    T_sat_C: sat.T_C,
    T_bubble_C: sat.T_C,
    T_dew_C: sat.T_C + spec.glideK,
    glideK: spec.glideK,
    cp: cpIdealGas(spec, T_K),
    muPaS: est.muPaS,
    kWMK: est.kWMK,
    engineUsed: 'alternative_eos',
    engineLabel: getEngineLabel('alternative_eos'),
    transportSource: 'correlacao_estimada',
    isApproximate: true,
    validationNotice: 'Vapor superaquecido via correlação alternativa (Peng-Robinson); valor aproximado.',
  };
}

/**
 * Property evaluation at (P_bar, T_C) for single-phase or two-phase mixture
 */
export function getStateFromPT(refId: string, P_bar: number, T_C: number): ThermoState {
  const key = `${refId}:${P_bar.toFixed(4)}:${T_C.toFixed(3)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const hit = STATE_PT_CACHE.get(key);
  if (hit) return hit;

  const spec = getSpec(refId);
  if (isCoolPropReady()) {
    const cp = cpStateFromPT(refId, P_bar, T_C, spec.Pc, spec.Tc);
    if (cp) {
      const est = estimateTransportProps(
        cp.phase === 'subcooled' ? 'liquid' : cp.phase === 'supercritical' ? 'supercritical' : 'vapor',
        cp.T_K,
        spec
      );
      const res: ThermoState = {
        ...cp,
        muPaS: cp.muPaS ?? est.muPaS,
        kWMK: cp.kWMK ?? est.kWMK,
        engineLabel: getEngineLabel(cp.engineUsed),
        isApproximate: false,
        validationNotice:
          cp.transportSource !== 'coolprop'
            ? 'Estado termodinâmico via CoolProp HEOS; viscosidade/condutividade via estimativa documentada.'
            : undefined,
      };
      STATE_PT_CACHE.set(key, res);
      return res;
    }
  }

  const fb = computeFallbackStateFromPT(refId, P_bar, T_C);
  STATE_PT_CACHE.set(key, fb);
  return fb;
}

/**
 * Property evaluation at (P_bar, h) — essential for expansion valve & cycle solvers
 */
export function getStateFromPh(refId: string, P_bar: number, h_target: number): ThermoState {
  const key = `${refId}:${P_bar.toFixed(4)}:${h_target.toFixed(3)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const hit = STATE_PH_CACHE.get(key);
  if (hit) return hit;

  const spec = getSpec(refId);
  if (isCoolPropReady()) {
    const cp = cpStateFromPh(refId, P_bar, h_target, spec.Pc, spec.Tc);
    if (cp) {
      const est = estimateTransportProps(
        cp.phase === 'subcooled' ? 'liquid' : cp.phase === 'supercritical' ? 'supercritical' : 'vapor',
        cp.T_K,
        spec
      );
      const res: ThermoState = {
        ...cp,
        muPaS: cp.muPaS ?? est.muPaS,
        kWMK: cp.kWMK ?? est.kWMK,
        engineLabel: getEngineLabel(cp.engineUsed),
        isApproximate: false,
        validationNotice:
          cp.transportSource !== 'coolprop'
            ? 'Estado (P,h) via CoolProp HEOS; transporte complementado por estimativa.'
            : undefined,
      };
      STATE_PH_CACHE.set(key, res);
      return res;
    }
  }

  let res: ThermoState;
  if (P_bar < spec.Pc) {
    const sat = getSaturationAtPressureCached(refId, P_bar);
    if (h_target >= sat.hf && h_target <= sat.hg) {
      const x = sat.hfg > 1e-6 ? (h_target - sat.hf) / sat.hfg : 0;
      const s = sat.sf + x * (sat.sg - sat.sf);
      const v = sat.vf + x * (sat.vg - sat.vf);
      res = {
        T_C: sat.T_C,
        T_K: sat.T_K,
        P_bar,
        h: h_target,
        s,
        v,
        rho: 1 / v,
        x,
        phase: 'saturated',
        T_sat_C: sat.T_C,
        T_bubble_C: sat.T_bubble_C ?? sat.T_C,
        T_dew_C: sat.T_dew_C ?? sat.T_C + spec.glideK,
        glideK: sat.glideK ?? spec.glideK,
        cp: sat.cpLiq,
        muPaS: sat.muLiqPaS,
        kWMK: sat.kLiqWMK,
        engineUsed: sat.engineUsed,
        engineLabel: sat.engineLabel,
        transportSource: sat.transportSource,
        isApproximate: sat.isApproximate,
        validationNotice: sat.validationNotice,
      };
      STATE_PH_CACHE.set(key, res);
      return res;
    }

    let lo = h_target < sat.hf ? -120 : sat.T_C;
    let hi = h_target < sat.hf ? sat.T_C : 280;
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (lo + hi);
      const st = computeFallbackStateFromPT(refId, P_bar, mid);
      if (st.h < h_target) lo = mid;
      else hi = mid;
    }
    res = computeFallbackStateFromPT(refId, P_bar, 0.5 * (lo + hi));
  } else {
    let lo = -50;
    let hi = 260;
    for (let i = 0; i < 44; i++) {
      const mid = 0.5 * (lo + hi);
      const st = computeFallbackStateFromPT(refId, P_bar, mid);
      if (st.h < h_target) lo = mid;
      else hi = mid;
    }
    res = computeFallbackStateFromPT(refId, P_bar, 0.5 * (lo + hi));
  }
  STATE_PH_CACHE.set(key, res);
  return res;
}

/**
 * Property evaluation at (P_bar, s) — essential for isentropic compression (1 -> 2s)
 */
export function getStateFromPs(refId: string, P_bar: number, s_target: number): ThermoState {
  const key = `${refId}:${P_bar.toFixed(4)}:${s_target.toFixed(4)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const hit = STATE_PS_CACHE.get(key);
  if (hit) return hit;

  const spec = getSpec(refId);
  if (isCoolPropReady()) {
    const cp = cpStateFromPs(refId, P_bar, s_target, spec.Pc, spec.Tc);
    if (cp) {
      const est = estimateTransportProps(
        cp.phase === 'subcooled' ? 'liquid' : cp.phase === 'supercritical' ? 'supercritical' : 'vapor',
        cp.T_K,
        spec
      );
      const res: ThermoState = {
        ...cp,
        muPaS: cp.muPaS ?? est.muPaS,
        kWMK: cp.kWMK ?? est.kWMK,
        engineLabel: getEngineLabel(cp.engineUsed),
        isApproximate: false,
        validationNotice:
          cp.transportSource !== 'coolprop'
            ? 'Estado (P,s) via CoolProp HEOS; transporte complementado por estimativa.'
            : undefined,
      };
      STATE_PS_CACHE.set(key, res);
      return res;
    }
  }

  let res: ThermoState;
  if (P_bar < spec.Pc) {
    const sat = getSaturationAtPressureCached(refId, P_bar);
    if (s_target >= sat.sf && s_target <= sat.sg) {
      const x = (s_target - sat.sf) / Math.max(1e-6, sat.sg - sat.sf);
      const h = sat.hf + x * sat.hfg;
      const v = sat.vf + x * (sat.vg - sat.vf);
      res = {
        T_C: sat.T_C,
        T_K: sat.T_K,
        P_bar,
        h,
        s: s_target,
        v,
        rho: 1 / v,
        x,
        phase: 'saturated',
        T_sat_C: sat.T_C,
        T_bubble_C: sat.T_bubble_C ?? sat.T_C,
        T_dew_C: sat.T_dew_C ?? sat.T_C + spec.glideK,
        glideK: sat.glideK ?? spec.glideK,
        cp: sat.cpVap,
        muPaS: sat.muVapPaS,
        kWMK: sat.kVapWMK,
        engineUsed: sat.engineUsed,
        engineLabel: sat.engineLabel,
        transportSource: sat.transportSource,
        isApproximate: sat.isApproximate,
        validationNotice: sat.validationNotice,
      };
      STATE_PS_CACHE.set(key, res);
      return res;
    }

    let lo = s_target < sat.sf ? -110 : sat.T_C;
    let hi = s_target < sat.sf ? sat.T_C : 300;
    for (let i = 0; i < 40; i++) {
      const mid = 0.5 * (lo + hi);
      const st = computeFallbackStateFromPT(refId, P_bar, mid);
      if (st.s < s_target) lo = mid;
      else hi = mid;
    }
    res = computeFallbackStateFromPT(refId, P_bar, 0.5 * (lo + hi));
  } else {
    let lo = -50;
    let hi = 280;
    for (let i = 0; i < 44; i++) {
      const mid = 0.5 * (lo + hi);
      const st = computeFallbackStateFromPT(refId, P_bar, mid);
      if (st.s < s_target) lo = mid;
      else hi = mid;
    }
    res = computeFallbackStateFromPT(refId, P_bar, 0.5 * (lo + hi));
  }
  STATE_PS_CACHE.set(key, res);
  return res;
}

/**
 * Property evaluation in two-phase region from (T_C, x)
 */
export function getTwoPhaseAtTx(refId: string, T_C: number, x: number): ThermoState {
  if (!Number.isFinite(x) || x < 0 || x > 1) {
    throw new RangeError(`Título de vapor inválido (${x}): esperado valor finito entre 0 e 1.`);
  }
  const clampedX = x;
  const sat = getSaturationAtTemp(refId, T_C);
  if (isCoolPropReady()) {
    const hTarget = sat.hf + clampedX * sat.hfg;
    const st = getStateFromPh(refId, sat.P_bar, hTarget);
    return {
      ...st,
      x: clampedX,
      phase: 'saturated',
    };
  }
  const h = sat.hf + clampedX * sat.hfg;
  const s = sat.sf + clampedX * (sat.sg - sat.sf);
  const v = sat.vf + clampedX * (sat.vg - sat.vf);
  return {
    T_C: sat.T_C,
    T_K: sat.T_K,
    P_bar: sat.P_bar,
    h,
    s,
    v,
    rho: 1 / v,
    x: clampedX,
    phase: 'saturated',
    T_sat_C: sat.T_C,
    T_bubble_C: sat.T_bubble_C ?? sat.T_C,
    T_dew_C: sat.T_dew_C ?? sat.T_C + (sat.glideK ?? 0),
    glideK: sat.glideK ?? 0,
    cp: sat.cpLiq,
    muPaS: sat.muLiqPaS,
    kWMK: sat.kLiqWMK,
    engineUsed: sat.engineUsed,
    engineLabel: sat.engineLabel,
    transportSource: sat.transportSource,
    isApproximate: sat.isApproximate,
    validationNotice: sat.validationNotice,
  };
}

export interface DomeCurvePoint {
  T_C: number;
  T_dew_C: number;
  P_bar: number;
  hf: number;
  hg: number;
  sf: number;
  sg: number;
}

type SaturationDomeResult = {
  points: DomeCurvePoint[];
  criticalPoint: { T_C: number; P_bar: number; h: number; s: number };
  pMin: number;
  pMax: number;
  hMin: number;
  hMax: number;
  tMin: number;
  tMax: number;
  sMin: number;
  sMax: number;
};

/**
 * Generates saturation dome & isolines for interactive P-h and T-s diagrams (memoized)
 */
export function generateSaturationDome(refId: string, numPoints = 64): SaturationDomeResult {
  const compat = getFluidCompatibility(refId);
  const effectivePts =
    isCoolPropReady() && compat.modelType === 'predefined_mixture_heos'
      ? Math.min(numPoints, 28)
      : numPoints;
  const key = `${refId}:${effectivePts}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const cached = DOME_CACHE.get(key);
  if (cached) return cached;

  const spec = getSpec(refId);
  const tStart = Math.max(spec.minTempC, -65);
  const tEnd = spec.Tc - 273.15 - (compat.isZeotropic ? 4.5 : 0.8);
  const points: DomeCurvePoint[] = [];

  for (let i = 0; i < effectivePts; i++) {
    const u = i / (effectivePts - 1);
    const warped = 1 - Math.pow(1 - u, 1.35);
    const T_C = tStart + warped * (tEnd - tStart);
    const sat = getSaturationAtTemp(refId, T_C);
    points.push({
      T_C: sat.T_C,
      T_dew_C: sat.T_dew_C ?? sat.T_C,
      P_bar: sat.P_bar,
      hf: sat.hf,
      hg: sat.hg,
      sf: sat.sf,
      sg: sat.sg,
    });
  }

  const last = points[points.length - 1];
  const hCrit = 0.5 * (last.hf + last.hg);
  const sCrit = 0.5 * (last.sf + last.sg);

  const hAll = points.flatMap((p) => [p.hf, p.hg]);
  const sAll = points.flatMap((p) => [p.sf, p.sg]);
  const hSpan = Math.max(...hAll) - Math.min(...hAll);

  const result: SaturationDomeResult = {
    points,
    criticalPoint: {
      T_C: spec.Tc - 273.15,
      P_bar: spec.Pc,
      h: hCrit,
      s: sCrit,
    },
    pMin: Math.max(0.25, points[0].P_bar * 0.7),
    pMax: Math.max(spec.Pc * 1.6, spec.id === 'R744' ? 140 : spec.Pc * 1.45),
    hMin: Math.min(...hAll) - hSpan * 0.14,
    hMax: Math.max(...hAll) + hSpan * 0.34,
    tMin: tStart - 10,
    tMax: Math.max(120, spec.Tc - 273.15 + 45),
    sMin: Math.min(...sAll) - 0.15,
    sMax: Math.max(...sAll) + 0.38,
  };
  DOME_CACHE.set(key, result);
  return result;
}

/**
 * Generates an isotherm curve on P-h coordinates (memoized)
 */
export function generateIsothermPh(
  refId: string,
  T_C: number,
  pMin: number,
  pMax: number
): Array<{ h: number; P_bar: number }> {
  const key = `${refId}:${T_C.toFixed(1)}:${pMin.toFixed(3)}:${pMax.toFixed(2)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const cached = ISOTHERM_CACHE.get(key);
  if (cached) return cached;

  const spec = getSpec(refId);
  const compat = getFluidCompatibility(refId);
  const isMix = compat.modelType === 'predefined_mixture_heos';
  const minSatP = getMinSaturationPressureBar(spec) * 1.01;
  const pLower = Math.max(pMin, minSatP);
  const T_K = T_C + 273.15;
  const pts: Array<{ h: number; P_bar: number }> = [];

  if (T_C >= spec.minTempC && T_K < spec.Tc - 2.0) {
    try {
      const sat = getSaturationAtTemp(refId, T_C);
      const satDew = isMix && isCoolPropReady() ? getSaturationAtTemp(refId, T_C) : sat;
      const pDew = satDew.P_bar;
      if (pLower < pDew) {
        const vapSteps = isMix ? 5 : 10;
        for (let i = 0; i <= vapSteps; i++) {
          const p = pLower * Math.pow(pDew / pLower, i / vapSteps);
          if (i === vapSteps) {
            pts.push({ h: sat.hg, P_bar: sat.P_bar });
          } else {
            try {
              const st = getStateFromPT(refId, p, T_C);
              pts.push({ h: st.h, P_bar: p });
            } catch {
              // Skip out-of-domain sample near boundary padding
            }
          }
        }
      }
      pts.push({ h: sat.hf, P_bar: sat.P_bar });
      if (pMax > sat.P_bar) {
        const liqSteps = isMix ? 3 : 5;
        for (let i = 1; i <= liqSteps; i++) {
          const p = sat.P_bar * Math.pow(pMax / sat.P_bar, i / liqSteps);
          try {
            const st = getStateFromPT(refId, p, T_C);
            pts.push({ h: st.h, P_bar: p });
          } catch {
            // Skip out-of-domain sample
          }
        }
      }
    } catch {
      // Skip isotherm if T_C falls outside saturation domain
    }
  } else {
    const steps = isMix ? 10 : 18;
    for (let i = 0; i <= steps; i++) {
      const p = pLower * Math.pow(Math.max(pLower * 1.05, pMax) / pLower, i / steps);
      try {
        const st = getStateFromPT(refId, p, T_C);
        pts.push({ h: st.h, P_bar: p });
      } catch {
        // Skip out-of-domain sample
      }
    }
  }

  ISOTHERM_CACHE.set(key, pts);
  return pts;
}

/**
 * Generates an isentropic line (constant s) in the vapor / supercritical region on P-h coordinates
 */
export function generateIsentropePh(
  refId: string,
  sTarget: number,
  pMin: number,
  pMax: number
): Array<{ h: number; P_bar: number }> {
  const key = `${refId}:${sTarget.toFixed(3)}:${pMin.toFixed(3)}:${pMax.toFixed(2)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const cached = ISENTROPE_CACHE.get(key);
  if (cached) return cached;

  const spec = getSpec(refId);
  const compat = getFluidCompatibility(refId);
  const minSatP = getMinSaturationPressureBar(spec) * 1.01;
  const pLower = Math.max(pMin, minSatP);
  const pUpper = Math.max(pLower * 1.05, pMax);
  const steps = compat.modelType === 'predefined_mixture_heos' ? 8 : 14;
  const pts: Array<{ h: number; P_bar: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const p = pLower * Math.pow(pUpper / pLower, i / steps);
    try {
      const st = getStateFromPs(refId, p, sTarget);
      if (Number.isFinite(st.h) && Number.isFinite(p)) {
        pts.push({ h: st.h, P_bar: p });
      }
    } catch {
      // Skip out-of-domain boundary points
    }
  }
  ISENTROPE_CACHE.set(key, pts);
  return pts;
}

/**
 * Generates an isobar line (constant P) on T-s coordinates
 */
export function generateIsobarTs(
  refId: string,
  P_bar: number,
  tMin: number,
  tMax: number
): Array<{ s: number; T_C: number }> {
  const key = `${refId}:${P_bar.toFixed(2)}:${tMin.toFixed(1)}:${tMax.toFixed(1)}:${isCoolPropReady() ? 'cp' : 'alt'}`;
  const cached = ISOBAR_TS_CACHE.get(key);
  if (cached) return cached;

  const spec = getSpec(refId);
  const compat = getFluidCompatibility(refId);
  const isMix = compat.modelType === 'predefined_mixture_heos';
  const minSatP = getMinSaturationPressureBar(spec) * 1.01;
  const pts: Array<{ s: number; T_C: number }> = [];

  if (P_bar >= minSatP && P_bar < spec.Pc * 0.96) {
    try {
      const sat = getSaturationAtPressure(refId, P_bar);
      const tBub = sat.T_bubble_C ?? sat.T_C;
      const tDew = sat.T_dew_C ?? sat.T_C;
      const subSteps = isMix ? 3 : 5;
      for (let i = 0; i < subSteps; i++) {
        const t = tMin + (i / subSteps) * Math.max(1, tBub - tMin);
        try {
          const st = getStateFromPT(refId, P_bar, t);
          pts.push({ s: st.s, T_C: t });
        } catch {
          // Skip out-of-domain point
        }
      }
      pts.push({ s: sat.sf, T_C: tBub });
      pts.push({ s: sat.sg, T_C: tDew });
      const supSteps = isMix ? 5 : 8;
      for (let i = 1; i <= supSteps; i++) {
        const t = tDew + (i / supSteps) * Math.max(5, tMax - tDew);
        try {
          const st = getStateFromPT(refId, P_bar, t);
          pts.push({ s: st.s, T_C: t });
        } catch {
          // Skip out-of-domain point
        }
      }
    } catch {
      // Fall through cleanly if pressure is out of saturation bounds
    }
  } else if (P_bar >= minSatP) {
    const steps = isMix ? 10 : 16;
    for (let i = 0; i <= steps; i++) {
      const t = tMin + (i / steps) * (tMax - tMin);
      try {
        const st = getStateFromPT(refId, P_bar, t);
        pts.push({ s: st.s, T_C: t });
      } catch {
        // Skip out-of-domain point
      }
    }
  }

  ISOBAR_TS_CACHE.set(key, pts);
  return pts;
}

export interface BubbleDewResult {
  bubbleC: number;
  dewC: number;
  glideK: number;
  pBar: number;
  engineUsed: ThermoEngineId;
  compositionSummary: string;
  liquidMoleFractions: number[] | null;
  vaporMoleFractions: number[] | null;
  isApproximate: boolean;
}

/**
 * Phase-equilibrium bubble/dew evaluation at specified saturation pressure [bar].
 * Uses real CoolProp HEOS VLE when available (distinct bubble & dew points + phase compositions).
 */
export function getBubbleDewAtPressure(refId: string, P_bar: number): BubbleDewResult {
  const spec = getSpec(refId);
  const compat = getFluidCompatibility(refId);
  const sat = getSaturationAtPressure(refId, P_bar);
  const bubbleC = sat.T_bubble_C ?? sat.T_C;
  const dewC = sat.T_dew_C ?? sat.T_C + spec.glideK;
  return {
    bubbleC,
    dewC,
    glideK: Math.max(0, dewC - bubbleC),
    pBar: sat.P_bar,
    engineUsed: sat.engineUsed,
    compositionSummary: compat.components.map((c) => `${c.fluid} ${c.massPct}%`).join(' / '),
    liquidMoleFractions: sat.liquidMoleFractions ?? null,
    vaporMoleFractions: sat.vaporMoleFractions ?? null,
    isApproximate: sat.isApproximate,
  };
}

/**
 * Evaluates bubble and dew saturation temperatures for a reference saturation temperature.
 * Under CoolProp HEOS mixtures, computes true pressure-dependent phase equilibrium around T_mid.
 */
export function getSaturationBubbleDew(
  refId: string,
  tMidC: number
): BubbleDewResult {
  const spec = getSpec(refId);
  validateSaturationTemp(spec, tMidC);
  const compat = getFluidCompatibility(refId);

  if (isCoolPropReady()) {
    const seedT = Math.max(spec.minTempC, tMidC - spec.glideK * 0.5);
    const satSeed = getSaturationAtTemp(refId, seedT);
    const satP = getSaturationAtPressure(refId, satSeed.P_bar);
    const bubbleC = satP.T_bubble_C ?? satP.T_C;
    const dewC = satP.T_dew_C ?? satP.T_C;
    return {
      bubbleC,
      dewC,
      glideK: Math.max(0, dewC - bubbleC),
      pBar: satP.P_bar,
      engineUsed: satP.engineUsed,
      compositionSummary: compat.components.map((c) => `${c.fluid} ${c.massPct}%`).join(' / '),
      liquidMoleFractions: satP.liquidMoleFractions ?? null,
      vaporMoleFractions: satP.vaporMoleFractions ?? null,
      isApproximate: satP.isApproximate,
    };
  }

  const glideK = spec.glideK;
  const satFb = getSaturationAtTemp(refId, tMidC);
  return {
    bubbleC: tMidC - glideK * 0.5,
    dewC: tMidC + glideK * 0.5,
    glideK,
    pBar: satFb.P_bar,
    engineUsed: 'alternative_eos',
    compositionSummary: compat.components.map((c) => `${c.fluid} ${c.massPct}%`).join(' / '),
    liquidMoleFractions: null,
    vaporMoleFractions: null,
    isApproximate: true,
  };
}

