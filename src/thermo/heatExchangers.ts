import { REFRIGERANTS, getSaturationBubbleDew } from './refrigerants';
import { SecondaryFluidId, computeSecondaryFluidProperties } from './secondaryFluids';

export type ExchangerType = 'evaporator_air' | 'condenser_air' | 'plate_evap' | 'plate_cond';
export type FlowConfig = 'counterflow' | 'crossflow';

/** Resistências de incrustação de referência [m²·K/W] por tipo de trocador (valores típicos TEMA/ASHRAE) */
export const FOULING_DEFAULTS_M2KW: Record<ExchangerType, number> = {
  evaporator_air: 0.0001,
  condenser_air: 0.0002,
  plate_evap: 0.00004,
  plate_cond: 0.00005,
};

export interface HeatExchangerInput {
  type: ExchangerType;
  refrigerantId: string;
  heatDutyKW: number;
  tRefSatC: number; // Evaporating or condensing saturation temp (mean/dew reference)
  secondaryMedium: 'air' | SecondaryFluidId;
  concentrationPct: number;
  secInletTempC: number;
  secOutletTempC: number;
  overallU_Wm2K: number;
  foulingResistanceM2KW: number; // e.g. 0.0001
  flowConfig: FlowConfig;
}

export interface ExchangerProfilePoint {
  fraction: number; // 0..1 of heat transfer Q along secondary stream
  tRefrigerantC: number;
  tSecondaryC: number;
}

export interface HeatExchangerOutput {
  valid: boolean;
  isApproximate: boolean;
  lmtdK: number | null;
  correctionFactorF: number | null;
  effectiveLmtdK: number | null;
  effectiveU_Wm2K: number | null;
  uaRequiredKWK: number | null;
  requiredAreaM2: number | null;
  secCpKJKgK: number;
  secMassFlowKgS: number | null;
  secVolFlowM3H: number | null;
  ntu: number | null;
  capacityRateRatioCr: number;
  effectivenessPct: number | null;
  pinchK: number;
  glideK: number;
  tRefInC: number;
  tRefOutC: number;
  isValidApproach: boolean;
  crossflowNote: string | null;
  warnings: string[];
  assumptions: string[];
  profile: ExchangerProfilePoint[];
}

/**
 * Efetividade analítica de trocador de fluxo cruzado (ambos os fluidos não misturados),
 * aproximação de Incropera & DeWitt eq. 11.32.
 */
function crossflowUnmixedEffectiveness(ntu: number, cr: number): number {
  if (ntu <= 0) return 0;
  if (cr < 1e-4) return 1 - Math.exp(-ntu);
  return (
    1 -
    Math.exp(
      (Math.pow(ntu, 0.22) / cr) * (Math.exp(-cr * Math.pow(ntu, 0.78)) - 1)
    )
  );
}

/**
 * Efetividade analítica exata de trocador contracorrente.
 */
function counterflowEffectiveness(ntu: number, cr: number): number {
  if (ntu <= 0) return 0;
  if (cr < 1e-4) return 1 - Math.exp(-ntu);
  if (Math.abs(1 - cr) < 1e-4) return ntu / (1 + ntu);
  const expTerm = Math.exp(-ntu * (1 - cr));
  return (1 - expTerm) / (1 - cr * expTerm);
}

/**
 * Inversão consistente de ε → NTU para fluxo cruzado (ambos não misturados) via bissecção.
 */
function solveCrossflowUnmixedNTU(targetEps: number, cr: number): number | null {
  if (!Number.isFinite(targetEps) || targetEps <= 0) return 0;
  if (targetEps >= 0.995) return null;
  let lo = 0;
  let hi = 25;
  if (crossflowUnmixedEffectiveness(hi, cr) < targetEps) {
    return null;
  }
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    if (crossflowUnmixedEffectiveness(mid, cr) < targetEps) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export function solveHeatExchanger(input: HeatExchangerInput): HeatExchangerOutput {
  const warnings: string[] = [];
  const assumptions: string[] = [
    'Modelo de zona única em mudança de fase (sem discretização separada de desuperaquecimento no condensador ou superaquecimento seco no evaporador).',
    'Para misturas zeotrópicas, assume-se perfil linear de temperatura entre bolha e orvalho em função da fração de calor trocado Q.',
    'Fluxo cruzado modelado com ambos os fluidos não misturados (Incropera & DeWitt eq. 11.32), mantendo consistência estrita entre F, LMTD efetiva e ε-NTU.',
  ];

  const spec = REFRIGERANTS[input.refrigerantId];
  const vle = spec ? getSaturationBubbleDew(spec.id, input.tRefSatC) : null;
  const glideK = vle ? vle.glideK : 0;
  const isEvap = input.type === 'evaporator_air' || input.type === 'plate_evap';

  const isApproximate =
    glideK > 0.2 || input.secondaryMedium !== 'air' || (vle?.isApproximate ?? false);

  if (glideK > 0.2) {
    warnings.push(
      `Fluido zeotrópico com glide de ${glideK.toFixed(1)} K: capacidade térmica equivalente C_ref = Q/ΔT_glide é uma aproximação linear.`
    );
  }

  let inputError = false;
  if (!Number.isFinite(input.heatDutyKW) || input.heatDutyKW <= 0) {
    warnings.push('Carga térmica Q inválida (deve ser finita e > 0 kW).');
    inputError = true;
  }
  if (!Number.isFinite(input.overallU_Wm2K) || input.overallU_Wm2K <= 0) {
    warnings.push('Coeficiente global limpo U inválido (deve ser finito e > 0 W/(m²·K)).');
    inputError = true;
  }
  if (!Number.isFinite(input.foulingResistanceM2KW) || input.foulingResistanceM2KW < 0) {
    warnings.push('Resistência de incrustação (fouling) inválida (deve ser finita e >= 0 m²·K/W).');
    inputError = true;
  }
  if (!Number.isFinite(input.secInletTempC) || !Number.isFinite(input.secOutletTempC)) {
    warnings.push('Temperaturas de entrada/saída do fluido secundário inválidas.');
    inputError = true;
  }

  // Secondary fluid Cp and density
  let secCpKJKgK = 1.006; // air
  let secDensityKgM3: number;

  if (input.secondaryMedium !== 'air') {
    const tAvg = 0.5 * (input.secInletTempC + input.secOutletTempC);
    const props = computeSecondaryFluidProperties({
      fluidId: input.secondaryMedium,
      concentrationPct: input.concentrationPct,
      temperatureC: tAvg,
      flowRateM3H: 10,
      pipeIdMm: 50,
    });
    secCpKJKgK = props.cpKJKgK;
    secDensityKgM3 = props.densityKgM3;
    assumptions.push(`Fluido secundário: ${props.modelReference} (aproximação polinomial).`);
    if (props.isFrozen) {
      warnings.push(
        `Risco de congelamento do fluido secundário (ponto de congelamento: ${props.freezingPointC.toFixed(1)} °C).`
      );
      inputError = true;
    }
    if (!props.valid) {
      warnings.push(
        `Fluido secundário fora do domínio válido (${props.modelReference}; concentração efetiva ${input.concentrationPct.toFixed(1)}%, T média ${tAvg.toFixed(1)} °C). Trocador marcado como inválido.`
      );
      if (props.rangeWarnings.length > 0) {
        warnings.push(...props.rangeWarnings);
      }
      inputError = true;
    } else if (props.outOfRange) {
      warnings.push(...props.rangeWarnings);
    }
  } else {
    const tAvgK = 0.5 * (input.secInletTempC + input.secOutletTempC) + 273.15;
    secDensityKgM3 = 101.325 / (0.28705 * Math.max(180, tAvgK));
  }

  // Refrigerant inlet/outlet saturation profile accounting for real bubble/dew VLE
  const tBub = vle ? vle.bubbleC : input.tRefSatC;
  const tDew = vle ? vle.dewC : input.tRefSatC;
  const tRefInC = isEvap ? tBub : tDew;
  const tRefOutC = isEvap ? tDew : tBub;

  // Terminal temperature differences (dt1 at secondary inlet, dt2 at secondary outlet)
  const dt1 = isEvap
    ? input.secInletTempC - (input.flowConfig === 'counterflow' ? tRefOutC : tRefInC)
    : (input.flowConfig === 'counterflow' ? tRefOutC : tRefInC) - input.secInletTempC;
  const dt2 = isEvap
    ? input.secOutletTempC - (input.flowConfig === 'counterflow' ? tRefInC : tRefOutC)
    : (input.flowConfig === 'counterflow' ? tRefInC : tRefOutC) - input.secOutletTempC;

  const pinchK = Math.min(dt1, dt2);
  let directionValid = true;
  if (isEvap && input.secOutletTempC >= input.secInletTempC) {
    warnings.push(
      'No evaporador, a temperatura de saída do fluido secundário deve ser menor que a de entrada.'
    );
    directionValid = false;
  }
  if (!isEvap && input.secOutletTempC <= input.secInletTempC) {
    warnings.push(
      'No condensador, a temperatura de saída do fluido secundário deve ser maior que a de entrada.'
    );
    directionValid = false;
  }

  const isValidApproach = pinchK > 0.2 && directionValid;
  if (pinchK <= 0.2) {
    warnings.push(
      `Cruzamento térmico ou approach insuficiente detectado (pinch = ${pinchK.toFixed(1)} K <= 0,2 K). Ajuste a temperatura de saturação ou do fluido secundário.`
    );
  }

  // 20-point temperature profile vs normalized heat duty fraction (still shown for diagnosing crossing!)
  const profile: ExchangerProfilePoint[] = [];
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    const tSecondaryC =
      input.secInletTempC + f * (input.secOutletTempC - input.secInletTempC);
    const tRefrigerantC =
      input.flowConfig === 'counterflow'
        ? tRefOutC + f * (tRefInC - tRefOutC)
        : tRefInC + f * (tRefOutC - tRefInC);
    profile.push({
      fraction: f,
      tRefrigerantC,
      tSecondaryC,
    });
  }

  const effectiveU_Wm2K =
    !inputError
      ? 1 / (1 / input.overallU_Wm2K + input.foulingResistanceM2KW)
      : null;

  if (inputError || !isValidApproach || effectiveU_Wm2K === null) {
    return {
      valid: false,
      isApproximate,
      lmtdK: null,
      correctionFactorF: null,
      effectiveLmtdK: null,
      effectiveU_Wm2K,
      uaRequiredKWK: null,
      requiredAreaM2: null,
      secCpKJKgK,
      secMassFlowKgS: null,
      secVolFlowM3H: null,
      ntu: null,
      capacityRateRatioCr: 0,
      effectivenessPct: null,
      pinchK,
      glideK,
      tRefInC,
      tRefOutC,
      isValidApproach,
      crossflowNote: null,
      warnings,
      assumptions,
      profile,
    };
  }

  const dutyKW = input.heatDutyKW;
  const deltaSec = Math.abs(input.secInletTempC - input.secOutletTempC);
  const secMassFlowKgS = dutyKW / (secCpKJKgK * deltaSec);
  const secVolFlowM3H = (secMassFlowKgS / secDensityKgM3) * 3600;
  const cSecKWK = secMassFlowKgS * secCpKJKgK;

  // True counterflow terminal LMTD (always defined for reference F = NTU_cf / NTU_actual)
  const dt1Cf = isEvap
    ? input.secInletTempC - tRefOutC
    : tRefOutC - input.secInletTempC;
  const dt2Cf = isEvap
    ? input.secOutletTempC - tRefInC
    : tRefInC - input.secOutletTempC;
  const lmtdCounterflowK =
    Math.abs(dt1Cf - dt2Cf) < 0.01
      ? dt1Cf
      : (dt1Cf - dt2Cf) / Math.log(dt1Cf / dt2Cf);

  const lmtdK =
    Math.abs(dt1 - dt2) < 0.01 ? dt1 : (dt1 - dt2) / Math.log(dt1 / dt2);

  // Effective capacity rate of two-phase stream: Cr = 0 when isothermal (pure/azeotropic)
  let cMinKWK = cSecKWK;
  let capacityRateRatioCr = 0;
  if (glideK > 0.2) {
    const cRefEffKWK = dutyKW / glideK;
    cMinKWK = Math.min(cSecKWK, cRefEffKWK);
    const cMaxKWK = Math.max(cSecKWK, cRefEffKWK);
    capacityRateRatioCr = Math.min(0.999, Math.max(0, cMinKWK / Math.max(1e-6, cMaxKWK)));
  }

  // Exact ε = Q / Q_max using inlet temperatures (no silent clamping)
  const maxTempSpan = isEvap
    ? input.secInletTempC - tRefInC
    : tRefInC - input.secInletTempC;
  if (!Number.isFinite(maxTempSpan) || maxTempSpan <= 0.2) {
    warnings.push(
      `Diferença máxima de temperatura entre entradas insuficiente (ΔT_máx = ${Number.isFinite(maxTempSpan) ? maxTempSpan.toFixed(2) : 'N/D'} K).`
    );
    return {
      valid: false,
      isApproximate,
      lmtdK: null,
      correctionFactorF: null,
      effectiveLmtdK: null,
      effectiveU_Wm2K,
      uaRequiredKWK: null,
      requiredAreaM2: null,
      secCpKJKgK,
      secMassFlowKgS,
      secVolFlowM3H,
      ntu: null,
      capacityRateRatioCr,
      effectivenessPct: null,
      pinchK,
      glideK,
      tRefInC,
      tRefOutC,
      isValidApproach: false,
      crossflowNote: null,
      warnings,
      assumptions,
      profile,
    };
  }
  const effectivenessFrac = dutyKW / (cMinKWK * maxTempSpan);

  const rejectEffectiveness = (maxAdm: number, note: string) => {
    warnings.push(
      `Efetividade solicitada (ε = ${(effectivenessFrac * 100).toFixed(2)}%) excede o máximo admissível (ε_máx = ${(maxAdm * 100).toFixed(2)}%). ${note}`
    );
    return {
      valid: false,
      isApproximate,
      lmtdK: lmtdCounterflowK,
      correctionFactorF: null,
      effectiveLmtdK: null,
      effectiveU_Wm2K,
      uaRequiredKWK: null,
      requiredAreaM2: null,
      secCpKJKgK,
      secMassFlowKgS,
      secVolFlowM3H,
      ntu: null,
      capacityRateRatioCr,
      effectivenessPct: effectivenessFrac * 100,
      pinchK,
      glideK,
      tRefInC,
      tRefOutC,
      isValidApproach: false,
      crossflowNote: note,
      warnings,
      assumptions,
      profile,
    };
  };

  if (effectivenessFrac >= 1.0 - 1e-6) {
    return rejectEffectiveness(
      1.0,
      'Carga térmica solicitada atinge ou ultrapassa o limite termodinâmico Q_máx = C_mín · ΔT_entradas.'
    );
  }

  let ntu: number;
  let correctionFactorF: number;
  let crossflowNote: string | null = null;

  if (input.flowConfig === 'counterflow' || capacityRateRatioCr < 1e-4) {
    // Pure isothermal phase change has F = 1.0 identically for all flow configurations
    if (capacityRateRatioCr < 1e-4 && effectivenessFrac >= 0.999) {
      return rejectEffectiveness(
        0.999,
        'Efetividade acima de 99,9% exige área assintoticamente infinita em mudança de fase isotérmica.'
      );
    }
    ntu =
      capacityRateRatioCr < 1e-4
        ? -Math.log(1 - effectivenessFrac)
        : dutyKW / lmtdCounterflowK / cMinKWK;
    correctionFactorF = 1.0;
    if (input.flowConfig === 'crossflow' && capacityRateRatioCr < 1e-4) {
      crossflowNote =
        'Mudança de fase isotérmica (Cr ≈ 0): fator de correção geométrico F = 1,0 exatamente igual ao contracorrente.';
      assumptions.push(crossflowNote);
    }
  } else {
    // Crossflow (both unmixed) with zeotropic glide: solve NTU from Incropera & DeWitt eq. 11.32
    // Check true asymptotic limit for this Cr instead of clamping silently to 0.994
    const maxCrossflowEps = crossflowUnmixedEffectiveness(120, capacityRateRatioCr);
    if (effectivenessFrac >= maxCrossflowEps - 1e-4) {
      return rejectEffectiveness(
        maxCrossflowEps,
        `Configuração de fluxo cruzado simples não misturado (Cr = ${capacityRateRatioCr.toFixed(2)}) não alcança essa temperatura. Considere arranjo contracorrente ou multipasse.`
      );
    }
    const ntuCf = dutyKW / lmtdCounterflowK / cMinKWK;
    const solvedNtu = solveCrossflowUnmixedNTU(effectivenessFrac, capacityRateRatioCr);
    if (solvedNtu === null) {
      return rejectEffectiveness(
        maxCrossflowEps,
        `Temperatura desejada inexequível em fluxo cruzado simples não misturado (Cr = ${capacityRateRatioCr.toFixed(2)}).`
      );
    }
    ntu = solvedNtu;
    correctionFactorF = Math.min(1.0, Math.max(0.05, ntuCf / ntu));
    crossflowNote = `Fluxo cruzado (ambos não misturados, Incropera eq. 11.32): F = ${correctionFactorF.toFixed(3)} derivado exatamente de NTU_cf / NTU_cruzado.`;
    assumptions.push(crossflowNote);
    if (correctionFactorF < 0.75) {
      warnings.push(
        `Fator de correção geométrico baixo (F = ${correctionFactorF.toFixed(2)} < 0,75): recomenda-se arranjo contracorrente ou passes em série.`
      );
    }
  }

  const uaRequiredKWK = ntu * cMinKWK;
  const effectiveLmtdK = dutyKW / uaRequiredKWK;
  const requiredAreaM2 = (uaRequiredKWK * 1000) / effectiveU_Wm2K;
  const reportedEffectivenessPct =
    (input.flowConfig === 'counterflow' || capacityRateRatioCr < 1e-4
      ? counterflowEffectiveness(ntu, capacityRateRatioCr)
      : crossflowUnmixedEffectiveness(ntu, capacityRateRatioCr)) * 100;

  return {
    valid: true,
    isApproximate,
    lmtdK: input.flowConfig === 'crossflow' && capacityRateRatioCr >= 1e-4 ? lmtdCounterflowK : lmtdK,
    correctionFactorF,
    effectiveLmtdK,
    effectiveU_Wm2K,
    uaRequiredKWK,
    requiredAreaM2,
    secCpKJKgK,
    secMassFlowKgS,
    secVolFlowM3H,
    ntu,
    capacityRateRatioCr,
    effectivenessPct: reportedEffectivenessPct,
    pinchK,
    glideK,
    tRefInC,
    tRefOutC,
    isValidApproach,
    crossflowNote,
    warnings,
    assumptions,
    profile,
  };
}
