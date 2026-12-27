import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  REFRIGERANTS,
  getMinSaturationPressureBar,
  getSaturationAtPressure,
  getSaturationAtTemp,
  getSaturationBubbleDew,
  getTwoPhaseAtTx,
  saturationPressureBar,
  saturationTemperatureC,
  validateSaturationPressure,
  validateSaturationTemp,
} from './refrigerants';

test('Saturation rejects supercritical and near-critical temperatures and pressures with RangeError', async () => {
  await initCoolProp();
  const r744 = REFRIGERANTS.R744;
  const tcR744C = r744.Tc - 273.15;

  // Temperature >= Tc or inside near-critical exclusion zone must throw RangeError
  assert.throws(() => validateSaturationTemp(r744, tcR744C), RangeError);
  assert.throws(() => validateSaturationTemp(r744, tcR744C + 5), RangeError);
  assert.throws(() => saturationPressureBar('R744', tcR744C), RangeError);
  assert.throws(() => saturationPressureBar('R744', 35), RangeError);
  assert.throws(() => getSaturationAtTemp('R744', 35), RangeError);
  assert.throws(() => getSaturationAtTemp('R744', tcR744C), RangeError);
  assert.throws(() => getSaturationBubbleDew('R744', 35), RangeError);

  // Pressure >= Pc must throw RangeError
  assert.throws(() => validateSaturationPressure(r744, r744.Pc), RangeError);
  assert.throws(() => validateSaturationPressure(r744, 90), RangeError);
  assert.throws(() => saturationTemperatureC('R744', 90), RangeError);
  assert.throws(() => getSaturationAtPressure('R744', 90), RangeError);

  // Same guarantee for R134a
  const r134a = REFRIGERANTS.R134a;
  const tcR134aC = r134a.Tc - 273.15;
  assert.throws(() => getSaturationAtTemp('R134a', tcR134aC + 1), RangeError);
  assert.throws(() => getSaturationAtPressure('R134a', r134a.Pc + 2), RangeError);
});

test('Saturation rejects lower out-of-domain temperatures and pressures with RangeError', async () => {
  await initCoolProp();
  const r134a = REFRIGERANTS.R134a;
  const minP = getMinSaturationPressureBar(r134a);

  assert.throws(() => validateSaturationTemp(r134a, r134a.minTempC - 10), RangeError);
  assert.throws(() => saturationPressureBar('R134a', r134a.minTempC - 10), RangeError);
  assert.throws(() => getSaturationAtTemp('R134a', -150), RangeError);

  assert.throws(() => validateSaturationPressure(r134a, 0), RangeError);
  assert.throws(() => validateSaturationPressure(r134a, -1), RangeError);
  assert.throws(() => validateSaturationPressure(r134a, minP * 0.1), RangeError);
  assert.throws(() => saturationTemperatureC('R134a', minP * 0.1), RangeError);
  assert.throws(() => getSaturationAtPressure('R134a', minP * 0.1), RangeError);
});

test('Saturation rejects non-finite inputs and invalid vapor quality in getTwoPhaseAtTx', async () => {
  await initCoolProp();
  assert.throws(() => saturationPressureBar('R134a', Number.NaN), RangeError);
  assert.throws(() => saturationTemperatureC('R134a', Number.POSITIVE_INFINITY), RangeError);

  assert.throws(() => getTwoPhaseAtTx('R134a', 0, -0.05), RangeError);
  assert.throws(() => getTwoPhaseAtTx('R134a', 0, 1.05), RangeError);
  assert.throws(() => getTwoPhaseAtTx('R134a', 0, Number.NaN), RangeError);

  // Valid boundary qualities remain exact
  const q0 = getTwoPhaseAtTx('R134a', 0, 0);
  const q1 = getTwoPhaseAtTx('R134a', 0, 1);
  assert.equal(q0.x, 0);
  assert.equal(q1.x, 1);
  assert.ok(q1.h > q0.h);
});

test('Valid subcritical saturation queries remain accurate for pure fluids and R744 below Tc', async () => {
  await initCoolProp();
  const r744Sub = getSaturationAtTemp('R744', 10);
  assert.ok(r744Sub.P_bar > 40 && r744Sub.P_bar < 50);
  assert.ok(r744Sub.hfg > 150);

  const r744ByP = getSaturationAtPressure('R744', r744Sub.P_bar);
  assert.ok(Math.abs(r744ByP.T_C - 10) < 0.05);
});
