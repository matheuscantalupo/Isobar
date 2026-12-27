import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  PsychroProcessInput,
  atmosphericPressureKPa,
  solvePsychrometricProcess,
  solvePsychrometrics,
  solvePsychrometricsFromTW,
} from './psychrometrics';

function makeBaseProcess(overrides: Partial<PsychroProcessInput> = {}): PsychroProcessInput {
  return {
    processType: 'mixing',
    altitudeM: 0,
    air1DryBulbC: 24,
    air1RhPct: 50,
    air1FlowM3H: 4500,
    air2DryBulbC: 35,
    air2RhPct: 60,
    air2FlowM3H: 1500,
    coilAdpC: 10,
    coilBypassFactor: 0.15,
    heatingDeltaTK: 15,
    humidifierEffectiveness: 0.8,
    ...overrides,
  };
}

test('Psychrometrics allows dry air W=0 / RH=0 cleanly and rejects invalid inputs', async () => {
  await initCoolProp();
  assert.throws(() => atmosphericPressureKPa(Number.NaN), RangeError);
  assert.throws(() => solvePsychrometricsFromTW(25, -0.5, 0), RangeError);

  const dryFromRH = solvePsychrometrics({ dryBulbC: 25, relativeHumidityPct: 0, altitudeM: 0 });
  assert.equal(dryFromRH.relativeHumidityPct, 0);
  assert.ok(dryFromRH.humidityRatioGKg < 1e-6);
  assert.ok(Number.isNaN(dryFromRH.dewPointC));

  const dryFromW = solvePsychrometricsFromTW(25, 0, 0);
  assert.ok(dryFromW.humidityRatioGKg < 1e-6);
  assert.equal(dryFromW.relativeHumidityPct, 0);
  assert.ok(Number.isNaN(dryFromW.dewPointC));
  assert.ok(Math.abs(dryFromW.enthalpyKJkg - dryFromRH.enthalpyKJkg) < 0.2);

  // Altitude bounds align across functions (0..5000 m)
  const p5000 = atmosphericPressureKPa(5000);
  const p6000 = atmosphericPressureKPa(6000);
  assert.equal(p5000, p6000);
  assert.ok(p5000 > 50 && p5000 < 58);
});

test('Psychrometric adiabatic mixing satisfies mass/energy balance for unsaturated and supersaturated cases', async () => {
  await initCoolProp();

  const unsat = solvePsychrometricProcess(makeBaseProcess());
  assert.equal(unsat.condensateOrWaterKgH, 0);
  assert.equal(unsat.sensibleHeatRatio, null, 'Mixing SHR must be null (N/A)');
  assert.ok(unsat.energyBalanceResidualKW < 0.05, `unsat residual=${unsat.energyBalanceResidualKW}`);

  // Independent mass and enthalpy check from returned states
  const m1 = 4500 / (3600 * unsat.state1.specificVolumeM3Kg);
  const m2 = 1500 / (3600 * unsat.state2!.specificVolumeM3Kg);
  const mTot = m1 + m2;
  const wMix = (m1 * unsat.state1.humidityRatioGKg + m2 * unsat.state2!.humidityRatioGKg) / mTot;
  const hMix = (m1 * unsat.state1.enthalpyKJkg + m2 * unsat.state2!.enthalpyKJkg) / mTot;
  assert.ok(Math.abs(unsat.stateOut.humidityRatioGKg - wMix) < 0.05);
  assert.ok(Math.abs(unsat.stateOut.enthalpyKJkg - hMix) < 0.1);

  // Supersaturated mixing: hot humid air + very cold humid air forces condensation on saturation line
  const supersat = solvePsychrometricProcess(
    makeBaseProcess({
      air1DryBulbC: 38,
      air1RhPct: 95,
      air1FlowM3H: 3000,
      air2DryBulbC: -5,
      air2RhPct: 95,
      air2FlowM3H: 3000,
    })
  );
  assert.equal(supersat.sensibleHeatRatio, null, 'Supersaturated mixing SHR must be null (N/A)');
  assert.ok(supersat.condensateOrWaterKgH > 0.1, 'Supersaturated mix must condense liquid water');
  assert.ok(supersat.stateOut.relativeHumidityPct >= 99.5, 'Equilibrium must lie on saturation line');
  assert.ok(supersat.energyBalanceResidualKW < 0.1, `supersat residual=${supersat.energyBalanceResidualKW}`);

  // Zero secondary flow equals state 1 directly
  const zeroSec = solvePsychrometricProcess(makeBaseProcess({ air2FlowM3H: 0 }));
  assert.ok(Math.abs(zeroSec.stateOut.dryBulbC - zeroSec.state1.dryBulbC) < 0.05);
  assert.ok(Math.abs(zeroSec.stateOut.humidityRatioGKg - zeroSec.state1.humidityRatioGKg) < 0.05);

  // Invalid primary flow throws RangeError
  assert.throws(() => solvePsychrometricProcess(makeBaseProcess({ air1FlowM3H: 0 })), RangeError);
  assert.throws(() => solvePsychrometricProcess(makeBaseProcess({ air1FlowM3H: -100 })), RangeError);
});

test('Sensible heating above 70 °C is not silently clamped and flags out-of-domain approximation', async () => {
  await initCoolProp();
  const res = solvePsychrometricProcess(
    makeBaseProcess({
      processType: 'heating',
      air1DryBulbC: 55,
      air1RhPct: 20,
      heatingDeltaTK: 30,
    })
  );
  assert.ok(res.stateOut.dryBulbC > 84, `Expected non-clamped ~85 °C, got ${res.stateOut.dryBulbC}`);
  assert.equal(res.isApproximate, true);
  assert.ok(res.warnings.some((w) => w.includes('70 °C') || w.includes('70')));
  assert.equal(res.sensibleHeatRatio, 1);
});

test('Adiabatic humidification tracks real water enthalpy balance and sets SHR to null (N/A)', async () => {
  await initCoolProp();
  const res = solvePsychrometricProcess(
    makeBaseProcess({
      processType: 'humidification',
      air1DryBulbC: 32,
      air1RhPct: 25,
      air1FlowM3H: 6000,
      humidifierEffectiveness: 0.75,
    })
  );
  assert.equal(res.sensibleHeatRatio, null, 'SHR must be null (N/A) for adiabatic humidification');
  assert.ok(res.condensateOrWaterKgH > 1);
  assert.ok(res.stateOut.dryBulbC < res.state1.dryBulbC);
  assert.ok(res.stateOut.humidityRatioGKg > res.state1.humidityRatioGKg);
  assert.ok(res.energyBalanceResidualKW < 0.5, `residual=${res.energyBalanceResidualKW}`);

  // Independent check using added makeup water at Twb
  const m1 = 6000 / (3600 * res.state1.specificVolumeM3Kg);
  const mWaterKgS = res.condensateOrWaterKgH / 3600;
  const hW = 4.186 * res.state1.wetBulbC;
  const indepResid = Math.abs(
    m1 * res.stateOut.enthalpyKJkg - (m1 * res.state1.enthalpyKJkg + mWaterKgS * hW)
  );
  assert.ok(Math.abs(indepResid - res.energyBalanceResidualKW) < 1e-6);
});

test('Supersaturated solvePsychrometricsFromTW preserves requested W without silently clamping to 100% RH', async () => {
  await initCoolProp();
  // At 15 °C sea level, W_sat ~ 10.7 g/kg. Requesting W = 25 g/kg must preserve W=25 and flag supersaturation.
  const st = solvePsychrometricsFromTW(15, 25, 0);
  assert.equal(st.isSupersaturated, true);
  assert.ok(Math.abs(st.humidityRatioGKg - 25) < 1e-3, `Expected W=25 preserved, got ${st.humidityRatioGKg}`);
  assert.ok(st.relativeHumidityPct > 100, `Expected RH > 100%, got ${st.relativeHumidityPct}`);
  assert.ok(st.wSatGKg !== undefined && st.wSatGKg > 9 && st.wSatGKg < 12);
  assert.ok(st.condensateGKg !== undefined && st.condensateGKg > 12);
  assert.ok(st.warnings.some((w) => w.toLowerCase().includes('supersaturad')));
});

test('Wet cooling coil reports non-tautological condensate enthalpy residual |m_cond * h_f(T_cond)|', async () => {
  await initCoolProp();
  const wet = solvePsychrometricProcess(
    makeBaseProcess({
      processType: 'cooling_coil',
      air1DryBulbC: 28,
      air1RhPct: 60,
      air1FlowM3H: 5000,
      coilAdpC: 9,
      coilBypassFactor: 0.15,
    })
  );
  assert.ok(wet.condensateOrWaterKgH > 5);
  const mCondKgS = wet.condensateOrWaterKgH / 3600;
  const hCond = wet.stateOut.dryBulbC >= 0 ? 4.186 * wet.stateOut.dryBulbC : -333.5 + 2.1 * wet.stateOut.dryBulbC;
  const expectedResid = Math.abs(mCondKgS * hCond);
  assert.ok(expectedResid > 0.01, 'Condensate enthalpy term must be strictly non-zero for warm wet coil');
  assert.ok(Math.abs(wet.energyBalanceResidualKW - expectedResid) < 1e-6);
  assert.ok(wet.warnings.some((w) => w.toLowerCase().includes('condensado')));
});
