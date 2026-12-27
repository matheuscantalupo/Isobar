import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  COLD_ROOM_BOUNDS,
  ColdRoomInput,
  calculateColdRoomLoad,
  simulateTransientCooldown,
} from './coldRoomLoad';

function makeBaseRoom(overrides: Partial<ColdRoomInput> = {}): ColdRoomInput {
  return {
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
    dailyIntakeKg: 2500,
    storedMassKg: 14000,
    productInletTempC: 4,
    productTargetTempC: -18,
    airChangesPerDay: 4,
    lightingWM2: 10,
    fanPowerKW: 1.6,
    peopleCount: 2,
    operatingHoursPerDay: 18,
    safetyFactorPct: 10,
    ...overrides,
  };
}

test('Cold room load validates bounds, rejects unknown product/insulation without silent fallback, and honors distinct floorUValueWM2K', async () => {
  await initCoolProp();
  assert.ok(COLD_ROOM_BOUNDS.lengthM.min > 0);
  assert.ok(COLD_ROOM_BOUNDS.widthM.min > 0);
  assert.ok(COLD_ROOM_BOUNDS.heightM.min > 0);

  const shared = calculateColdRoomLoad(makeBaseRoom());
  assert.equal(shared.uValueFloorWM2K, shared.uValueWallWM2K);
  assert.ok(shared.assumptions.some((a) => a.toLowerCase().includes('compartilhado')));

  const distinct = calculateColdRoomLoad(makeBaseRoom({ floorUValueWM2K: 0.45 }));
  assert.equal(distinct.uValueFloorWM2K, 0.45);
  assert.ok(distinct.transmissionKW > shared.transmissionKW);

  assert.throws(
    () => calculateColdRoomLoad(makeBaseRoom({ productId: 'unknown_food' })),
    RangeError
  );
  assert.throws(
    () => calculateColdRoomLoad(makeBaseRoom({ insulationId: 'aerogel' as ColdRoomInput['insulationId'] })),
    RangeError
  );
  assert.throws(
    () => calculateColdRoomLoad(makeBaseRoom({ lengthM: -2 })),
    RangeError
  );
  assert.throws(
    () => calculateColdRoomLoad(makeBaseRoom({ wallThicknessMm: 0 })),
    RangeError
  );
});

test('Transient cooldown rejects unknown product and reports numerical convergence metrics', () => {
  assert.throws(
    () =>
      simulateTransientCooldown({
        roomVolumeM3: 168,
        initialRoomTempC: 15,
        targetRoomTempC: -18,
        ambientTempC: 32,
        uaRoomKWK: 0.045,
        productMassKg: 2500,
        productId: 'nonexistent',
        initialProductTempC: 6,
        evapNominalCapacityKW: 18,
        productUaKWK: 0.55,
        durationHours: 24,
      }),
    RangeError
  );

  const sim = simulateTransientCooldown({
    roomVolumeM3: 168,
    initialRoomTempC: 15,
    targetRoomTempC: -18,
    ambientTempC: 32,
    uaRoomKWK: 0.045,
    productMassKg: 2500,
    productId: 'beef',
    initialProductTempC: 6,
    evapNominalCapacityKW: 18,
    productUaKWK: 0.55,
    durationHours: 30,
  });

  assert.equal(sim.convergence.converged, true);
  assert.ok(sim.convergence.maxRoomTempDiffK < 0.5);
  assert.ok(sim.convergence.maxProductTempDiffK < 0.5);
  assert.ok(sim.convergence.stepMinutesUsed < sim.convergence.comparedStepMinutes);
  assert.equal(sim.targetProductTempCUsed, -17);
  assert.ok(sim.finalProductTempC < 6);
  assert.ok(sim.finalRoomTempC < 15);
});

test('Cold room unifies operatingHoursPerDay=4, rejects invalid floorUValueWM2K/negatives, and honors explicit targetProductTempC', async () => {
  await initCoolProp();
  assert.equal(COLD_ROOM_BOUNDS.operatingHoursPerDay.min, 4);

  const fourHours = calculateColdRoomLoad(makeBaseRoom({ operatingHoursPerDay: 4 }));
  assert.ok(fourHours.peakEvaporatorKW > 0);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ operatingHoursPerDay: 3 })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ floorUValueWM2K: 0 })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ floorUValueWM2K: -0.2 })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ dailyIntakeKg: -10 })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ fanPowerKW: Number.NaN })), RangeError);

  const simExplicit = simulateTransientCooldown({
    roomVolumeM3: 168,
    initialRoomTempC: 10,
    targetRoomTempC: 0,
    targetProductTempC: 2,
    ambientTempC: 30,
    uaRoomKWK: 0.04,
    productMassKg: 1000,
    productId: 'dairy',
    initialProductTempC: 8,
    evapNominalCapacityKW: 16,
    productUaKWK: 0.7,
    durationHours: 18,
  });
  assert.equal(simExplicit.targetProductTempCUsed, 2);
  assert.ok(simExplicit.timeToTargetProductHours !== null);
  assert.equal(simExplicit.convergence.converged, true);
  assert.equal(simExplicit.roomTargetReached, true);
  assert.equal(simExplicit.productTargetReached, true);
});

test('Cold room validates product temperatures, warns on tOut >= tIn and out-of-range auxiliary parameters', async () => {
  await initCoolProp();
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ productInletTempC: Number.NaN })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ productTargetTempC: Number.POSITIVE_INFINITY })), RangeError);

  const noProductCool = calculateColdRoomLoad(
    makeBaseRoom({ productInletTempC: -20, productTargetTempC: -18 })
  );
  assert.equal(noProductCool.productCoolingKW, 0);
  assert.ok(noProductCool.warnings.some((w) => w.toLowerCase().includes('produto')));

  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ lightingHoursPerDay: 30 })), RangeError);
  assert.throws(() => calculateColdRoomLoad(makeBaseRoom({ peopleHoursPerDay: -1 })), RangeError);

  const boundedAux = calculateColdRoomLoad(
    makeBaseRoom({ surfaceResistanceM2KW: 0.01, personHeatKW: 2.0 })
  );
  assert.ok(boundedAux.warnings.length >= 2);

  assert.throws(
    () =>
      simulateTransientCooldown({
        roomVolumeM3: 168,
        initialRoomTempC: Number.NaN,
        targetRoomTempC: -18,
        ambientTempC: 32,
        uaRoomKWK: 0.045,
        productMassKg: 2500,
        productId: 'beef',
        initialProductTempC: 6,
        evapNominalCapacityKW: 18,
        productUaKWK: 0.55,
        durationHours: 24,
      }),
    RangeError
  );
  assert.throws(
    () =>
      simulateTransientCooldown({
        roomVolumeM3: 168,
        initialRoomTempC: 15,
        targetRoomTempC: -18,
        ambientTempC: 32,
        uaRoomKWK: 0.045,
        productMassKg: 2500,
        productId: 'beef',
        initialProductTempC: 6,
        evapNominalCapacityKW: 18,
        productUaKWK: 0.55,
        durationHours: 0,
      }),
    RangeError
  );

  const shortSim = simulateTransientCooldown({
    roomVolumeM3: 168,
    initialRoomTempC: 25,
    targetRoomTempC: -25,
    ambientTempC: 32,
    uaRoomKWK: 0.045,
    productMassKg: 5000,
    productId: 'beef',
    initialProductTempC: 20,
    evapNominalCapacityKW: 5,
    productUaKWK: 0.25,
    durationHours: 1,
  });
  assert.equal(shortSim.roomTargetReached, false);
  assert.equal(shortSim.productTargetReached, false);
  assert.ok(shortSim.warnings.length > 0);
});
