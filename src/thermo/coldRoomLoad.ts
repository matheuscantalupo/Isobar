import { solvePsychrometrics } from './psychrometrics';

export type InsulationMaterialId = 'pur' | 'pir' | 'xps' | 'eps';

export interface InsulationSpec {
  id: InsulationMaterialId;
  name: string;
  lambdaWMK: number; // Thermal conductivity W/(m*K)
}

export const INSULATION_MATERIALS: Record<InsulationMaterialId, InsulationSpec> = {
  pur: { id: 'pur', name: 'Poliuretano Injetado (PUR)', lambdaWMK: 0.023 },
  pir: { id: 'pir', name: 'Poliisocianurato (PIR)', lambdaWMK: 0.022 },
  xps: { id: 'xps', name: 'Poliestireno Extrudado (XPS)', lambdaWMK: 0.032 },
  eps: { id: 'eps', name: 'Poliestireno Expandido (EPS)', lambdaWMK: 0.037 },
};

export interface ProductSpec {
  id: string;
  name: string;
  freezingPointC: number;
  cpAboveKJKgK: number;
  cpBelowKJKgK: number;
  latentHeatKJKg: number;
  respirationWPerTonne: number;
}

export const PRODUCT_CATALOG: ProductSpec[] = [
  {
    id: 'beef',
    name: 'Carne Bovina',
    freezingPointC: -1.7,
    cpAboveKJKgK: 3.18,
    cpBelowKJKgK: 1.72,
    latentHeatKJKg: 232,
    respirationWPerTonne: 0,
  },
  {
    id: 'poultry',
    name: 'Aves / Frango',
    freezingPointC: -2.8,
    cpAboveKJKgK: 3.31,
    cpBelowKJKgK: 1.78,
    latentHeatKJKg: 247,
    respirationWPerTonne: 0,
  },
  {
    id: 'fish',
    name: 'Pescados',
    freezingPointC: -2.2,
    cpAboveKJKgK: 3.52,
    cpBelowKJKgK: 1.85,
    latentHeatKJKg: 268,
    respirationWPerTonne: 0,
  },
  {
    id: 'fruits',
    name: 'Frutas & Hortaliças',
    freezingPointC: -1.2,
    cpAboveKJKgK: 3.75,
    cpBelowKJKgK: 1.92,
    latentHeatKJKg: 285,
    respirationWPerTonne: 45,
  },
  {
    id: 'dairy',
    name: 'Laticínios & Queijos',
    freezingPointC: -1.5,
    cpAboveKJKgK: 3.05,
    cpBelowKJKgK: 1.65,
    latentHeatKJKg: 195,
    respirationWPerTonne: 0,
  },
  {
    id: 'frozen_pre',
    name: 'Congelados Prontos',
    freezingPointC: -2.0,
    cpAboveKJKgK: 3.1,
    cpBelowKJKgK: 1.7,
    latentHeatKJKg: 220,
    respirationWPerTonne: 0,
  },
];

export interface ColdRoomInput {
  lengthM: number;
  widthM: number;
  heightM: number;
  ambientTempC: number;
  ambientRhPct: number;
  roomTempC: number;
  floorGroundTempC: number;
  insulationId: InsulationMaterialId;
  wallThicknessMm: number;
  productId: string;
  dailyIntakeKg: number;
  storedMassKg: number;
  productInletTempC: number;
  productTargetTempC: number;
  airChangesPerDay: number;
  lightingWM2: number;
  fanPowerKW: number;
  peopleCount: number;
  operatingHoursPerDay: number;
  safetyFactorPct: number;
  // Configurable engineering assumptions (backward-compatible optional defaults)
  altitudeM?: number;
  roomRhPct?: number;
  surfaceResistanceM2KW?: number;
  floorUValueWM2K?: number;
  lightingHoursPerDay?: number;
  peopleHoursPerDay?: number;
  personHeatKW?: number;
}

export const COLD_ROOM_BOUNDS = {
  lengthM: { min: 1, max: 200 },
  widthM: { min: 1, max: 200 },
  heightM: { min: 1.8, max: 30 },
  wallThicknessMm: { min: 30, max: 400 },
  operatingHoursPerDay: { min: 4, max: 24 },
} as const;

export interface ColdRoomLoadOutput {
  volumeM3: number;
  surfaceAreaM2: number;
  uValueWallWM2K: number;
  uValueFloorWM2K: number;
  transmissionKW: number;
  productCoolingKW: number;
  respirationKW: number;
  infiltrationKW: number;
  internalKW: number;
  baseLoad24hKW: number;
  safetyLoad24hKW: number;
  totalDailyKWh: number;
  peakEvaporatorKW: number;
  warnings: string[];
  assumptions: string[];
}

export function calculateColdRoomLoad(input: ColdRoomInput): ColdRoomLoadOutput {
  const warnings: string[] = [];
  if (!Number.isFinite(input.lengthM) || input.lengthM < COLD_ROOM_BOUNDS.lengthM.min) {
    throw new RangeError(`Comprimento inválido (${input.lengthM} m); mínimo ${COLD_ROOM_BOUNDS.lengthM.min} m.`);
  }
  if (!Number.isFinite(input.widthM) || input.widthM < COLD_ROOM_BOUNDS.widthM.min) {
    throw new RangeError(`Largura inválida (${input.widthM} m); mínimo ${COLD_ROOM_BOUNDS.widthM.min} m.`);
  }
  if (!Number.isFinite(input.heightM) || input.heightM < COLD_ROOM_BOUNDS.heightM.min) {
    throw new RangeError(`Altura inválida (${input.heightM} m); mínimo ${COLD_ROOM_BOUNDS.heightM.min} m.`);
  }
  if (!Number.isFinite(input.wallThicknessMm) || input.wallThicknessMm < COLD_ROOM_BOUNDS.wallThicknessMm.min) {
    throw new RangeError(`Espessura de isolamento inválida (${input.wallThicknessMm} mm); mínimo ${COLD_ROOM_BOUNDS.wallThicknessMm.min} mm.`);
  }
  const insul = INSULATION_MATERIALS[input.insulationId];
  if (!insul) {
    throw new RangeError(`Material de isolamento desconhecido: ${input.insulationId}`);
  }
  const product = PRODUCT_CATALOG.find((p) => p.id === input.productId);
  if (!product) {
    throw new RangeError(`Produto desconhecido no catálogo: ${input.productId}`);
  }

  const numericChecks: Array<[string, number, (v: number) => boolean, string]> = [
    ['ambientTempC', input.ambientTempC, (v) => Number.isFinite(v), 'Temperatura externa inválida.'],
    ['roomTempC', input.roomTempC, (v) => Number.isFinite(v), 'Temperatura da câmara inválida.'],
    ['floorGroundTempC', input.floorGroundTempC, (v) => Number.isFinite(v), 'Temperatura do solo/piso inválida.'],
    ['ambientRhPct', input.ambientRhPct, (v) => Number.isFinite(v) && v >= 0 && v <= 100, 'UR externa inválida (esperado 0–100%).'],
    ['dailyIntakeKg', input.dailyIntakeKg, (v) => Number.isFinite(v) && v >= 0, 'Entrada diária de produto inválida (esperado >= 0 kg).'],
    ['storedMassKg', input.storedMassKg, (v) => Number.isFinite(v) && v >= 0, 'Massa armazenada inválida (esperado >= 0 kg).'],
    ['airChangesPerDay', input.airChangesPerDay, (v) => Number.isFinite(v) && v >= 0, 'Trocas de ar inválidas (esperado >= 0 /dia).'],
    ['lightingWM2', input.lightingWM2, (v) => Number.isFinite(v) && v >= 0, 'Potência de iluminação inválida (esperado >= 0 W/m²).'],
    ['fanPowerKW', input.fanPowerKW, (v) => Number.isFinite(v) && v >= 0, 'Potência de ventiladores inválida (esperado >= 0 kW).'],
    ['peopleCount', input.peopleCount, (v) => Number.isFinite(v) && v >= 0, 'Número de pessoas inválido (esperado >= 0).'],
    ['productInletTempC', input.productInletTempC, (v) => Number.isFinite(v), 'Temperatura de entrada do produto inválida (não finita).'],
    ['productTargetTempC', input.productTargetTempC, (v) => Number.isFinite(v), 'Temperatura alvo do produto inválida (não finita).'],
    ['safetyFactorPct', input.safetyFactorPct, (v) => Number.isFinite(v) && v >= 0 && v <= 100, 'Fator de segurança inválido (esperado 0–100%).'],
    [
      'operatingHoursPerDay',
      input.operatingHoursPerDay,
      (v) =>
        Number.isFinite(v) &&
        v >= COLD_ROOM_BOUNDS.operatingHoursPerDay.min &&
        v <= COLD_ROOM_BOUNDS.operatingHoursPerDay.max,
      `Horas de operação inválidas (${input.operatingHoursPerDay} h/d); esperado ${COLD_ROOM_BOUNDS.operatingHoursPerDay.min}–${COLD_ROOM_BOUNDS.operatingHoursPerDay.max} h/d.`,
    ],
  ];
  for (const [, val, check, msg] of numericChecks) {
    if (!check(val)) throw new RangeError(msg);
  }
  if (input.roomRhPct !== undefined && (!Number.isFinite(input.roomRhPct) || input.roomRhPct < 0 || input.roomRhPct > 100)) {
    throw new RangeError(`UR interna da câmara inválida (${input.roomRhPct}%); esperado 0–100%.`);
  }
  if (
    input.floorUValueWM2K !== undefined &&
    (!Number.isFinite(input.floorUValueWM2K) || input.floorUValueWM2K <= 0)
  ) {
    throw new RangeError(
      `Coeficiente global U do piso inválido (${input.floorUValueWM2K} W/(m²·K)); esperado > 0 ou omitido.`
    );
  }

  const L = input.lengthM;
  const W = input.widthM;
  const H = input.heightM;
  const volumeM3 = L * W * H;

  const wallCeilingArea = 2 * (L * H + W * H) + L * W;
  const floorArea = L * W;
  const surfaceAreaM2 = wallCeilingArea + floorArea;

  const thickM = input.wallThicknessMm / 1000;
  const rawSurfRes = input.surfaceResistanceM2KW ?? 0.17;
  if (!Number.isFinite(rawSurfRes) || rawSurfRes < 0) {
    throw new RangeError(`Resistência superficial inválida (${rawSurfRes} m²·K/W); esperado valor finito >= 0.`);
  }
  const surfRes = Math.max(0.05, Math.min(0.4, rawSurfRes));
  if (surfRes !== rawSurfRes) {
    warnings.push(
      `Resistência superficial combinada informada (${rawSurfRes.toFixed(3)} m²·K/W) fora da faixa recomendada [0,05; 0,40]; valor efetivo adotado: ${surfRes.toFixed(3)} m²·K/W.`
    );
  }
  const uValueWallWM2K = 1 / (surfRes + thickM / insul.lambdaWMK);
  const usesSharedFloorU = input.floorUValueWM2K === undefined;
  const uValueFloorWM2K = usesSharedFloorU ? uValueWallWM2K : input.floorUValueWM2K!;

  const deltaWallK = Math.max(0, input.ambientTempC - input.roomTempC);
  const deltaFloorK = Math.max(0, input.floorGroundTempC - input.roomTempC);

  if (input.roomTempC < 0 && input.wallThicknessMm < 100) {
    warnings.push(
      'Câmara de congelados com espessura < 100 mm apresenta risco de condensação superficial externa e consumo elevado.'
    );
  }
  if (usesSharedFloorU) {
    warnings.push(
      'Piso modelado com o mesmo coeficiente global U das paredes/teto (caso possua isolamento distinto sob o contrapiso, informe floorUValueWM2K).'
    );
  }

  const transmissionKW =
    (uValueWallWM2K * wallCeilingArea * deltaWallK +
      uValueFloorWM2K * floorArea * deltaFloorK) /
    1000;

  // Product heat load (24h average)
  const tIn = input.productInletTempC;
  const tOut = input.productTargetTempC;
  const tFreeze = product.freezingPointC;

  let qPerKgKJ = 0;
  if (tIn > tOut) {
    if (tOut >= tFreeze) {
      qPerKgKJ = product.cpAboveKJKgK * (tIn - tOut);
    } else if (tIn <= tFreeze) {
      qPerKgKJ = product.cpBelowKJKgK * (tIn - tOut);
    } else {
      qPerKgKJ =
        product.cpAboveKJKgK * (tIn - tFreeze) +
        product.latentHeatKJKg +
        product.cpBelowKJKgK * (tFreeze - tOut);
    }
  } else {
    warnings.push(
      `Temperatura alvo do produto (${tOut.toFixed(1)} °C) ≥ temperatura de entrada (${tIn.toFixed(1)} °C): produto já está abaixo/igual ao alvo, carga de resfriamento definida como 0 kW.`
    );
  }

  const productCoolingKW = (input.dailyIntakeKg * qPerKgKJ) / 86400;
  const respirationKW = ((input.storedMassKg / 1000) * product.respirationWPerTonne) / 1000;

  // Infiltration using unified psychrometric solver (respecting altitude & internal RH)
  const altM = input.altitudeM ?? 0;
  const roomRh = input.roomRhPct ?? 85;
  const stAmb = solvePsychrometrics({
    dryBulbC: input.ambientTempC,
    relativeHumidityPct: input.ambientRhPct,
    altitudeM: altM,
  });
  const stRoom = solvePsychrometrics({
    dryBulbC: input.roomTempC,
    relativeHumidityPct: roomRh,
    altitudeM: altM,
  });

  const infiltrationKW =
    (input.airChangesPerDay *
      volumeM3 *
      stRoom.densityKgM3 *
      Math.max(0, stAmb.enthalpyKJkg - stRoom.enthalpyKJkg)) /
    86400;

  // Internal loads (unified bounds with COLD_ROOM_BOUNDS.operatingHoursPerDay)
  const opHours = input.operatingHoursPerDay;
  const rawLightHours = input.lightingHoursPerDay ?? 8;
  const rawPeopleHours = input.peopleHoursPerDay ?? 6;
  const rawPersonKW = input.personHeatKW ?? 0.27;
  if (!Number.isFinite(rawLightHours) || rawLightHours < 0 || rawLightHours > 24) {
    throw new RangeError(`Horas diárias de iluminação inválidas (${rawLightHours} h/d); esperado 0–24 h/d.`);
  }
  if (!Number.isFinite(rawPeopleHours) || rawPeopleHours < 0 || rawPeopleHours > 24) {
    throw new RangeError(`Horas diárias de ocupação inválidas (${rawPeopleHours} h/d); esperado 0–24 h/d.`);
  }
  if (!Number.isFinite(rawPersonKW) || rawPersonKW < 0) {
    throw new RangeError(`Calor metabólico por pessoa inválido (${rawPersonKW} kW); esperado >= 0 kW.`);
  }
  const lightHours = rawLightHours;
  const peopleHours = rawPeopleHours;
  const personKW = Math.max(0.1, Math.min(0.6, rawPersonKW));
  if (personKW !== rawPersonKW) {
    warnings.push(
      `Calor metabólico por pessoa informado (${rawPersonKW.toFixed(2)} kW) fora da faixa típica [0,10; 0,60] kW; valor efetivo adotado: ${personKW.toFixed(2)} kW.`
    );
  }

  const lightKW = ((input.lightingWM2 * floorArea) / 1000) * (lightHours / 24);
  const fanKW = input.fanPowerKW * (opHours / 24);
  const peopleKW = input.peopleCount * personKW * (peopleHours / 24);
  const internalKW = lightKW + fanKW + peopleKW;

  const baseLoad24hKW =
    transmissionKW + productCoolingKW + respirationKW + infiltrationKW + internalKW;
  const safetyMult = 1 + input.safetyFactorPct / 100;
  const safetyLoad24hKW = baseLoad24hKW * safetyMult;
  const totalDailyKWh = safetyLoad24hKW * 24;
  const peakEvaporatorKW = totalDailyKWh / opHours;

  const assumptions = [
    `Resistência superficial combinada da envoltória R_{si} + R_{se} = ${surfRes.toFixed(2)} m²·K/W (sem pontes térmicas estruturais).`,
    usesSharedFloorU
      ? `Coeficiente U compartilhado entre paredes, teto e piso (U = ${uValueWallWM2K.toFixed(3)} W/(m²·K)).`
      : `Coeficientes distintos: U_parede/teto = ${uValueWallWM2K.toFixed(3)} W/(m²·K), U_piso = ${uValueFloorWM2K.toFixed(3)} W/(m²·K).`,
    `Infiltração calculada pelo módulo psicrométrico unificado (${stAmb.engineLabel}) a altitude ${altM.toFixed(0)} m e umidade interna de ${roomRh.toFixed(0)}%.`,
    `Cargas internas distribuídas em 24h: iluminação ${lightHours} h/dia, forçadores ${opHours} h/dia, ocupação ${peopleHours} h/dia (${(personKW * 1000).toFixed(0)} W/pessoa).`,
    'Balanço em regime permanente médio diário com fator de operação aplicado na potência requerida dos evaporadores.',
  ];

  return {
    volumeM3,
    surfaceAreaM2,
    uValueWallWM2K,
    uValueFloorWM2K,
    transmissionKW,
    productCoolingKW,
    respirationKW,
    infiltrationKW,
    internalKW,
    baseLoad24hKW,
    safetyLoad24hKW,
    totalDailyKWh,
    peakEvaporatorKW,
    warnings,
    assumptions,
  };
}

export interface TransientSimInput {
  roomVolumeM3: number;
  initialRoomTempC: number;
  targetRoomTempC: number;
  targetProductTempC?: number; // Explicit product target; defaults to targetRoomTempC + 1.0 °C
  ambientTempC: number;
  uaRoomKWK: number; // overall envelope UA [kW/K]
  productMassKg: number;
  productId: string;
  initialProductTempC: number;
  evapNominalCapacityKW: number; // Rated capacity at targetRoomTempC
  productUaKWK: number; // Convective heat transfer UA between product & room air
  durationHours: number;
}

export interface TransientPoint {
  hour: number;
  tRoomC: number;
  tProductC: number;
  qEvapKW: number;
  qTransmissionKW: number;
}

export interface TransientConvergenceInfo {
  stepMinutesUsed: number;
  comparedStepMinutes: number;
  maxRoomTempDiffK: number;
  maxProductTempDiffK: number;
  timeToTargetDiffH: number | null;
  timeToTargetRoomDiffH: number | null;
  converged: boolean;
}

export interface TransientSimOutput {
  series: TransientPoint[];
  targetProductTempCUsed: number;
  timeToTargetRoomHours: number | null;
  timeToTargetProductHours: number | null;
  roomTargetReached: boolean;
  productTargetReached: boolean;
  finalRoomTempC: number;
  finalProductTempC: number;
  convergence: TransientConvergenceInfo;
  warnings: string[];
  assumptions: string[];
}

export function simulateTransientCooldown(
  input: TransientSimInput
): TransientSimOutput {
  const product = PRODUCT_CATALOG.find((p) => p.id === input.productId);
  if (!product) {
    throw new RangeError(`Produto desconhecido no catálogo: ${input.productId}`);
  }
  if (!Number.isFinite(input.roomVolumeM3) || input.roomVolumeM3 <= 0) {
    throw new RangeError(`Volume da câmara inválido (${input.roomVolumeM3} m³); esperado > 0.`);
  }
  if (!Number.isFinite(input.productMassKg) || input.productMassKg <= 0) {
    throw new RangeError(`Massa do produto inválida (${input.productMassKg} kg); esperado > 0.`);
  }
  if (!Number.isFinite(input.evapNominalCapacityKW) || input.evapNominalCapacityKW <= 0) {
    throw new RangeError(`Capacidade nominal do evaporador inválida (${input.evapNominalCapacityKW} kW); esperado > 0.`);
  }
  if (!Number.isFinite(input.productUaKWK) || input.productUaKWK <= 0) {
    throw new RangeError(`UA convectivo produto-ar inválido (${input.productUaKWK} kW/K); esperado > 0.`);
  }
  if (!Number.isFinite(input.uaRoomKWK) || input.uaRoomKWK < 0) {
    throw new RangeError(`UA da envoltória inválido (${input.uaRoomKWK} kW/K); esperado >= 0.`);
  }

  if (!Number.isFinite(input.initialRoomTempC)) {
    throw new RangeError(`Temperatura inicial da câmara inválida (${input.initialRoomTempC} °C).`);
  }
  if (!Number.isFinite(input.targetRoomTempC)) {
    throw new RangeError(`Temperatura alvo da câmara inválida (${input.targetRoomTempC} °C).`);
  }
  if (!Number.isFinite(input.ambientTempC)) {
    throw new RangeError(`Temperatura ambiente inválida (${input.ambientTempC} °C).`);
  }
  if (!Number.isFinite(input.initialProductTempC)) {
    throw new RangeError(`Temperatura inicial do produto inválida (${input.initialProductTempC} °C).`);
  }
  if (!Number.isFinite(input.durationHours) || input.durationHours <= 0) {
    throw new RangeError(`Duração da simulação inválida (${input.durationHours} h); esperado valor finito > 0.`);
  }

  const targetProdTempC = input.targetProductTempC ?? input.targetRoomTempC + 1.0;
  if (!Number.isFinite(targetProdTempC)) {
    throw new RangeError(`Temperatura alvo do produto inválida (${targetProdTempC} °C).`);
  }

  const warnings: string[] = [];
  const duration = Math.min(72, Math.max(2, input.durationHours));
  if (duration !== input.durationHours) {
    warnings.push(
      `Duração solicitada (${input.durationHours.toFixed(1)} h) fora da faixa [2; 72] h; valor efetivo simulado: ${duration.toFixed(1)} h.`
    );
  }
  const cRoomKJK = Math.max(50, input.roomVolumeM3 * 1.25 * 1.006 + input.roomVolumeM3 * 4.0);
  const massKg = input.productMassKg;
  const prodUA = input.productUaKWK;
  const envUA = input.uaRoomKWK;

  const getProductEffectiveCp = (tempC: number): number => {
    const tf = product.freezingPointC;
    if (tempC >= tf - 1.5 && tempC <= tf) {
      return 0.5 * (product.cpAboveKJKgK + product.cpBelowKJKgK) + product.latentHeatKJKg / 1.5;
    }
    return tempC > tf ? product.cpAboveKJKgK : product.cpBelowKJKgK;
  };

  const getEvapCapacity = (roomT: number): number => {
    if (roomT <= input.targetRoomTempC - 0.5) return 0;
    const band = roomT - (input.targetRoomTempC - 0.5);
    const modulation = band < 2.5 ? band / 2.5 : 1;
    const tempScale = Math.max(0.45, Math.min(1.65, 1 + 0.028 * (roomT - input.targetRoomTempC)));
    return input.evapNominalCapacityKW * tempScale * modulation;
  };

  const runEuler = (dtHours: number) => {
    const dtSec = dtHours * 3600;
    const steps = Math.round(duration / dtHours);
    const sampleStepHours = 0.2;
    const sampleEvery = Math.max(1, Math.round(sampleStepHours / dtHours));

    let tRoom = input.initialRoomTempC;
    let tProd = input.initialProductTempC;
    let timeToTargetRoomHours: number | null =
      tRoom <= input.targetRoomTempC ? 0 : null;
    let timeToTargetProductHours: number | null =
      tProd <= targetProdTempC ? 0 : null;
    const series: TransientPoint[] = [];

    for (let i = 0; i <= steps; i++) {
      const hour = Number((i * dtHours).toFixed(3));
      const qTrans = envUA * Math.max(0, input.ambientTempC - tRoom);
      const qEvap = getEvapCapacity(tRoom);

      if (i % sampleEvery === 0 || i === steps) {
        series.push({
          hour: Number(hour.toFixed(2)),
          tRoomC: Number(tRoom.toFixed(2)),
          tProductC: Number(tProd.toFixed(2)),
          qEvapKW: Number(qEvap.toFixed(2)),
          qTransmissionKW: Number(qTrans.toFixed(2)),
        });
      }

      if (timeToTargetRoomHours === null && tRoom <= input.targetRoomTempC) {
        timeToTargetRoomHours = Number(hour.toFixed(2));
      }
      if (timeToTargetProductHours === null && tProd <= targetProdTempC) {
        timeToTargetProductHours = Number(hour.toFixed(2));
      }

      if (i === steps) break;

      const qProdToRoom = prodUA * (tProd - tRoom);
      const qResp = (massKg / 1000) * (product.respirationWPerTonne / 1000);
      const cpProd = getProductEffectiveCp(tProd);
      const cProdKJK = massKg * cpProd;

      const dTRoom = ((qTrans + qProdToRoom - qEvap) * dtSec) / cRoomKJK;
      const dTProd = ((-qProdToRoom + qResp) * dtSec) / cProdKJK;

      tRoom = tRoom + dTRoom;
      tProd = tProd + dTProd;
    }

    return {
      series,
      timeToTargetRoomHours,
      timeToTargetProductHours,
      finalRoomTempC: tRoom,
      finalProductTempC: tProd,
    };
  };

  // Automatic step-refinement convergence check: Δt = 1.5 min vs Δt/2 = 0.75 min
  const runBase = runEuler(0.025);
  let runRef = runEuler(0.0125);
  const compare = (a: ReturnType<typeof runEuler>, b: ReturnType<typeof runEuler>) => {
    const len = Math.min(a.series.length, b.series.length);
    let maxRoom = 0;
    let maxProd = 0;
    for (let i = 0; i < len; i++) {
      maxRoom = Math.max(maxRoom, Math.abs(a.series[i].tRoomC - b.series[i].tRoomC));
      maxProd = Math.max(maxProd, Math.abs(a.series[i].tProductC - b.series[i].tProductC));
    }
    const timeDiff =
      a.timeToTargetProductHours !== null && b.timeToTargetProductHours !== null
        ? Math.abs(a.timeToTargetProductHours - b.timeToTargetProductHours)
        : a.timeToTargetProductHours === b.timeToTargetProductHours
          ? null
          : Infinity;
    const roomTimeDiff =
      a.timeToTargetRoomHours !== null && b.timeToTargetRoomHours !== null
        ? Math.abs(a.timeToTargetRoomHours - b.timeToTargetRoomHours)
        : a.timeToTargetRoomHours === b.timeToTargetRoomHours
          ? null
          : Infinity;
    return { maxRoom, maxProd, timeDiff, roomTimeDiff };
  };

  let usedDtMin = 0.75;
  let comparedDtMin = 1.5;
  let diff = compare(runBase, runRef);

  if (
    diff.maxRoom > 0.5 ||
    diff.maxProd > 0.5 ||
    (diff.timeDiff !== null && diff.timeDiff > 0.25) ||
    (diff.roomTimeDiff !== null && diff.roomTimeDiff > 0.25)
  ) {
    const runFine = runEuler(0.00625);
    diff = compare(runRef, runFine);
    runRef = runFine;
    usedDtMin = 0.375;
    comparedDtMin = 0.75;
  }

  const converged =
    diff.maxRoom <= 0.5 &&
    diff.maxProd <= 0.5 &&
    (diff.timeDiff === null || (Number.isFinite(diff.timeDiff) && diff.timeDiff <= 0.25)) &&
    (diff.roomTimeDiff === null || (Number.isFinite(diff.roomTimeDiff) && diff.roomTimeDiff <= 0.25));

  const roomTargetReached = runRef.timeToTargetRoomHours !== null;
  const productTargetReached = runRef.timeToTargetProductHours !== null;
  if (!roomTargetReached) {
    warnings.push(
      `Meta de temperatura do ar (${input.targetRoomTempC.toFixed(1)} °C) não atingida dentro de ${duration.toFixed(1)} h (final: ${runRef.finalRoomTempC.toFixed(1)} °C).`
    );
  }
  if (!productTargetReached) {
    warnings.push(
      `Meta de temperatura do produto (${targetProdTempC.toFixed(1)} °C) não atingida dentro de ${duration.toFixed(1)} h (final: ${runRef.finalProductTempC.toFixed(1)} °C).`
    );
  }

  return {
    series: runRef.series,
    targetProductTempCUsed: targetProdTempC,
    timeToTargetRoomHours: runRef.timeToTargetRoomHours,
    timeToTargetProductHours: runRef.timeToTargetProductHours,
    roomTargetReached,
    productTargetReached,
    finalRoomTempC: runRef.finalRoomTempC,
    finalProductTempC: runRef.finalProductTempC,
    convergence: {
      stepMinutesUsed: usedDtMin,
      comparedStepMinutes: comparedDtMin,
      maxRoomTempDiffK: Number(diff.maxRoom.toFixed(3)),
      maxProductTempDiffK: Number(diff.maxProd.toFixed(3)),
      timeToTargetDiffH:
        diff.timeDiff !== null && Number.isFinite(diff.timeDiff)
          ? Number(diff.timeDiff.toFixed(2))
          : null,
      timeToTargetRoomDiffH:
        diff.roomTimeDiff !== null && Number.isFinite(diff.roomTimeDiff)
          ? Number(diff.roomTimeDiff.toFixed(2))
          : null,
      converged,
    },
    warnings,
    assumptions: [
      'Modelo de capacidade térmica concentrada (lumped capacitance): considera temperatura uniforme no produto (mais representativo quando o número de Biot Bi < 0,1; em peças grandes ou embaladas, o núcleo esfria mais lentamente que a média concentrada).',
      'Transição de congelamento representada pelo método da capacidade calorífica aparente distribuída em faixa pastosa de 1,5 K.',
      `Alvo térmico do produto: ${targetProdTempC.toFixed(1)} °C (${input.targetProductTempC !== undefined ? 'informado explicitamente' : 'padrão setpoint + 1,0 K'}).`,
      `Integração explícita de Euler com verificação automática de convergência Δt=${usedDtMin} min vs ${comparedDtMin} min (ΔT_ar máx = ${diff.maxRoom.toFixed(3)} K; ΔT_prod máx = ${diff.maxProd.toFixed(3)} K). Sem limitação artificial final que mascare instabilidade numérica.`,
    ],
  };
}
