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
  lightingHoursPerDay?: number;
  peopleHoursPerDay?: number;
  personHeatKW?: number;
}

export interface ColdRoomLoadOutput {
  volumeM3: number;
  surfaceAreaM2: number;
  uValueWallWM2K: number;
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
  const L = Math.max(1, input.lengthM);
  const W = Math.max(1, input.widthM);
  const H = Math.max(1.8, input.heightM);
  const volumeM3 = L * W * H;

  const wallCeilingArea = 2 * (L * H + W * H) + L * W;
  const floorArea = L * W;
  const surfaceAreaM2 = wallCeilingArea + floorArea;

  const insul = INSULATION_MATERIALS[input.insulationId];
  const thickM = Math.max(0.03, input.wallThicknessMm / 1000);
  const surfRes = Math.max(0.05, Math.min(0.4, input.surfaceResistanceM2KW ?? 0.17));
  const uValueWallWM2K = 1 / (surfRes + thickM / insul.lambdaWMK);

  const deltaWallK = Math.max(0, input.ambientTempC - input.roomTempC);
  const deltaFloorK = Math.max(0, input.floorGroundTempC - input.roomTempC);

  if (input.roomTempC < 0 && input.wallThicknessMm < 100) {
    warnings.push(
      'Câmara de congelados com espessura < 100 mm apresenta risco de condensação superficial externa e consumo elevado.'
    );
  }

  const transmissionKW =
    (uValueWallWM2K * wallCeilingArea * deltaWallK +
      uValueWallWM2K * floorArea * deltaFloorK) /
    1000;

  // Product heat load (24h average)
  const product =
    PRODUCT_CATALOG.find((p) => p.id === input.productId) ?? PRODUCT_CATALOG[0];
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
  }

  const productCoolingKW = (Math.max(0, input.dailyIntakeKg) * qPerKgKJ) / 86400;
  const respirationKW =
    ((Math.max(0, input.storedMassKg) / 1000) * product.respirationWPerTonne) / 1000;

  // Infiltration using unified psychrometric solver (respecting altitude & internal RH)
  const altM = input.altitudeM ?? 0;
  const roomRh = Math.max(40, Math.min(98, input.roomRhPct ?? 85));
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
    (Math.max(0, input.airChangesPerDay) *
      volumeM3 *
      stRoom.densityKgM3 *
      Math.max(0, stAmb.enthalpyKJkg - stRoom.enthalpyKJkg)) /
    86400;

  // Internal loads
  const opHours = Math.min(24, Math.max(8, input.operatingHoursPerDay));
  const lightHours = Math.min(24, Math.max(0, input.lightingHoursPerDay ?? 8));
  const peopleHours = Math.min(24, Math.max(0, input.peopleHoursPerDay ?? 6));
  const personKW = Math.max(0.1, Math.min(0.6, input.personHeatKW ?? 0.27));

  const lightKW = ((input.lightingWM2 * floorArea) / 1000) * (lightHours / 24);
  const fanKW = Math.max(0, input.fanPowerKW) * (opHours / 24);
  const peopleKW = Math.max(0, input.peopleCount) * personKW * (peopleHours / 24);
  const internalKW = lightKW + fanKW + peopleKW;

  const baseLoad24hKW =
    transmissionKW + productCoolingKW + respirationKW + infiltrationKW + internalKW;
  const safetyMult = 1 + Math.max(0, input.safetyFactorPct) / 100;
  const safetyLoad24hKW = baseLoad24hKW * safetyMult;
  const totalDailyKWh = safetyLoad24hKW * 24;
  const peakEvaporatorKW = totalDailyKWh / opHours;

  const assumptions = [
    `Resistência superficial combinada da envoltória R_{si} + R_{se} = ${surfRes.toFixed(2)} m²·K/W (sem pontes térmicas estruturais).`,
    `Infiltração calculada pelo módulo psicrométrico unificado (${stAmb.engineLabel}) a altitude ${altM.toFixed(0)} m e umidade interna de ${roomRh.toFixed(0)}%.`,
    `Cargas internas distribuídas em 24h: iluminação ${lightHours} h/dia, forçadores ${opHours} h/dia, ocupação ${peopleHours} h/dia (${(personKW * 1000).toFixed(0)} W/pessoa).`,
    'Balanço em regime permanente médio diário com fator de operação aplicado na potência requerida dos evaporadores.',
  ];

  return {
    volumeM3,
    surfaceAreaM2,
    uValueWallWM2K,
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

export interface TransientSimOutput {
  series: TransientPoint[];
  timeToTargetRoomHours: number | null;
  timeToTargetProductHours: number | null;
  finalRoomTempC: number;
  finalProductTempC: number;
  assumptions: string[];
}

export function simulateTransientCooldown(
  input: TransientSimInput
): TransientSimOutput {
  const product =
    PRODUCT_CATALOG.find((p) => p.id === input.productId) ?? PRODUCT_CATALOG[0];
  const duration = Math.min(72, Math.max(2, input.durationHours));
  const dtHours = 0.025; // 1.5-minute integration step for smooth thermal stability
  const dtSec = dtHours * 3600;
  const steps = Math.round(duration / dtHours);
  const sampleEvery = 8; // Record every 0.2h (12 min)

  // Effective thermal capacitance of room air + inner liner/evaporator coil [kJ/K]
  const cRoomKJK = Math.max(120, input.roomVolumeM3 * 1.25 * 1.006 + input.roomVolumeM3 * 4.0);
  const massKg = Math.max(10, input.productMassKg);
  const prodUA = Math.max(0.05, input.productUaKWK);
  const envUA = Math.max(0.01, input.uaRoomKWK);

  let tRoom = input.initialRoomTempC;
  let tProd = input.initialProductTempC;
  let timeToTargetRoomHours: number | null =
    tRoom <= input.targetRoomTempC ? 0 : null;
  let timeToTargetProductHours: number | null =
    tProd <= input.targetRoomTempC + 1.0 ? 0 : null;

  const series: TransientPoint[] = [];

  const getProductEffectiveCp = (tempC: number): number => {
    const tf = product.freezingPointC;
    // Apparent heat capacity method across a 1.5 K phase-change mushy zone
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
    return Math.max(0.2, input.evapNominalCapacityKW) * tempScale * modulation;
  };

  for (let i = 0; i <= steps; i++) {
    const hour = Number((i * dtHours).toFixed(2));
    const qTrans = envUA * Math.max(0, input.ambientTempC - tRoom);
    const qEvap = getEvapCapacity(tRoom);

    if (i % sampleEvery === 0 || i === steps) {
      series.push({
        hour,
        tRoomC: Number(tRoom.toFixed(2)),
        tProductC: Number(tProd.toFixed(2)),
        qEvapKW: Number(qEvap.toFixed(2)),
        qTransmissionKW: Number(qTrans.toFixed(2)),
      });
    }

    if (timeToTargetRoomHours === null && tRoom <= input.targetRoomTempC) {
      timeToTargetRoomHours = hour;
    }
    if (timeToTargetProductHours === null && tProd <= input.targetRoomTempC + 1.0) {
      timeToTargetProductHours = hour;
    }

    if (i === steps) break;

    const qProdToRoom = prodUA * (tProd - tRoom);
    const qResp = (massKg / 1000) * (product.respirationWPerTonne / 1000);
    const cpProd = getProductEffectiveCp(tProd);
    const cProdKJK = massKg * cpProd;

    const dTRoom = ((qTrans + qProdToRoom - qEvap) * dtSec) / cRoomKJK;
    const dTProd = ((-qProdToRoom + qResp) * dtSec) / cProdKJK;

    tRoom = Math.max(input.targetRoomTempC - 1.5, tRoom + dTRoom);
    tProd = Math.max(input.targetRoomTempC - 0.5, tProd + dTProd);
  }

  return {
    series,
    timeToTargetRoomHours,
    timeToTargetProductHours,
    finalRoomTempC: tRoom,
    finalProductTempC: tProd,
    assumptions: [
      'Modelo de capacidade térmica concentrada (lumped capacitance): considera temperatura uniforme no produto (mais representativo quando o número de Biot Bi < 0,1; em peças grandes ou embaladas, o núcleo esfria mais lentamente que a média concentrada).',
      'Transição de congelamento representada pelo método da capacidade calorífica aparente distribuída em faixa pastosa de 1,5 K.',
      'Integração explícita de Euler com passo fixo Δt = 1,5 min (0,025 h), com modulação proporcional do evaporador em banda de 2,5 K próxima ao setpoint.',
    ],
  };
}
