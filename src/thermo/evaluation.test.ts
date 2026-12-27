import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  OperationEvalInput,
  UnitCategory,
  checkRiserOilReturn,
  convertEngineeringUnits,
  estimateRefrigerantCharge,
  evaluateSystemOperation,
  sizeExpansionValve,
} from './evaluation';

function makeBaseEval(overrides: Partial<OperationEvalInput> = {}): OperationEvalInput {
  return {
    refrigerantId: 'R449A',
    usePressureInputs: false,
    pEvapBar: 3.6,
    tEvapSatC: -12,
    tSuctionMeasuredC: 1,
    pCondBar: 19.2,
    tCondSatC: 46,
    tLiquidMeasuredC: 43,
    tDischargeMeasuredC: 102,
    tColdSpaceC: -4,
    tAmbientC: 30,
    coolingCapacityKW: 42,
    measuredElecPowerKW: 19.5,
    ratedSweptVolumeM3H: 68,
    etaMechElec: 0.9,
    designSuperheatK: 7,
    designSubcoolK: 3,
    operatingHoursPerYear: 5200,
    electricityCostPerKWh: 0.85,
    ...overrides,
  };
}

test('Evaluation separates η_is,P and η_is,h without arbitrary blending and flags preliminary savings', async () => {
  await initCoolProp();
  const res = evaluateSystemOperation(makeBaseEval());
  assert.equal(res.hasInsufficientData, false);
  assert.equal(res.isPreliminaryEstimate, true);
  assert.ok(res.savingsUncertaintyNote.includes('±35%'));
  assert.ok(res.isentropicEffPowerPct !== null);
  assert.ok(res.isentropicEffEnthalpyPct !== null);
  assert.equal(res.actualIsentropicEffPct, res.isentropicEffPowerPct, 'Legacy alias must equal η_is,P directly');
  assert.ok(res.efficiencyDivergencePct !== null);
  assert.ok(
    Math.abs(
      res.efficiencyDivergencePct -
        Math.abs(res.isentropicEffPowerPct - res.isentropicEffEnthalpyPct)
    ) < 1e-9
  );
});

test('Evaluation exposes divergence finding when |η_is,P - η_is,h| > 12 pp', async () => {
  await initCoolProp();
  // Very high discharge temp drives η_is,h down while η_is,P stays moderate
  const res = evaluateSystemOperation(
    makeBaseEval({ tDischargeMeasuredC: 155, coolingCapacityKW: 45, measuredElecPowerKW: 16 })
  );
  assert.equal(res.hasInsufficientData, false);
  assert.ok(res.efficiencyDivergencePct !== null && res.efficiencyDivergencePct > 12);
  assert.ok(
    res.findings.some((f) => f.title.toLowerCase().includes('divergência') || f.detail.toLowerCase().includes('divergência'))
  );
});

test('Evaluation never silently clamps physically impossible efficiencies > 100%', async () => {
  await initCoolProp();
  // Unrealistically low measured power forces η_is,P > 100%
  const res = evaluateSystemOperation(
    makeBaseEval({ coolingCapacityKW: 80, measuredElecPowerKW: 6, ratedSweptVolumeM3H: 20 })
  );
  assert.ok(res.isentropicEffPowerPct !== null && res.isentropicEffPowerPct > 100);
  assert.ok(res.actualVolumetricEffPct !== null && res.actualVolumetricEffPct > 100);
  assert.ok(res.findings.some((f) => f.title.includes('> 100%') || f.detail.includes('100%')));
});

test('Insufficient or zero inputs return null metrics instead of fabricated zeros', async () => {
  await initCoolProp();
  const res = evaluateSystemOperation(
    makeBaseEval({ coolingCapacityKW: 0, measuredElecPowerKW: 12 })
  );
  assert.equal(res.hasInsufficientData, true);
  assert.equal(res.impliedMassFlowKgS, null);
  assert.equal(res.isentropicEffPowerPct, null);
  assert.equal(res.actualIsentropicEffPct, null);
  assert.equal(res.actualVolumetricEffPct, null);
  assert.equal(res.condenserFoulingPenaltyKW, null);
  assert.equal(res.excessSuperheatPenaltyKW, null);
  assert.equal(res.annualSavingsPotentialCost, null);
  assert.equal(res.annualSavingsPotentialKWh, null);
});

test('Evaluation never clamps wet suction or flashing liquid measurements and flags them explicitly', async () => {
  await initCoolProp();
  // T_suction < T_evap_dew (negative SH), T_liquid > T_cond_bubble (negative SC)
  const res = evaluateSystemOperation(
    makeBaseEval({
      refrigerantId: 'R134a',
      tEvapSatC: -10,
      tSuctionMeasuredC: -15,
      tCondSatC: 40,
      tLiquidMeasuredC: 44,
    })
  );
  assert.ok(res.actualSuperheatK < 0, `Expected negative SH without clamp, got ${res.actualSuperheatK}`);
  assert.ok(res.actualSubcoolK !== null && res.actualSubcoolK < 0, `Expected negative SC without clamp, got ${res.actualSubcoolK}`);
});

test('Evaluation handles R744 transcritical pressure input via PT properties without fake subcritical condensation or Carnot COP', async () => {
  await initCoolProp();
  const res = evaluateSystemOperation(
    makeBaseEval({
      refrigerantId: 'R744',
      usePressureInputs: true,
      pEvapBar: 26,
      pCondBar: 95,
      tSuctionMeasuredC: 0,
      tLiquidMeasuredC: 32,
      tDischargeMeasuredC: 112,
      tColdSpaceC: -4,
      tAmbientC: 26,
      coolingCapacityKW: 50,
      measuredElecPowerKW: 22,
      ratedSweptVolumeM3H: 25,
    })
  );
  assert.equal(res.isTranscritical, true);
  assert.equal(res.idealCarnotCop, null);
  assert.equal(res.carnotRatioPct, null);
  assert.equal(res.actualSubcoolK, null);
  assert.ok(res.pCondBar === 95);
  assert.ok(Number.isFinite(res.measuredCop) && res.measuredCop > 0);
  assert.ok(res.isentropicDischargeC > 50);
  assert.ok(res.findings.some((f) => f.title.toLowerCase().includes('transcrític') || f.detail.toLowerCase().includes('gas cooler')));
});

test('Evaluation reports insufficient data on out-of-domain saturation pressure instead of crashing', async () => {
  await initCoolProp();
  const res = evaluateSystemOperation(
    makeBaseEval({
      refrigerantId: 'R134a',
      usePressureInputs: true,
      pEvapBar: 0.001, // far below lower domain bound
      pCondBar: 10,
    })
  );
  assert.equal(res.hasInsufficientData, true);
  assert.ok(res.findings.some((f) => f.severity === 'insufficient'));
});

test('sizeExpansionValve rejects non-positive real ΔP and R744 transcritical without gas-cooler params', async () => {
  await initCoolProp();
  const negDp = sizeExpansionValve({
    refrigerantId: 'R134a',
    coolingCapacityKW: 30,
    tEvapC: -5,
    tCondC: 40,
    subcoolK: 3,
    superheatK: 6,
    liquidLineDropBar: 8.0, // exceeds condensing minus evap pressure
    evapDistributorDropBar: 2.0,
  });
  assert.equal(negDp.valid, false);
  assert.equal(negDp.kvFactorM3H, null);
  assert.ok(negDp.errors.length > 0);

  const co2NoGc = sizeExpansionValve({
    refrigerantId: 'R744',
    coolingCapacityKW: 40,
    tEvapC: -10,
    tCondC: 35,
    subcoolK: 0,
    superheatK: 6,
    liquidLineDropBar: 0.5,
    evapDistributorDropBar: 0.5,
  });
  assert.equal(co2NoGc.valid, false);
  assert.equal(co2NoGc.isTranscritical, true);
  assert.equal(co2NoGc.kvFactorM3H, null);
  assert.ok(co2NoGc.unsupportedReason !== null && co2NoGc.unsupportedReason.length > 5);

  const co2WithGc = sizeExpansionValve({
    refrigerantId: 'R744',
    coolingCapacityKW: 40,
    tEvapC: -10,
    tCondC: 35,
    pGasCoolerBar: 95,
    tGasCoolerOutC: 32,
    subcoolK: 0,
    superheatK: 6,
    liquidLineDropBar: 0.5,
    evapDistributorDropBar: 0.5,
  });
  assert.equal(co2WithGc.isTranscritical, true);
  assert.equal(co2WithGc.valid, true);
  assert.ok(co2WithGc.kvFactorM3H !== null && co2WithGc.kvFactorM3H > 0);
  assert.ok(co2WithGc.warnings.some((w) => w.toLowerCase().includes('transcrítico') || w.toLowerCase().includes('hpv')));
});

test('checkRiserOilReturn uses preliminary wording and rejects invalid inputs without silent clamping', async () => {
  await initCoolProp();
  const validRiser = checkRiserOilReturn({
    refrigerantId: 'R404A',
    lineType: 'suction',
    pipeIdMm: 26.6,
    coolingCapacityKW: 22,
    minPartLoadPct: 100,
    tEvapC: -10,
    tCondC: 40,
  });
  assert.equal(validRiser.valid, true);
  assert.equal(validRiser.isPreliminaryCriterion, true);
  assert.ok(!validRiser.recommendation.toLowerCase().includes('garantido'));
  assert.ok(validRiser.hypotheses.length > 0 && validRiser.limitations.length > 0);

  const badInputs = checkRiserOilReturn({
    refrigerantId: 'R134a',
    lineType: 'suction',
    pipeIdMm: -5,
    coolingCapacityKW: 20,
    minPartLoadPct: 150,
    tEvapC: -10,
    tCondC: 40,
  });
  assert.equal(badInputs.valid, false);
  assert.equal(badInputs.fullLoadVelocityMS, null);
  assert.ok(badInputs.errors.length >= 2);
});

test('estimateRefrigerantCharge rejects >100% fill and supercritical R744 and honors maxStorageTempC', async () => {
  await initCoolProp();
  const overFill = estimateRefrigerantCharge({
    refrigerantId: 'R448A',
    tEvapC: -10,
    tCondC: 40,
    evapVolumeLiters: 40,
    evapLiquidFillPct: 120,
    condVolumeLiters: 30,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 15,
    liquidLineIdMm: 16,
    suctionLineLengthM: 15,
    suctionLineIdMm: 35,
  });
  assert.equal(overFill.valid, false);
  assert.equal(overFill.totalChargeKg, null);
  assert.ok(overFill.errors.length > 0);

  const co2Supercrit = estimateRefrigerantCharge({
    refrigerantId: 'R744',
    tEvapC: -10,
    tCondC: 35,
    evapVolumeLiters: 40,
    evapLiquidFillPct: 30,
    condVolumeLiters: 30,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 15,
    liquidLineIdMm: 16,
    suctionLineLengthM: 15,
    suctionLineIdMm: 35,
  });
  assert.equal(co2Supercrit.valid, false);
  assert.equal(co2Supercrit.maxSafeReceiverCapacityKg, null);

  const warmStorage = estimateRefrigerantCharge({
    refrigerantId: 'R134a',
    tEvapC: -10,
    tCondC: 40,
    maxStorageTempC: 55,
    evapVolumeLiters: 40,
    evapLiquidFillPct: 30,
    condVolumeLiters: 30,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 15,
    liquidLineIdMm: 16,
    suctionLineLengthM: 15,
    suctionLineIdMm: 35,
  });
  const baseStorage = estimateRefrigerantCharge({
    refrigerantId: 'R134a',
    tEvapC: -10,
    tCondC: 40,
    maxStorageTempC: 40,
    evapVolumeLiters: 40,
    evapLiquidFillPct: 30,
    condVolumeLiters: 30,
    condLiquidFillPct: 30,
    receiverVolumeLiters: 60,
    receiverFillPct: 30,
    liquidLineLengthM: 15,
    liquidLineIdMm: 16,
    suctionLineLengthM: 15,
    suctionLineIdMm: 35,
  });
  assert.equal(warmStorage.valid, true);
  assert.ok(warmStorage.maxSafeReceiverCapacityKg! < baseStorage.maxSafeReceiverCapacityKg!);
  assert.ok(warmStorage.fillCriterionNote.toLowerCase().includes('preliminar'));
});

test('convertEngineeringUnits throws RangeError on non-finite values, unknown categories, and unknown units', () => {
  assert.throws(() => convertEngineeringUnits('power', 'kW', Number.NaN), RangeError);
  assert.throws(() => convertEngineeringUnits('power', 'UNKNOWN', 10), RangeError);
  assert.throws(() => convertEngineeringUnits('temperature', 'Reaumur', 10), RangeError);
  assert.throws(() => convertEngineeringUnits('pressure', 'torr', 10), RangeError);
  assert.throws(() => convertEngineeringUnits('bogus' as UnitCategory, 'kW', 10), RangeError);
});
