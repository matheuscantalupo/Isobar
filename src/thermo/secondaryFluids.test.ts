import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SECONDARY_FLUID_LIST,
  computeSecondaryFluidProperties,
  generateSecondaryFluidCurve,
} from './secondaryFluids';

test('Secondary fluids document polynomial model reference and validate domain inputs', () => {
  for (const spec of SECONDARY_FLUID_LIST) {
    assert.ok(
      spec.modelReference.toLowerCase().includes('polinô') ||
        spec.modelReference.toLowerCase().includes('aproximad'),
      `${spec.id} modelReference should disclose parametric polynomial approximation`
    );
  }

  assert.throws(
    () =>
      computeSecondaryFluidProperties({
        fluidId: 'invalid' as 'water',
        concentrationPct: 0,
        temperatureC: 10,
        flowRateM3H: 5,
        pipeIdMm: 35,
      }),
    RangeError
  );
  assert.throws(
    () =>
      computeSecondaryFluidProperties({
        fluidId: 'eg',
        concentrationPct: Number.NaN,
        temperatureC: 0,
        flowRateM3H: 5,
        pipeIdMm: 35,
      }),
    RangeError
  );
});

test('Secondary fluids invalidate hydraulics without silent floors on zero flow, zero diameter, or frozen state', () => {
  const zeroFlow = computeSecondaryFluidProperties({
    fluidId: 'water',
    concentrationPct: 0,
    temperatureC: 10,
    flowRateM3H: 0,
    pipeIdMm: 40,
  });
  assert.equal(zeroFlow.valid, false);
  assert.equal(zeroFlow.velocityMS, null);
  assert.equal(zeroFlow.reynolds, null);
  assert.equal(zeroFlow.pressureDropKPaPerM, null);
  assert.equal(zeroFlow.heatCapacityRateKWK, null);
  assert.equal(zeroFlow.regime, 'Indefinido');

  const zeroDia = computeSecondaryFluidProperties({
    fluidId: 'water',
    concentrationPct: 0,
    temperatureC: 10,
    flowRateM3H: 5,
    pipeIdMm: 0,
  });
  assert.equal(zeroDia.valid, false);
  assert.equal(zeroDia.velocityMS, null);

  const frozenWater = computeSecondaryFluidProperties({
    fluidId: 'water',
    concentrationPct: 0,
    temperatureC: -5,
    flowRateM3H: 5,
    pipeIdMm: 40,
  });
  assert.equal(frozenWater.isFrozen, true);
  assert.equal(frozenWater.valid, false);
  assert.equal(frozenWater.pressureDropKPaPerM, null);
});

test('Secondary fluid curve increases glycol viscosity at lower temperatures', () => {
  const curve = generateSecondaryFluidCurve('pg', 35);
  assert.ok(curve.length >= 10);
  const coldest = curve[0];
  const warmest = curve[curve.length - 1];
  assert.ok(coldest.viscosityMPaS > warmest.viscosityMPaS * 2);
});

test('Secondary fluids mark out-of-range concentration and temperature as valid: false and expose effective values', () => {
  const highConc = computeSecondaryFluidProperties({
    fluidId: 'eg',
    concentrationPct: 80,
    temperatureC: 0,
    flowRateM3H: 5,
    pipeIdMm: 40,
  });
  assert.equal(highConc.valid, false);
  assert.equal(highConc.outOfRange, true);
  assert.equal(highConc.effectiveConcentrationPct, 60);
  assert.ok(highConc.rangeWarnings.length > 0);

  const lowTemp = computeSecondaryFluidProperties({
    fluidId: 'water',
    concentrationPct: 0,
    temperatureC: 99,
    flowRateM3H: 5,
    pipeIdMm: 40,
  });
  assert.equal(lowTemp.valid, false);
  assert.equal(lowTemp.outOfRange, true);
  assert.equal(lowTemp.effectiveTemperatureC, 99);
});
