import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import { frictionFactorHaaland, sizeRefrigerationPipe } from './piping';

test('frictionFactorHaaland matches laminar 64/Re exactly and rejects non-positive/non-finite inputs', () => {
  assert.ok(Math.abs(frictionFactorHaaland(500, 0.0005) - 64 / 500) < 1e-12);
  assert.ok(Math.abs(frictionFactorHaaland(2000, 0.001) - 64 / 2000) < 1e-12);
  assert.ok(Math.abs(frictionFactorHaaland(2300, 0.001) - 64 / 2300) < 1e-12);
  assert.ok(frictionFactorHaaland(50000, 0.0002) > 0.018 && frictionFactorHaaland(50000, 0.0002) < 0.028);

  assert.throws(() => frictionFactorHaaland(0, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(-10, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(Number.NaN, 0.001), RangeError);
  assert.throws(() => frictionFactorHaaland(5000, -0.001), RangeError);
});

test('sizeRefrigerationPipe rejects supercritical R744 and unknown fluids with RangeError', async () => {
  await initCoolProp();

  assert.throws(
    () =>
      sizeRefrigerationPipe({
        refrigerantId: 'R744',
        lineType: 'liquid',
        material: 'copper_acr',
        coolingCapacityKW: 40,
        tEvapC: -10,
        tCondC: 35, // supercritical for CO2 (Tc ~ 30.98°C)
        equivalentLengthM: 20,
        maxDeltaTK: 1.0,
      }),
    RangeError
  );

  assert.throws(
    () =>
      sizeRefrigerationPipe({
        refrigerantId: 'INVALID_FLUID',
        lineType: 'suction',
        material: 'copper_acr',
        coolingCapacityKW: 10,
        tEvapC: -10,
        tCondC: 40,
        equivalentLengthM: 15,
        maxDeltaTK: 1.0,
      }),
    RangeError
  );
});

test('sizeRefrigerationPipe uses preliminary oil-return criterion wording instead of absolute guarantee', async () => {
  await initCoolProp();

  const out = sizeRefrigerationPipe({
    refrigerantId: 'R134a',
    lineType: 'suction',
    material: 'copper_acr',
    coolingCapacityKW: 20,
    tEvapC: -5,
    tCondC: 40,
    equivalentLengthM: 20,
    maxDeltaTK: 1.0,
    hasVerticalRiser: true,
    minPartLoadPct: 100,
  });

  for (const c of out.candidates) {
    assert.ok(
      !c.oilReturn.note.toLowerCase().includes('arraste assegurado'),
      `Should not promise absolute oil drag: ${c.oilReturn.note}`
    );
  }
  const okCandidate = out.candidates.find((c) => c.oilReturn.status === 'ok');
  assert.ok(okCandidate);
  assert.ok(okCandidate!.oilReturn.note.toLowerCase().includes('critério preliminar'));
});
