import { cpHumidAirFromTRH, cpHumidAirFromTW, isCoolPropReady } from './coolpropEngine';

export interface PsychroInput {
  dryBulbC: number; // Dry bulb temperature [°C]
  relativeHumidityPct: number; // 0..100 [%]
  altitudeM: number; // Altitude above sea level [m]
}

export type PsychroEngineId = 'coolprop_ha' | 'arden_buck_ideal_gas';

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
  isSupersaturated?: boolean;
  wSatGKg?: number;
  condensateGKg?: number;
}

/**
 * Standard atmospheric pressure [kPa] from altitude [m] (ASHRAE Fundamentals)
 */
export function atmosphericPressureKPa(altitudeM: number): number {
  if (!Number.isFinite(altitudeM)) {
    throw new RangeError('Altitude inválida (não finita).');
  }
  const alt = Math.max(-500, Math.min(5000, altitudeM));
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
  const dewPointC = Pw > 1e-12 ? 0.5 * (loTd + hiTd) : NaN;

  let loTw = Number.isFinite(dewPointC) ? dewPointC : -75;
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
    engineUsed: 'arden_buck_ideal_gas',
    engineLabel: 'Correlação Alternativa (Arden Buck / Gás Ideal Úmido)',
    isApproximate: true,
    warnings,
  };
}

function validatePsychroDomain(
  dryBulbC: number,
  altitudeM: number,
  warnings: string[]
): { T: number; altM: number } {
  if (!Number.isFinite(dryBulbC)) {
    throw new RangeError('Temperatura de bulbo seco inválida (não finita).');
  }
  if (!Number.isFinite(altitudeM)) {
    throw new RangeError('Altitude inválida (não finita).');
  }
  if (dryBulbC < -40 || dryBulbC > 70) {
    warnings.push(
      `Temperatura de bulbo seco (${dryBulbC.toFixed(1)} °C) fora da faixa padrão (-40 a +70 °C); valor limitado ao domínio da correlação.`
    );
  }
  if (altitudeM < -500 || altitudeM > 5000) {
    warnings.push(
      `Altitude (${altitudeM.toFixed(0)} m) fora da faixa barométrica padrão (-500 a 5000 m).`
    );
  }
  return {
    T: Math.max(-40, Math.min(70, dryBulbC)),
    altM: Math.max(-500, Math.min(5000, altitudeM)),
  };
}

export function solvePsychrometrics(input: PsychroInput): PsychroState {
  const warnings: string[] = [];
  const { T, altM } = validatePsychroDomain(input.dryBulbC, input.altitudeM, warnings);

  if (!Number.isFinite(input.relativeHumidityPct)) {
    throw new RangeError('Umidade relativa inválida (não finita).');
  }
  if (input.relativeHumidityPct < 0 || input.relativeHumidityPct > 100) {
    warnings.push(
      `Umidade relativa (${input.relativeHumidityPct.toFixed(1)}%) fora do intervalo 0%–100%; valor limitado ao domínio físico válido.`
    );
  }

  const rh = Math.max(0, Math.min(100, input.relativeHumidityPct));
  const P = atmosphericPressureKPa(altM);

  // Perfectly dry air (RH = 0): exact ideal dry-air limit with undefined dew point (NaN)
  if (rh === 0) {
    warnings.push('Ar perfeitamente seco (φ = 0%): ponto de orvalho indefinido (modelo limite seco).');
    return solveFallbackPsychro(T, 0, P, warnings);
  }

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
  altitudeM: number,
  options?: { allowExtrapolateT?: boolean }
): PsychroState {
  const warnings: string[] = [];
  let T: number;
  let altM: number;
  if (options?.allowExtrapolateT) {
    if (!Number.isFinite(dryBulbC) || !Number.isFinite(altitudeM)) {
      throw new RangeError('Entrada psicrométrica inválida (temperatura ou altitude não finita).');
    }
    T = dryBulbC;
    altM = Math.max(-500, Math.min(5000, altitudeM));
    if (dryBulbC < -40 || dryBulbC > 70) {
      warnings.push(
        `Temperatura de bulbo seco (${dryBulbC.toFixed(1)} °C) fora da faixa padrão (-40 a +70 °C); resultado extrapolado sem limitação artificial.`
      );
    }
    if (altitudeM < -500 || altitudeM > 5000) {
      warnings.push(
        `Altitude (${altitudeM.toFixed(0)} m) fora da faixa barométrica padrão (-500 a 5000 m).`
      );
    }
  } else {
    const validated = validatePsychroDomain(dryBulbC, altitudeM, warnings);
    T = validated.T;
    altM = validated.altM;
  }

  if (!Number.isFinite(humidityRatioGKg)) {
    throw new RangeError('Umidade absoluta W inválida (não finita).');
  }
  if (humidityRatioGKg < 0) {
    throw new RangeError(
      `Umidade absoluta negativa (${humidityRatioGKg.toFixed(2)} g/kg) fisicamente inválida; esperado W >= 0.`
    );
  }
  const safeWGKg = humidityRatioGKg;
  const P = atmosphericPressureKPa(altM);

  // Perfectly dry air (W = 0): exact ideal dry-air state without raising to 0.05 g/kg
  if (safeWGKg === 0) {
    warnings.push('Ar perfeitamente seco (W = 0 g/kg): ponto de orvalho indefinido (modelo limite seco).');
    return solveFallbackPsychro(T, 0, P, warnings);
  }

  if (isCoolPropReady()) {
    const cpHa = cpHumidAirFromTW(T, safeWGKg, P);
    if (cpHa) {
      if (cpHa.isSupersaturated && cpHa.wSatGKg !== undefined) {
        const excessGKg = Math.max(0, safeWGKg - cpHa.wSatGKg);
        warnings.push(
          `Estado supersaturado: W informado (${safeWGKg.toFixed(2)} g/kg) excede W_sat (${cpHa.wSatGKg.toFixed(2)} g/kg) a ${T.toFixed(1)} °C. Excesso condensável: ${excessGKg.toFixed(2)} g/kg (sem descarte silencioso).`
        );
        return {
          ...cpHa,
          isSupersaturated: true,
          wSatGKg: cpHa.wSatGKg,
          condensateGKg: excessGKg,
          engineUsed: 'coolprop_ha',
          engineLabel: 'CoolProp Humid Air (ASHRAE RP-1485 Virial EOS)',
          isApproximate: true,
          warnings,
        };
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
  const W = safeWGKg / 1000;
  const Pw = (W * P) / (0.621945 + W);
  const rawRh = (Pw / Math.max(0.05, Pws)) * 100;
  if (rawRh > 100.2) {
    const wSat = 0.621945 * (Pws / Math.max(0.1, P - Pws)) * 1000;
    const excessGKg = Math.max(0, safeWGKg - wSat);
    warnings.push(
      `Estado supersaturado: W informado (${safeWGKg.toFixed(2)} g/kg) excede W_sat (${wSat.toFixed(2)} g/kg) a ${T.toFixed(1)} °C. Excesso condensável: ${excessGKg.toFixed(2)} g/kg (sem descarte silencioso).`
    );
    const satFallback = solveFallbackPsychro(T, 100, P, warnings);
    return {
      ...satFallback,
      relativeHumidityPct: rawRh,
      humidityRatioGKg: safeWGKg,
      vaporPressureKPa: Pw,
      isSupersaturated: true,
      wSatGKg: wSat,
      condensateGKg: excessGKg,
      isApproximate: true,
    };
  }
  const rh = Math.max(0, Math.min(100, rawRh));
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
  humidifierWaterTempC?: number; // Makeup water temperature [°C]; defaults to inlet wet-bulb temperature
}

export interface PsychroProcessResult {
  state1: PsychroState;
  state2: PsychroState | null; // Stream 2 in mixing, or ADP state on coil
  stateOut: PsychroState;
  totalMassFlowKgS: number;
  totalHeatKW: number;
  sensibleHeatKW: number;
  latentHeatKW: number;
  sensibleHeatRatio: number | null;
  condensateOrWaterKgH: number;
  energyBalanceResidualKW: number;
  isApproximate: boolean;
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

  if (!Number.isFinite(input.air1FlowM3H) || input.air1FlowM3H <= 0) {
    throw new RangeError('Vazão do ar primário inválida (deve ser finita e > 0 m³/h).');
  }
  const m1 = input.air1FlowM3H / (3600 * st1.specificVolumeM3Kg);

  if (input.processType === 'mixing') {
    const st2 = solvePsychrometrics({
      dryBulbC: input.air2DryBulbC,
      relativeHumidityPct: input.air2RhPct,
      altitudeM: input.altitudeM,
    });
    warnings.push(...st2.warnings);

    if (!Number.isFinite(input.air2FlowM3H) || input.air2FlowM3H < 0) {
      throw new RangeError('Vazão do ar secundário inválida (deve ser finita e >= 0 m³/h).');
    }
    const m2 = input.air2FlowM3H / (3600 * st2.specificVolumeM3Kg);
    const mTot = m1 + m2;
    const wMix = (m1 * st1.humidityRatioGKg + m2 * st2.humidityRatioGKg) / mTot;
    const hMix = (m1 * st1.enthalpyKJkg + m2 * st2.enthalpyKJkg) / mTot;

    // Solve dry adiabatic mixing point first: never discard excess vapor when supersaturated
    const wMixKgKg = wMix / 1000;
    let loT = Math.min(st1.dryBulbC, st2.dryBulbC) - 2;
    let hiT = Math.max(st1.dryBulbC, st2.dryBulbC) + 2;
    for (let i = 0; i < 28; i++) {
      const midT = 0.5 * (loT + hiT);
      const stMid = solvePsychrometricsFromTW(midT, wMix, input.altitudeM);
      const hMid = stMid.isSupersaturated
        ? 1.006 * midT + wMixKgKg * (2501 + 1.86 * midT)
        : stMid.enthalpyKJkg;
      if (hMid < hMix) loT = midT;
      else hiT = midT;
    }
    const tDryGuess = 0.5 * (loT + hiT);
    const stSatAtDry = solvePsychrometrics({
      dryBulbC: tDryGuess,
      relativeHumidityPct: 100,
      altitudeM: input.altitudeM,
    });

    let stOut: PsychroState;
    let condensateKgH = 0;
    let energyBalanceResidualKW: number;

    if (wMix > stSatAtDry.humidityRatioGKg + 0.05) {
      // Supersaturated adiabatic mixing: solve equilibrium (T_out, φ=100%) + liquid condensate
      // First Law: h_mix = h_sat(T_out) + ((w_mix - w_sat(T_out))/1000) * h_f(T_out)
      let loS = Math.min(st1.dryBulbC, st2.dryBulbC) - 2;
      let hiS = Math.max(st1.dryBulbC, st2.dryBulbC) + 2;
      for (let i = 0; i < 32; i++) {
        const midT = 0.5 * (loS + hiS);
        const stSat = solvePsychrometrics({
          dryBulbC: midT,
          relativeHumidityPct: 100,
          altitudeM: input.altitudeM,
        });
        const wCondKgKg = Math.max(0, (wMix - stSat.humidityRatioGKg) / 1000);
        const hf = midT >= 0 ? 4.186 * midT : -333.5 + 2.1 * midT;
        const hTot = stSat.enthalpyKJkg + wCondKgKg * hf;
        if (hTot < hMix) loS = midT;
        else hiS = midT;
      }
      stOut = solvePsychrometrics({
        dryBulbC: 0.5 * (loS + hiS),
        relativeHumidityPct: 100,
        altitudeM: input.altitudeM,
      });
      const wCondKgKg = Math.max(0, (wMix - stOut.humidityRatioGKg) / 1000);
      condensateKgH = mTot * wCondKgKg * 3600;
      const hfOut = stOut.dryBulbC >= 0 ? 4.186 * stOut.dryBulbC : -333.5 + 2.1 * stOut.dryBulbC;
      energyBalanceResidualKW = Math.abs(
        mTot * hMix - mTot * (stOut.enthalpyKJkg + wCondKgKg * hfOut)
      );
      warnings.push(
        `Mistura supersaturada (névoa/condensação): equilíbrio resolvido na linha de saturação (φ = 100%) com condensado estimado de ${condensateKgH.toFixed(2)} kg/h.`
      );
    } else {
      stOut = solvePsychrometricsFromTW(tDryGuess, wMix, input.altitudeM);
      energyBalanceResidualKW = Math.abs(mTot * hMix - mTot * stOut.enthalpyKJkg);
    }

    return {
      state1: st1,
      state2: st2,
      stateOut: stOut,
      totalMassFlowKgS: mTot,
      totalHeatKW: 0,
      sensibleHeatKW: 0,
      latentHeatKW: 0,
      sensibleHeatRatio: null,
      condensateOrWaterKgH: condensateKgH,
      energyBalanceResidualKW,
      isApproximate: st1.isApproximate || st2.isApproximate || stOut.isApproximate,
      engineUsed: st1.engineUsed,
      engineLabel: st1.engineLabel,
      warnings,
      processSegments: [
        {
          from: { T: st1.dryBulbC, W: st1.humidityRatioGKg },
          to: { T: st2.dryBulbC, W: st2.humidityRatioGKg },
        },
        ...(condensateKgH > 0
          ? [
              {
                from: { T: tDryGuess, W: wMix },
                to: { T: stOut.dryBulbC, W: stOut.humidityRatioGKg },
                dashed: true,
              },
            ]
          : []),
      ],
      markers: [
        { id: '1', label: '1 · Ar Retorno', state: st1 },
        { id: '2', label: '2 · Ar Externo', state: st2 },
        { id: 'M', label: condensateKgH > 0 ? 'M · Mistura (Sat.)' : 'M · Mistura', state: stOut },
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
        energyBalanceResidualKW: 0,
        isApproximate: st1.isApproximate || stOut.isApproximate,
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
    const mCondKgS = Math.max(0, m1 * ((st1.humidityRatioGKg - stOut.humidityRatioGKg) / 1000));
    const condensateKgH = mCondKgS * 3600;
    const tCondensateC = stOut.dryBulbC;
    const hCondensateKJkg = tCondensateC >= 0 ? 4.186 * tCondensateC : -333.5 + 2.1 * tCondensateC;
    // Non-tautological residual: magnitude of the liquid condensate enthalpy term omitted when reporting
    // conventional air-side duty Q_ar = m_a*(h1 - h2) instead of full control volume Q_coil = m_a*(h1 - h2) - m_cond*h_f(T_cond)
    const condensateEnthalpyTermKW = Math.abs(mCondKgS * hCondensateKJkg);
    if (mCondKgS > 0) {
      warnings.push(
        `Serpentina úmida: Q_total (${totalHeatKW.toFixed(2)} kW) reflete o lado do ar ṁ_a(h₁−h₂); parcela entálpica do condensado drenado a ${tCondensateC.toFixed(1)} °C = ${(mCondKgS * hCondensateKJkg).toFixed(3)} kW (resíduo do volume de controle completo).`
      );
    }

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
      energyBalanceResidualKW: condensateEnthalpyTermKW,
      isApproximate: st1.isApproximate || stOut.isApproximate,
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
    if (!Number.isFinite(input.heatingDeltaTK) || input.heatingDeltaTK <= 0) {
      throw new RangeError('Elevação de temperatura ΔT no aquecimento sensível deve ser finita e > 0 K.');
    }
    const rawTOut = st1.dryBulbC + input.heatingDeltaTK;
    if (rawTOut > 70) {
      warnings.push(
        `Temperatura de saída solicitada (${rawTOut.toFixed(1)} °C) excede o domínio validado (+70 °C); resultado extrapolado sem limitação artificial.`
      );
    }
    const stOut = solvePsychrometricsFromTW(rawTOut, st1.humidityRatioGKg, input.altitudeM, {
      allowExtrapolateT: true,
    });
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
      energyBalanceResidualKW: 0,
      isApproximate: st1.isApproximate || stOut.isApproximate || rawTOut > 70,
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

  // Adiabatic humidification along constant wet-bulb / enthalpy line with explicit water enthalpy balance
  if (!Number.isFinite(input.humidifierEffectiveness) || input.humidifierEffectiveness <= 0 || input.humidifierEffectiveness > 1) {
    throw new RangeError('Efetividade do umidificador adiabático inválida (esperado entre 0 e 1, exclusivo de 0).');
  }
  const stSatWb = solvePsychrometrics({
    dryBulbC: st1.wetBulbC,
    relativeHumidityPct: 100,
    altitudeM: input.altitudeM,
  });
  const eps = input.humidifierEffectiveness;
  const tOut = st1.dryBulbC - eps * (st1.dryBulbC - stSatWb.dryBulbC);
  const wOut = st1.humidityRatioGKg + eps * (stSatWb.humidityRatioGKg - st1.humidityRatioGKg);
  const stOut = solvePsychrometricsFromTW(tOut, wOut, input.altitudeM);
  const mWaterKgS = Math.max(0, m1 * ((stOut.humidityRatioGKg - st1.humidityRatioGKg) / 1000));
  const waterKgH = mWaterKgS * 3600;
  const waterTempC = input.humidifierWaterTempC ?? st1.wetBulbC;
  const hWaterKJkg = waterTempC >= 0 ? 4.186 * waterTempC : -333.5 + 2.1 * waterTempC;
  const sensibleHeatKW = m1 * (1.006 + 1.86 * (st1.humidityRatioGKg / 1000)) * (stOut.dryBulbC - st1.dryBulbC);
  const latentHeatKW = mWaterKgS * (2501 + 1.86 * stOut.dryBulbC - hWaterKJkg);
  const totalHeatKW = m1 * (stOut.enthalpyKJkg - st1.enthalpyKJkg);
  // First Law residual: m_a * h_out - (m_a * h_in + m_w * h_w)
  const energyBalanceResidualKW = Math.abs(
    m1 * stOut.enthalpyKJkg - (m1 * st1.enthalpyKJkg + mWaterKgS * hWaterKJkg)
  );
  warnings.push(
    `Umidificação adiabática com água de reposição a ${waterTempC.toFixed(1)} °C (h_w = ${hWaterKJkg.toFixed(1)} kJ/kg); SHR não aplicável (processo quase isoentálpico).`
  );

  return {
    state1: st1,
    state2: stSatWb,
    stateOut: stOut,
    totalMassFlowKgS: m1,
    totalHeatKW,
    sensibleHeatKW,
    latentHeatKW,
    sensibleHeatRatio: null,
    condensateOrWaterKgH: waterKgH,
    energyBalanceResidualKW,
    isApproximate: st1.isApproximate || stOut.isApproximate,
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
