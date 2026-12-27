import test from 'node:test';
import assert from 'node:assert/strict';
import { initCoolProp } from '../../thermo/coolpropEngine';
import { CycleArchitecture, solveCycle } from '../../thermo/cycles';
import { solveHeatExchanger } from '../../thermo/heatExchangers';
import { solvePsychrometricProcess } from '../../thermo/psychrometrics';
import {
  buildCycleTopology,
  parseSvgPolyline,
} from '../schematic/topology';
import { buildEquipmentObstacles } from '../schematic/equipmentObstacles';
import {
  DEFAULT_ARROW_MIN_SCALE,
  DEFAULT_ARROW_POLYGON,
  DiagramObstacle,
  arrowToObstacle,
  boxesIntersect,
  computePolylineSegments,
  distancePolygonToObstacle,
  distancePolygonToPolygon,
  evaluateArrowPlacementClearance,
  isArrowAlignedWithSegment,
  placeDiagramLabels,
  placeFlowArrows,
  placeFlowArrowsWithDiagnostics,
  transformArrowPolygon,
} from './flowArrows';

const ALL_ARCHITECTURES: CycleArchitecture[] = [
  'single',
  'transcritical',
  'ihx',
  'two_stage',
  'two_stage_subcooler',
  'cascade',
  'flooded',
];

test('Unsafe fallback eliminated: insufficient space returns no_safe_position with zero arrows and clear diagnostics', () => {
  const shortLine = [
    { x: 100, y: 100 },
    { x: 118, y: 100 },
  ];
  const tightObstacles: DiagramObstacle[] = [
    { kind: 'circle', x: 96, y: 100, r: 10, id: 'left-node' },
    { kind: 'circle', x: 122, y: 100, r: 10, id: 'right-node' },
  ];
  const res = placeFlowArrowsWithDiagnostics(shortLine, tightObstacles, {
    id: 'blocked-pipe',
    bounds: { x: 0, y: 0, w: 300, h: 200 },
    strokeWidth: 2.4,
    haloPad: 0.5,
    minClearance: 0.25,
    allowCompactFallback: true, // Even if caller passes legacy hint, unsafe placement is forbidden
  });
  assert.equal(res.status, 'no_safe_position');
  assert.equal(res.arrows.length, 0);
  assert.equal(res.pipeOrProcessId, 'blocked-pipe');
  assert.ok(res.reason && res.reason.length > 0);
  assert.ok(res.closestObstacleId === 'left-node' || res.closestObstacleId === 'right-node');
  assert.ok((res.bestAttemptedClearance ?? 0) < 0.25);
});

test('Geometry validation returns typed diagnostics for invalid paths, short paths, and invalid obstacles', () => {
  const emptyRes = placeFlowArrowsWithDiagnostics([{ x: 10, y: 10 }], [], { id: 'one-pt' });
  assert.equal(emptyRes.status, 'invalid_path');
  assert.equal(emptyRes.arrows.length, 0);

  const nanRes = placeFlowArrowsWithDiagnostics(
    [
      { x: 0, y: 0 },
      { x: Number.NaN, y: 10 },
    ],
    [],
    { id: 'nan-pipe' }
  );
  assert.equal(nanRes.status, 'invalid_path');

  const tinyRes = placeFlowArrowsWithDiagnostics(
    [
      { x: 10, y: 10 },
      { x: 12, y: 10 },
    ],
    [],
    { id: 'tiny-pipe' }
  );
  assert.equal(tinyRes.status, 'too_short');
  assert.equal(tinyRes.arrows.length, 0);

  const badObsRes = placeFlowArrowsWithDiagnostics(
    [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    [{ kind: 'circle', x: 50, y: 50, r: -5, id: 'neg-circle' }],
    { id: 'bad-obs-pipe' }
  );
  assert.equal(badObsRes.status, 'invalid_obstacle');
  assert.equal(badObsRes.arrows.length, 0);

  const badSymRes = placeFlowArrowsWithDiagnostics(
    [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    [],
    { id: 'bad-sym', symbolPolygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }
  );
  assert.equal(badSymRes.status, 'unsupported_geometry');
});

test('Full transformed arrow polygon respects circle, rect, corner-turn, dual-obstacle, boundary, and multi-arrow rules', () => {
  // 1) Circle close enough that center is outside, but arrow tip would collide at full scale
  const line = [
    { x: 0, y: 50 },
    { x: 60, y: 50 },
  ];
  const obsCircle: DiagramObstacle = { kind: 'circle', x: 38, y: 50, r: 6, id: 'close-circle' };
  const resCircle = placeFlowArrowsWithDiagnostics(line, [obsCircle], {
    id: 'circle-avoid',
    bounds: { x: 0, y: 0, w: 100, h: 100 },
    strokeWidth: 2.4,
    haloPad: 0.5,
  });
  assert.equal(resCircle.status, 'placed');
  const a0 = resCircle.arrows[0];
  assert.ok(distancePolygonToObstacle(a0.polygon, obsCircle, a0.strokePad) >= 0.25);

  // 2) Rectangular obstacle covering middle pushes arrow to clear left/right flank
  const longLine = [
    { x: 10, y: 50 },
    { x: 190, y: 50 },
  ];
  const rectBlock: DiagramObstacle = { kind: 'rect', x: 75, y: 35, w: 50, h: 30, id: 'mid-box' };
  const resRect = placeFlowArrowsWithDiagnostics(longLine, [rectBlock], {
    id: 'rect-avoid',
    bounds: { x: 0, y: 0, w: 200, h: 100 },
    strokeWidth: 2.4,
    haloPad: 0.5,
  });
  assert.equal(resRect.status, 'placed');
  assert.ok(distancePolygonToObstacle(resRect.arrows[0].polygon, rectBlock, resRect.arrows[0].strokePad) >= 0.25);

  // 3) Compact scale shrinks arrow safely on short clear span without dropping below minReadableScale
  const compactSpan = [
    { x: 100, y: 100 },
    { x: 132, y: 100 },
  ];
  const flankObs: DiagramObstacle[] = [
    { kind: 'circle', x: 96, y: 100, r: 10, id: 'f-left' },
    { kind: 'circle', x: 136, y: 100, r: 10, id: 'f-right' },
  ];
  const resCompact = placeFlowArrowsWithDiagnostics(compactSpan, flankObs, {
    id: 'compact-ok',
    bounds: { x: 0, y: 0, w: 300, h: 200 },
    fullScale: 1.0,
    compactScale: 0.78,
    minReadableScale: DEFAULT_ARROW_MIN_SCALE,
    strokeWidth: 2.0,
    haloPad: 0.3,
    minClearance: 0.05,
  });
  assert.equal(resCompact.status, 'placed');
  assert.ok(resCompact.arrows[0].scale >= DEFAULT_ARROW_MIN_SCALE);
  for (const obs of flankObs) {
    assert.ok(
      distancePolygonToObstacle(resCompact.arrows[0].polygon, obs, resCompact.arrows[0].strokePad) >= 0.05
    );
  }

  // 4) Corner polyline picks clear longer leg and stays aligned to that segment
  const corner = [
    { x: 20, y: 20 },
    { x: 35, y: 20 },
    { x: 35, y: 140 },
  ];
  const resCorner = placeFlowArrowsWithDiagnostics(corner, [], {
    id: 'corner',
    bounds: { x: 0, y: 0, w: 200, h: 200 },
  });
  assert.equal(resCorner.status, 'placed');
  assert.equal(resCorner.arrows[0].segmentIndex, 1);
  assert.ok(isArrowAlignedWithSegment(resCorner.arrows[0], corner[1], corner[2], 1.0));

  // 5) ViewBox bounds check keeps entire transformed polygon inside bounds
  const nearEdge = [
    { x: 4, y: 10 },
    { x: 4, y: 100 },
  ];
  const edgeRes = placeFlowArrowsWithDiagnostics(nearEdge, [], {
    id: 'edge-pipe',
    bounds: { x: 0, y: 0, w: 100, h: 120 },
    strokeWidth: 2.4,
    haloPad: 0.5,
  });
  assert.equal(edgeRes.status, 'no_safe_position');
  assert.equal(edgeRes.closestObstacleId, 'bounds');

  // 6) Multiple arrows on long segment stay non-overlapping and spaced
  const veryLong = [
    { x: 20, y: 60 },
    { x: 380, y: 60 },
  ];
  const multi = placeFlowArrowsWithDiagnostics(veryLong, [], {
    id: 'multi-pipe',
    bounds: { x: 0, y: 0, w: 400, h: 120 },
    maxArrows: 2,
    minSpacing: 120,
    minExtraSegmentLength: 100,
  });
  assert.equal(multi.status, 'placed');
  assert.equal(multi.arrows.length, 2);
  const gap = distancePolygonToPolygon(multi.arrows[0].polygon, multi.arrows[1].polygon);
  assert.ok(gap > 80);

  // 7) Nearby parallel pipes never have overlapping arrows when reusing arrowToObstacle
  const pipeA = [{ x: 20, y: 50 }, { x: 160, y: 50 }];
  const pipeB = [{ x: 20, y: 58 }, { x: 160, y: 58 }];
  const aRes = placeFlowArrowsWithDiagnostics(pipeA, [], { id: 'pA', bounds: { x: 0, y: 0, w: 200, h: 120 } });
  const bRes = placeFlowArrowsWithDiagnostics(pipeB, [arrowToObstacle(aRes.arrows[0], 'arr-pA')], {
    id: 'pB',
    bounds: { x: 0, y: 0, w: 200, h: 120 },
  });
  assert.equal(aRes.status, 'placed');
  assert.equal(bRes.status, 'placed');
  assert.ok(distancePolygonToPolygon(aRes.arrows[0].polygon, bRes.arrows[0].polygon) > 0);

  // 8) Verify transformed arrow polygon count & rotation accuracy
  const v = transformArrowPolygon(50, 50, 90, 1.0, DEFAULT_ARROW_POLYGON);
  assert.equal(v.length, 4);
  assert.ok(Math.abs(v[1].x - 50) < 1e-6 && Math.abs(v[1].y - 56.8) < 1e-6);
});

test('Every visible pipe across all 7 architectures (with FULL equipment + external label obstacles) gets >=1 strictly safe arrow', () => {
  for (const arch of ALL_ARCHITECTURES) {
    const topo = buildCycleTopology(arch, [
      { id: 'comp_shaft', label: 'Compressor', powerKW: 18.4, kind: 'shaft' },
      { id: 'comp_lp', label: 'Compressor BP', powerKW: 12.1, kind: 'shaft' },
      { id: 'comp_hp', label: 'Compressor AP', powerKW: 14.8, kind: 'shaft' },
      { id: 'comp_lt', label: 'Compressor BT', powerKW: 9.6, kind: 'shaft' },
      { id: 'comp_ht', label: 'Compressor AT', powerKW: 16.2, kind: 'shaft' },
      { id: 'pump_shaft', label: 'Bomba (eixo)', powerKW: 0.72, kind: 'shaft' },
      { id: 'pump_hyd', label: 'Bomba (hidr.)', powerKW: 0.4, kind: 'hydraulic' },
    ]);
    for (const mode of ['overview', 'detailed'] as const) {
      const showDetail = mode === 'detailed';
      const visibleEquipment = topo.equipment.filter((eq) => showDetail || eq.overviewVisible);
      const visiblePipes = topo.pipes.filter((p) => showDetail || p.overviewVisible);
      const visibleNodes = topo.stateNodes.filter((n) => showDetail || n.overviewVisible);

      const obstacles: DiagramObstacle[] = [
        ...buildEquipmentObstacles(visibleEquipment, { showDetail }),
        ...visibleNodes.map((n) => ({
          kind: 'circle' as const,
          x: n.x,
          y: n.y,
          r: 13,
          id: `node-${n.id}`,
        })),
      ];
      const bounds = { x: 4, y: 4, w: topo.viewBoxWidth - 8, h: topo.viewBoxHeight - 8 };
      const placedArrowObs: DiagramObstacle[] = [];

      for (const pipe of visiblePipes) {
        const poly = parseSvgPolyline(pipe.d);
        const segs = computePolylineSegments(poly);
        const totalLen = segs.reduce((s, seg) => s + seg.length, 0);
        const res = placeFlowArrowsWithDiagnostics(poly, [...obstacles, ...placedArrowObs], {
          id: pipe.id,
          bounds,
          maxArrows: totalLen >= 290 ? 2 : 1,
          minSpacing: 150,
          endPadding: 11,
          symbolPolygon: DEFAULT_ARROW_POLYGON,
          strokeWidth: 2.4,
          haloPad: 0.5,
          fullScale: 1.0,
          compactScale: 0.78,
          minReadableScale: DEFAULT_ARROW_MIN_SCALE,
          minClearance: 0.1,
          minSegmentLength: 18,
          minExtraSegmentLength: 110,
        });

        assert.equal(
          res.status,
          'placed',
          `Architecture "${arch}" (${mode}) pipe "${pipe.id}" failed safe arrow placement: ${res.status} (${res.reason})`
        );
        assert.ok(res.arrows.length >= 1);

        for (const a of res.arrows) {
          const seg = segs.find((s) => s.index === a.segmentIndex);
          assert.ok(seg, `Arrow segment index ${a.segmentIndex} invalid on "${arch}/${pipe.id}"`);
          assert.ok(
            isArrowAlignedWithSegment(a, seg.a, seg.b, 1.5),
            `Arrow on "${arch}/${pipe.id}" (${a.angleDeg.toFixed(1)}°) does not match segment (${seg.angleDeg.toFixed(1)}°)`
          );
          assert.ok(
            a.clearance >= 0.1,
            `Arrow on "${arch}/${pipe.id}" (${mode}) has insufficient polygon clearance=${a.clearance.toFixed(2)}`
          );
          placedArrowObs.push(arrowToObstacle(a, `arrow-${pipe.id}`, 0.8));
        }
      }

      if (arch === 'two_stage_subcooler') {
        assert.ok(
          visiblePipes.some((p) => p.id === 'p_eco_tap'),
          `p_eco_tap must be visible in ${mode}`
        );
      }
    }
  }
});

test('Flooded R717 states 4 and 7 and ALL 7 architectures have zero label box overlaps in P-h and T-s', async () => {
  await initCoolProp();

  const bounds = { x: 80, y: 30, w: 744, h: 376 };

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

    assert.ok(
      r.auxiliaryPaths.length >= 4,
      `Architecture "${arch}" must emit >= 4 explicit arrowed process paths`
    );
    assert.ok(
      r.auxiliaryPaths.every((p) => p.arrow === true && p.points.length >= 2),
      `Architecture "${arch}" has an auxiliary path missing arrow=true or points`
    );

    const loops =
      arch === 'cascade' && r.cascadeSummary
        ? [
            { name: 'cascade-bt', pts: r.points },
            { name: 'cascade-at', pts: r.cascadeSummary.htPoints },
          ]
        : [{ name: arch, pts: r.points }];

    for (const loop of loops) {
      for (const mode of ['ph', 'ts'] as const) {
        const xs = loop.pts.map((p) => (mode === 'ph' ? p.state.h : p.state.s));
        const ys = loop.pts.map((p) =>
          mode === 'ph' ? Math.log10(Math.max(0.1, p.state.P_bar)) : p.state.T_C
        );
        const xMin = Math.min(...xs) - (Math.max(...xs) - Math.min(...xs)) * 0.2 - 1;
        const xMax = Math.max(...xs) + (Math.max(...xs) - Math.min(...xs)) * 0.2 + 1;
        const yMin = Math.min(...ys) - (Math.max(...ys) - Math.min(...ys)) * 0.15 - 0.1;
        const yMax = Math.max(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.15 + 0.1;

        const mapX = (v: number) => bounds.x + ((v - xMin) / (xMax - xMin)) * bounds.w;
        const mapY = (v: number) => bounds.y + bounds.h - ((v - yMin) / (yMax - yMin)) * bounds.h;

        const items = loop.pts.map((pt) => {
          const isIso = pt.id.startsWith('2s');
          return {
            id: pt.id,
            text: pt.id,
            anchorX: mapX(mode === 'ph' ? pt.state.h : pt.state.s),
            anchorY: mapY(mode === 'ph' ? Math.log10(Math.max(0.1, pt.state.P_bar)) : pt.state.T_C),
            fontSize: 11,
            markerRadius: isIso ? 6 : 6.5,
          };
        });

        const placed = placeDiagramLabels(items, bounds);
        assert.equal(placed.length, items.length);

        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            assert.equal(
              boxesIntersect(placed[i].box, placed[j].box, 0),
              false,
              `Label collision in ${loop.name} (${mode}): "${placed[i].id}" overlaps "${placed[j].id}"`
            );
          }
        }
      }
    }
  }
});

test('Explicit Flooded R717 tight cluster (state 4 & 7) resolves cleanly', () => {
  const bounds = { x: 76, y: 26, w: 752, h: 384 };
  const placed = placeDiagramLabels(
    [
      { id: '4', text: '4', anchorX: 196.0, anchorY: 294.0, fontSize: 11, markerRadius: 6.5, preferredSide: 'bottom-left' },
      { id: '7', text: '7', anchorX: 197.8, anchorY: 294.0, fontSize: 11, markerRadius: 6.5, preferredSide: 'bottom-right' },
      { id: '5', text: '5', anchorX: 184.0, anchorY: 294.0, fontSize: 11, markerRadius: 6.5 },
      { id: '6', text: '6', anchorX: 184.8, anchorY: 293.0, fontSize: 11, markerRadius: 6.5 },
    ],
    bounds
  );
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      assert.equal(
        boxesIntersect(placed[i].box, placed[j].box, 0),
        false,
        `Flooded tight cluster collision: "${placed[i].id}" vs "${placed[j].id}"`
      );
    }
  }
});

test('Psychrometric process arrows follow seg.from -> seg.to orientation safely across all 4 process types', () => {
  const processTypes = ['heating', 'cooling_coil', 'mixing', 'humidification'] as const;
  for (const processType of processTypes) {
    const proc = solvePsychrometricProcess({
      processType,
      altitudeM: 0,
      air1DryBulbC: 32,
      air1RhPct: 60,
      air1FlowM3H: 1800,
      air2DryBulbC: 22,
      air2RhPct: 50,
      air2FlowM3H: 1200,
      coilAdpC: 10,
      coilBypassFactor: 0.15,
      heatingDeltaTK: 10,
      humidifierEffectiveness: 0.75,
    });
    assert.ok(proc.processSegments.length > 0);
    for (const seg of proc.processSegments) {
      const from = { x: 48 + ((seg.from.T + 10) / 60) * 716, y: 24 + (1 - Math.min(32, seg.from.W) / 32) * 368 };
      const to = { x: 48 + ((seg.to.T + 10) / 60) * 716, y: 24 + (1 - Math.min(32, seg.to.W) / 32) * 368 };
      if (Math.hypot(to.x - from.x, to.y - from.y) < 1) continue;
      const arrs = placeFlowArrows([from, to], [], { maxArrows: 1 });
      assert.equal(arrs.length, 1);
      assert.ok(
        isArrowAlignedWithSegment(arrs[0], from, to, 1.5),
        `Psychrometric ${processType} arrow must align with from -> to`
      );
    }
  }
});

test('Heat exchanger arrows point opposite in counterflow and same direction in crossflow 1D profile', () => {
  const cf = solveHeatExchanger({
    type: 'plate_evap',
    refrigerantId: 'R449A',
    heatDutyKW: 55,
    tRefSatC: -10,
    secondaryMedium: 'pg',
    concentrationPct: 35,
    secInletTempC: -2,
    secOutletTempC: -6,
    overallU_Wm2K: 2200,
    foulingResistanceM2KW: 0.0001,
    flowConfig: 'counterflow',
  });
  const refCfPts = [...cf.profile].reverse().map((p) => ({ x: 52 + p.fraction * 684, y: 150 }));
  const secCfPts = cf.profile.map((p) => ({ x: 52 + p.fraction * 684, y: 120 }));
  const refCfArr = placeFlowArrows(refCfPts, [], { maxArrows: 1 });
  const secCfArr = placeFlowArrows(secCfPts, [], { maxArrows: 1 });
  assert.ok(Math.abs(refCfArr[0].angleDeg) > 170, 'Counterflow refrigerant must point left (180°)');
  assert.ok(Math.abs(secCfArr[0].angleDeg) < 10, 'Counterflow secondary must point right (0°)');

  const xf = solveHeatExchanger({
    type: 'evaporator_air',
    refrigerantId: 'R449A',
    heatDutyKW: 55,
    tRefSatC: -10,
    secondaryMedium: 'air',
    concentrationPct: 0,
    secInletTempC: 2,
    secOutletTempC: -3,
    overallU_Wm2K: 38,
    foulingResistanceM2KW: 0.0002,
    flowConfig: 'crossflow',
  });
  const refXfPts = xf.profile.map((p) => ({ x: 52 + p.fraction * 684, y: 150 }));
  const secXfPts = xf.profile.map((p) => ({ x: 52 + p.fraction * 684, y: 120 }));
  const refXfArr = placeFlowArrows(refXfPts, [], { maxArrows: 1 });
  const secXfArr = placeFlowArrows(secXfPts, [], { maxArrows: 1 });
  assert.ok(Math.abs(refXfArr[0].angleDeg) < 10, 'Crossflow 1D refrigerant profile progresses right (0°)');
  assert.ok(Math.abs(secXfArr[0].angleDeg) < 10, 'Crossflow 1D secondary profile progresses right (0°)');
});

test('allowCallout places strictly collision-free tangent-aligned callout arrows for too_short and obstructed segments', () => {
  // 1) Very short segment (too_short without allowCallout)
  const shortSeg = [
    { x: 180, y: 140 },
    { x: 184, y: 136 }, // ~5.66px, angled -45°
  ];
  const bounds = { x: 20, y: 20, w: 360, h: 240 };

  const strictShort = placeFlowArrowsWithDiagnostics(shortSeg, [], {
    id: 'short-strict',
    bounds,
    minSegmentLength: 16,
    allowCallout: false,
  });
  assert.equal(strictShort.status, 'too_short');
  assert.equal(strictShort.arrows.length, 0);

  const calloutShort = placeFlowArrowsWithDiagnostics(shortSeg, [], {
    id: 'short-callout',
    bounds,
    minSegmentLength: 16,
    allowCallout: true,
  });
  assert.equal(calloutShort.status, 'placed');
  assert.equal(calloutShort.arrows.length, 1);
  const ca = calloutShort.arrows[0];
  assert.equal(ca.placement, 'callout');
  assert.ok(ca.leaderFrom && ca.leaderTo, 'callout arrow must provide leaderFrom and leaderTo');
  assert.ok(Math.abs(ca.angleDeg - -45) < 0.5, `tangent angle must be preserved (got ${ca.angleDeg})`);
  assert.ok(ca.clearance >= 0.05, `callout must maintain strict clearance (got ${ca.clearance})`);

  // 2) Normal-length segment completely surrounded on-path by obstacles (no_safe_position without allowCallout)
  const blockedSeg = [
    { x: 100, y: 120 },
    { x: 160, y: 120 },
  ];
  const blockers: DiagramObstacle[] = [
    { kind: 'circle', x: 100, y: 120, r: 10, id: 'p0' },
    { kind: 'circle', x: 120, y: 120, r: 10, id: 'p1' },
    { kind: 'circle', x: 140, y: 120, r: 10, id: 'p2' },
    { kind: 'circle', x: 160, y: 120, r: 10, id: 'p3' },
  ];
  const strictBlocked = placeFlowArrowsWithDiagnostics(blockedSeg, blockers, {
    id: 'blocked-strict',
    bounds,
    minSegmentLength: 16,
    allowCallout: false,
  });
  assert.equal(strictBlocked.status, 'no_safe_position');

  const calloutBlocked = placeFlowArrowsWithDiagnostics(blockedSeg, blockers, {
    id: 'blocked-callout',
    bounds,
    minSegmentLength: 16,
    allowCallout: true,
  });
  assert.equal(calloutBlocked.status, 'placed');
  assert.equal(calloutBlocked.arrows.length, 1);
  const cb = calloutBlocked.arrows[0];
  assert.equal(cb.placement, 'callout');
  assert.ok(Math.abs(cb.angleDeg) < 0.5, `horizontal tangent preserved (got ${cb.angleDeg})`);
  assert.ok(cb.leaderFrom && cb.leaderTo);
  for (const obs of blockers) {
    const evalRes = evaluateArrowPlacementClearance(cb.polygon, [obs], cb.strokePad, bounds);
    assert.ok(evalRes.clearance >= 0.05, `callout collided with ${obs.id} (clearance=${evalRes.clearance})`);
  }
});

