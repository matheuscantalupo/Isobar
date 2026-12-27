import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from './coolpropEngine';
import { solveCompressorPoint, solveSeasonalAnalysis } from './systemAnalysis';

test('Compressor point uses classifyCycleRegime and respects configurable R744 pGasCoolerBar', async () => {
  await initCoolProp();

  const p85 = solveCompressorPoint({
    refrigerantId: 'R744',
    displacementM3H: 20,
    rpmRatioPct: 100,
    clearancePct: 4,
    etaIsentropicBase: 0.72,
    etaMechElec: 0.9,
    tEvapC: -10,
    tCondC: 35,
    pGasCoolerBar: 85,
    superheatK: 5,
    subcoolK: 0,
  });
  const p110 = solveCompressorPoint({
    refrigerantId: 'R744',
    displacementM3H: 20,
    rpmRatioPct: 100,
    clearancePct: 4,
    etaIsentropicBase: 0.72,
    etaMechElec: 0.9,
    tEvapC: -10,
    tCondC: 35,
    pGasCoolerBar: 110,
    superheatK: 5,
    subcoolK: 0,
  });

  assert.equal(p85.isTranscritical, true);
  assert.equal(p85.pGasCoolerBarUsed, 85);
  assert.equal(p110.isTranscritical, true);
  assert.equal(p110.pGasCoolerBarUsed, 110);
  assert.ok(p110.pressureRatio > p85.pressureRatio);
  assert.ok(p110.dischargeTempC > p85.dischargeTempC);

  const subcrit = solveCompressorPoint({
    refrigerantId: 'R744',
    displacementM3H: 20,
    rpmRatioPct: 100,
    clearancePct: 4,
    etaIsentropicBase: 0.72,
    etaMechElec: 0.9,
    tEvapC: -20,
    tCondC: 20,
    superheatK: 5,
    subcoolK: 2,
  });
  assert.equal(subcrit.isTranscritical, false);
  assert.equal(subcrit.pGasCoolerBarUsed, null);
});

test('Seasonal analysis flags synthetic bins preliminary estimate and switches R744 regime per ambient bin', async () => {
  await initCoolProp();
  const out = solveSeasonalAnalysis({
    refrigerantId: 'R744',
    climateId: 'sp_sudeste',
    designCoolingKW: 50,
    tEvapC: -10,
    minCondTempC: 18,
    condenserApproachK: 10,
    fixedHeadCondC: 40,
    pGasCoolerBar: 95,
    etaIsentropic: 0.72,
    inverterVfd: true,
    electricityCostPerKWh: 0.85,
    gridCo2KgPerKWh: 0.09,
  });

  assert.equal(out.valid, true);
  assert.equal(out.isPreliminaryEstimate, true);
  assert.equal(out.totalHours, 8760);
  assert.ok(out.bins.some((b) => b.isTranscritical));
  assert.ok(out.bins.some((b) => !b.isTranscritical));
  assert.ok(out.seasonalCop > 1.5);
});

test('Compressor and seasonal models reject invalid numeric inputs and invalid base cycles without artificial floors', async () => {
  await initCoolProp();
  assert.throws(
    () =>
      solveCompressorPoint({
        refrigerantId: 'R134a',
        displacementM3H: 0,
        rpmRatioPct: 100,
        clearancePct: 4,
        etaIsentropicBase: 0.72,
        etaMechElec: 0.9,
        tEvapC: -10,
        tCondC: 40,
        superheatK: 5,
        subcoolK: 2,
      }),
    RangeError
  );
  assert.throws(
    () =>
      solveCompressorPoint({
        refrigerantId: 'R134a',
        displacementM3H: 20,
        rpmRatioPct: 100,
        clearancePct: 4,
        etaIsentropicBase: 0.72,
        etaMechElec: 0.9,
        tEvapC: 40,
        tCondC: 30, // invalid lift
        superheatK: 5,
        subcoolK: 2,
      }),
    RangeError
  );
  assert.throws(
    () =>
      solveSeasonalAnalysis({
        refrigerantId: 'R134a',
        climateId: 'sp_sudeste',
        designCoolingKW: -10,
        tEvapC: -10,
        minCondTempC: 20,
        condenserApproachK: 10,
        fixedHeadCondC: 40,
        etaIsentropic: 0.72,
        inverterVfd: true,
        electricityCostPerKWh: 0.85,
        gridCo2KgPerKWh: 0.09,
      }),
    RangeError
  );
});
