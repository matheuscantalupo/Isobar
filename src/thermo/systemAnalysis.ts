import { REFRIGERANTS } from './refrigerants';
import { solveCycle } from './cycles';

export interface CompressorModelInput {
  refrigerantId: string;
  displacementM3H: number; // Nominal swept displacement at nominalRpm
  rpmRatioPct: number; // VFD speed % (40..120%)
  clearancePct: number; // Clearance volume % (2..8%)
  etaIsentropicBase: number;
  etaMechElec: number;
  tEvapC: number;
  tCondC: number;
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
  envelope: CompressorEnvelopePoint[];
  assumptions: string[];
}

export function solveCompressorPoint(
  input: CompressorModelInput
): CompressorModelOutput {
  const spec = REFRIGERANTS[input.refrigerantId];
  const cycle = solveCycle({
    refrigerantId: input.refrigerantId,
    architecture:
      input.refrigerantId === 'R744' && input.tCondC >= 29 ? 'transcritical' : 'single',
    tEvapC: input.tEvapC,
    tCondC: input.tCondC,
    pGasCoolerBar: 95,
    superheatK: input.superheatK,
    suctionLineSuperheatK: 1,
    subcoolK: input.subcoolK,
    ihxEffectiveness: 0.5,
    etaIsentropic: input.etaIsentropicBase,
    etaVolumetric: 0.85,
    etaMechElec: input.etaMechElec,
    coolingCapacityKW: 10, // normalized for specific work & enthalpy
    includeDiagramPath: false,
  });

  const rp = Math.max(1.1, cycle.pressureRatio);
  const c = Math.max(0.01, input.clearancePct / 100);
  // Isentropic exponent proxy ~ 1.15 - 1.30
  const kPoly = input.refrigerantId === 'R717' || input.refrigerantId === 'R744' ? 1.28 : 1.14;
  const etaVol = Math.max(0.25, Math.min(0.96, 1 - c * (Math.pow(rp, 1 / kPoly) - 1) - 0.03));

  const effDispM3H = Math.max(1, input.displacementM3H) * (input.rpmRatioPct / 100);
  const suctionPoint = cycle.points[0];
  const v1 = Math.max(0.001, suctionPoint.state.v);
  const massFlowKgS = ((effDispM3H / 3600) * etaVol) / v1;

  // Specific refrigeration effect & compression work from unit cycle
  const unitQ0 = 10;
  const specQ0 = unitQ0 / cycle.massFlowKgS; // kJ/kg
  const specW = (cycle.compressorShaftPowerKW / cycle.massFlowKgS); // kJ/kg

  const coolingCapacityKW = massFlowKgS * specQ0;
  const shaftPowerKW = massFlowKgS * specW;
  const elecPowerKW = shaftPowerKW / Math.max(0.5, input.etaMechElec);
  const condenserHeatKW = coolingCapacityKW + shaftPowerKW;
  const cop = coolingCapacityKW / Math.max(0.05, elecPowerKW);

  // Generate envelope over tEvap = -35..+15 °C (clamped safely below tCond - 10)
  const envelope: CompressorEnvelopePoint[] = [];
  const minEvap = Math.max(-35, Math.ceil(spec.minTempC + 5));
  const maxEvap = Math.min(15, Math.floor((spec.Tc - 273.15) - 15), Math.floor(input.tCondC - 10));
  const envStep = spec.category === 'Blend' ? 10 : 5;
  for (let te = minEvap; te <= maxEvap; te += envStep) {
    const cPt = solveCycle({
      refrigerantId: input.refrigerantId,
      architecture:
        input.refrigerantId === 'R744' && input.tCondC >= 29 ? 'transcritical' : 'single',
      tEvapC: te,
      tCondC: input.tCondC,
      pGasCoolerBar: 95,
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
    const rpt = Math.max(1.1, cPt.pressureRatio);
    const ev = Math.max(0.2, Math.min(0.96, 1 - c * (Math.pow(rpt, 1 / kPoly) - 1) - 0.03));
    const mf = ((effDispM3H / 3600) * ev) / Math.max(0.001, cPt.points[0].state.v);
    const q = mf * (10 / cPt.massFlowKgS);
    const pShaft = mf * (cPt.compressorShaftPowerKW / cPt.massFlowKgS);
    const pElec = pShaft / Math.max(0.5, input.etaMechElec);
    envelope.push({
      tEvapC: te,
      coolingCapacityKW: q,
      elecPowerKW: pElec,
      cop: q / Math.max(0.05, pElec),
      volumetricEfficiencyPct: ev * 100,
      dischargeTempC: cPt.dischargeTempC,
    });
  }

  return {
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
    envelope,
    assumptions: [
      `Modelo politrópico de espaço nocivo (clearances = ${input.clearancePct.toFixed(1)}%, expoente k = ${kPoly.toFixed(2)}) sem queda adicional em válvulas além da perda volumétrica empírica de 3%.`,
      'Eficiência isentrópica base e eletromecânica mantidas constantes ao longo da curva de rotação/razão de compressão (sem mapa polinomial de fabricante).',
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
  minCondTempC: number; // Floating head minimum e.g. 20 °C
  condenserApproachK: number; // e.g. 10 K above ambient
  fixedHeadCondC: number; // Comparison baseline e.g. 42 °C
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
}

export interface SeasonalOutput {
  totalHours: number;
  totalCoolingMWh: number;
  totalEnergyMWh: number;
  fixedHeadEnergyMWh: number;
  energySavingsPct: number;
  seasonalCop: number;
  annualElectricityCost: number;
  annualCo2Tonnes: number;
  bins: SeasonalBinResult[];
  assumptions: string[];
}

export function solveSeasonalAnalysis(input: SeasonalInput): SeasonalOutput {
  const profile = CLIMATE_PROFILES[input.climateId];
  const minAmb = profile.bins[0].tempC;
  const maxAmb = profile.bins[profile.bins.length - 1].tempC;

  let totalHours = 0;
  let totalCoolingKWh = 0;
  let totalEnergyKWh = 0;
  let fixedHeadEnergyKWh = 0;

  // Baseline fixed head without VFD (cycle COP is independent of bin loadRatio)
  const cycleFixed = solveCycle({
    refrigerantId: input.refrigerantId,
    architecture:
      input.refrigerantId === 'R744' && input.fixedHeadCondC >= 29
        ? 'transcritical'
        : 'single',
    tEvapC: input.tEvapC,
    tCondC: input.fixedHeadCondC,
    pGasCoolerBar: 95,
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

  const bins: SeasonalBinResult[] = profile.bins.map((b) => {
    totalHours += b.hours;
    const span = Math.max(1, maxAmb - minAmb);
    const loadRatio = Math.min(1, Math.max(0.35, 0.35 + 0.65 * ((b.tempC - minAmb) / span)));
    const coolingLoadKW = input.designCoolingKW * loadRatio;

    const tCondFloat = Math.max(input.minCondTempC, b.tempC + input.condenserApproachK);
    const isTrans = input.refrigerantId === 'R744' && tCondFloat >= 29;

    const cycleFloat = solveCycle({
      refrigerantId: input.refrigerantId,
      architecture: isTrans ? 'transcritical' : 'single',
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

    // VFD inverter part-load bonus when loadRatio < 0.85, fixed speed cycling penalty otherwise
    const partLoadFactor = input.inverterVfd
      ? 1 + 0.14 * (1 - loadRatio)
      : 1 - 0.10 * (1 - loadRatio);

    const copSystem = Math.max(0.8, cycleFloat.copCooling * partLoadFactor * 0.9); // includes elec motor
    const energyKWh = (coolingLoadKW / copSystem) * b.hours;

    const copFixed = Math.max(
      0.8,
      cycleFixed.copCooling * (1 - 0.1 * (1 - loadRatio)) * 0.9
    );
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
    };
  });

  const seasonalCop = totalCoolingKWh / Math.max(1, totalEnergyKWh);
  const energySavingsPct =
    fixedHeadEnergyKWh > 0
      ? ((fixedHeadEnergyKWh - totalEnergyKWh) / fixedHeadEnergyKWh) * 100
      : 0;

  return {
    totalHours,
    totalCoolingMWh: totalCoolingKWh / 1000,
    totalEnergyMWh: totalEnergyKWh / 1000,
    fixedHeadEnergyMWh: fixedHeadEnergyKWh / 1000,
    energySavingsPct,
    seasonalCop,
    annualElectricityCost: totalEnergyKWh * input.electricityCostPerKWh,
    annualCo2Tonnes: (totalEnergyKWh * input.gridCo2KgPerKWh) / 1000,
    bins,
    assumptions: [
      `Perfis climáticos sintéticos representativos agregados em ${profile.bins.length} faixas de temperatura totalizando ${totalHours} h/ano (não substituem séries horárias TMY medidas em campo).`,
      'Fator de carga térmico aproximado linearmente entre 35% (faixa mais fria) e 100% (faixa mais quente).',
      'Modificadores de carga parcial simplificados: +14%*(1-fc) para VFD por redução de perda cíclica/troca térmica e -10%*(1-fc) para operação on/off em cabeça fixa.',
    ],
  };
}
