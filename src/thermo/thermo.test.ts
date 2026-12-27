import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  initCoolProp,
  getCoolPropStatus,
  getAllFluidCompatibility,
  getFluidCompatibility,
  cpSaturationAtTemp,
  cpStateFromPT,
} from './coolpropEngine';
import {
  GWP_METHODOLOGY_SOURCE,
  REFRIGERANT_LIST,
  REFRIGERANTS,
  getSaturationAtTemp,
  getSaturationBubbleDew,
  getStateFromPT,
  getStateFromPh,
  getStateFromPs,
  saturationPressureBar,
  saturationTemperatureC,
  generateSaturationDome,
  generateIsentropePh,
  generateIsobarTs,
} from './refrigerants';
import { solveCycle, screenRefrigerantsCycle } from './cycles';
import { sizeRefrigerationPipe } from './piping';
import { solvePsychrometrics, solvePsychrometricProcess } from './psychrometrics';
import { computeSecondaryFluidProperties } from './secondaryFluids';
import { solveHeatExchanger } from './heatExchangers';
import { calculateColdRoomLoad, simulateTransientCooldown } from './coldRoomLoad';
import { solveCompressorPoint, solveSeasonalAnalysis } from './systemAnalysis';
import {
  evaluateSystemOperation,
  sizeExpansionValve,
  checkRiserOilReturn,
  estimateRefrigerantCharge,
  convertEngineeringUnits,
} from './evaluation';
import {
  buildCsvString,
  convertDeltaPFromBar,
  convertEnthalpyFromKJkg,
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  getDatumOffset,
  getPressureUnitLabel,
  toSiDeltaPBar,
  toSiDeltaTK,
  toSiPowerKW,
  toSiPressureBar,
  toSiTempC,
} from './units';
import { ALL_MODULE_REFERENCE_DOCS } from './references';
import {
  loadOrMigrateXdgState,
  mergeLocalStorageMigrationXdg,
  resolveXdgPaths,
  saveScenariosXdg,
  saveSettingsXdg,
} from '../../server/xdgPersistence';

test('CoolProp 8.0 offline WASM initializes cleanly and exposes all 22 fluids in compatibility matrix', async () => {
  const status = await initCoolProp();
  assert.equal(status.ready, true, `CoolProp error: ${status.error}`);
  assert.ok(status.version && status.version.includes('8.0'), `version=${status.version}`);
  assert.equal(getCoolPropStatus().ready, true);

  const compatList = getAllFluidCompatibility();
  assert.equal(compatList.length, 22);
  for (const ref of REFRIGERANT_LIST) {
    const entry = getFluidCompatibility(ref.id);
    assert.ok(entry.coolpropName, `${ref.id} should have CoolProp HEOS mapping`);
  }

  const unmapped = getFluidCompatibility('R999_UNKNOWN');
  assert.equal(unmapped.modelType, 'alternative_eos');
  assert.equal(unmapped.coolpropName, null);
  assert.equal(unmapped.validationStatus, 'correlacao_alternativa');
});

test('CoolProp NIST parity: R134a, R717, R744, R290 saturation, enthalpy, entropy, and transport', async () => {
  await initCoolProp();

  // R134a at 0°C and 40°C
  const r134_0 = getSaturationAtTemp('R134a', 0);
  const r134_40 = getSaturationAtTemp('R134a', 40);
  assert.equal(r134_0.engineUsed, 'coolprop_heos');
  assert.equal(r134_0.isApproximate, false);
  assert.ok(Math.abs(r134_0.P_bar - 2.928) / 2.928 < 0.005, `R134a p0=${r134_0.P_bar} bar`);
  assert.ok(Math.abs(r134_40.P_bar - 10.166) / 10.166 < 0.005, `R134a p40=${r134_40.P_bar} bar`);
  assert.ok(Math.abs(r134_0.hf - 200.0) < 0.05, 'IIR hf(0°C)=200 kJ/kg');
  assert.ok(Math.abs(r134_0.sf - 1.0) < 0.002, 'IIR sf(0°C)=1.0 kJ/(kg·K)');
  assert.ok(r134_0.muLiqPaS && r134_0.muLiqPaS > 1e-4);
  assert.ok(r134_0.kLiqWMK && r134_0.kLiqWMK > 0.05);

  // R717 Ammonia
  const nh3 = getSaturationAtTemp('R717', 0);
  assert.equal(nh3.engineUsed, 'coolprop_heos');
  assert.ok(Math.abs(nh3.P_bar - 4.296) / 4.296 < 0.005, `R717 p0=${nh3.P_bar}`);
  assert.ok(nh3.hfg > 1250, `R717 hfg=${nh3.hfg}`);
  assert.ok(Math.abs(nh3.hf - 200) < 0.1, 'IIR reference hf(0°C)=200 for NH3');
  assert.ok(Math.abs(nh3.sf - 1.0) < 0.002, 'IIR reference sf(0°C)=1.0 for NH3');

  // R744 CO2 and R290 Propane
  const co2 = getSaturationAtTemp('R744', 0);
  assert.ok(Math.abs(co2.P_bar - 34.85) / 34.85 < 0.005, `R744 p0=${co2.P_bar}`);
  const r290 = getSaturationAtTemp('R290', 0);
  assert.ok(Math.abs(r290.P_bar - 4.745) / 4.745 < 0.008, `R290 p0=${r290.P_bar}`);

  // Direct CoolProp superheated state
  const sup = cpStateFromPT('R134a', 10.166, 55, 40.59, 374.21);
  assert.ok(sup !== null && sup.phase === 'superheated');
  assert.ok(sup.cp && sup.cp > 0.8);
});

test('Zeotropic VLE mixtures (R407C, R448A, R449A) compute pressure-dependent bubble/dew points and phase mole fractions', async () => {
  await initCoolProp();

  for (const id of ['R407C', 'R448A', 'R449A']) {
    const low = getSaturationBubbleDew(id, -10);
    const high = getSaturationBubbleDew(id, 45);
    assert.equal(low.engineUsed, 'coolprop_mix');
    assert.equal(low.isApproximate, false);
    assert.ok(low.dewC > low.bubbleC, `${id} low: dew=${low.dewC} <= bubble=${low.bubbleC}`);
    assert.ok(high.dewC > high.bubbleC, `${id} high: dew=${high.dewC} <= bubble=${high.bubbleC}`);
    // Real VLE glide changes with pressure/temperature rather than being a fixed scalar offset
    assert.ok(Math.abs(low.glideK - high.glideK) > 0.1, `${id} glide did not vary with P: ${low.glideK} vs ${high.glideK}`);

    const cpSat = cpSaturationAtTemp(id, -10);
    assert.ok(cpSat && cpSat.liquidMoleFractions && cpSat.vaporMoleFractions);
    assert.equal(cpSat.liquidMoleFractions.length, cpSat.vaporMoleFractions.length);
    const maxDiff = Math.max(
      ...cpSat.liquidMoleFractions.map((x, i) => Math.abs(x - cpSat.vaporMoleFractions![i]))
    );
    assert.ok(maxDiff > 0.02, `${id} liquid/vapor phase compositions should differ in VLE`);
  }

  // Fallback check on unknown/unmapped ID produces explicit approximate state
  const fallbackSat = cpSaturationAtTemp('UNMAPPED_FLUID', 0);
  assert.equal(fallbackSat, null);
});

test('R22 saturation pressure matches NIST within 1% at 0°C and 40°C', async () => {
  await initCoolProp();
  const p0 = saturationPressureBar('R22', 0);
  const p40 = saturationPressureBar('R22', 40);
  assert.ok(Math.abs(p0 - 4.976) / 4.976 < 0.01, `R22 p0=${p0} bar`);
  assert.ok(Math.abs(p40 - 15.335) / 15.335 < 0.01, `R22 p40=${p40} bar`);
});

test('Saturation pressure/temperature inverse round-trips cleanly for all 22 fluids', async () => {
  await initCoolProp();
  for (const ref of REFRIGERANT_LIST) {
    const tTarget = -10;
    const p = saturationPressureBar(ref.id, tTarget);
    const tBack = saturationTemperatureC(ref.id, p);
    assert.ok(Math.abs(tBack - tTarget) < 0.08, `${ref.id}: ${tBack} vs ${tTarget}`);
  }
});

test('P-h and P-s inverse solvers are consistent with P-T forward solver', async () => {
  await initCoolProp();
  const stPT = getStateFromPT('R134a', 10.0, 55.0);
  const stPh = getStateFromPh('R134a', 10.0, stPT.h);
  const stPs = getStateFromPs('R134a', 10.0, stPT.s);
  assert.ok(Math.abs(stPh.T_C - 55.0) < 0.05, `T from P,h: ${stPh.T_C}`);
  assert.ok(Math.abs(stPs.T_C - 55.0) < 0.05, `T from P,s: ${stPs.T_C}`);
});

test('Saturation dome generation produces strictly monotonic P and positive hfg', async () => {
  await initCoolProp();
  const dome = generateSaturationDome('R290', 48);
  assert.equal(dome.points.length, 48);
  for (let i = 1; i < dome.points.length; i++) {
    assert.ok(dome.points[i].P_bar > dome.points[i - 1].P_bar);
    assert.ok(dome.points[i].hg > dome.points[i].hf);
  }
});

test('Single-stage R134a, two-stage R717, and transcritical R744 cycles satisfy First Law and CoolProp provenance', async () => {
  await initCoolProp();
  const res = solveCycle({
    refrigerantId: 'R134a',
    architecture: 'single',
    tEvapC: -10,
    tCondC: 40,
    pGasCoolerBar: 90,
    superheatK: 7,
    suctionLineSuperheatK: 3,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 25,
  });

  assert.equal(res.valid, true);
  assert.equal(res.engineUsed, 'coolprop_heos');
  assert.equal(res.isApproximate, false);
  assert.ok(res.copCooling > 2.0 && res.copCooling < 4.5, `COP=${res.copCooling}`);
  assert.ok(res.carnotEfficiencyPct !== null && res.carnotEfficiencyPct > 35 && res.carnotEfficiencyPct < 80);
  assert.ok(res.condenserHeatKW > res.coolingCapacityKW + res.compressorShaftPowerKW * 0.9);

  const base = {
    refrigerantId: 'R717',
    tEvapC: -35,
    tCondC: 40,
    pGasCoolerBar: 90,
    superheatK: 5,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.8,
    etaMechElec: 0.9,
    coolingCapacityKW: 100,
  };
  const single = solveCycle({ ...base, architecture: 'single' });
  const twoStage = solveCycle({ ...base, architecture: 'two_stage' });
  assert.ok(twoStage.dischargeTempC < single.dischargeTempC - 20);
  assert.ok(twoStage.copCooling > single.copCooling);

  const co2 = solveCycle({
    refrigerantId: 'R744',
    architecture: 'transcritical',
    tEvapC: -8,
    tCondC: 36,
    pGasCoolerBar: 95,
    superheatK: 6,
    suctionLineSuperheatK: 2,
    subcoolK: 0,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.7,
    etaVolumetric: 0.85,
    etaMechElec: 0.9,
    coolingCapacityKW: 40,
  });
  assert.equal(co2.isTranscritical, true);
  assert.ok(co2.copCooling > 1.3 && co2.copCooling < 4.5);
  assert.ok(co2.pCondBar > 73.773);
});

test('Pipe sizing strictly enforces approval criteria, distinguishes conditional double-riser, and returns null when no diameter passes', async () => {
  await initCoolProp();

  const validOut = sizeRefrigerationPipe({
    refrigerantId: 'R410A',
    lineType: 'suction',
    material: 'copper_acr',
    coolingCapacityKW: 22,
    tEvapC: 5,
    tCondC: 45,
    equivalentLengthM: 25,
    maxDeltaTK: 1.0,
  });

  assert.equal(validOut.hasAdequateRecommendation, true);
  assert.ok(validOut.recommended !== null);
  assert.equal(validOut.recommended!.verdict, 'approved');
  assert.ok(validOut.recommended!.deltaTSatK <= 1.0);
  assert.ok(validOut.references.length >= 2);
  assert.ok(validOut.hypotheses.length >= 3);
  for (let i = 1; i < validOut.candidates.length; i++) {
    assert.ok(validOut.candidates[i].pressureDropBar < validOut.candidates[i - 1].pressureDropBar);
  }

  // At 18 kW with 50% part-load riser, pipes pass full-load but need double riser -> conditional, no full-approval recommendation
  const condOut = sizeRefrigerationPipe({
    refrigerantId: 'R410A',
    lineType: 'suction',
    material: 'copper_acr',
    coolingCapacityKW: 18,
    tEvapC: 5,
    tCondC: 45,
    equivalentLengthM: 25,
    maxDeltaTK: 1.0,
    hasVerticalRiser: true,
    minPartLoadPct: 50,
  });
  assert.equal(condOut.hasAdequateRecommendation, false);
  assert.equal(condOut.recommended, null);
  assert.ok(condOut.candidates.some((c) => c.verdict === 'conditional' && c.oilReturn.status === 'conditional_double_riser'));

  // Extreme load where even largest copper ACR pipe fails maxDeltaTK or velocity -> NEVER recommend a rejected pipe
  const noValidOut = sizeRefrigerationPipe({
    refrigerantId: 'R134a',
    lineType: 'suction',
    material: 'copper_acr',
    coolingCapacityKW: 1800,
    tEvapC: -15,
    tCondC: 40,
    equivalentLengthM: 80,
    maxDeltaTK: 0.5,
  });

  assert.equal(noValidOut.hasAdequateRecommendation, false);
  assert.equal(noValidOut.recommended, null);
  assert.equal(noValidOut.candidates.filter((c) => c.verdict === 'approved').length, 0);
  assert.equal(noValidOut.candidates.filter((c) => c.verdict === 'conditional').length, 0);
  assert.ok(noValidOut.candidates.every((c) => !c.isRecommended && c.failedCriteria.length > 0));
});

test('Psychrometrics uses CoolProp HAPropsSI, detects dry coil, conserves enthalpy on mixing, and warns out of range', async () => {
  await initCoolProp();

  const p = solvePsychrometrics({
    dryBulbC: 25,
    relativeHumidityPct: 50,
    altitudeM: 0,
  });
  assert.equal(p.engineUsed, 'coolprop_ha');
  assert.equal(p.isApproximate, false);
  assert.ok(p.dewPointC <= p.wetBulbC && p.wetBulbC <= p.dryBulbC);
  assert.ok(Math.abs(p.humidityRatioGKg - 9.88) < 0.25, `W=${p.humidityRatioGKg}`);
  assert.ok(Math.abs(p.enthalpyKJkg - 50.3) < 0.8, `h=${p.enthalpyKJkg}`);

  const outOfRange = solvePsychrometrics({
    dryBulbC: 85,
    relativeHumidityPct: 50,
    altitudeM: 0,
  });
  assert.ok(outOfRange.warnings.length > 0);

  // Dry cooling coil (ADP 16°C > Tdp ~9.3°C for 24°C / 40% RH)
  const dryCoil = solvePsychrometricProcess({
    processType: 'cooling_coil',
    altitudeM: 0,
    air1DryBulbC: 24,
    air1RhPct: 40,
    air1FlowM3H: 4000,
    air2DryBulbC: 24,
    air2RhPct: 40,
    air2FlowM3H: 0,
    coilAdpC: 16,
    coilBypassFactor: 0.15,
    heatingDeltaTK: 10,
    humidifierEffectiveness: 0.7,
  });
  assert.equal(dryCoil.condensateOrWaterKgH, 0);
  assert.ok(dryCoil.sensibleHeatRatio !== null && Math.abs(dryCoil.sensibleHeatRatio - 1.0) < 0.02);

  // Wet cooling coil
  const wetCoil = solvePsychrometricProcess({
    processType: 'cooling_coil',
    altitudeM: 0,
    air1DryBulbC: 28,
    air1RhPct: 60,
    air1FlowM3H: 5000,
    air2DryBulbC: 28,
    air2RhPct: 60,
    air2FlowM3H: 0,
    coilAdpC: 9,
    coilBypassFactor: 0.15,
    heatingDeltaTK: 10,
    humidifierEffectiveness: 0.7,
  });
  assert.ok(wetCoil.totalHeatKW > wetCoil.sensibleHeatKW);
  assert.ok(wetCoil.condensateOrWaterKgH > 5);
  assert.ok(
    wetCoil.sensibleHeatRatio !== null &&
      wetCoil.sensibleHeatRatio > 0.4 &&
      wetCoil.sensibleHeatRatio < 0.9
  );
});

test('Secondary fluids document model references and emit explicit outOfRange warnings when bounds exceeded', () => {
  const water = computeSecondaryFluidProperties({
    fluidId: 'water',
    concentrationPct: 0,
    temperatureC: 10,
    flowRateM3H: 6,
    pipeIdMm: 38,
  });
  const eg35 = computeSecondaryFluidProperties({
    fluidId: 'eg',
    concentrationPct: 35,
    temperatureC: -10,
    flowRateM3H: 6,
    pipeIdMm: 38,
  });
  assert.equal(eg35.outOfRange, false);
  assert.ok(eg35.freezingPointC < -18, `freeze=${eg35.freezingPointC}`);
  assert.equal(eg35.isFrozen, false);
  assert.ok(eg35.viscosityMPaS > water.viscosityMPaS * 2);
  assert.ok(eg35.modelReference.length > 10);

  const outBounds = computeSecondaryFluidProperties({
    fluidId: 'eg',
    concentrationPct: 75,
    temperatureC: 60,
    flowRateM3H: 6,
    pipeIdMm: 38,
  });
  assert.equal(outBounds.outOfRange, true);
  assert.ok(outBounds.rangeWarnings.length >= 2);
});

test('Heat exchanger LMTD & ε-NTU computes real Cr for zeotropic glide (R407C) and flags pinch crossing', async () => {
  await initCoolProp();

  const hx = solveHeatExchanger({
    type: 'plate_evap',
    refrigerantId: 'R407C',
    heatDutyKW: 50,
    tRefSatC: -12,
    secondaryMedium: 'pg',
    concentrationPct: 35,
    secInletTempC: -1,
    secOutletTempC: -5,
    overallU_Wm2K: 2200,
    foulingResistanceM2KW: 0.00008,
    flowConfig: 'counterflow',
  });
  assert.equal(hx.isValidApproach, true);
  assert.ok(hx.glideK > 3.5);
  assert.ok(hx.capacityRateRatioCr > 0);
  assert.ok(hx.requiredAreaM2 !== null && hx.requiredAreaM2 > 2 && hx.requiredAreaM2 < 12);

  const bad = solveHeatExchanger({
    type: 'plate_evap',
    refrigerantId: 'R134a',
    heatDutyKW: 50,
    tRefSatC: -2,
    secondaryMedium: 'water',
    concentrationPct: 0,
    secInletTempC: 4,
    secOutletTempC: -4,
    overallU_Wm2K: 2000,
    foulingResistanceM2KW: 0,
    flowConfig: 'counterflow',
  });
  assert.equal(bad.isValidApproach, false);
  assert.ok(bad.warnings.length > 0);
});

test('Cold room load, transient cooldown, compressor envelope, seasonal bins, and cascade work consistently', async () => {
  await initCoolProp();

  const load = calculateColdRoomLoad({
    lengthM: 8,
    widthM: 6,
    heightM: 3.5,
    ambientTempC: 32,
    ambientRhPct: 65,
    roomTempC: -18,
    floorGroundTempC: 18,
    insulationId: 'pur',
    wallThicknessMm: 150,
    productId: 'beef',
    dailyIntakeKg: 2000,
    storedMassKg: 12000,
    productInletTempC: 4,
    productTargetTempC: -18,
    airChangesPerDay: 4,
    lightingWM2: 10,
    fanPowerKW: 1.8,
    peopleCount: 2,
    operatingHoursPerDay: 18,
    safetyFactorPct: 10,
  });
  assert.ok(load.peakEvaporatorKW > load.safetyLoad24hKW);
  assert.ok(load.assumptions.length >= 2);

  const sim = simulateTransientCooldown({
    roomVolumeM3: load.volumeM3,
    initialRoomTempC: 12,
    targetRoomTempC: -18,
    ambientTempC: 32,
    uaRoomKWK: 0.04,
    productMassKg: 2000,
    productId: 'beef',
    initialProductTempC: 4,
    evapNominalCapacityKW: load.peakEvaporatorKW * 1.4,
    productUaKWK: 0.45,
    durationHours: 36,
  });
  assert.ok(sim.finalRoomTempC < 0);
  assert.ok(sim.assumptions.length >= 2);

  const comp = solveCompressorPoint({
    refrigerantId: 'R448A',
    displacementM3H: 48,
    rpmRatioPct: 100,
    clearancePct: 4,
    etaIsentropicBase: 0.72,
    etaMechElec: 0.9,
    tEvapC: -10,
    tCondC: 40,
    superheatK: 6,
    subcoolK: 3,
  });
  assert.ok(comp.coolingCapacityKW > 5);
  assert.ok(comp.assumptions.length >= 2);

  const seasonal = solveSeasonalAnalysis({
    refrigerantId: 'R448A',
    climateId: 'sp_sudeste',
    designCoolingKW: 50,
    tEvapC: -10,
    minCondTempC: 22,
    condenserApproachK: 10,
    fixedHeadCondC: 45,
    etaIsentropic: 0.72,
    inverterVfd: true,
    electricityCostPerKWh: 0.85,
    gridCo2KgPerKWh: 0.09,
  });
  assert.ok(seasonal.seasonalCop > 2.2);
  assert.ok(seasonal.energySavingsPct > 10);

  const cascade = solveCycle({
    refrigerantId: 'R744',
    htRefrigerantId: 'R717',
    architecture: 'cascade',
    tEvapC: -42,
    tCondC: 35,
    tCascadeEvapC: -10,
    cascadeDeltaTK: 5,
    pGasCoolerBar: 90,
    superheatK: 5,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.84,
    etaMechElec: 0.9,
    coolingCapacityKW: 80,
  });
  assert.equal(cascade.valid, true);
  assert.ok(cascade.cascadeSummary !== null);
  assert.ok(cascade.copCooling > 1.2 && cascade.copCooling < 3.2);
  assert.ok(cascade.cascadeSummary!.htCop > 2.5);
});

test('Evaluation taxonomy reports supportingMeasurements and insufficient-data safety gate', async () => {
  await initCoolProp();

  const evalOut = evaluateSystemOperation({
    refrigerantId: 'R449A',
    usePressureInputs: false,
    pEvapBar: 3.6,
    tEvapSatC: -12,
    tSuctionMeasuredC: 2,
    pCondBar: 19.2,
    tCondSatC: 48,
    tLiquidMeasuredC: 45,
    tDischargeMeasuredC: 105,
    tColdSpaceC: -4,
    tAmbientC: 30,
    coolingCapacityKW: 40,
    measuredElecPowerKW: 19,
    ratedSweptVolumeM3H: 68,
    etaMechElec: 0.9,
    designSuperheatK: 7,
    designSubcoolK: 3,
    operatingHoursPerYear: 5000,
    electricityCostPerKWh: 0.85,
  });
  assert.equal(evalOut.hasInsufficientData, false);
  assert.ok(evalOut.findings.some((f) => f.severity === 'critical'));
  for (const f of evalOut.findings) {
    assert.ok(f.level.length > 5);
    assert.ok(f.supportingMeasurements.length > 0);
  }

  // Missing / zero capacity triggers strict insufficient-data guard
  const insufficient = evaluateSystemOperation({
    refrigerantId: 'R134a',
    usePressureInputs: false,
    pEvapBar: 2.0,
    tEvapSatC: -10,
    tSuctionMeasuredC: -2,
    pCondBar: 10.2,
    tCondSatC: 40,
    tLiquidMeasuredC: 37,
    tDischargeMeasuredC: 85,
    tColdSpaceC: 0,
    tAmbientC: 30,
    coolingCapacityKW: 0,
    measuredElecPowerKW: 10,
    ratedSweptVolumeM3H: 30,
    etaMechElec: 0.9,
    designSuperheatK: 7,
    designSubcoolK: 3,
    operatingHoursPerYear: 4000,
    electricityCostPerKWh: 0.8,
  });
  assert.equal(insufficient.hasInsufficientData, true);
  assert.equal(insufficient.findings[0].severity, 'insufficient');
  assert.equal(insufficient.findings[0].level, 'Dados insuficientes para diagnóstico');

  const valve = sizeExpansionValve({
    refrigerantId: 'R134a',
    coolingCapacityKW: 35,
    tEvapC: -5,
    tCondC: 40,
    subcoolK: 4,
    superheatK: 6,
    liquidLineDropBar: 0.25,
    evapDistributorDropBar: 0.7,
  });
  assert.equal(valve.valid, true);
  assert.ok(valve.kvFactorM3H !== null && valve.kvFactorM3H > 0.2 && valve.kvFactorM3H < 2.0);
  assert.equal(valve.flashGasRisk, false);

  const riser = checkRiserOilReturn({
    refrigerantId: 'R404A',
    lineType: 'suction',
    pipeIdMm: 32.13,
    coolingCapacityKW: 22,
    minPartLoadPct: 35,
    tEvapC: -10,
    tCondC: 40,
  });
  assert.equal(riser.fullLoadOk, true);
  assert.equal(riser.requiresDoubleRiser, true);

  const charge = estimateRefrigerantCharge({
    refrigerantId: 'R448A',
    tEvapC: -10,
    tCondC: 40,
    evapVolumeLiters: 45,
    evapLiquidFillPct: 35,
    condVolumeLiters: 38,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 25,
    liquidLineIdMm: 16.92,
    suctionLineLengthM: 25,
    suctionLineIdMm: 38.23,
  });
  assert.equal(charge.valid, true);
  assert.ok(charge.totalChargeKg !== null && charge.totalChargeKg > 15 && charge.totalChargeKg < 80);

  const powerConv = convertEngineeringUnits('power', 'TR', 10);
  assert.ok(Math.abs(powerConv[0].value - 35.1685) < 0.01);
});

test('Units, kPa support, ASHRAE datum, CSV export, diagram curves, and cycle pressure drops work consistently', async () => {
  await initCoolProp();

  const pGaugeSI = convertPressureFromBar(10.1325, 'SI', 'gauge');
  assert.ok(Math.abs(pGaugeSI.value - 9.11925) < 1e-4);
  const pKpaAbs = convertPressureFromBar(10.1325, 'SI', 'abs', 'kPa');
  assert.ok(Math.abs(pKpaAbs.value - 1013.25) < 1e-4);
  assert.equal(getPressureUnitLabel('SI', 'gauge', 'kPa'), 'kPa(g)');

  const dpKpa = convertDeltaPFromBar(0.35, 'SI', 'kPa');
  assert.ok(Math.abs(dpKpa.value - 35) < 1e-6);
  assert.ok(Math.abs(toSiDeltaPBar(35, 'SI', 'kPa') - 0.35) < 1e-6);

  assert.equal(convertTempFromC(0, 'IP').value, 32);
  assert.ok(Math.abs(toSiTempC(0, 'IP') - (-17.777777)) < 1e-4);
  assert.ok(Math.abs(convertPowerFromKW(35.168528, 'IP').value - 10) < 1e-4);
  assert.ok(Math.abs(toSiPowerKW(10, 'IP') - 35.168528) < 1e-4);
  assert.ok(Math.abs(toSiDeltaTK(9, 'IP') - 5) < 1e-6);
  assert.ok(Math.abs(toSiPressureBar(convertPressureFromBar(12.5, 'IP', 'gauge').value, 'IP', 'gauge') - 12.5) < 1e-4);

  const ashraeOffset = getDatumOffset('R134a', 'ASHRAE');
  const satMinus40 = getSaturationAtTemp('R134a', -40);
  assert.ok(Math.abs(convertEnthalpyFromKJkg(satMinus40.hf, 'SI', ashraeOffset.hOffsetKJkg).value) < 0.05);

  const csv = buildCsvString(['Ponto', 'Nota'], [['1 · Sucção', 'Valor "teste", ok']]);
  assert.ok(csv.startsWith('\uFEFFPonto,Nota\r\n'));
  assert.ok(csv.includes('"Valor ""teste"", ok"'));

  assert.ok(generateIsentropePh('R134a', 1.75, 1.5, 20).length >= 10);
  assert.ok(generateIsobarTs('R134a', 10.17, -20, 90).length >= 10);

  const base = solveCycle({
    refrigerantId: 'R448A',
    architecture: 'single',
    tEvapC: -10,
    tCondC: 40,
    pGasCoolerBar: 95,
    superheatK: 6,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 30,
  });
  assert.ok(base.glideInfo !== null && base.glideInfo.glideK > 3);

  const withLoss = solveCycle({
    refrigerantId: 'R448A',
    architecture: 'single',
    tEvapC: -10,
    tCondC: 40,
    pGasCoolerBar: 95,
    superheatK: 6,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 30,
    suctionDropBar: 0.25,
    condenserDropBar: 0.4,
    compressorHeatLossFrac: 0.15,
  });
  assert.ok(withLoss.copCooling < base.copCooling);
  assert.ok(withLoss.condenserHeatKW < withLoss.coolingCapacityKW + withLoss.compressorShaftPowerKW);

  // Screening checks all candidates and Fundamentos covers all 12 tabs
  const screening = screenRefrigerantsCycle(base.glideInfo ? {
    refrigerantId: 'R404A',
    architecture: 'single',
    tEvapC: -15,
    tCondC: 40,
    pGasCoolerBar: 90,
    superheatK: 6,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 30,
  } : {
    refrigerantId: 'R404A',
    architecture: 'single',
    tEvapC: -15,
    tCondC: 40,
    pGasCoolerBar: 90,
    superheatK: 6,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 30,
  }, ['R404A', 'R448A', 'R290']);
  assert.equal(screening.length, 3);
  assert.equal(ALL_MODULE_REFERENCE_DOCS.length, 12);

  // GWP methodology transparency (IPCC AR4 100-year)
  assert.equal(GWP_METHODOLOGY_SOURCE, 'IPCC AR4 (100 anos)');
  for (const ref of REFRIGERANT_LIST) {
    assert.equal(ref.gwpSource, GWP_METHODOLOGY_SOURCE);
  }
  assert.ok(REFRIGERANTS.R1234yf.description.includes('AR4'));

  // Supersaturated mixing produces condensate and closes First Law residual cleanly
  const mixFog = solvePsychrometricProcess({
    processType: 'mixing',
    altitudeM: 0,
    air1DryBulbC: 2,
    air1RhPct: 95,
    air1FlowM3H: 2000,
    air2DryBulbC: 36,
    air2RhPct: 95,
    air2FlowM3H: 2000,
    coilAdpC: 9,
    coilBypassFactor: 0.15,
    heatingDeltaTK: 10,
    humidifierEffectiveness: 0.7,
  });
  assert.ok(mixFog.condensateOrWaterKgH > 0, 'Supersaturated mix must condense liquid water');
  assert.ok(mixFog.energyBalanceResidualKW < 0.05, `mix energy residual=${mixFog.energyBalanceResidualKW}`);
  assert.ok(mixFog.warnings.some((w) => w.toLowerCase().includes('condens')));

  assert.throws(
    () =>
      solvePsychrometricProcess({
        processType: 'heating',
        altitudeM: 0,
        air1DryBulbC: 20,
        air1RhPct: 50,
        air1FlowM3H: 0,
        air2DryBulbC: 20,
        air2RhPct: 50,
        air2FlowM3H: 0,
        coilAdpC: 9,
        coilBypassFactor: 0.15,
        heatingDeltaTK: 10,
        humidifierEffectiveness: 0.7,
      }),
    RangeError
  );
});

test('Isolated XDG persistence writes atomically, survives simulated restarts, and migrates v1 + localStorage cleanly', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isobar-xdg-test-'));
  try {
    const fakeEnv: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: tmpRoot,
      XDG_CONFIG_HOME: path.join(tmpRoot, 'xdg-cfg'),
      XDG_DATA_HOME: path.join(tmpRoot, 'xdg-data'),
    };

    const paths = resolveXdgPaths(fakeEnv);
    assert.ok(paths.settingsFile.startsWith(path.join(tmpRoot, 'xdg-cfg', 'isobar')));
    assert.ok(paths.scenariosFile.startsWith(path.join(tmpRoot, 'xdg-data', 'isobar')));

    // 1. Atomic write & reload settings + scenarios
    saveSettingsXdg(
      { unitSystem: 'IP', siPressureUnit: 'kPa', pressureBasis: 'gauge', enthalpyDatum: 'ASHRAE' },
      fakeEnv
    );
    saveScenariosXdg(
      [
        {
          id: 'sc-1',
          name: 'Câmara Congelados R448A',
          savedAt: '2026-12-03T10:00:00.000Z',
          notes: 'Cenário de teste XDG',
          config: {
            refrigerantId: 'R448A',
            architecture: 'single',
            tEvapC: -22,
            tCondC: 40,
            pGasCoolerBar: 90,
            superheatK: 6,
            suctionLineSuperheatK: 2,
            subcoolK: 3,
            ihxEffectiveness: 0.5,
            etaIsentropic: 0.72,
            etaVolumetric: 0.82,
            etaMechElec: 0.9,
            coolingCapacityKW: 35,
          },
        },
      ],
      fakeEnv
    );

    const reloaded = loadOrMigrateXdgState(fakeEnv);
    assert.equal(reloaded.warnings.length, 0);
    assert.equal(reloaded.settings.unitSystem, 'IP');
    assert.equal(reloaded.settings.enthalpyDatum, 'ASHRAE');
    assert.equal(reloaded.scenarios.length, 1);
    assert.equal(reloaded.scenarios[0].name, 'Câmara Congelados R448A');

    // 2. Idempotent localStorage migration (merges new item, ignores duplicate)
    const mig = mergeLocalStorageMigrationXdg(
      {
        settings: { unitSystem: 'SI' },
        scenarios: [
          reloaded.scenarios[0],
          {
            id: 'ls-2',
            name: 'Legado Browser',
            savedAt: '2026-12-01T12:00:00.000Z',
            config: { refrigerantId: 'R134a', tEvapC: -5, tCondC: 40 },
          },
        ],
      },
      fakeEnv
    );
    assert.equal(mig.mergedScenariosCount, 1);
    assert.equal(mig.mergedSettings, false);
    assert.equal(mig.scenarios.length, 2);

    // 3. Separate XDG environment with v1 legacy files migrates automatically to v2
    const legacyEnv: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: tmpRoot,
      XDG_CONFIG_HOME: path.join(tmpRoot, 'legacy-cfg'),
      XDG_DATA_HOME: path.join(tmpRoot, 'legacy-data'),
    };
    const legacyPaths = resolveXdgPaths(legacyEnv);
    fs.mkdirSync(legacyPaths.configDir, { recursive: true });
    fs.mkdirSync(legacyPaths.dataDir, { recursive: true });
    fs.writeFileSync(
      path.join(legacyPaths.configDir, 'settings.v1.json'),
      JSON.stringify({ unitSystem: 'SI', siPressureUnit: 'kPa', pressureBasis: 'abs', enthalpyDatum: 'IIR' })
    );
    fs.writeFileSync(
      path.join(legacyPaths.dataDir, 'scenarios.v1.json'),
      JSON.stringify([
        {
          id: 'v1-1',
          name: 'Antigo v1',
          savedAt: '2026-01-01T00:00:00.000Z',
          config: { refrigerantId: 'R717', tEvapC: -18, tCondC: 35 },
        },
      ])
    );

    const migrated = loadOrMigrateXdgState(legacyEnv);
    assert.equal(migrated.migratedFromV1, true);
    assert.equal(migrated.settings.siPressureUnit, 'kPa');
    assert.equal(migrated.scenarios.length, 1);
    assert.equal(fs.existsSync(legacyPaths.settingsFile), true);
    assert.equal(fs.existsSync(legacyPaths.scenariosFile), true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
