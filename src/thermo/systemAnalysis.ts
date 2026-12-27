import { REFRIGERANTS } from './refrigerants';
import { classifyCycleRegime, solveCycle } from './cycles';

export interface CompressorModelInput {
  refrigerantId: string;
  displacementM3H: number; // Nominal swept displacement at nominalRpm
  rpmRatioPct: number; // VFD speed % (40..120%)
  clearancePct: number; // Clearance volume % (2..8%)
  etaIsentropicBase: number;
  etaMechElec: number;
  tEvapC: number;
  tCondC: number;
  pGasCoolerBar?: number; // Configurable gas cooler pressure hypothesis for transcritical R744 [bar]
  superheatK: number;
  subcoolK: number;
}

export interface CompressorEnvelopePoint {
  tEvapC: number;
  coolingCapacityKW: number;
  elecPowerKW: number;
  cop: number;
  volumetricEfficiencyPct: number;
  dischargeTempC: number;
}

export interface CompressorModelOutput {
  valid: boolean;
  effectiveDisplacementM3H: number;
  volumetricEfficiencyPct: number;
  massFlowKgS: number;
  coolingCapacityKW: number;
  shaftPowerKW: number;
  elecPowerKW: number;
  condenserHeatKW: number;
  cop: number;
  pressureRatio: number;
  dischargeTempC: number;
  isTranscritical: boolean;
  pGasCoolerBarUsed: number | null;
  envelope: CompressorEnvelopePoint[];
  assumptions: string[];
  warnings: string[];
}

export function solveCompressorPoint(
  input: CompressorModelInput
): CompressorModelOutput {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new RangeError(`Refrigerante desconhecido: ${input.refrigerantId}`);
  }
  if (!Number.isFinite(input.displacementM3H) || input.displacementM3H <= 0) {
    throw new RangeError(`Deslocamento nominal inválido (${input.displacementM3H} m³/h); esperado > 0.`);
  }
  if (!Number.isFinite(input.rpmRatioPct) || input.rpmRatioPct <= 0 || input.rpmRatioPct > 200) {
    throw new RangeError(`Rotação VFD inválida (${input.rpmRatioPct}%); esperado (0, 200].`);
  }
  if (!Number.isFinite(input.clearancePct) || input.clearancePct < 0 || input.clearancePct > 25) {
    throw new RangeError(`Espaço nocivo inválido (${input.clearancePct}%); esperado [0, 25]%.`);
  }
  if (!Number.isFinite(input.etaIsentropicBase) || input.etaIsentropicBase <= 0 || input.etaIsentropicBase > 1) {
    throw new RangeError(`Eficiência isentrópica inválida (${input.etaIsentropicBase}); esperado (0, 1].`);
  }
  if (!Number.isFinite(input.etaMechElec) || input.etaMechElec <= 0 || input.etaMechElec > 1) {
    throw new RangeError(`Eficiência eletromecânica inválida (${input.etaMechElec}); esperado (0, 1].`);
  }

  const pGasCoolerBar = input.pGasCoolerBar ?? 95;
  const regime = classifyCycleRegime(spec, 'single', input.tCondC);
  if (!regime.supported) {
    throw new RangeError(regime.error ?? 'Regime de operação não suportado para este refrigerante.');
  }

  const cycle = solveCycle({
    refrigerantId: input.refrigerantId,
    architecture: regime.effectiveArchitecture,
    tEvapC: input.tEvapC,
    tCondC: input.tCondC,
    pGasCoolerBar,
    superheatK: input.superheatK,
    suctionLineSuperheatK: 1,
    subcoolK: input.subcoolK,
    ihxEffectiveness: 0.5,
    etaIsentropic: input.etaIsentropicBase,
    etaVolumetric: 0.85,
    etaMechElec: input.etaMechElec,
    coolingCapacityKW: 10,
    includeDiagramPath: false,
  });

  if (
    !cycle.valid ||
    cycle.pressureRatio === null ||
    !Number.isFinite(cycle.pressureRatio) ||
    cycle.pressureRatio <= 1.0 ||
    !Number.isFinite(cycle.massFlowKgS) ||
    cycle.massFlowKgS <= 0 ||
    !cycle.points[0] ||
    !Number.isFinite(cycle.points[0].state.v) ||
    cycle.points[0].state.v <= 0
  ) {
    throw new RangeError(
      `Ciclo base inválido para o compressor (${input.refrigerantId}, Tevap=${input.tEvapC} °C, Tcond=${input.tCondC} °C): ${cycle.warnings.join(' ') || 'razão de pressão ou estados inviáveis.'}`
    );
  }

  const rp = cycle.pressureRatio;
  const c = input.clearancePct / 100;
  const kPoly = input.refrigerantId === 'R717' || input.refrigerantId === 'R744' ? 1.28 : 1.14;
  const rawEtaVol = 1 - c * (Math.pow(rp, 1 / kPoly) - 1) - 0.03;
  const warnings: string[] = [];
  if (!Number.isFinite(rawEtaVol) || rawEtaVol <= 0.05) {
    throw new RangeError(
      `Eficiência volumétrica politrópica inviável (${(rawEtaVol * 100).toFixed(1)}%) para r_p=${rp.toFixed(2)} e espaço nocivo=${input.clearancePct.toFixed(1)}%.`
    );
  }
  const etaVol = Math.min(0.97, rawEtaVol);
  if (rawEtaVol > 0.97) {
    warnings.push(`Eficiência volumétrica limitada ao teto físico de 97% (calculado ${(rawEtaVol * 100).toFixed(1)}%).`);
  }

  const effDispM3H = input.displacementM3H * (input.rpmRatioPct / 100);
  const suctionPoint = cycle.points[0];
  const v1 = suctionPoint.state.v;
  const massFlowKgS = ((effDispM3H / 3600) * etaVol) / v1;

  const unitQ0 = 10;
  const specQ0 = unitQ0 / cycle.massFlowKgS;
  const specW = cycle.compressorShaftPowerKW / cycle.massFlowKgS;

  const coolingCapacityKW = massFlowKgS * specQ0;
  const shaftPowerKW = massFlowKgS * specW;
  const elecPowerKW = shaftPowerKW / input.etaMechElec;
  const condenserHeatKW = coolingCapacityKW + shaftPowerKW;
  if (!Number.isFinite(elecPowerKW) || elecPowerKW <= 0 || !Number.isFinite(coolingCapacityKW) || coolingCapacityKW <= 0) {
    throw new RangeError('Potência elétrica ou capacidade frigorífica resultante inválida.');
  }
  const cop = coolingCapacityKW / elecPowerKW;

  const envelope: CompressorEnvelopePoint[] = [];
  const minEvap = Math.max(-35, Math.ceil(spec.minTempC + 5));
  const maxEvap = Math.min(15, Math.floor(spec.Tc - 273.15 - 15), Math.floor(input.tCondC - 10));
  const envStep = spec.category === 'Blend' ? 10 : 5;
  for (let te = minEvap; te <= maxEvap; te += envStep) {
    const cPt = solveCycle({
      refrigerantId: input.refrigerantId,
      architecture: regime.effectiveArchitecture,
      tEvapC: te,
      tCondC: input.tCondC,
      pGasCoolerBar,
      superheatK: input.superheatK,
      suctionLineSuperheatK: 1,
      subcoolK: input.subcoolK,
      ihxEffectiveness: 0.5,
      etaIsentropic: input.etaIsentropicBase,
      etaVolumetric: 0.85,
      etaMechElec: input.etaMechElec,
      coolingCapacityKW: 10,
      includeDiagramPath: false,
    });
    if (
      !cPt.valid ||
      cPt.pressureRatio === null ||
      cPt.pressureRatio <= 1.0 ||
      cPt.massFlowKgS <= 0 ||
      !cPt.points[0] ||
      cPt.points[0].state.v <= 0
    ) {
      continue;
    }
    const rpt = cPt.pressureRatio;
    const rawEv = 1 - c * (Math.pow(rpt, 1 / kPoly) - 1) - 0.03;
    if (!Number.isFinite(rawEv) || rawEv <= 0.05) continue;
    const ev = Math.min(0.97, rawEv);
    const mf = ((effDispM3H / 3600) * ev) / cPt.points[0].state.v;
    const q = mf * (10 / cPt.massFlowKgS);
    const pShaft = mf * (cPt.compressorShaftPowerKW / cPt.massFlowKgS);
    const pElec = pShaft / input.etaMechElec;
    if (!Number.isFinite(pElec) || pElec <= 0) continue;
    envelope.push({
      tEvapC: te,
      coolingCapacityKW: q,
      elecPowerKW: pElec,
      cop: q / pElec,
      volumetricEfficiencyPct: ev * 100,
      dischargeTempC: cPt.dischargeTempC,
    });
  }

  return {
    valid: true,
    effectiveDisplacementM3H: effDispM3H,
    volumetricEfficiencyPct: etaVol * 100,
    massFlowKgS,
    coolingCapacityKW,
    shaftPowerKW,
    elecPowerKW,
    condenserHeatKW,
    cop,
    pressureRatio: rp,
    dischargeTempC: cycle.dischargeTempC,
    isTranscritical: regime.isTranscritical,
    pGasCoolerBarUsed: regime.isTranscritical ? pGasCoolerBar : null,
    envelope,
    warnings,
    assumptions: [
      `Modelo politrópico de espaço nocivo (clearance = ${input.clearancePct.toFixed(1)}%, expoente k = ${kPoly.toFixed(2)}) com perda volumétrica empírica de 3%.`,
      'Eficiência isentrópica base e eletromecânica mantidas constantes ao longo da curva de rotação/razão de compressão (sem mapa polinomial de fabricante).',
      'Superaquecimento adicional na linha de sucção fixado em 1,0 K para composição do estado na admissão do compressor.',
      ...(regime.isTranscritical
        ? [
            `Operação transcrítica de R744 avaliada com pressão de gas cooler configurada em ${pGasCoolerBar.toFixed(1)} bar (hipótese de projeto, não ótimo universal).`,
          ]
        : []),
    ],
  };
}

export type ClimatePresetId = 'sp_sudeste' | 'poa_sul' | 'manaus_norte' | 'temperado_eu';

export interface ClimateBin {
  tempC: number;
  hours: number;
}

export const CLIMATE_PROFILES: Record<
  ClimatePresetId,
  { name: string; bins: ClimateBin[] }
> = {
  sp_sudeste: {
    name: 'São Paulo / Sudeste (Subtropical)',
    bins: [
      { tempC: 12, hours: 650 },
      { tempC: 16, hours: 1550 },
      { tempC: 20, hours: 2450 },
      { tempC: 24, hours: 2150 },
      { tempC: 28, hours: 1350 },
      { tempC: 32, hours: 610 },
    ],
  },
  poa_sul: {
    name: 'Porto Alegre / Sul (Temperado Úmido)',
    bins: [
      { tempC: 8, hours: 850 },
      { tempC: 13, hours: 1750 },
      { tempC: 18, hours: 2250 },
      { tempC: 23, hours: 1950 },
      { tempC: 28, hours: 1300 },
      { tempC: 33, hours: 660 },
    ],
  },
  manaus_norte: {
    name: 'Manaus / Equatorial Quente',
    bins: [
      { tempC: 23, hours: 900 },
      { tempC: 26, hours: 2350 },
      { tempC: 29, hours: 2850 },
      { tempC: 32, hours: 1850 },
      { tempC: 35, hours: 810 },
    ],
  },
  temperado_eu: {
    name: 'Europeu Moderado (Dinamarca / ASHRAE)',
    bins: [
      { tempC: 0, hours: 1450 },
      { tempC: 5, hours: 1950 },
      { tempC: 10, hours: 2050 },
      { tempC: 15, hours: 1650 },
      { tempC: 20, hours: 1150 },
      { tempC: 26, hours: 510 },
    ],
  },
};

export interface SeasonalInput {
  refrigerantId: string;
  climateId: ClimatePresetId;
  designCoolingKW: number;
  tEvapC: number;
  minCondTempC: number;
  condenserApproachK: number;
  fixedHeadCondC: number;
  pGasCoolerBar?: number; // Optional fixed hypothesis for R744 baseline [bar]
  etaIsentropic: number;
  inverterVfd: boolean;
  electricityCostPerKWh: number;
  gridCo2KgPerKWh: number;
}

export interface SeasonalBinResult {
  ambientTempC: number;
  hours: number;
  tCondC: number;
  loadRatio: number;
  coolingLoadKW: number;
  copSystem: number;
  energyKWh: number;
  isTranscritical: boolean;
}

export interface SeasonalOutput {
  valid: boolean;
  totalHours: number;
  totalCoolingMWh: number;
  totalEnergyMWh: number;
  fixedHeadEnergyMWh: number;
  energySavingsPct: number;
  seasonalCop: number;
  annualElectricityCost: number;
  annualCo2Tonnes: number;
  isPreliminaryEstimate: true;
  bins: SeasonalBinResult[];
  assumptions: string[];
}

export function solveSeasonalAnalysis(input: SeasonalInput): SeasonalOutput {
  const spec = REFRIGERANTS[input.refrigerantId];
  if (!spec) {
    throw new RangeError(`Refrigerante desconhecido: ${input.refrigerantId}`);
  }
  const profile = CLIMATE_PROFILES[input.climateId];
  if (!profile) {
    throw new RangeError(`Perfil climático desconhecido: ${input.climateId}`);
  }
  if (!Number.isFinite(input.designCoolingKW) || input.designCoolingKW <= 0) {
    throw new RangeError(`Capacidade de projeto inválida (${input.designCoolingKW} kW); esperado > 0.`);
  }
  if (!Number.isFinite(input.etaIsentropic) || input.etaIsentropic <= 0 || input.etaIsentropic > 1) {
    throw new RangeError(`Eficiência isentrópica inválida (${input.etaIsentropic}); esperado (0, 1].`);
  }
  if (!Number.isFinite(input.electricityCostPerKWh) || input.electricityCostPerKWh < 0) {
    throw new RangeError(`Tarifa de energia inválida (${input.electricityCostPerKWh}).`);
  }
  if (!Number.isFinite(input.gridCo2KgPerKWh) || input.gridCo2KgPerKWh < 0) {
    throw new RangeError(`Fator de emissão de CO₂ inválido (${input.gridCo2KgPerKWh}).`);
  }

  const minAmb = profile.bins[0].tempC;
  const maxAmb = profile.bins[profile.bins.length - 1].tempC;
  const baselinePGasCooler = input.pGasCoolerBar ?? 95;

  let totalHours = 0;
  let totalCoolingKWh = 0;
  let totalEnergyKWh = 0;
  let fixedHeadEnergyKWh = 0;

  const fixedRegime = classifyCycleRegime(spec, 'single', input.fixedHeadCondC);
  if (!fixedRegime.supported) {
    throw new RangeError(
      fixedRegime.error ?? 'Regime da referência de condensação fixa não suportado.'
    );
  }

  const cycleFixed = solveCycle({
    refrigerantId: input.refrigerantId,
    architecture: fixedRegime.effectiveArchitecture,
    tEvapC: input.tEvapC,
    tCondC: input.fixedHeadCondC,
    pGasCoolerBar: baselinePGasCooler,
    superheatK: 6,
    suctionLineSuperheatK: 1,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: input.etaIsentropic,
    etaVolumetric: 0.84,
    etaMechElec: 0.9,
    coolingCapacityKW: input.designCoolingKW,
    includeDiagramPath: false,
  });

  if (!cycleFixed.valid || !Number.isFinite(cycleFixed.copCooling) || cycleFixed.copCooling <= 0) {
    throw new RangeError(
      `Ciclo de referência (cabeça fixa, T_cond=${input.fixedHeadCondC} °C) inválido: ${cycleFixed.warnings.join(' ') || 'condição termodinâmica inviável.'}`
    );
  }

  const bins: SeasonalBinResult[] = profile.bins.map((b) => {
    if (!Number.isFinite(b.hours) || b.hours < 0) {
      throw new RangeError(`Horas inválidas no bin climático ${b.tempC} °C.`);
    }
    totalHours += b.hours;
    const span = Math.max(1, maxAmb - minAmb);
    const loadRatio = Math.min(1, Math.max(0.35, 0.35 + 0.65 * ((b.tempC - minAmb) / span)));
    const coolingLoadKW = input.designCoolingKW * loadRatio;

    const tCondFloat = Math.max(input.minCondTempC, b.tempC + input.condenserApproachK);
    const floatRegime = classifyCycleRegime(spec, 'single', tCondFloat);
    if (!floatRegime.supported) {
      throw new RangeError(
        `Bin climático ${b.tempC} °C (T_cond=${tCondFloat.toFixed(1)} °C): ${floatRegime.error}`
      );
    }

    const cycleFloat = solveCycle({
      refrigerantId: input.refrigerantId,
      architecture: floatRegime.effectiveArchitecture,
      tEvapC: input.tEvapC,
      tCondC: tCondFloat,
      pGasCoolerBar: Math.min(115, Math.max(78, 60 + tCondFloat * 1.1)),
      superheatK: 6,
      suctionLineSuperheatK: 1,
      subcoolK: 3,
      ihxEffectiveness: 0.5,
      etaIsentropic: input.etaIsentropic,
      etaVolumetric: 0.84,
      etaMechElec: 0.9,
      coolingCapacityKW: coolingLoadKW,
      includeDiagramPath: false,
    });

    if (!cycleFloat.valid || !Number.isFinite(cycleFloat.copCooling) || cycleFloat.copCooling <= 0) {
      throw new RangeError(
        `Bin climático ${b.tempC} °C (T_cond=${tCondFloat.toFixed(1)} °C) gerou ciclo inválido: ${cycleFloat.warnings.join(' ') || 'inviável.'}`
      );
    }

    const partLoadFactor = input.inverterVfd
      ? 1 + 0.14 * (1 - loadRatio)
      : 1 - 0.10 * (1 - loadRatio);

    const copSystem = cycleFloat.copCooling * partLoadFactor * 0.9;
    if (!Number.isFinite(copSystem) || copSystem <= 0) {
      throw new RangeError(`COP do sistema inválido no bin climático ${b.tempC} °C.`);
    }
    const energyKWh = (coolingLoadKW / copSystem) * b.hours;

    const copFixed = cycleFixed.copCooling * (1 - 0.1 * (1 - loadRatio)) * 0.9;
    if (!Number.isFinite(copFixed) || copFixed <= 0) {
      throw new RangeError(`COP da referência fixa inválido no bin climático ${b.tempC} °C.`);
    }
    fixedHeadEnergyKWh += (coolingLoadKW / copFixed) * b.hours;

    totalCoolingKWh += coolingLoadKW * b.hours;
    totalEnergyKWh += energyKWh;

    return {
      ambientTempC: b.tempC,
      hours: b.hours,
      tCondC: tCondFloat,
      loadRatio,
      coolingLoadKW,
      copSystem,
      energyKWh,
      isTranscritical: floatRegime.isTranscritical,
    };
  });

  if (totalHours !== 8760) {
    throw new RangeError(
      `Soma das horas dos bins climáticos (${totalHours} h) difere de 8760 h/ano.`
    );
  }

  const seasonalCop = totalCoolingKWh / totalEnergyKWh;
  const energySavingsPct =
    fixedHeadEnergyKWh > 0
      ? ((fixedHeadEnergyKWh - totalEnergyKWh) / fixedHeadEnergyKWh) * 100
      : 0;

  return {
    valid: true,
    totalHours,
    totalCoolingMWh: totalCoolingKWh / 1000,
    totalEnergyMWh: totalEnergyKWh / 1000,
    fixedHeadEnergyMWh: fixedHeadEnergyKWh / 1000,
    energySavingsPct,
    seasonalCop,
    annualElectricityCost: totalEnergyKWh * input.electricityCostPerKWh,
    annualCo2Tonnes: (totalEnergyKWh * input.gridCo2KgPerKWh) / 1000,
    isPreliminaryEstimate: true,
    bins,
    assumptions: [
      `Estimativa sazonal preliminar baseada em método de bins sintéticos (${profile.bins.length} faixas totalizando ${totalHours} h/ano; não substitui séries horárias TMY medidas em campo).`,
      'Fator de carga térmico aproximado linearmente entre 35% (faixa mais fria) e 100% (faixa mais quente).',
      'Ciclo de referência e bins avaliados com SH=6 K, SH_linha=1 K, SC=3 K, η_vol=0,84, η_ME=0,90 e fator auxiliar fixo de 0,90 (ventiladores/bombas).',
      'Modificadores de carga parcial simplificados: +14%·(1−fc) para VFD e −10%·(1−fc) para operação on/off em cabeça fixa (sem piso artificial de COP).',
      ...(input.refrigerantId === 'R744'
        ? [
            `Para CO₂ transcrítico, a pressão de gas cooler na referência fixa usa hipótese configurável de ${baselinePGasCooler.toFixed(1)} bar, e nos bins flutuantes usa a correlação empírica preliminar clamp(60 + 1,1·T_gc, 78, 115) bar.`,
          ]
        : []),
    ],
  };
}
