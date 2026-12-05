import { cpHumidAirFromTRH, cpHumidAirFromTW, isCoolPropReady } from './coolpropEngine';

export interface PsychroInput {
  dryBulbC: number; // Dry bulb temperature [°C]
  relativeHumidityPct: number; // 0..100 [%]
  altitudeM: number; // Altitude above sea level [m]
}

export type PsychroEngineId = 'coolprop_ha' | 'ashrae_hyland_wexler';

export interface PsychroState {
  dryBulbC: number;
  wetBulbC: number;
  dewPointC: number;
  relativeHumidityPct: number;
  pressureKPa: number;
  satVaporPressureKPa: number;
  vaporPressureKPa: number;
  humidityRatioGKg: number; // g_water / kg_dry_air
  enthalpyKJkg: number; // kJ / kg_dry_air
  specificVolumeM3Kg: number; // m3 / kg_dry_air
  densityKgM3: number; // kg_moist_air / m3
  engineUsed: PsychroEngineId;
  engineLabel: string;
  isApproximate: boolean;
  warnings: string[];
}

/**
 * Standard atmospheric pressure [kPa] from altitude [m] (ASHRAE Fundamentals)
 */
export function atmosphericPressureKPa(altitudeM: number): number {
  const alt = Math.max(-500, Math.min(6000, altitudeM));
  return 101.325 * Math.pow(1 - 2.25577e-5 * alt, 5.2559);
}

/**
 * Water saturation vapor pressure [kPa] (Arden Buck / ASHRAE fallback)
 */
export function waterSaturationPressureKPa(T_C: number): number {
  if (T_C >= 0) {
    return 0.61121 * Math.exp((18.678 - T_C / 234.5) * (T_C / (257.14 + T_C)));
  }
  return 0.61115 * Math.exp((23.036 - T_C / 333.7) * (T_C / (279.82 + T_C)));
}

function solveFallbackPsychro(
  T: number,
  rh: number,
  P: number,
  warnings: string[]
): PsychroState {
  const Pws = waterSaturationPressureKPa(T);
  const Pw = (rh / 100) * Pws;
  const W = 0.621945 * (Pw / Math.max(0.1, P - Pw)); // kg/kg_da

  const h = 1.006 * T + W * (2501 + 1.86 * T);
  const T_K = T + 273.15;
  const v = (0.287042 * T_K * (1 + 1.607858 * W)) / P;
  const rho = (1 + W) / v;

  let loTd = -75;
  let hiTd = T;
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (loTd + hiTd);
    if (waterSaturationPressureKPa(mid) < Pw) loTd = mid;
    else hiTd = mid;
  }
  const dewPointC = 0.5 * (loTd + hiTd);

  let loTw = dewPointC;
  let hiTw = T;
  for (let i = 0; i < 42; i++) {
    const Tw = 0.5 * (loTw + hiTw);
    const Pws_w = waterSaturationPressureKPa(Tw);
    const Ws_w = 0.621945 * (Pws_w / Math.max(0.1, P - Pws_w));
    const W_calc =
      Tw >= 0
        ? ((2501 - 2.326 * Tw) * Ws_w - 1.006 * (T - Tw)) / (2501 + 1.86 * T - 4.186 * Tw)
        : ((2830 - 0.24 * Tw) * Ws_w - 1.006 * (T - Tw)) / (2830 + 1.86 * T - 2.1 * Tw);
    if (W_calc < W) loTw = Tw;
    else hiTw = Tw;
  }
  const wetBulbC = 0.5 * (loTw + hiTw);

  return {
    dryBulbC: T,
    wetBulbC,
    dewPointC,
    relativeHumidityPct: rh,
    pressureKPa: P,
    satVaporPressureKPa: Pws,
    vaporPressureKPa: Pw,
    humidityRatioGKg: W * 1000,
    enthalpyKJkg: h,
    specificVolumeM3Kg: v,
    densityKgM3: rho,
    engineUsed: 'ashrae_hyland_wexler',
    engineLabel: 'Correlação Alternativa (Arden Buck / Gás Ideal Úmido)',
    isApproximate: true,
    warnings,
  };
}

export function solvePsychrometrics(input: PsychroInput): PsychroState {
  const warnings: string[] = [];
  if (input.dryBulbC < -40 || input.dryBulbC > 70) {
    warnings.push(
      `Temperatura de bulbo seco (${input.dryBulbC.toFixed(1)} °C) fora da faixa padrão (-40 a +70 °C); valor ajustado.`
    );
  }
  if (input.relativeHumidityPct < 0.5 || input.relativeHumidityPct > 100) {
    warnings.push(
      `Umidade relativa (${input.relativeHumidityPct.toFixed(1)}%) fora do intervalo 0,5%–100%; valor limitado.`
    );
  }
  if (input.altitudeM < -500 || input.altitudeM > 5000) {
    warnings.push(
      `Altitude (${input.altitudeM.toFixed(0)} m) fora da faixa barométrica padrão (-500 a 5000 m).`
    );
  }

  const T = Math.max(-40, Math.min(70, input.dryBulbC));
  const rh = Math.max(0.5, Math.min(100, input.relativeHumidityPct));
  const P = atmosphericPressureKPa(input.altitudeM);

  if (isCoolPropReady()) {
    const cpHa = cpHumidAirFromTRH(T, rh, P);
    if (cpHa) {
      return {
        ...cpHa,
        engineUsed: 'coolprop_ha',
        engineLabel: 'CoolProp Humid Air (ASHRAE RP-1485 Virial EOS)',
        isApproximate: warnings.length > 0,
        warnings,
      };
    }
  }

  return solveFallbackPsychro(T, rh, P, warnings);
}

/**
 * Solve moist air state directly from (T_db, W_g_kg, altitude)
 */
export function solvePsychrometricsFromTW(
  dryBulbC: number,
  humidityRatioGKg: number,
  altitudeM: number
): PsychroState {
  const warnings: string[] = [];
  const T = Math.max(-40, Math.min(70, dryBulbC));
  const P = atmosphericPressureKPa(altitudeM);

  if (isCoolPropReady()) {
    const cpHa = cpHumidAirFromTW(T, Math.max(0.05, humidityRatioGKg), P);
    if (cpHa) {
      if (humidityRatioGKg > cpHa.humidityRatioGKg + 0.15) {
        warnings.push(
          'Umidade absoluta informada excede a capacidade de saturação nesta temperatura; estado limitado a φ = 100%.'
        );
      }
      return {
        ...cpHa,
        engineUsed: 'coolprop_ha',
        engineLabel: 'CoolProp Humid Air (ASHRAE RP-1485 Virial EOS)',
        isApproximate: warnings.length > 0,
        warnings,
      };
    }
  }

  const Pws = waterSaturationPressureKPa(T);
  const W = Math.max(0.0001, humidityRatioGKg / 1000);
  const Pw = (W * P) / (0.621945 + W);
  const rawRh = (Pw / Math.max(0.05, Pws)) * 100;
  if (rawRh > 100.2) {
    warnings.push(
      'Umidade absoluta informada excede a saturação nesta temperatura; estado limitado a φ = 100%.'
    );
  }
  const rh = Math.max(0.5, Math.min(100, rawRh));
  return solveFallbackPsychro(T, rh, P, warnings);
}

export type PsychroProcessType = 'mixing' | 'cooling_coil' | 'heating' | 'humidification';

export interface PsychroProcessInput {
  processType: PsychroProcessType;
  altitudeM: number;
  // Primary air stream (State 1)
  air1DryBulbC: number;
  air1RhPct: number;
  air1FlowM3H: number;
  // Secondary air stream (State 2 for mixing)
  air2DryBulbC: number;
  air2RhPct: number;
  air2FlowM3H: number;
  // Coil / Heating / Humidification params
  coilAdpC: number; // Apparatus Dew Point [°C]
  coilBypassFactor: number; // 0.05..0.5
  heatingDeltaTK: number; // Sensible heating ΔT [K]
  humidifierEffectiveness: number; // Adiabatic saturation effectiveness 0..0.95
}

export interface PsychroProcessResult {
  state1: PsychroState;
  state2: PsychroState | null; // Stream 2 in mixing, or ADP state on coil
  stateOut: PsychroState;
  totalMassFlowKgS: number;
  totalHeatKW: number;
  sensibleHeatKW: number;
  latentHeatKW: number;
  sensibleHeatRatio: number;
  condensateOrWaterKgH: number;
  engineUsed: PsychroEngineId;
  engineLabel: string;
  warnings: string[];
  processSegments: Array<{
    from: { T: number; W: number };
    to: { T: number; W: number };
    dashed?: boolean;
  }>;
  markers: Array<{
    id: string;
    label: string;
    state: PsychroState;
  }>;
}

export function solvePsychrometricProcess(input: PsychroProcessInput): PsychroProcessResult {
  const st1 = solvePsychrometrics({
    dryBulbC: input.air1DryBulbC,
    relativeHumidityPct: input.air1RhPct,
    altitudeM: input.altitudeM,
  });
  const warnings = [...st1.warnings];

  const m1 = Math.max(0.005, input.air1FlowM3H / (3600 * st1.specificVolumeM3Kg));

  if (input.processType === 'mixing') {
    const st2 = solvePsychrometrics({
      dryBulbC: input.air2DryBulbC,
      relativeHumidityPct: input.air2RhPct,
      altitudeM: input.altitudeM,
    });
    warnings.push(...st2.warnings);

    const m2 = Math.max(0, input.air2FlowM3H / (3600 * st2.specificVolumeM3Kg));
    const mTot = Math.max(0.01, m1 + m2);
    const wMix = (m1 * st1.humidityRatioGKg + m2 * st2.humidityRatioGKg) / mTot;
    const hMix = (m1 * st1.enthalpyKJkg + m2 * st2.enthalpyKJkg) / mTot;

    // Solve T_out to match exact enthalpy hMix & humidity wMix conservation
    let loT = Math.min(st1.dryBulbC, st2.dryBulbC) - 1;
    let hiT = Math.max(st1.dryBulbC, st2.dryBulbC) + 1;
    for (let i = 0; i < 20; i++) {
      const midT = 0.5 * (loT + hiT);
      const stMid = solvePsychrometricsFromTW(midT, wMix, input.altitudeM);
      if (stMid.enthalpyKJkg < hMix) loT = midT;
      else hiT = midT;
    }
    const stOut = solvePsychrometricsFromTW(0.5 * (loT + hiT), wMix, input.altitudeM);

    return {
      state1: st1,
      state2: st2,
      stateOut: stOut,
      totalMassFlowKgS: mTot,
      totalHeatKW: 0,
      sensibleHeatKW: 0,
      latentHeatKW: 0,
      sensibleHeatRatio: 1,
      condensateOrWaterKgH: 0,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      warnings,
      processSegments: [
        {
          from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
          to: { T: st2.dryBulbC, W: st2.humidityRatioGKg },
        },
      ],
      markers: [
        { id: '1', label: '1 · Ar Retorno', state: st1 },
        { id: '2', label: '2 · Ar Externo', state: st2 },
        { id: 'M', label: 'M · Mistura', state: stOut },
      ],
    };
  }

  if (input.processType === 'cooling_coil') {
    const tAdp = Math.min(st1.dryBulbC - 0.5, input.coilAdpC);
    const bf = Math.max(0.02, Math.min(0.6, input.coilBypassFactor));

    if (tAdp >= st1.dewPointC) {
      // Dry cooling coil (no condensation since surface temp >= dew point)
      warnings.push(
        `Orvalho do aparato (${tAdp.toFixed(1)} °C) ≥ ponto de orvalho de entrada (${st1.dewPointC.toFixed(1)} °C): resfriamento puramente sensível, sem desumidificação.`
      );
      const stAdp = solvePsychrometricsFromTW(tAdp, st1.humidityRatioGKg, input.altitudeM);
      const tOut = tAdp + bf * (st1.dryBulbC - tAdp);
      const stOut = solvePsychrometricsFromTW(tOut, st1.humidityRatioGKg, input.altitudeM);
      const totalHeatKW = m1 * (st1.enthalpyKJkg - stOut.enthalpyKJkg);

      return {
        state1: st1,
        state2: stAdp,
        stateOut: stOut,
        totalMassFlowKgS: m1,
        totalHeatKW,
        sensibleHeatKW: totalHeatKW,
        latentHeatKW: 0,
        sensibleHeatRatio: 1,
        condensateOrWaterKgH: 0,
        engineUsed: st1.engineUsed,
        engineLabel: st1.engineLabel,
        warnings,
        processSegments: [
          {
            from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
            to: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
          },
          {
            from: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
            to: { T: stAdp.dryBulbC, W: stAdp.humidityRatioGKg },
            dashed: true,
          },
        ],
        markers: [
          { id: '1', label: '1 · Entrada Serpentina', state: st1 },
          { id: '2', label: '2 · Saída Ar', state: stOut },
          { id: 'ADP', label: 'ADP · Superfície Seca', state: stAdp },
        ],
      };
    }

    const stAdp = solvePsychrometrics({
      dryBulbC: tAdp,
      relativeHumidityPct: 100,
      altitudeM: input.altitudeM,
    });
    const tOut = stAdp.dryBulbC + bf * (st1.dryBulbC - stAdp.dryBulbC);
    const wOut = stAdp.humidityRatioGKg + bf * (st1.humidityRatioGKg - stAdp.humidityRatioGKg);
    const stOut = solvePsychrometricsFromTW(tOut, Math.min(st1.humidityRatioGKg, wOut), input.altitudeM);

    const totalHeatKW = Math.max(0, m1 * (st1.enthalpyKJkg - stOut.enthalpyKJkg));
    const cpMoistAir = 1.006 + 1.86 * (st1.humidityRatioGKg / 1000);
    const sensibleHeatKW = Math.max(
      0,
      Math.min(totalHeatKW, m1 * cpMoistAir * (st1.dryBulbC - stOut.dryBulbC))
    );
    const latentHeatKW = Math.max(0, totalHeatKW - sensibleHeatKW);
    const shr = totalHeatKW > 0.01 ? sensibleHeatKW / totalHeatKW : 1;
    const condensateKgH = Math.max(0, m1 * ((st1.humidityRatioGKg - stOut.humidityRatioGKg) / 1000) * 3600);

    return {
      state1: st1,
      state2: stAdp,
      stateOut: stOut,
      totalMassFlowKgS: m1,
      totalHeatKW,
      sensibleHeatKW,
      latentHeatKW,
      sensibleHeatRatio: Math.max(0, Math.min(1, shr)),
      condensateOrWaterKgH: condensateKgH,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      warnings,
      processSegments: [
        {
          from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
          to: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
        },
        {
          from: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
          to: { T: stAdp.dryBulbC, W: stAdp.humidityRatioGKg },
          dashed: true,
        },
      ],
      markers: [
        { id: '1', label: '1 · Entrada Serpentina', state: st1 },
        { id: '2', label: '2 · Saída Ar', state: stOut },
        { id: 'ADP', label: 'ADP · Orvalho Apar.', state: stAdp },
      ],
    };
  }

  if (input.processType === 'heating') {
    const tOut = Math.min(68, st1.dryBulbC + Math.max(0.5, input.heatingDeltaTK));
    const stOut = solvePsychrometricsFromTW(tOut, st1.humidityRatioGKg, input.altitudeM);
    const totalHeatKW = m1 * (stOut.enthalpyKJkg - st1.enthalpyKJkg);
    return {
      state1: st1,
      state2: null,
      stateOut: stOut,
      totalMassFlowKgS: m1,
      totalHeatKW,
      sensibleHeatKW: totalHeatKW,
      latentHeatKW: 0,
      sensibleHeatRatio: 1,
      condensateOrWaterKgH: 0,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      warnings,
      processSegments: [
        {
          from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
          to: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
        },
      ],
      markers: [
        { id: '1', label: '1 · Entrada Aquec.', state: st1 },
        { id: '2', label: '2 · Saída Aquec.', state: stOut },
      ],
    };
  }

  // Adiabatic humidification along constant wet-bulb / enthalpy line
  const stSatWb = solvePsychrometrics({
    dryBulbC: st1.wetBulbC,
    relativeHumidityPct: 100,
    altitudeM: input.altitudeM,
  });
  const eps = Math.max(0.05, Math.min(0.95, input.humidifierEffectiveness));
  const tOut = st1.dryBulbC - eps * (st1.dryBulbC - stSatWb.dryBulbC);
  const wOut = st1.humidityRatioGKg + eps * (stSatWb.humidityRatioGKg - st1.humidityRatioGKg);
  const stOut = solvePsychrometricsFromTW(tOut, wOut, input.altitudeM);
  const waterKgH = Math.max(0, m1 * ((stOut.humidityRatioGKg - st1.humidityRatioGKg) / 1000) * 3600);
  const sensibleHeatKW = m1 * (1.006 + 1.86 * (st1.humidityRatioGKg / 1000)) * (stOut.dryBulbC - st1.dryBulbC);
  const latentHeatKW = (waterKgH / 3600) * (2501 + 1.86 * st1.dryBulbC);

  return {
    state1: st1,
    state2: stSatWb,
    stateOut: stOut,
    totalMassFlowKgS: m1,
    totalHeatKW: m1 * (stOut.enthalpyKJkg - st1.enthalpyKJkg),
    sensibleHeatKW,
    latentHeatKW,
    sensibleHeatRatio: 0,
    condensateOrWaterKgH: waterKgH,
    engineUsed: st1.engineUsed,
    engineLabel: st1.engineLabel,
    warnings,
    processSegments: [
      {
        from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
        to: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
      },
      {
        from: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
        to: { T: stSatWb.dryBulbC, W: stSatWb.humidityRatioGKg },
        dashed: true,
      },
    ],
    markers: [
      { id: '1', label: '1 · Entrada Umidif.', state: st1 },
      { id: '2', label: '2 · Saída Umidif.', state: stOut },
    ],
  };
}
