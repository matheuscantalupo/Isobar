import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import {
  CYCLE_INPUT_BOUNDS,
  CycleArchitecture,
  CycleInput,
  SUBCRITICAL_MARGIN_K,
  classifyCycleRegime,
  screenRefrigerantsCycle,
  solveCycle,
} from './cycles';
import { REFRIGERANTS } from './refrigerants';
import { frictionFactorHaaland } from './piping';
import { solvePsychrometrics, solvePsychrometricsFromTW } from './psychrometrics';
import { buildCsvString } from './units';
import { validateImportedScenarios } from '../utils/scenarioValidation';

function makeBaseInput(overrides: Partial<CycleInput> = {}): CycleInput {
  return {
    refrigerantId: 'R134a',
    architecture: 'single',
    tEvapC: -10,
    tCondC: 40,
    pGasCoolerBar: 92,
    superheatK: 5,
    suctionLineSuperheatK: 2,
    subcoolK: 3,
    ihxEffectiveness: 0.5,
    etaIsentropic: 0.72,
    etaVolumetric: 0.82,
    etaMechElec: 0.9,
    coolingCapacityKW: 40,
    ...overrides,
  };
}

test('All 7 cycle architectures emit equipmentPowers, valid energy balance, and real constant-entropy isentropicPaths', async () => {
  await initCoolProp();

  const cases: Array<{ arch: CycleArchitecture; overrides: Partial<CycleInput>; minIsoSegments: number }> = [
    { arch: 'single', overrides: { refrigerantId: 'R134a' }, minIsoSegments: 1 },
    { arch: 'ihx', overrides: { refrigerantId: 'R134a', ihxEffectiveness: 0.55 }, minIsoSegments: 1 },
    { arch: 'two_stage', overrides: { refrigerantId: 'R717', tEvapC: -32, tCondC: 38 }, minIsoSegments: 2 },
    { arch: 'two_stage_subcooler', overrides: { refrigerantId: 'R717', tEvapC: -32, tCondC: 38, ihxEffectiveness: 0.6 }, minIsoSegments: 2 },
    {
      arch: 'cascade',
      overrides: {
        refrigerantId: 'R744',
        htRefrigerantId: 'R717',
        tEvapC: -42,
        tCondC: 35,
        tCascadeEvapC: -10,
        cascadeDeltaTK: 5,
      },
      minIsoSegments: 1,
    },
    {
      arch: 'flooded',
      overrides: {
        refrigerantId: 'R717',
        tEvapC: -20,
        tCondC: 35,
        recirculationRatio: 3.0,
        pumpDeltaPBar: 1.5,
        pumpEfficiency: 0.55,
      },
      minIsoSegments: 1,
    },
    {
      arch: 'transcritical',
      overrides: { refrigerantId: 'R744', tEvapC: -8, tCondC: 36, pGasCoolerBar: 95 },
      minIsoSegments: 1,
    },
  ];

  for (const tc of cases) {
    const res = solveCycle(makeBaseInput({ architecture: tc.arch, ...tc.overrides }));
    assert.equal(res.valid, true, `${tc.arch} should be valid`);
    assert.ok(Array.isArray(res.equipmentPowers) && res.equipmentPowers.length >= 2, `${tc.arch} equipmentPowers missing`);
    assert.ok(
      Array.isArray(res.isentropicPaths) && res.isentropicPaths.length >= tc.minIsoSegments,
      `${tc.arch} expected >= ${tc.minIsoSegments} isentropic segments`
    );

    // Every isentropic segment must keep specific entropy constant along all intermediate points
    for (const seg of res.isentropicPaths) {
      assert.ok(seg.points.length >= 3, `${tc.arch} ${seg.label} too few points`);
      const s0 = seg.points[0].s;
      for (const pt of seg.points) {
        assert.ok(
          Number.isFinite(pt.h) && Number.isFinite(pt.P_bar) && Number.isFinite(pt.s),
          `${tc.arch} ${seg.label} non-finite state`
        );
        assert.ok(
          Math.abs(pt.s - s0) < 0.015,
          `${tc.arch} ${seg.label} entropy drift: ${pt.s} vs ${s0}`
        );
      }
    }

    // Power totals must be consistent
    assert.ok(res.totalShaftPowerKW && res.totalShaftPowerKW > 0, `${tc.arch} totalShaftPowerKW`);
    assert.ok(res.totalElecPowerKW && res.totalElecPowerKW >= res.totalShaftPowerKW, `${tc.arch} totalElecPowerKW`);
    assert.ok(
      res.condenserHeatKW >= res.coolingCapacityKW + res.compressorShaftPowerKW * 0.85,
      `${tc.arch} energy balance violated`
    );
    // Balance residuals must stay tightly bounded across all 7 architectures
    assert.ok(
      res.balanceResiduals.massBalanceErrorPct <= res.balanceResiduals.tolerancePct,
      `${tc.arch} mass balance error=${res.balanceResiduals.massBalanceErrorPct}`
    );
    assert.ok(
      res.balanceResiduals.energyBalanceErrorPct <= res.balanceResiduals.tolerancePct,
      `${tc.arch} energy balance error=${res.balanceResiduals.energyBalanceErrorPct}`
    );
    if (tc.arch === 'cascade') {
      assert.equal(res.pressureRatio, null, 'Cascade global pressureRatio must be null');
      assert.equal(res.specificWorkKJkg, null, 'Cascade global specificWorkKJkg must be null');
      assert.ok(res.cascadeSummary!.ltPressureRatio > 1);
      assert.ok(res.cascadeSummary!.htPressureRatio > 1);
      assert.ok(res.cascadeSummary!.cascadeHeatBalanceResidualKW < 1e-3);
    } else {
      assert.ok(res.pressureRatio !== null && res.pressureRatio > 1);
      assert.ok(res.specificWorkKJkg !== null && res.specificWorkKJkg > 0);
    }
  }
});

test('All 7 architectures emit explicit kind=isentropic-reference points matching isentropicPaths endpoints', async () => {
  await initCoolProp();
  const cases: Array<{
    name: string;
    input: CycleInput;
    expectedIds: string[];
    expectedHtIds?: string[];
  }> = [
    {
      name: 'single',
      input: makeBaseInput({ architecture: 'single', refrigerantId: 'R134a' }),
      expectedIds: ['2s'],
    },
    {
      name: 'transcritical',
      input: makeBaseInput({
        architecture: 'transcritical',
        refrigerantId: 'R744',
        tEvapC: -8,
        tCondC: 36,
        pGasCoolerBar: 95,
      }),
      expectedIds: ['2s'],
    },
    {
      name: 'ihx',
      input: makeBaseInput({ architecture: 'ihx', refrigerantId: 'R134a', ihxEffectiveness: 0.55 }),
      expectedIds: ['2s'],
    },
    {
      name: 'two_stage',
      input: makeBaseInput({ architecture: 'two_stage', refrigerantId: 'R717', tEvapC: -32, tCondC: 38 }),
      expectedIds: ['2sBP', '4sAP'],
    },
    {
      name: 'two_stage_subcooler',
      input: makeBaseInput({
        architecture: 'two_stage_subcooler',
        refrigerantId: 'R717',
        tEvapC: -32,
        tCondC: 38,
        ihxEffectiveness: 0.6,
      }),
      expectedIds: ['2sBP', '4sAP'],
    },
    {
      name: 'flooded',
      input: makeBaseInput({
        architecture: 'flooded',
        refrigerantId: 'R717',
        tEvapC: -20,
        tCondC: 35,
        recirculationRatio: 3,
        pumpDeltaPBar: 1.5,
        pumpEfficiency: 0.55,
      }),
      expectedIds: ['2s'],
    },
    {
      name: 'cascade',
      input: makeBaseInput({
        architecture: 'cascade',
        refrigerantId: 'R744',
        htRefrigerantId: 'R717',
        tEvapC: -42,
        tCondC: 35,
        tCascadeEvapC: -10,
        cascadeDeltaTK: 5,
      }),
      expectedIds: ['2sL'],
      expectedHtIds: ['2s'],
    },
  ];

  for (const tc of cases) {
    const res = solveCycle(tc.input);
    assert.equal(res.valid, true, `${tc.name} must be valid`);
    const isoPts = res.points.filter((p) => p.kind === 'isentropic-reference');
    assert.deepEqual(
      isoPts.map((p) => p.id),
      tc.expectedIds,
      `${tc.name} explicit isentropic-reference IDs mismatch`
    );
    assert.equal(
      res.isentropicPaths.length,
      tc.expectedIds.length,
      `${tc.name} isentropicPaths count must match expected diamond markers`
    );
    for (const seg of res.isentropicPaths) {
      assert.ok(seg.endPointId, `${tc.name} segment ${seg.label} must declare endPointId`);
      const target = res.points.find((p) => p.id === seg.endPointId);
      assert.ok(target, `${tc.name} endPointId=${seg.endPointId} must exist in points`);
      assert.equal(target!.kind, 'isentropic-reference');
      const last = seg.points[seg.points.length - 1];
      assert.ok(Math.abs(last.h - target!.state.h) < 1e-6, `${tc.name} ${seg.endPointId} h mismatch`);
      assert.ok(Math.abs(last.P_bar - target!.state.P_bar) < 1e-6, `${tc.name} ${seg.endPointId} P mismatch`);
      assert.ok(Math.abs(last.s - target!.state.s) < 1e-6, `${tc.name} ${seg.endPointId} s mismatch`);
      assert.ok(Math.abs(last.T_C - target!.state.T_C) < 1e-6, `${tc.name} ${seg.endPointId} T mismatch`);
    }

    if (tc.expectedHtIds && res.cascadeSummary) {
      const htIso = res.cascadeSummary.htPoints.filter((p) => p.kind === 'isentropic-reference');
      assert.deepEqual(
        htIso.map((p) => p.id),
        tc.expectedHtIds,
        `${tc.name} HT isentropic-reference IDs mismatch`
      );
      for (const seg of res.cascadeSummary.htIsentropicPaths) {
        assert.ok(seg.endPointId, `${tc.name} HT segment ${seg.label} must declare endPointId`);
        const target = res.cascadeSummary.htPoints.find((p) => `${p.id}H` === seg.endPointId);
        assert.ok(target && target.kind === 'isentropic-reference', `${tc.name} HT endPointId=${seg.endPointId} must match tagged htPoint`);
        const last = seg.points[seg.points.length - 1];
        assert.ok(Math.abs(last.h - target.state.h) < 1e-6);
        assert.ok(Math.abs(last.P_bar - target.state.P_bar) < 1e-6);
      }
    }
  }
});


test('R744 regime classification matrix rejects unsupported architectures and converts single explicitly', async () => {
  await initCoolProp();
  assert.ok(CYCLE_INPUT_BOUNDS.coolingCapacityKW.min > 0);

  const r134aTrans = classifyCycleRegime(REFRIGERANTS.R134a, 'transcritical', 40);
  assert.equal(r134aTrans.supported, false);

  const r744SingleAbove = solveCycle(
    makeBaseInput({ refrigerantId: 'R744', architecture: 'single', tEvapC: -8, tCondC: 35, pGasCoolerBar: 95 })
  );
  assert.equal(r744SingleAbove.valid, true);
  assert.equal(r744SingleAbove.requestedArchitecture, 'single');
  assert.equal(r744SingleAbove.effectiveArchitecture, 'transcritical');
  assert.ok(r744SingleAbove.regimeNotice && r744SingleAbove.regimeNotice.length > 10);

  const tcR744 = REFRIGERANTS.R744.Tc - 273.15;
  for (const arch of ['ihx', 'two_stage', 'two_stage_subcooler', 'flooded'] as CycleArchitecture[]) {
    const unsupported = solveCycle(
      makeBaseInput({ refrigerantId: 'R744', architecture: arch, tEvapC: -20, tCondC: tcR744 - SUBCRITICAL_MARGIN_K + 1 })
    );
    assert.equal(unsupported.valid, false, `R744 ${arch} above Tc-margin must be invalid, never silent fallback`);
  }

  // Screening marks R744 regime mismatch vs R134a at 35 °C and cascade as simplified
  const screenSub = screenRefrigerantsCycle(
    makeBaseInput({ refrigerantId: 'R134a', architecture: 'single', tEvapC: -10, tCondC: 35 }),
    ['R134a', 'R448A', 'R744']
  );
  const r744Row = screenSub.find((r) => r.refrigerantId === 'R744')!;
  assert.equal(r744Row.statusLabel, 'Regime distinto');
  assert.equal(r744Row.comparable, false);

  const screenCasc = screenRefrigerantsCycle(
    makeBaseInput({ refrigerantId: 'R744', htRefrigerantId: 'R717', architecture: 'cascade', tEvapC: -35, tCondC: 25 }),
    ['R744', 'R717']
  );
  assert.ok(screenCasc.every((r) => r.isSimplifiedScreening && r.statusLabel === 'Triagem simplificada'));
});

test('Flooded cycle cleanly separates compressor shaft, pump hydraulic, pump shaft, and electric powers', async () => {
  await initCoolProp();
  const res = solveCycle(
    makeBaseInput({
      architecture: 'flooded',
      refrigerantId: 'R717',
      tEvapC: -20,
      tCondC: 35,
      coolingCapacityKW: 120,
      recirculationRatio: 3.5,
      pumpDeltaPBar: 1.8,
      pumpEfficiency: 0.6,
      etaMechElec: 0.9,
    })
  );
  assert.equal(res.valid, true);
  assert.ok((res.pumpHydraulicPowerKW ?? 0) > 0);
  assert.ok(res.pumpPowerKW > res.pumpHydraulicPowerKW!);
  assert.ok(Math.abs(res.pumpHydraulicPowerKW! / res.pumpPowerKW - 0.6) < 1e-3);

  const expectedShaft = res.compressorShaftPowerKW + res.pumpPowerKW;
  assert.ok(Math.abs((res.totalShaftPowerKW ?? 0) - expectedShaft) < 1e-3);

  const expectedElec = (res.compressorShaftPowerKW + res.pumpPowerKW) / 0.9;
  assert.ok(Math.abs((res.totalElecPowerKW ?? 0) - expectedElec) < 1e-2);
  assert.ok(res.equipmentPowers.some((e) => e.id === 'pump_hyd'));
  assert.ok(res.equipmentPowers.some((e) => e.id === 'pump_shaft'));
  assert.ok(res.equipmentPowers.some((e) => e.id === 'comp_shaft'));
});

test('Two-stage and cascade cycles expose per-stage compressor powers', async () => {
  await initCoolProp();
  const twoStage = solveCycle(
    makeBaseInput({ architecture: 'two_stage', refrigerantId: 'R717', tEvapC: -35, tCondC: 40 })
  );
  const lp = twoStage.equipmentPowers.find((e) => e.id === 'comp_lp');
  const hp = twoStage.equipmentPowers.find((e) => e.id === 'comp_hp');
  assert.ok(lp && hp);
  assert.ok(Math.abs(lp.powerKW + hp.powerKW - twoStage.compressorShaftPowerKW) < 0.05);

  const cascade = solveCycle(
    makeBaseInput({
      architecture: 'cascade',
      refrigerantId: 'R744',
      htRefrigerantId: 'R717',
      tEvapC: -42,
      tCondC: 35,
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
    })
  );
  const lt = cascade.equipmentPowers.find((e) => e.id === 'comp_lt');
  const ht = cascade.equipmentPowers.find((e) => e.id === 'comp_ht');
  assert.ok(lt && ht);
  assert.ok(Math.abs(lt.powerKW + ht.powerKW - cascade.compressorShaftPowerKW) < 0.05);
  assert.ok((cascade.cascadeSummary?.htIsentropicPaths?.length ?? 0) >= 1);
});

test('Independent control-volume balances & auxiliary P-h paths for two_stage, economizer (6v), flooded, and cascade', async () => {
  await initCoolProp();

  // --- TWO STAGE FLASH TANK ---
  const flash = solveCycle(
    makeBaseInput({ architecture: 'two_stage', refrigerantId: 'R717', tEvapC: -32, tCondC: 38, coolingCapacityKW: 80 })
  );
  assert.equal(flash.valid, true);
  assert.ok(flash.auxiliaryPaths.length >= 6, 'two_stage must emit separate auxiliary P-h paths');
  assert.ok(flash.auxiliaryPaths.some((p) => p.type === 'flash-separation'));
  assert.ok(flash.auxiliaryPaths.some((p) => p.type === 'throttling'));

  const pt = (res: typeof flash, id: string) => {
    const found = res.points.find((p) => p.id === id);
    assert.ok(found, `Missing state point ${id} in ${res.effectiveArchitecture}`);
    return found!;
  };

  const f1 = pt(flash, '1');
  const f2 = pt(flash, '2');
  const f3 = pt(flash, '3');
  const f5 = pt(flash, '5');
  const f6 = pt(flash, '6');
  const f7 = pt(flash, '7');
  const f8 = pt(flash, '8');
  assert.ok(f6.state.x !== null && f6.state.x > 0 && f6.state.x < 1, 'flash tank inlet st6 must be two-phase');
  assert.ok(f7.state.h < f6.state.h && f6.state.h < f3.state.h, 'expected h7 < h6 < h3');
  assert.ok(Math.abs(f5.state.h - f6.state.h) < 0.5, 'isenthalpic 5->6');
  assert.ok(Math.abs(f7.state.h - f8.state.h) < 0.5, 'isenthalpic 7->8');

  const mL = flash.massFlowKgS;
  const mH = flash.massFlowHighKgS!;
  const flashEnergyIn = mL * f2.state.h + mH * f6.state.h;
  const flashEnergyOut = mL * f7.state.h + mH * f3.state.h;
  const flashErrPct = (Math.abs(flashEnergyIn - flashEnergyOut) / Math.max(1, flashEnergyIn)) * 100;
  assert.ok(flashErrPct <= flash.balanceResiduals.tolerancePct, `independent flash energy err=${flashErrPct}`);
  assert.ok((flash.balanceResiduals.flashTankEnergyErrorPct ?? Infinity) <= flash.balanceResiduals.tolerancePct);
  assert.ok((flash.balanceResiduals.flashPhaseMassErrorPct ?? Infinity) <= flash.balanceResiduals.tolerancePct);

  // Deliberate perturbation check: violating flash enthalpy must be caught
  const perturbedFlashErrPct =
    (Math.abs(mL * f2.state.h + mH * (f6.state.h + 25) - flashEnergyOut) / Math.max(1, flashEnergyIn)) * 100;
  assert.ok(perturbedFlashErrPct > flash.balanceResiduals.tolerancePct, 'perturbation must exceed tolerance');

  // --- TWO STAGE ECONOMIZER (SUBCOOLER) WITH EXPLICIT 6v ---
  const eco = solveCycle(
    makeBaseInput({
      architecture: 'two_stage_subcooler',
      refrigerantId: 'R717',
      tEvapC: -32,
      tCondC: 38,
      ihxEffectiveness: 0.65,
      coolingCapacityKW: 80,
    })
  );
  assert.equal(eco.valid, true);
  assert.ok(eco.auxiliaryPaths.length >= 6, 'economizer must emit separate auxiliary P-h paths');
  assert.ok(eco.auxiliaryPaths.some((p) => p.type === 'mixing'));
  assert.ok(eco.auxiliaryPaths.some((p) => p.type === 'economizer'));

  const e2 = pt(eco, '2');
  const e3 = pt(eco, '3');
  const e5 = pt(eco, '5');
  const e6 = pt(eco, '6');
  const e6v = pt(eco, '6v');
  const e7 = pt(eco, '7');
  const e8 = pt(eco, '8');
  assert.ok(Math.abs(e5.state.h - e6.state.h) < 0.5, 'isenthalpic bleed 5->6');
  assert.ok(Math.abs(e7.state.h - e8.state.h) < 0.5, 'isenthalpic main expansion 7->8');
  assert.ok(Math.abs(e6.state.P_bar - e6v.state.P_bar) < 0.05, 'isobaric bleed boil 6->6v');

  const mLowE = eco.massFlowKgS;
  const mHighE = eco.massFlowHighKgS!;
  const mBleedE = eco.massFlowBleedKgS!;
  assert.ok(Math.abs(mLowE + mBleedE - mHighE) < 1e-6, 'mass conservation mLow + mBleed = mHigh');

  // Independent mixing junction check: (mLow*h2 + mBleed*h6v)/mHigh == h3
  const h3Mix = (mLowE * e2.state.h + mBleedE * e6v.state.h) / mHighE;
  const mixErrPct = (Math.abs(h3Mix - e3.state.h) / Math.max(1, Math.abs(e3.state.h))) * 100;
  assert.ok(mixErrPct <= eco.balanceResiduals.tolerancePct, `independent mixing err=${mixErrPct}`);
  assert.ok((eco.balanceResiduals.mixingEnthalpyErrorPct ?? Infinity) <= eco.balanceResiduals.tolerancePct);
  assert.ok((eco.balanceResiduals.economizerEnergyErrorPct ?? Infinity) <= eco.balanceResiduals.tolerancePct);

  // Independent economizer HX check: mLow*(h5 - h7) == mBleed*(h6v - h6)
  const qEcoHot = mLowE * (e5.state.h - e7.state.h);
  const qEcoCold = mBleedE * (e6v.state.h - e6.state.h);
  const ecoErrPct = (Math.abs(qEcoHot - qEcoCold) / Math.max(1, qEcoHot)) * 100;
  assert.ok(ecoErrPct <= eco.balanceResiduals.tolerancePct, `independent eco HX err=${ecoErrPct}`);

  // Perturbation must fail check
  const pertEcoErr = (Math.abs(qEcoHot - mBleedE * (e6v.state.h - e6.state.h + 40)) / Math.max(1, qEcoHot)) * 100;
  assert.ok(pertEcoErr > eco.balanceResiduals.tolerancePct);

  // --- FLOODED EVAPORATOR ---
  const flooded = solveCycle(
    makeBaseInput({
      architecture: 'flooded',
      refrigerantId: 'R717',
      tEvapC: -20,
      tCondC: 35,
      recirculationRatio: 3.0,
      pumpDeltaPBar: 1.5,
      pumpEfficiency: 0.55,
      coolingCapacityKW: 100,
    })
  );
  assert.equal(flooded.valid, true);
  assert.ok(flooded.auxiliaryPaths.length >= 4, 'flooded must emit recirculation/separation paths');
  assert.ok((flooded.balanceResiduals.separatorPhaseMassErrorPct ?? Infinity) <= Math.max(flooded.balanceResiduals.tolerancePct, 1.5));
  assert.ok((flooded.balanceResiduals.separatorEnergyErrorPct ?? Infinity) <= flooded.balanceResiduals.tolerancePct);
  assert.ok((flooded.balanceResiduals.evaporatorEnergyErrorPct ?? Infinity) <= flooded.balanceResiduals.tolerancePct);
  assert.ok((flooded.balanceResiduals.pumpEnergyErrorPct ?? Infinity) <= flooded.balanceResiduals.tolerancePct);

  // --- CASCADE ---
  const casc = solveCycle(
    makeBaseInput({
      architecture: 'cascade',
      refrigerantId: 'R744',
      htRefrigerantId: 'R717',
      tEvapC: -42,
      tCondC: 35,
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      coolingCapacityKW: 90,
    })
  );
  assert.equal(casc.valid, true);
  const cs = casc.cascadeSummary!;
  const lt2 = pt(casc, '2L');
  const lt3 = pt(casc, '3L');
  const ht1 = cs.htPoints.find((p) => p.id === '1')!;
  const ht4 = cs.htPoints.find((p) => p.id === '4')!;
  const qLtRejIndep = cs.ltMassFlowKgS * (lt2.state.h - lt3.state.h);
  // With suctionLineSuperheatK=2, (ht1 - ht4) includes HT suction line heat gain; specificCoolingKJkg is strictly across the cascade HX
  const qHtAbsHx = cs.htMassFlowKgS * cs.htSpecificCoolingKJkg;
  const qHtAbsWithSuction = cs.htMassFlowKgS * (ht1.state.h - ht4.state.h);
  assert.ok(qHtAbsWithSuction > qHtAbsHx, 'HT suction line heat gain must increase (h1 - h4) above HX duty');
  const hxErrPct = (Math.abs(qLtRejIndep - qHtAbsHx) / Math.max(1, qLtRejIndep)) * 100;
  assert.ok(hxErrPct <= casc.balanceResiduals.tolerancePct, `independent cascade HX err=${hxErrPct}`);
  assert.ok((casc.balanceResiduals.cascadeHxEnergyErrorPct ?? Infinity) <= casc.balanceResiduals.tolerancePct);
  assert.deepEqual(
    casc.points.map((p) => p.id),
    ['1eL', '1L', '2sL', '2L', '3L', '4L'],
    'LT active diagram points with suction line heating must include 1eL before 1L'
  );
  assert.deepEqual(
    cs.htPoints.map((p) => p.id),
    ['1e', '1', '2s', '2', '3', '4'],
    'HT active diagram points with suction line heating must include 1e before 1'
  );

  // Exact 4-state boundary equality when suctionLineSuperheatK = 0
  const cascNoSL = solveCycle(
    makeBaseInput({
      architecture: 'cascade',
      refrigerantId: 'R744',
      htRefrigerantId: 'R717',
      tEvapC: -42,
      tCondC: 35,
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      suctionLineSuperheatK: 0,
      coolingCapacityKW: 90,
    })
  );
  assert.equal(cascNoSL.valid, true);
  const cs0 = cascNoSL.cascadeSummary!;
  assert.deepEqual(cascNoSL.points.map((p) => p.id), ['1L', '2sL', '2L', '3L', '4L']);
  assert.deepEqual(cs0.htPoints.map((p) => p.id), ['1', '2s', '2', '3', '4']);
  const qLtRej0 = cs0.ltMassFlowKgS * (pt(cascNoSL, '2L').state.h - pt(cascNoSL, '3L').state.h);
  const qHtAbs0 = cs0.htMassFlowKgS * (cs0.htPoints.find((p) => p.id === '1')!.state.h - cs0.htPoints.find((p) => p.id === '4')!.state.h);
  const hxErr0Pct = (Math.abs(qLtRej0 - qHtAbs0) / Math.max(1, qLtRej0)) * 100;
  assert.ok(hxErr0Pct <= cascNoSL.balanceResiduals.tolerancePct, `exact 4-state cascade HX err=${hxErr0Pct}`);
  assert.ok(f1.id === '1');
});

test('Haaland Darcy friction factor obeys exact 64/Re in laminar flow and throws RangeError on invalid domain', () => {
  assert.ok(Math.abs(frictionFactorHaaland(1000, 0.001) - 64 / 1000) < 1e-12);
  assert.ok(Math.abs(frictionFactorHaaland(50, 0.001) - 64 / 50) < 1e-12);
  assert.ok(Math.abs(frictionFactorHaaland(2300, 0.001) - 64 / 2300) < 1e-12);
  assert.ok(frictionFactorHaaland(100000, 0.0001) > 0.015 && frictionFactorHaaland(100000, 0.0001) < 0.025);

  assert.throws(() => frictionFactorHaaland(0, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(-200, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(Number.NaN, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(10000, -0.01), RangeError);
});

test('Psychrometrics validates domain uniformly across RH and W entry points', async () => {
  await initCoolProp();
  assert.throws(() => solvePsychrometrics({ dryBulbC: Number.NaN, relativeHumidityPct: 50, altitudeM: 0 }), RangeError);
  assert.throws(() => solvePsychrometricsFromTW(25, Number.POSITIVE_INFINITY, 0), RangeError);

  const highT = solvePsychrometrics({ dryBulbC: 80, relativeHumidityPct: 40, altitudeM: 0 });
  const highTW = solvePsychrometricsFromTW(80, 0.01, 0);
  assert.ok(highT.warnings.length > 0);
  assert.ok(highTW.warnings.length > 0);

  assert.throws(() => solvePsychrometricsFromTW(25, -0.001, 0), RangeError);
});

test('CSV builder conforms to RFC 4180 CRLF and escapes CR, LF, quotes, commas, and semicolons', () => {
  const csv = buildCsvString(
    ['Col1', 'Col2'],
    [
      ['Linha 1', 'Com\r\nquebra e "aspas"; ponto'],
      ['A,B', 'simples'],
    ]
  );
  assert.ok(csv.startsWith('\uFEFFCol1,Col2\r\n'));
  const lines = csv.split('\r\n');
  assert.ok(lines.length >= 3);
  assert.ok(csv.includes('"Com\r\nquebra e ""aspas""; ponto"'));
  assert.ok(csv.includes('"A,B",simples'));
});

test('Scenario import validator rejects malformed entries and deduplicates IDs inside batch and against existing IDs', () => {
  const batch = [
    {
      id: 'dup-1',
      name: 'Válido A',
      savedAt: '2026-12-01T00:00:00.000Z',
      config: { refrigerantId: 'R134a', architecture: 'single', tEvapC: -10, tCondC: 40 },
    },
    {
      id: 'dup-1',
      name: 'Válido B (mesmo ID no lote)',
      savedAt: '2026-12-01T00:00:00.000Z',
      config: { refrigerantId: 'R717', architecture: 'two_stage', tEvapC: -30, tCondC: 35 },
    },
    {
      id: 'existing-id',
      name: 'Válido C (colide com existente)',
      savedAt: '2026-12-01T00:00:00.000Z',
      config: { refrigerantId: 'R448A', architecture: 'single', tEvapC: -18, tCondC: 40 },
    },
    {
      id: 'bad-ref',
      name: 'Fluido inválido',
      config: { refrigerantId: 'UNOBTAINIUM', architecture: 'single', tEvapC: -10, tCondC: 40 },
    },
    {
      id: 'bad-arch',
      name: 'Arquitetura inválida',
      config: { refrigerantId: 'R134a', architecture: 'warp_drive', tEvapC: -10, tCondC: 40 },
    },
    {
      id: 'bad-num',
      name: 'Número NaN',
      config: { refrigerantId: 'R134a', architecture: 'single', tEvapC: Number.NaN, tCondC: 40 },
    },
    {
      id: 'bad-empty-name',
      name: '   ',
      config: { refrigerantId: 'R134a', architecture: 'single', tEvapC: -10, tCondC: 40 },
    },
  ];

  const out = validateImportedScenarios(batch, ['existing-id']);
  assert.equal(out.valid.length, 3);
  assert.equal(out.skipped, 4);
  assert.equal(out.deduplicatedIds, 2);
  assert.equal(new Set(out.valid.map((v) => v.id)).size, 3);
  assert.ok(!out.valid.some((v) => v.id === 'existing-id'));
  assert.equal(out.errors.length, 4);
});

test('Transcritical R744 cycles return null Carnot COP/efficiency without fictitious reservoir temperatures', async () => {
  await initCoolProp();
  const trans = solveCycle(
    makeBaseInput({
      refrigerantId: 'R744',
      architecture: 'transcritical',
      tEvapC: -8,
      tCondC: 36,
      pGasCoolerBar: 95,
    })
  );
  assert.equal(trans.valid, true);
  assert.equal(trans.isTranscritical, true);
  assert.equal(trans.carnotCopCooling, null);
  assert.equal(trans.carnotEfficiencyPct, null);

  const singleTrans = solveCycle(
    makeBaseInput({
      refrigerantId: 'R744',
      architecture: 'single',
      tEvapC: -8,
      tCondC: 36,
      pGasCoolerBar: 95,
    })
  );
  assert.equal(singleTrans.isTranscritical, true);
  assert.equal(singleTrans.carnotCopCooling, null);
  assert.equal(singleTrans.carnotEfficiencyPct, null);
});

test('Explicit state 1e separates evaporation from suction line heating/ΔP across architectures', async () => {
  await initCoolProp();
  const cases: Array<{ arch: CycleArchitecture; overrides: Partial<CycleInput>; evapInId: string }> = [
    { arch: 'single', overrides: { refrigerantId: 'R134a', suctionLineSuperheatK: 5 }, evapInId: '4' },
    { arch: 'transcritical', overrides: { refrigerantId: 'R744', tEvapC: -8, tCondC: 36, pGasCoolerBar: 95, suctionLineSuperheatK: 5 }, evapInId: '4' },
    { arch: 'two_stage', overrides: { refrigerantId: 'R717', tEvapC: -32, tCondC: 38, suctionLineSuperheatK: 4 }, evapInId: '8' },
    { arch: 'two_stage_subcooler', overrides: { refrigerantId: 'R717', tEvapC: -32, tCondC: 38, ihxEffectiveness: 0.6, suctionLineSuperheatK: 4 }, evapInId: '8' },
    { arch: 'flooded', overrides: { refrigerantId: 'R717', tEvapC: -20, tCondC: 35, recirculationRatio: 3, pumpDeltaPBar: 1.5, pumpEfficiency: 0.55, suctionLineSuperheatK: 4 }, evapInId: '7' },
    { arch: 'ihx', overrides: { refrigerantId: 'R134a', ihxEffectiveness: 0.55, suctionLineSuperheatK: 4 }, evapInId: '4' },
  ];

  for (const tc of cases) {
    const res = solveCycle(makeBaseInput({ architecture: tc.arch, ...tc.overrides }));
    assert.equal(res.valid, true, `${tc.arch} valid`);
    const p1e = res.points.find((p) => p.id === '1e');
    const p1 = res.points.find((p) => p.id === '1');
    assert.ok(p1e, `${tc.arch} must emit explicit 1e state`);
    assert.ok(p1, `${tc.arch} must emit state 1`);
    assert.ok(p1!.state.h > p1e!.state.h, `${tc.arch} suction line must increase enthalpy 1e->1`);
    if (tc.arch === 'ihx') {
      assert.ok(res.points.some((p) => p.id === '1a'), 'ihx must preserve 1a before 1e->1');
    } else if (tc.arch !== 'flooded') {
      const pEvapIn = res.points.find((p) => p.id === tc.evapInId)!;
      const qEvap = res.massFlowKgS * (p1e!.state.h - pEvapIn.state.h);
      assert.ok(Math.abs(qEvap - res.coolingCapacityKW) < 0.2, `${tc.arch} Q0 must be m*(h_1e - h_${tc.evapInId})`);
    }
  }
});
