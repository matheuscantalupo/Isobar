import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  FOULING_DEFAULTS_M2KW,
  HeatExchangerInput,
  solveHeatExchanger,
} from './heatExchangers';

function makeBaseInput(overrides: Partial<HeatExchangerInput> = {}): HeatExchangerInput {
  return {
    type: 'plate_evap',
    refrigerantId: 'R134a',
    heatDutyKW: 50,
    tRefSatC: -10,
    secondaryMedium: 'pg',
    concentrationPct: 35,
    secInletTempC: -1,
    secOutletTempC: -5,
    overallU_Wm2K: 2200,
    foulingResistanceM2KW: FOULING_DEFAULTS_M2KW.plate_evap,
    flowConfig: 'counterflow',
    ...overrides,
  };
}

test('HeatExchanger exports sensible TEMA/ASHRAE fouling defaults per exchanger type', () => {
  assert.ok(FOULING_DEFAULTS_M2KW.evaporator_air > 0);
  assert.ok(FOULING_DEFAULTS_M2KW.condenser_air >= FOULING_DEFAULTS_M2KW.evaporator_air);
  assert.ok(FOULING_DEFAULTS_M2KW.plate_evap < FOULING_DEFAULTS_M2KW.evaporator_air);
  assert.ok(FOULING_DEFAULTS_M2KW.plate_cond < FOULING_DEFAULTS_M2KW.condenser_air);
});

test('Counterflow pure refrigerant satisfies exact Q = U_ef * A * LMTD and eps-NTU identity', async () => {
  await initCoolProp();
  const out = solveHeatExchanger(makeBaseInput({ secondaryMedium: 'air', overallU_Wm2K: 42, foulingResistanceM2KW: FOULING_DEFAULTS_M2KW.evaporator_air }));
  assert.equal(out.valid, true);
  assert.equal(out.correctionFactorF, 1);
  assert.ok(out.requiredAreaM2 !== null && out.effectiveU_Wm2K !== null && out.effectiveLmtdK !== null);
  assert.ok(out.uaRequiredKWK !== null && out.ntu !== null && out.effectivenessPct !== null);

  const qFromUa = out.uaRequiredKWK * out.effectiveLmtdK;
  assert.ok(Math.abs(qFromUa - 50) < 1e-6, `Q=${qFromUa} vs 50`);

  const qFromUAlmtd = (out.effectiveU_Wm2K * out.requiredAreaM2 * out.effectiveLmtdK) / 1000;
  assert.ok(Math.abs(qFromUAlmtd - 50) < 1e-6, `U*A*LMTD=${qFromUAlmtd} vs 50`);

  // Higher fouling strictly reduces U_ef and increases required area
  const dirty = solveHeatExchanger(
    makeBaseInput({ secondaryMedium: 'air', overallU_Wm2K: 42, foulingResistanceM2KW: 0.002 })
  );
  assert.equal(dirty.valid, true);
  assert.ok(dirty.effectiveU_Wm2K! < out.effectiveU_Wm2K!);
  assert.ok(dirty.requiredAreaM2! > out.requiredAreaM2!);
});

test('Crossflow unmixed inversion (Incropera eq. 11.32) keeps F <= 1 and reports crossflowNote', async () => {
  await initCoolProp();
  const cf = solveHeatExchanger(makeBaseInput({ refrigerantId: 'R407C', flowConfig: 'counterflow' }));
  const xf = solveHeatExchanger(makeBaseInput({ refrigerantId: 'R407C', flowConfig: 'crossflow' }));

  assert.equal(cf.valid, true);
  assert.equal(xf.valid, true);
  assert.equal(cf.isApproximate, true, 'Zeotropic glide + brine marks isApproximate');
  assert.ok(xf.crossflowNote && xf.crossflowNote.includes('11.32'));
  assert.ok(xf.correctionFactorF !== null && xf.correctionFactorF <= 1.0 && xf.correctionFactorF > 0.1);
  assert.ok(xf.requiredAreaM2! >= cf.requiredAreaM2!);
});

test('Invalid heat duty, wrong secondary direction, pinch crossing, and frozen secondary invalidate outputs with null', async () => {
  await initCoolProp();

  const negDuty = solveHeatExchanger(makeBaseInput({ heatDutyKW: -5 }));
  assert.equal(negDuty.valid, false);
  assert.equal(negDuty.requiredAreaM2, null);
  assert.equal(negDuty.lmtdK, null);

  // Evaporator where secondary heats up instead of cooling
  const wrongDir = solveHeatExchanger(makeBaseInput({ secInletTempC: -5, secOutletTempC: 2 }));
  assert.equal(wrongDir.valid, false);
  assert.equal(wrongDir.requiredAreaM2, null);

  // Pinch <= 0.2 K
  const pinchCross = solveHeatExchanger(
    makeBaseInput({ tRefSatC: -2, secInletTempC: 4, secOutletTempC: -2.1 })
  );
  assert.equal(pinchCross.valid, false);
  assert.equal(pinchCross.isValidApproach, false);
  assert.equal(pinchCross.effectiveLmtdK, null);

  // Pure water below 0 °C freezes
  const frozen = solveHeatExchanger(
    makeBaseInput({ secondaryMedium: 'water', concentrationPct: 0, tRefSatC: -12, secInletTempC: 2, secOutletTempC: -4 })
  );
  assert.equal(frozen.valid, false);
  assert.equal(frozen.requiredAreaM2, null);
  assert.equal(frozen.secMassFlowKgS, null);
});

test('Asymptotic or physically impossible effectiveness is rejected without silent clamping', async () => {
  await initCoolProp();

  // Counterflow isothermal evaporator approaching ε = 1.0 (pinch = 0.25 K, span = 100 K => ε = 0.9975, still finite)
  const nearUnity = solveHeatExchanger(
    makeBaseInput({
      secondaryMedium: 'air',
      refrigerantId: 'R134a',
      tRefSatC: -10,
      secInletTempC: 290,
      secOutletTempC: -9.75,
      overallU_Wm2K: 42,
    })
  );
  assert.equal(nearUnity.valid, false);
  assert.equal(nearUnity.requiredAreaM2, null);
  assert.ok(nearUnity.warnings.some((w) => w.toLowerCase().includes('efetividade')));

  // Crossflow unmixed zeotropic case demanding ε beyond practical NTU<=120 limit
  const xfExtreme = solveHeatExchanger(
    makeBaseInput({
      refrigerantId: 'R407C',
      flowConfig: 'crossflow',
      tRefSatC: -10,
      secInletTempC: 60,
      secOutletTempC: -9.7,
    })
  );
  assert.equal(xfExtreme.valid, false);
  assert.equal(xfExtreme.requiredAreaM2, null);
});

test('Heat exchanger rejects invalid secondary fluid concentration/state without returning fake area', async () => {
  await initCoolProp();
  const invalidConc = solveHeatExchanger(
    makeBaseInput({
      secondaryMedium: 'eg',
      concentrationPct: -15,
      secInletTempC: -2,
      secOutletTempC: -6,
    })
  );
  assert.equal(invalidConc.valid, false);
  assert.equal(invalidConc.requiredAreaM2, null);
  assert.equal(invalidConc.uaRequiredKWK, null);
  assert.ok(invalidConc.warnings.length > 0);
});
