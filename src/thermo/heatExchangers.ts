import { REFRIGERANTS, getSaturationBubbleDew } from './refrigerants';
import { SecondaryFluidId, computeSecondaryFluidProperties } from './secondaryFluids';

export type ExchangerType = 'evaporator_air' | 'condenser_air' | 'plate_evap' | 'plate_cond';
export type FlowConfig = 'counterflow' | 'crossflow';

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
  lmtdK: number;
  correctionFactorF: number;
  effectiveLmtdK: number;
  effectiveU_Wm2K: number;
  uaRequiredKWK: number;
  requiredAreaM2: number;
  secCpKJKgK: number;
  secMassFlowKgS: number;
  secVolFlowM3H: number;
  ntu: number;
  capacityRateRatioCr: number;
  effectivenessPct: number;
  pinchK: number;
  glideK: number;
  tRefInC: number;
  tRefOutC: number;
  isValidApproach: boolean;
  warnings: string[];
  assumptions: string[];
  profile: ExchangerProfilePoint[];
}

export function solveHeatExchanger(input: HeatExchangerInput): HeatExchangerOutput {
  const warnings: string[] = [];
  const assumptions: string[] = [
    'Modelo de zona única em mudança de fase (sem discretização separada de desuperaquecimento no condensador ou superaquecimento seco no evaporador).',
    'Para misturas zeotrópicas, assume-se perfil linear de temperatura entre bolha e orvalho em função da fração de calor trocado Q.',
  ];

  const spec = REFRIGERANTS[input.refrigerantId];
  const vle = spec ? getSaturationBubbleDew(spec.id, input.tRefSatC) : null;
  const glideK = vle ? vle.glideK : 0;
  const dutyKW = Math.max(0.5, input.heatDutyKW);

  const isEvap = input.type === 'evaporator_air' || input.type === 'plate_evap';

  // Secondary fluid Cp and density
  let secCpKJKgK = 1.006; // air
  let secDensityKgM3 = 1.2;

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
    if (props.isFrozen) {
      warnings.push(
        `Risco de congelamento do fluido secundário (ponto de congelamento: ${props.freezingPointC.toFixed(1)} °C).`
      );
    }
    if (props.outOfRange) {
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
  const isValidApproach = pinchK > 0.2;

  if (!isValidApproach) {
    warnings.push(
      `Cruzamento ou approach insuficiente detectado (pinch = ${pinchK.toFixed(1)} K). Ajuste a temperatura de saturação ou do fluido secundário.`
    );
  }

  const safeDt1 = Math.max(0.2, dt1);
  const safeDt2 = Math.max(0.2, dt2);
  const lmtdK =
    Math.abs(safeDt1 - safeDt2) < 0.01
      ? safeDt1
      : (safeDt1 - safeDt2) / Math.log(safeDt1 / safeDt2);

  // Secondary flow & heat capacity rate C_sec
  const deltaSec = Math.abs(input.secInletTempC - input.secOutletTempC);
  const safeDeltaSec = Math.max(0.5, deltaSec);
  if (isEvap && input.secOutletTempC >= input.secInletTempC) {
    warnings.push('No evaporador, a temperatura de saída do fluido secundário deve ser menor que a de entrada.');
  }
  if (!isEvap && input.secOutletTempC <= input.secInletTempC) {
    warnings.push('No condensador, a temperatura de saída do fluido secundário deve ser maior que a de entrada.');
  }

  const secMassFlowKgS = dutyKW / (secCpKJKgK * safeDeltaSec);
  const secVolFlowM3H = (secMassFlowKgS / secDensityKgM3) * 3600;
  const cSecKWK = secMassFlowKgS * secCpKJKgK;

  // Effective capacity rate of two-phase stream: Cr = 0 when isothermal (pure/azeotropic),
  // Cr = C_min / C_max > 0 when zeotropic glide > 0.2 K (linear enthalpy-temperature approximation)
  let cMinKWK = cSecKWK;
  let capacityRateRatioCr = 0;
  if (glideK > 0.2) {
    const cRefEffKWK = dutyKW / glideK;
    cMinKWK = Math.min(cSecKWK, cRefEffKWK);
    const cMaxKWK = Math.max(cSecKWK, cRefEffKWK);
    capacityRateRatioCr = Math.min(0.999, Math.max(0, cMinKWK / Math.max(1e-6, cMaxKWK)));
  }

  // Correction factor F for crossflow (both fluids unmixed proxy when glide > 0; 1.0 when Cr = 0 isothermal)
  const maxSpan = Math.max(
    1,
    isEvap ? input.secInletTempC - tRefInC : tRefInC - input.secInletTempC
  );
  const P_eff = Math.min(0.92, Math.max(0.05, deltaSec / maxSpan));
  const correctionFactorF =
    input.flowConfig === 'counterflow'
      ? 1.0
      : capacityRateRatioCr < 0.02
        ? 1.0 // Pure isothermal phase change has F = 1.0 regardless of flow geometry
        : Math.max(0.75, 1.0 - 0.14 * capacityRateRatioCr * P_eff);

  if (input.flowConfig === 'crossflow' && capacityRateRatioCr < 0.02) {
    assumptions.push('Em mudança de fase isotérmica (Cr ≈ 0), o fator de correção geométrico F = 1,0 vale tanto para contracorrente quanto para fluxo cruzado.');
  }

  const effectiveLmtdK = lmtdK * correctionFactorF;

  // Clean + fouling U
  const uClean = Math.max(10, input.overallU_Wm2K);
  const rTotal = 1 / uClean + Math.max(0, input.foulingResistanceM2KW);
  const effectiveU_Wm2K = 1 / rTotal;

  const uaRequiredKWK = dutyKW / Math.max(0.2, effectiveLmtdK);
  const requiredAreaM2 = (uaRequiredKWK * 1000) / effectiveU_Wm2K;

  // Analytical ε-NTU (Incropera & DeWitt / Kays & London)
  const ntu = uaRequiredKWK / Math.max(0.01, cMinKWK);
  let effectivenessFrac: number;
  if (capacityRateRatioCr < 1e-4) {
    effectivenessFrac = 1 - Math.exp(-ntu);
  } else if (input.flowConfig === 'counterflow') {
    if (Math.abs(1 - capacityRateRatioCr) < 1e-4) {
      effectivenessFrac = ntu / (1 + ntu);
    } else {
      const expTerm = Math.exp(-ntu * (1 - capacityRateRatioCr));
      effectivenessFrac = (1 - expTerm) / (1 - capacityRateRatioCr * expTerm);
    }
  } else {
    // Crossflow, both fluids unmixed (Incropera & DeWitt eq. 11.32)
    effectivenessFrac =
      1 -
      Math.exp(
        (Math.pow(Math.max(0.001, ntu), 0.22) / capacityRateRatioCr) *
          (Math.exp(-capacityRateRatioCr * Math.pow(Math.max(0.001, ntu), 0.78)) - 1)
      );
  }
  const effectivenessPct = Math.min(99.5, Math.max(0.5, effectivenessFrac * 100));

  // 20-point temperature profile vs normalized heat duty fraction (0..1 along secondary stream)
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

  return {
    lmtdK,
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
    effectivenessPct,
    pinchK,
    glideK,
    tRefInC,
    tRefOutC,
    isValidApproach,
    warnings,
    assumptions,
    profile,
  };
}
