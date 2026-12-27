import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from '../../thermo/coolpropEngine';
import { CycleArchitecture, solveCycle } from '../../thermo/cycles';
import {
  buildCycleTopology,
  parseSvgPolyline,
  pointToPolylineDistance,
  validateOverviewCompleteness,
  validateTopology,
} from './topology';

const ALL_ARCHITECTURES: CycleArchitecture[] = [
  'single',
  'transcritical',
  'ihx',
  'two_stage',
  'two_stage_subcooler',
  'cascade',
  'flooded',
];

test('All 7 architectures pass strict referential, circuit-isolation, and geometric continuity (<= 1.0 SVG unit)', () => {
  for (const arch of ALL_ARCHITECTURES) {
    const topo = buildCycleTopology(arch);
    const res = validateTopology(topo, 1.0);
    assert.equal(
      res.valid,
      true,
      `Topology validation failed for "${arch}":\n  - ${res.errors.join('\n  - ')}`
    );
  }
});

test('Flooded state 1 sits directly on p_sep_comp suction vapor pipe (dist <= 0.1 SVG unit)', () => {
  const topo = buildCycleTopology('flooded');
  const node1 = topo.stateNodes.find((n) => n.id === '1');
  const pipe = topo.pipes.find((p) => p.id === 'p_sep_comp');
  assert.ok(node1, 'Flooded node 1 must exist');
  assert.ok(pipe, 'Flooded p_sep_comp must exist');

  const dist = pointToPolylineDistance({ x: node1.x, y: node1.y }, parseSvgPolyline(pipe.d));
  assert.ok(dist <= 0.1, `Flooded state 1 should lie on p_sep_comp, got distance=${dist.toFixed(3)}`);
});

test('Every topology state node matches a real calculated CoolProp solveCycle() state point 1:1', async () => {
  await initCoolProp();

  for (const arch of ALL_ARCHITECTURES) {
    const r = solveCycle({
      refrigerantId:
        arch === 'transcritical' || arch === 'cascade'
          ? 'R744'
          : arch === 'flooded' || arch === 'two_stage' || arch === 'two_stage_subcooler'
            ? 'R717'
            : 'R134a',
      htRefrigerantId: 'R717',
      architecture: arch,
      tEvapC: arch === 'cascade' ? -40 : arch === 'two_stage' || arch === 'two_stage_subcooler' ? -30 : -10,
      tCondC: 35,
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      pGasCoolerBar: 92,
      superheatK: 5,
      suctionLineSuperheatK: 0,
      subcoolK: 3,
      ihxEffectiveness: 0.5,
      etaIsentropic: 0.72,
      etaVolumetric: 0.82,
      etaMechElec: 0.9,
      coolingCapacityKW: 40,
      recirculationRatio: 3,
      pumpDeltaPBar: 1.5,
      pumpEfficiency: 0.55,
    });

    const topo = buildCycleTopology(arch, r.equipmentPowers);
    const availableIds = new Set<string>(r.points.map((p) => p.id));
    if (arch === 'cascade' && r.cascadeSummary) {
      for (const hp of r.cascadeSummary.htPoints) {
        availableIds.add(`${hp.id}H`);
      }
    }

    for (const node of topo.stateNodes) {
      assert.ok(
        availableIds.has(node.id),
        `Architecture "${arch}" schematic node "${node.id}" missing from solveCycle() points [${[...availableIds].join(', ')}]`
      );
    }

    const isentropicIds = new Set<string>(
      r.points.filter((p) => p.kind === 'isentropic-reference').map((p) => p.id)
    );
    if (arch === 'cascade' && r.cascadeSummary) {
      for (const hp of r.cascadeSummary.htPoints) {
        if (hp.kind === 'isentropic-reference') {
          isentropicIds.add(`${hp.id}H`);
        }
      }
    }

    // Ensure every real (non-isentropic-reference) calculated point is represented in the schematic
    for (const id of availableIds) {
      if (isentropicIds.has(id)) continue;
      assert.ok(
        topo.stateNodes.some((n) => n.id === id),
        `Architecture "${arch}" calculated state "${id}" is not drawn in topology`
      );
    }
  }
});

test('All 7 architectures keep physically complete, closed circuits in neutral Overview mode', () => {
  for (const arch of ALL_ARCHITECTURES) {
    const topo = buildCycleTopology(arch);
    const res = validateOverviewCompleteness(topo);
    assert.equal(
      res.valid,
      true,
      `Overview completeness failed for "${arch}":\n  - ${res.errors.join('\n  - ')}`
    );

    // Every equipment and every pipe in all 7 architectures must remain visible in Overview mode
    const hiddenEquipment = topo.equipment.filter((e) => !e.overviewVisible).map((e) => e.id);
    const hiddenPipes = topo.pipes.filter((p) => !p.overviewVisible).map((p) => p.id);
    assert.deepEqual(hiddenEquipment, [], `Architecture "${arch}" must not hide equipment in Overview`);
    assert.deepEqual(hiddenPipes, [], `Architecture "${arch}" must not hide pipes in Overview`);
  }
});

test('Only secondary complementary state markers are detailOnly in Overview mode', () => {
  const expectedHiddenNodes: Record<CycleArchitecture, string[]> = {
    single: [],
    transcritical: [],
    ihx: ['1a', '3b'],
    two_stage: [],
    two_stage_subcooler: ['2'],
    cascade: [],
    flooded: [],
  };

  for (const arch of ALL_ARCHITECTURES) {
    const topo = buildCycleTopology(arch);
    const hiddenNodes = topo.stateNodes
      .filter((n) => !n.overviewVisible)
      .map((n) => n.id)
      .sort();
    assert.deepEqual(
      hiddenNodes,
      [...expectedHiddenNodes[arch]].sort(),
      `Unexpected hidden state nodes in "${arch}" Overview`
    );

    for (const node of topo.stateNodes) {
      if (!node.overviewVisible) {
        assert.equal(
          node.detailOnly,
          true,
          `Hidden node "${node.id}" in "${arch}" must be explicitly flagged detailOnly=true`
        );
        assert.notEqual(
          node.overviewRequired,
          true,
          `Hidden node "${node.id}" in "${arch}" cannot be overviewRequired=true`
        );
      }
    }
  }
});

test('Flooded, Two-Stage, and Economizer explicitly mark essential recirculation/intermediate/bleed paths overviewRequired', () => {
  const flooded = buildCycleTopology('flooded');
  for (const pid of ['p_sep_pump', 'p_pump_evap', 'p_evap_sep']) {
    const p = flooded.pipes.find((x) => x.id === pid);
    assert.ok(p?.overviewVisible, `Flooded pipe "${pid}" must be visible in Overview`);
  }
  assert.equal(flooded.pipes.find((p) => p.id === 'p_evap_sep')?.overviewRequired, true);
  for (const nid of ['5', '6', '7']) {
    const n = flooded.stateNodes.find((x) => x.id === nid);
    assert.equal(n?.overviewVisible, true, `Flooded node "${nid}" must be visible in Overview`);
    assert.equal(n?.overviewRequired, true, `Flooded node "${nid}" must be overviewRequired`);
  }

  const twoStage = buildCycleTopology('two_stage');
  for (const pid of ['p_clt_ic', 'p_ic_vlp']) {
    const p = twoStage.pipes.find((x) => x.id === pid);
    assert.equal(p?.overviewVisible, true, `Two-stage pipe "${pid}" must be visible in Overview`);
    assert.equal(p?.overviewRequired, true, `Two-stage pipe "${pid}" must be overviewRequired`);
  }
  for (const nid of ['2', '6', '7']) {
    const n = twoStage.stateNodes.find((x) => x.id === nid);
    assert.equal(n?.overviewVisible, true, `Two-stage node "${nid}" must be visible in Overview`);
    assert.equal(n?.overviewRequired, true, `Two-stage node "${nid}" must be overviewRequired`);
  }

  const eco = buildCycleTopology('two_stage_subcooler');
  assert.equal(eco.equipment.find((e) => e.id === 'valve_bleed')?.overviewVisible, true);
  assert.equal(eco.equipment.find((e) => e.id === 'valve_bleed')?.overviewRequired, true);
  for (const pid of ['p_eco_tap', 'p_eco_bleed_in', 'p_eco_inj']) {
    const p = eco.pipes.find((x) => x.id === pid);
    assert.equal(p?.overviewVisible, true, `Economizer pipe "${pid}" must be visible in Overview`);
    assert.equal(p?.overviewRequired, true, `Economizer pipe "${pid}" must be overviewRequired`);
  }
  for (const nid of ['6', '7']) {
    const n = eco.stateNodes.find((x) => x.id === nid);
    assert.equal(n?.overviewVisible, true, `Economizer node "${nid}" must be visible in Overview`);
    assert.equal(n?.overviewRequired, true, `Economizer node "${nid}" must be overviewRequired`);
  }

  for (const arch of ['ihx', 'two_stage_subcooler', 'cascade'] as CycleArchitecture[]) {
    const topo = buildCycleTopology(arch);
    assert.ok(
      topo.thermalLinks && topo.thermalLinks.length > 0,
      `Architecture "${arch}" must define thermalLinks`
    );
  }
});

test('Cascade strictly isolates LT and HT circuits and uses 1L..4L and 1H..4H', () => {
  const topo = buildCycleTopology('cascade');
  const ltIds = topo.stateNodes.filter((n) => n.circuit === 'lt').map((n) => n.id).sort();
  const htIds = topo.stateNodes.filter((n) => n.circuit === 'ht').map((n) => n.id).sort();
  assert.deepEqual(ltIds, ['1L', '2L', '3L', '4L']);
  assert.deepEqual(htIds, ['1H', '2H', '3H', '4H']);
  for (const pipe of topo.pipes) {
    assert.ok(pipe.circuit === 'lt' || pipe.circuit === 'ht');
  }
});

test('parseSvgPolyline strictly rejects unsupported SVG path commands and malformed inputs', () => {
  assert.deepEqual(parseSvgPolyline('M 0 0 L 10 20 l 5 -5'), [
    { x: 0, y: 0 },
    { x: 10, y: 20 },
    { x: 15, y: 15 },
  ]);
  for (const bad of ['M 0 0 C 1 2 3 4 5 6', 'M 0 0 H 10', 'M 0 0 V 20', 'M 0 0 L 10 10 Z', '10 20 L 30 40']) {
    assert.throws(() => parseSvgPolyline(bad), `Expected parseSvgPolyline to throw for "${bad}"`);
  }
});

test('validateTopology catches broken explicit pipeId references', () => {
  const topo = buildCycleTopology('single');
  const node1 = topo.stateNodes.find((n) => n.id === '1')!;
  node1.pipeId = 'nonexistent_pipe';
  const res = validateTopology(topo, 1.0);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('nonexistent_pipe')));
});
