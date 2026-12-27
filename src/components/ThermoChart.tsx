import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  REFRIGERANTS,
  generateIsentropePh,
  generateIsobarTs,
  generateIsothermPh,
  generateSaturationDome,
  getStateFromPh,
} from '../thermo/refrigerants';
import { AuxiliaryDiagramPath, CycleStatePoint, IsentropicSegment } from '../thermo/cycles';
import {
  convertEnthalpyFromKJkg,
  convertEntropyFromKJkgK,
  convertPressureFromBar,
  convertTempFromC,
  getDatumOffset,
  getPressureUnitLabel,
} from '../thermo/units';
import { useEngineering } from '../context/EngineeringContext';
import { AdwViewSwitcher } from './AdwWidgets';
import {
  ArrowPlacementResult,
  DiagramObstacle,
  LabelItem,
  PlacedArrow,
  Point2D,
  arrowToObstacle,
  estimateLabelWidth,
  placeDiagramLabels,
  placeFlowArrowsWithDiagnostics,
} from './diagram/flowArrows';

export type DiagramMode = 'ph' | 'ts';

export interface DiagramCoordinate {
  h: number;
  P_bar: number;
  T_C: number;
  s: number;
}

interface ZoomRange {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

interface ThermoChartProps {
  refrigerantId: string;
  mode: DiagramMode;
  onModeChange: (mode: DiagramMode) => void;
  cyclePoints?: CycleStatePoint[];
  diagramPath?: DiagramCoordinate[];
  auxiliaryPaths?: AuxiliaryDiagramPath[];
  isentropicPaths?: IsentropicSegment[];
  baselinePath?: DiagramCoordinate[];
  baselineLabel?: string;
  selectedPointId?: string | null;
  hoveredPointId?: string | null;
  activePointIds?: string[];
  onSelectPoint?: (id: string | null) => void;
  onHoverPoint?: (id: string | null) => void;
  showIsotherms?: boolean;
  onToggleIsotherms?: () => void;
  titleOverride?: string;
}

const W = 860;
const H = 460;
const PAD = { top: 26, right: 32, bottom: 50, left: 76 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

export const ThermoChart: React.FC<ThermoChartProps> = ({
  refrigerantId,
  mode,
  onModeChange,
  cyclePoints = [],
  diagramPath = [],
  auxiliaryPaths = [],
  isentropicPaths = [],
  baselinePath = [],
  baselineLabel,
  selectedPointId = null,
  hoveredPointId = null,
  activePointIds = [],
  onSelectPoint,
  onHoverPoint,
  showIsotherms: showIsothermsProp,
  onToggleIsotherms,
  titleOverride,
}) => {
  const { unitSystem, siPressureUnit, pressureBasis, enthalpyDatum, coolpropTick } = useEngineering();
  const plotClipId = useId();
  const [localShowIsotherms, setLocalShowIsotherms] = useState(true);
  const [showIsentropes, setShowIsentropes] = useState(true);
  const [showIsobars, setShowIsobars] = useState(true);
  const [showQuality, setShowQuality] = useState(true);
  const [showLiquidLine, setShowLiquidLine] = useState(true);
  const [showVaporLine, setShowVaporLine] = useState(true);
  const [showActiveCycle, setShowActiveCycle] = useState(true);
  const [showAuxiliaryPaths, setShowAuxiliaryPaths] = useState(true);
  const [showIdealIsentropic, setShowIdealIsentropic] = useState(true);
  const [showBaselineCycle, setShowBaselineCycle] = useState(true);
  const [zoomRange, setZoomRange] = useState<ZoomRange | null>(null);

  const [dragBox, setDragBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    isPan: boolean;
    startRange: ZoomRange;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const probeRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (probeRafRef.current !== null) {
        cancelAnimationFrame(probeRafRef.current);
        probeRafRef.current = null;
      }
    };
  }, []);

  const [probe, setProbe] = useState<{
    svgX: number;
    svgY: number;
    h?: number;
    P_bar?: number;
    s?: number;
    T_C?: number;
    phaseText: string;
  } | null>(null);

  const showIsotherms = showIsothermsProp ?? localShowIsotherms;
  const toggleIsotherms = onToggleIsotherms ?? (() => setLocalShowIsotherms((v) => !v));

  const spec = REFRIGERANTS[refrigerantId];
  const dome = useMemo(
    () => generateSaturationDome(refrigerantId, 68),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [refrigerantId, coolpropTick]
  );
  const datumOffset = useMemo(
    () => getDatumOffset(refrigerantId, enthalpyDatum),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [refrigerantId, enthalpyDatum, coolpropTick]
  );

  useEffect(() => {
    setZoomRange(null);
    setDragBox(null);
  }, [refrigerantId, mode]);

  const fullRange: ZoomRange = useMemo(() => {
    if (mode === 'ph') {
      return {
        xMin: dome.hMin,
        xMax: dome.hMax,
        yMin: Math.log10(dome.pMin),
        yMax: Math.log10(dome.pMax),
      };
    }
    return {
      xMin: dome.sMin,
      xMax: dome.sMax,
      yMin: dome.tMin,
      yMax: dome.tMax,
    };
  }, [dome, mode]);

  const activeRange = zoomRange ?? fullRange;
  const isZoomed = zoomRange !== null;

  const isothermTemps = useMemo(() => {
    const tCrit = spec.Tc - 273.15;
    const candidates = [-40, -20, 0, 20, 40, 60, 80, 100];
    return candidates.filter((t) => t > spec.minTempC && t < tCrit + 35);
  }, [spec]);

  const isothermsPh = useMemo(() => {
    if (!showIsotherms || mode !== 'ph') return [];
    return isothermTemps.map((T_C) => ({
      T_C,
      pts: generateIsothermPh(refrigerantId, T_C, dome.pMin, dome.pMax),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [refrigerantId, showIsotherms, mode, isothermTemps, dome, coolpropTick]);

  const isentropesPh = useMemo(() => {
    if (!showIsentropes || mode !== 'ph' || dome.points.length < 4) return [];
    const midPt = dome.points[Math.floor(dome.points.length * 0.45)];
    const sStart = midPt.sf + 0.12 * (midPt.sg - midPt.sf);
    const sEnd = dome.sMax - 0.05;
    const count = 6;
    const step = (sEnd - sStart) / Math.max(1, count - 1);
    const list: Array<{ sVal: number; pts: Array<{ h: number; P_bar: number }> }> = [];
    for (let i = 0; i < count; i++) {
      const sVal = sStart + i * step;
      const pts = generateIsentropePh(refrigerantId, sVal, dome.pMin, dome.pMax);
      if (pts.length >= 2) {
        list.push({ sVal, pts });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [refrigerantId, showIsentropes, mode, dome, coolpropTick]);

  const isobarsTs = useMemo(() => {
    if (!showIsobars || mode !== 'ts') return [];
    const candidates = [0.5, 1, 2, 5, 10, 20, 40, 75, 100];
    const valid = candidates.filter((p) => p >= dome.pMin * 1.05 && p <= dome.pMax * 0.95);
    return valid.slice(0, 7).map((P_bar) => ({
      P_bar,
      pts: generateIsobarTs(refrigerantId, P_bar, dome.tMin, dome.tMax),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
  }, [refrigerantId, showIsobars, mode, dome, coolpropTick]);

  const mapX = useCallback(
    (val: number) =>
      PAD.left +
      ((val - activeRange.xMin) / Math.max(1e-6, activeRange.xMax - activeRange.xMin)) * PLOT_W,
    [activeRange.xMin, activeRange.xMax]
  );

  const mapY = useCallback(
    (val: number) => {
      const yCoord = mode === 'ph' ? Math.log10(Math.max(dome.pMin * 0.2, val)) : val;
      return (
        PAD.top +
        PLOT_H -
        ((yCoord - activeRange.yMin) / Math.max(1e-6, activeRange.yMax - activeRange.yMin)) * PLOT_H
      );
    },
    [mode, dome.pMin, activeRange.yMin, activeRange.yMax]
  );

  const unmap = (svgX: number, svgY: number) => {
    const fx = Math.max(0, Math.min(1, (svgX - PAD.left) / PLOT_W));
    const fy = Math.max(0, Math.min(1, 1 - (svgY - PAD.top) / PLOT_H));
    const xVal = activeRange.xMin + fx * (activeRange.xMax - activeRange.xMin);
    const yVal = activeRange.yMin + fy * (activeRange.yMax - activeRange.yMin);
    if (mode === 'ph') {
      return { h: xVal, P_bar: Math.pow(10, yVal) };
    }
    return { s: xVal, T_C: yVal };
  };

  const applyZoomFactor = (factor: number, centerFx = 0.5, centerFy = 0.5) => {
    const fullXSpan = fullRange.xMax - fullRange.xMin;
    const fullYSpan = fullRange.yMax - fullRange.yMin;
    const curXSpan = activeRange.xMax - activeRange.xMin;
    const curYSpan = activeRange.yMax - activeRange.yMin;

    const nextXSpan = Math.max(fullXSpan * 0.1, Math.min(fullXSpan, curXSpan * factor));
    const nextYSpan = Math.max(fullYSpan * 0.1, Math.min(fullYSpan, curYSpan * factor));

    if (nextXSpan >= fullXSpan * 0.99 && nextYSpan >= fullYSpan * 0.99) {
      setZoomRange(null);
      return;
    }

    const cx = activeRange.xMin + centerFx * curXSpan;
    const cy = activeRange.yMin + centerFy * curYSpan;
    let xMin = cx - centerFx * nextXSpan;
    let xMax = xMin + nextXSpan;
    let yMin = cy - centerFy * nextYSpan;
    let yMax = yMin + nextYSpan;

    if (xMin < fullRange.xMin) {
      xMin = fullRange.xMin;
      xMax = xMin + nextXSpan;
    }
    if (xMax > fullRange.xMax) {
      xMax = fullRange.xMax;
      xMin = xMax - nextXSpan;
    }
    if (yMin < fullRange.yMin) {
      yMin = fullRange.yMin;
      yMax = yMin + nextYSpan;
    }
    if (yMax > fullRange.yMax) {
      yMax = fullRange.yMax;
      yMin = yMax - nextYSpan;
    }
    setZoomRange({ xMin, xMax, yMin, yMax });
  };

  const liquidPath = useMemo(() => {
    const pts = dome.points.map((pt, idx) => {
      const x = mapX(mode === 'ph' ? pt.hf : pt.sf);
      const y = mapY(mode === 'ph' ? pt.P_bar : pt.T_C);
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const cx = mapX(mode === 'ph' ? dome.criticalPoint.h : dome.criticalPoint.s);
    const cy = mapY(mode === 'ph' ? dome.criticalPoint.P_bar : dome.criticalPoint.T_C);
    pts.push(`L${cx.toFixed(1)},${cy.toFixed(1)}`);
    return pts.join(' ');
  }, [dome, mode, mapX, mapY]);

  const vaporPath = useMemo(() => {
    const cx = mapX(mode === 'ph' ? dome.criticalPoint.h : dome.criticalPoint.s);
    const cy = mapY(mode === 'ph' ? dome.criticalPoint.P_bar : dome.criticalPoint.T_C);
    const pts = [...dome.points].reverse().map((pt) => {
      const x = mapX(mode === 'ph' ? pt.hg : pt.sg);
      const y = mapY(mode === 'ph' ? pt.P_bar : pt.T_C);
      return `L${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return [`M${cx.toFixed(1)},${cy.toFixed(1)}`, ...pts].join(' ');
  }, [dome, mode, mapX, mapY]);

  const qualityLines = useMemo(() => {
    if (!showQuality) return [];
    return [0.2, 0.4, 0.6, 0.8].map((q) => {
      const d = dome.points
        .map((pt, idx) => {
          const xVal = mode === 'ph' ? pt.hf + q * (pt.hg - pt.hf) : pt.sf + q * (pt.sg - pt.sf);
          const yVal = mode === 'ph' ? pt.P_bar : pt.T_C;
          return `${idx === 0 ? 'M' : 'L'}${mapX(xVal).toFixed(1)},${mapY(yVal).toFixed(1)}`;
        })
        .join(' ');
      return { q, d };
    });
  }, [dome, mode, showQuality, mapX, mapY]);

  const xTicks = useMemo(() => {
    const span = activeRange.xMax - activeRange.xMin;
    const rawStep = span / 6.5;
    const niceSteps =
      mode === 'ph' ? [10, 20, 25, 50, 100, 150, 200] : [0.05, 0.1, 0.15, 0.2, 0.25, 0.5];
    const step = niceSteps.find((s) => s >= rawStep) ?? niceSteps[niceSteps.length - 1];
    const start = Math.ceil(activeRange.xMin / step) * step;
    const arr: number[] = [];
    for (let v = start; v <= activeRange.xMax + 1e-6; v += step) {
      arr.push(Number(v.toFixed(3)));
    }
    return arr;
  }, [activeRange, mode]);

  const yTicks = useMemo(() => {
    if (mode === 'ph') {
      const pMinActive = Math.pow(10, activeRange.yMin);
      const pMaxActive = Math.pow(10, activeRange.yMax);
      const candidates = [0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 40, 50, 75, 100, 130];
      return candidates.filter((p) => p >= pMinActive * 1.01 && p <= pMaxActive * 0.99);
    }
    const span = activeRange.yMax - activeRange.yMin;
    const step = span > 100 ? 20 : span > 45 ? 10 : 5;
    const start = Math.ceil(activeRange.yMin / step) * step;
    const arr: number[] = [];
    for (let v = start; v <= activeRange.yMax + 1e-6; v += step) arr.push(v);
    return arr;
  }, [activeRange, mode]);

  const toSvgPath = useCallback(
    (coords: DiagramCoordinate[]) =>
      coords
        .map((pt, idx) => {
          const x = mapX(mode === 'ph' ? pt.h : pt.s);
          const y = mapY(mode === 'ph' ? pt.P_bar : pt.T_C);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' '),
    [mapX, mapY, mode]
  );

  const cycleSvgPath = useMemo(
    () => (diagramPath.length ? toSvgPath(diagramPath) : ''),
    [diagramPath, toSvgPath]
  );
  const baselineSvgPath = useMemo(
    () => (baselinePath.length ? toSvgPath(baselinePath) : ''),
    [baselinePath, toSvgPath]
  );

  const getSvgCoords = (clientX: number, clientY: number) => {
    if (!svgRef.current) return { svgX: 0, svgY: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = W / Math.max(1, rect.width);
    const scaleY = H / Math.max(1, rect.height);
    return {
      svgX: (clientX - rect.left) * scaleX,
      svgY: (clientY - rect.top) * scaleY,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const { svgX, svgY } = getSvgCoords(e.clientX, e.clientY);
    if (svgX < PAD.left || svgX > PAD.left + PLOT_W || svgY < PAD.top || svgY > PAD.top + PLOT_H) {
      return;
    }
    setDragBox({
      startX: svgX,
      startY: svgY,
      curX: svgX,
      curY: svgY,
      isPan: e.shiftKey && isZoomed,
      startRange: activeRange,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const { svgX, svgY } = getSvgCoords(e.clientX, e.clientY);

    if (dragBox) {
      const clampedX = Math.max(PAD.left, Math.min(PAD.left + PLOT_W, svgX));
      const clampedY = Math.max(PAD.top, Math.min(PAD.top + PLOT_H, svgY));
      if (dragBox.isPan) {
        const dxFrac = (clampedX - dragBox.startX) / PLOT_W;
        const dyFrac = (clampedY - dragBox.startY) / PLOT_H;
        const xSpan = dragBox.startRange.xMax - dragBox.startRange.xMin;
        const ySpan = dragBox.startRange.yMax - dragBox.startRange.yMin;
        let xMin = dragBox.startRange.xMin - dxFrac * xSpan;
        let xMax = xMin + xSpan;
        let yMin = dragBox.startRange.yMin + dyFrac * ySpan;
        let yMax = yMin + ySpan;
        if (xMin < fullRange.xMin) {
          xMin = fullRange.xMin;
          xMax = xMin + xSpan;
        }
        if (xMax > fullRange.xMax) {
          xMax = fullRange.xMax;
          xMin = xMax - xSpan;
        }
        if (yMin < fullRange.yMin) {
          yMin = fullRange.yMin;
          yMax = yMin + ySpan;
        }
        if (yMax > fullRange.yMax) {
          yMax = fullRange.yMax;
          yMin = yMax - ySpan;
        }
        setZoomRange({ xMin, xMax, yMin, yMax });
      } else {
        setDragBox((prev) => (prev ? { ...prev, curX: clampedX, curY: clampedY } : null));
      }
      return;
    }

    if (svgX < PAD.left || svgX > PAD.left + PLOT_W || svgY < PAD.top || svgY > PAD.top + PLOT_H) {
      if (probeRafRef.current !== null) {
        cancelAnimationFrame(probeRafRef.current);
        probeRafRef.current = null;
      }
      setProbe((prev) => (prev === null ? prev : null));
      return;
    }

    if (probeRafRef.current !== null) {
      cancelAnimationFrame(probeRafRef.current);
    }
    const nextX = svgX;
    const nextY = svgY;
    probeRafRef.current = requestAnimationFrame(() => {
      probeRafRef.current = null;
      const coords = unmap(nextX, nextY);
      if (mode === 'ph' && coords.h !== undefined && coords.P_bar !== undefined) {
        try {
          const st = getStateFromPh(refrigerantId, coords.P_bar, coords.h);
          const phaseLabel =
            st.phase === 'saturated' && st.x !== null
              ? `Bifásico (x = ${st.x.toFixed(2)})`
              : st.phase === 'subcooled'
                ? 'Líquido subresfriado'
                : st.phase === 'superheated'
                  ? 'Vapor superaquecido'
                  : 'Supercrítico';
          setProbe({
            svgX: nextX,
            svgY: nextY,
            h: coords.h,
            P_bar: coords.P_bar,
            T_C: st.T_C,
            phaseText: phaseLabel,
          });
        } catch {
          setProbe({
            svgX: nextX,
            svgY: nextY,
            h: coords.h,
            P_bar: coords.P_bar,
            phaseText: 'Fora do domínio de saturação',
          });
        }
      } else if (coords.s !== undefined && coords.T_C !== undefined) {
        setProbe({
          svgX: nextX,
          svgY: nextY,
          s: coords.s,
          T_C: coords.T_C,
          phaseText: 'Coordenada T–s',
        });
      }
    });
  };

  const handleMouseUp = () => {
    if (!dragBox) return;
    if (!dragBox.isPan) {
      const x1 = Math.min(dragBox.startX, dragBox.curX);
      const x2 = Math.max(dragBox.startX, dragBox.curX);
      const y1 = Math.min(dragBox.startY, dragBox.curY);
      const y2 = Math.max(dragBox.startY, dragBox.curY);
      if (x2 - x1 > 16 && y2 - y1 > 16) {
        const fx1 = (x1 - PAD.left) / PLOT_W;
        const fx2 = (x2 - PAD.left) / PLOT_W;
        const fy1 = 1 - (y2 - PAD.top) / PLOT_H;
        const fy2 = 1 - (y1 - PAD.top) / PLOT_H;
        const xSpan = activeRange.xMax - activeRange.xMin;
        const ySpan = activeRange.yMax - activeRange.yMin;
        setZoomRange({
          xMin: activeRange.xMin + fx1 * xSpan,
          xMax: activeRange.xMin + fx2 * xSpan,
          yMin: activeRange.yMin + fy1 * ySpan,
          yMax: activeRange.yMin + fy2 * ySpan,
        });
      }
    }
    setDragBox(null);
  };

  const critX = mapX(mode === 'ph' ? dome.criticalPoint.h : dome.criticalPoint.s);
  const critY = mapY(mode === 'ph' ? dome.criticalPoint.P_bar : dome.criticalPoint.T_C);
  const critTDisp = convertTempFromC(spec.Tc - 273.15, unitSystem);
  const critPDisp = convertPressureFromBar(spec.Pc, unitSystem, pressureBasis, siPressureUnit);

  const hUnit = unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg';
  const sUnit = unitSystem === 'IP' ? 'BTU/(lb·°R)' : 'kJ/(kg·K)';
  const pUnit = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);
  const tUnit = unitSystem === 'IP' ? '°F' : '°C';

  // Memoize ALL cycle geometry, arrow placements, and state labels strictly WITHOUT
  // depending on hoveredPointId, selectedPointId, activePointIds, probe, or dragBox.
  // This guarantees zero layout/arrow/label tremor during pointer hover or crosshair movement.
  const chartLayout = useMemo(() => {
    const plotBounds = { x: PAD.left + 4, y: PAD.top + 4, w: PLOT_W - 8, h: PLOT_H - 8 };
    const resolveAuxColor = (colorToken?: AuxiliaryDiagramPath['colorToken']) =>
      colorToken === 'teal'
        ? 'var(--adw-teal, #0d9488)'
        : colorToken === 'blue'
          ? 'var(--adw-accent)'
          : colorToken === 'purple'
            ? 'var(--adw-purple)'
            : colorToken === 'green'
              ? 'var(--adw-success, #26a269)'
              : colorToken === 'muted'
                ? 'var(--adw-fg-muted)'
                : 'var(--adw-orange)';

    const pointObstacles: DiagramObstacle[] = showActiveCycle
      ? cyclePoints.map((pt) => ({
          kind: 'circle',
          x: mapX(mode === 'ph' ? pt.state.h : pt.state.s),
          y: mapY(mode === 'ph' ? pt.state.P_bar : pt.state.T_C),
          r: pt.kind === 'isentropic-reference' ? 8 : 9,
          id: `pt-${pt.id}`,
        }))
      : [];

    const critLabelStr = `Pcrit (${critTDisp.value.toFixed(1)} ${tUnit} / ${critPDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} ${critPDisp.unit})`;
    const critW = estimateLabelWidth(critLabelStr, 10);
    const critLabelX = critX > PAD.left + PLOT_W * 0.58 ? critX - 8 - critW : critX + 7;

    const propertyLabelObstacles: DiagramObstacle[] = [];
    for (const iso of isothermsPh) {
      const labelPt = iso.pts[Math.floor(iso.pts.length * 0.24)];
      const lx = labelPt ? mapX(labelPt.h) + 4 : -1;
      const ly = labelPt ? mapY(labelPt.P_bar) - 4 : -1;
      if (
        labelPt &&
        lx > PAD.left + 8 &&
        lx < PAD.left + PLOT_W - 38 &&
        ly > PAD.top + 14 &&
        ly < PAD.top + PLOT_H - 12
      ) {
        const tStr = `${Math.round(convertTempFromC(iso.T_C, unitSystem).value)}${tUnit}`;
        const w = estimateLabelWidth(tStr, 9.5);
        propertyLabelObstacles.push({ kind: 'rect', x: lx, y: ly - 9.5, w, h: 11, id: `prop-iso-${iso.T_C}` });
      }
    }
    for (const isen of isentropesPh) {
      const labelPt = isen.pts[Math.floor(isen.pts.length * 0.82)];
      const lx = labelPt ? mapX(labelPt.h) + 3 : -1;
      const ly = labelPt ? mapY(labelPt.P_bar) + 10 : -1;
      const sDisp = convertEntropyFromKJkgK(isen.sVal, unitSystem, datumOffset.sOffsetKJkgK).value;
      const sStr = `s=${sDisp.toFixed(2)}`;
      const sW = estimateLabelWidth(sStr, 9);
      const overlapsCrit =
        lx + sW > critLabelX - 4 &&
        lx < critLabelX + critW + 4 &&
        ly > critY - 19 &&
        ly - 10 < critY + 2;
      if (
        labelPt &&
        !overlapsCrit &&
        lx > PAD.left + 8 &&
        lx < PAD.left + PLOT_W - 44 &&
        ly > PAD.top + 14 &&
        ly < PAD.top + PLOT_H - 10
      ) {
        propertyLabelObstacles.push({ kind: 'rect', x: lx, y: ly - 9, w: sW, h: 11, id: `prop-isen-${isen.sVal.toFixed(2)}` });
      }
    }
    for (const isob of isobarsTs) {
      const labelPt = isob.pts[Math.floor(isob.pts.length * 0.85)];
      const lx = labelPt ? mapX(labelPt.s) - 36 : -1;
      const ly = labelPt ? mapY(labelPt.T_C) - 4 : -1;
      if (
        labelPt &&
        lx > PAD.left + 8 &&
        lx < PAD.left + PLOT_W - 36 &&
        ly > PAD.top + 12 &&
        ly < PAD.top + PLOT_H - 10
      ) {
        const pDisp = convertPressureFromBar(isob.P_bar, unitSystem, pressureBasis, siPressureUnit);
        const pStr = `${pDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} ${pDisp.unit}`;
        const w = estimateLabelWidth(pStr, 9);
        propertyLabelObstacles.push({ kind: 'rect', x: lx, y: ly - 9, w, h: 11, id: `prop-isob-${isob.P_bar}` });
      }
    }

    const baseObstacles: DiagramObstacle[] = [
      ...pointObstacles,
      { kind: 'circle', x: critX, y: critY, r: 7, id: 'crit-dot' },
      { kind: 'rect', x: critLabelX, y: critY - 15, w: critW, h: 14, id: 'crit-lbl' },
      ...propertyLabelObstacles,
    ];

    const CHART_ARROW_POLYGON = [
      { x: -6.0, y: -4.4 },
      { x: 6.4, y: 0 },
      { x: -6.0, y: 4.4 },
      { x: -3.4, y: 0 },
    ] as const;

    const visibleAux = showActiveCycle
      ? auxiliaryPaths.filter(
          (seg) => seg.points.length >= 2 && (seg.type === 'main' || seg.type === 'throttling' || showAuxiliaryPaths)
        )
      : [];
    const arrowObstacles: DiagramObstacle[] = [...baseObstacles];
    const arrowDiagnostics: ArrowPlacementResult[] = [];
    const placedProcessArrows: Array<{
      id: string;
      color: string;
      arrow: PlacedArrow;
      kind: 'process' | 'isentropic' | 'baseline';
      dim?: boolean;
    }> = [];
    const allLineSegments: Array<{ a: Point2D; b: Point2D }> = [];

    const renderedAux = visibleAux.map((seg) => {
      const isMain = seg.type === 'main';
      const strokeColor = resolveAuxColor(seg.colorToken);
      const dash =
        seg.style === 'dashed'
          ? '6 4'
          : seg.style === 'dotted'
            ? '2.5 3.5'
            : undefined;
      const ptsPx = seg.points.map((pt) => ({
        x: mapX(mode === 'ph' ? pt.h : pt.s),
        y: mapY(mode === 'ph' ? pt.P_bar : pt.T_C),
      }));
      for (let i = 0; i < ptsPx.length - 1; i++) {
        allLineSegments.push({ a: ptsPx[i], b: ptsPx[i + 1] });
      }
      const d = ptsPx
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
      if (seg.arrow !== false) {
        const res = placeFlowArrowsWithDiagnostics(ptsPx, arrowObstacles, {
          id: seg.id,
          bounds: plotBounds,
          maxArrows: 1,
          endPadding: 8,
          symbolPolygon: CHART_ARROW_POLYGON,
          strokeWidth: 2.2,
          haloPad: 0.4,
          fullScale: 1.0,
          compactScale: 0.78,
          minReadableScale: 0.62,
          minClearance: 0.05,
          minSegmentLength: 16,
          allowCallout: true,
        });
        arrowDiagnostics.push(res);
        for (const a of res.arrows) {
          placedProcessArrows.push({
            id: seg.id,
            color: strokeColor,
            arrow: a,
            kind: 'process',
          });
          arrowObstacles.push(arrowToObstacle(a, `arrow-${seg.id}`, 0.5));
        }
      }
      return { seg, isMain, strokeColor, dash, d };
    });

    if (showActiveCycle && auxiliaryPaths.length === 0 && diagramPath.length >= 2) {
      const polyPx = diagramPath.map((pt) => ({
        x: mapX(mode === 'ph' ? pt.h : pt.s),
        y: mapY(mode === 'ph' ? pt.P_bar : pt.T_C),
      }));
      for (let i = 0; i < polyPx.length - 1; i++) {
        allLineSegments.push({ a: polyPx[i], b: polyPx[i + 1] });
      }
      const fbRes = placeFlowArrowsWithDiagnostics(polyPx, arrowObstacles, {
        id: 'fallback-cycle',
        bounds: plotBounds,
        maxArrows: 4,
        minSpacing: 95,
        endPadding: 8,
        symbolPolygon: CHART_ARROW_POLYGON,
        strokeWidth: 2.2,
        haloPad: 0.4,
        fullScale: 1.0,
        compactScale: 0.78,
        minReadableScale: 0.62,
        minClearance: 0.05,
        minSegmentLength: 16,
        minExtraSegmentLength: 38,
        allowCallout: true,
      });
      arrowDiagnostics.push(fbRes);
      for (const a of fbRes.arrows) {
        placedProcessArrows.push({
          id: `fallback-${a.segmentIndex}`,
          color: 'var(--adw-orange)',
          arrow: a,
          kind: 'process',
        });
        arrowObstacles.push(arrowToObstacle(a, `arrow-fb-${a.segmentIndex}`, 0.5));
      }
    }

    const renderedIsentropic =
      showActiveCycle && showIdealIsentropic
        ? isentropicPaths
            .filter((s) => s.points.length >= 2)
            .map((seg) => {
              const ptsPx = seg.points.map((pt) => ({
                x: mapX(mode === 'ph' ? pt.h : pt.s),
                y: mapY(mode === 'ph' ? pt.P_bar : pt.T_C),
              }));
              for (let i = 0; i < ptsPx.length - 1; i++) {
                allLineSegments.push({ a: ptsPx[i], b: ptsPx[i + 1] });
              }
              const d = ptsPx
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ');
              const res = placeFlowArrowsWithDiagnostics(ptsPx, arrowObstacles, {
                id: `ideal-${seg.label}`,
                bounds: plotBounds,
                maxArrows: 1,
                endPadding: 8,
                symbolPolygon: CHART_ARROW_POLYGON,
                strokeWidth: 2.0,
                haloPad: 0.35,
                fullScale: 0.85,
                compactScale: 0.72,
                minReadableScale: 0.62,
                minClearance: 0.05,
                minSegmentLength: 16,
                allowCallout: true,
              });
              arrowDiagnostics.push(res);
              for (const a of res.arrows) {
                placedProcessArrows.push({
                  id: `ideal-${seg.label}`,
                  color: 'var(--adw-fg-muted)',
                  arrow: a,
                  kind: 'isentropic',
                  dim: true,
                });
                arrowObstacles.push(arrowToObstacle(a, `arrow-ideal-${seg.label}`, 0.5));
              }
              return { seg, d };
            })
        : [];

    const failedDiagCount = arrowDiagnostics.filter((d) => d.status !== 'placed').length;

    const labelItems: LabelItem[] = showActiveCycle
      ? cyclePoints.map((pt) => {
          const cx = mapX(mode === 'ph' ? pt.state.h : pt.state.s);
          const cy = mapY(mode === 'ph' ? pt.state.P_bar : pt.state.T_C);
          const isIsentropic = pt.kind === 'isentropic-reference';
          return {
            id: pt.id,
            text: pt.id,
            anchorX: cx,
            anchorY: cy,
            fontSize: 11,
            markerRadius: isIsentropic ? 6 : 6.5,
            preferredSide: isIsentropic
              ? 'top-left'
              : pt.id === '1' || pt.id === '1L' || pt.id === '1H'
                ? 'bottom-right'
                : pt.id === '4' || pt.id === '4L' || pt.id === '4H'
                  ? 'bottom-left'
                  : pt.id === '7'
                    ? 'bottom-right'
                    : 'top-right',
            priority: isIsentropic ? 1 : 2,
          };
        })
      : [];
    const placedLabels = placeDiagramLabels(labelItems, plotBounds, arrowObstacles, allLineSegments);
    const labelById = new Map(placedLabels.map((l) => [l.id, l]));

    const markerCoords = showActiveCycle
      ? cyclePoints.map((pt) => ({
          pt,
          cx: mapX(mode === 'ph' ? pt.state.h : pt.state.s),
          cy: mapY(mode === 'ph' ? pt.state.P_bar : pt.state.T_C),
          isIsentropic: pt.kind === 'isentropic-reference',
        }))
      : [];

    return {
      renderedAux,
      renderedIsentropic,
      placedProcessArrows,
      arrowDiagnostics,
      failedDiagCount,
      placedLabels,
      labelById,
      markerCoords,
    };
  }, [
    showActiveCycle,
    showAuxiliaryPaths,
    showIdealIsentropic,
    cyclePoints,
    auxiliaryPaths,
    isentropicPaths,
    diagramPath,
    isothermsPh,
    isentropesPh,
    isobarsTs,
    mapX,
    mapY,
    mode,
    critX,
    critY,
    critTDisp.value,
    critPDisp.value,
    critPDisp.unit,
    tUnit,
    unitSystem,
    siPressureUnit,
    pressureBasis,
    datumOffset.sOffsetKJkgK,
  ]);

  return (
    <div className="adw-card overflow-hidden">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
        style={{ borderBottom: '1px solid var(--adw-hairline)' }}
      >
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
          <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
            {titleOverride ??
              (mode === 'ph' ? 'Diagrama log(P) – h (Mollier)' : 'Diagrama T – s (Entropia)')}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{spec.id}</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="hidden sm:inline">Referência {enthalpyDatum}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 adw-no-print">
          {mode === 'ph' ? (
            <>
              <button
                type="button"
                onClick={toggleIsotherms}
                className="rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: showIsotherms ? 'var(--adw-accent-soft)' : 'var(--adw-card-alt)',
                  color: showIsotherms ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)',
                  border: '1px solid var(--adw-hairline)',
                }}
              >
                Isotermas
              </button>
              <button
                type="button"
                onClick={() => setShowIsentropes((v) => !v)}
                className="rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: showIsentropes ? 'var(--adw-accent-soft)' : 'var(--adw-card-alt)',
                  color: showIsentropes ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)',
                  border: '1px solid var(--adw-hairline)',
                }}
              >
                Isentrópicas s
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowIsobars((v) => !v)}
              className="rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap"
              style={{
                backgroundColor: showIsobars ? 'var(--adw-accent-soft)' : 'var(--adw-card-alt)',
                color: showIsobars ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)',
                border: '1px solid var(--adw-hairline)',
              }}
            >
              Isóbaras P
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQuality((v) => !v)}
            className="rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap"
            style={{
              backgroundColor: showQuality ? 'var(--adw-accent-soft)' : 'var(--adw-card-alt)',
              color: showQuality ? 'var(--adw-accent-text)' : 'var(--adw-fg-muted)',
              border: '1px solid var(--adw-hairline)',
            }}
          >
            Título x
          </button>

          <div className="inline-flex items-center gap-0.5 rounded-lg p-0.5" style={{ backgroundColor: 'var(--adw-card-alt)', border: '1px solid var(--adw-hairline)' }}>
            <button
              type="button"
              onClick={() => applyZoomFactor(0.72)}
              aria-label="Ampliar diagrama"
              title="Ampliar zoom"
              className="rounded p-1 hover:opacity-80"
              style={{ color: 'var(--adw-fg)' }}
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => applyZoomFactor(1.38)}
              aria-label="Reduzir zoom do diagrama"
              title="Reduzir zoom"
              disabled={!isZoomed}
              className="rounded p-1 hover:opacity-80 disabled:opacity-40"
              style={{ color: 'var(--adw-fg)' }}
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {isZoomed && (
              <button
                type="button"
                onClick={() => setZoomRange(null)}
                aria-label="Resetar zoom"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
                style={{ color: 'var(--adw-accent-text)' }}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Resetar zoom</span>
              </button>
            )}
          </div>

          <AdwViewSwitcher
            value={mode}
            onChange={(v) => onModeChange(v as DiagramMode)}
            items={[
              { id: 'ph', label: 'log(P)–h' },
              { id: 'ts', label: 'T–s' },
            ]}
          />
        </div>
      </div>

      <div className="p-2.5 sm:p-3.5">
        <svg
          ref={svgRef}
          data-testid="thermo-diagram-svg"
          viewBox={`0 0 ${W} ${H}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDoubleClick={() => setZoomRange(null)}
          onMouseLeave={() => {
            if (probeRafRef.current !== null) {
              cancelAnimationFrame(probeRafRef.current);
              probeRafRef.current = null;
            }
            setProbe(null);
            setDragBox(null);
            onHoverPoint?.(null);
          }}
          className="h-auto w-full select-none cursor-crosshair"
          role="img"
          aria-label={`Diagrama termodinâmico ${mode === 'ph' ? 'P-h' : 'T-s'} para ${spec.id}`}
        >
          <defs>
            <clipPath id={plotClipId}>
              <rect x={PAD.left} y={PAD.top} width={PLOT_W} height={PLOT_H} />
            </clipPath>
          </defs>

          {xTicks.map((val) => {
            const x = mapX(val);
            if (x < PAD.left - 1 || x > PAD.left + PLOT_W + 1) return null;
            const dispVal =
              mode === 'ph'
                ? convertEnthalpyFromKJkg(val, unitSystem, datumOffset.hOffsetKJkg).value
                : convertEntropyFromKJkgK(val, unitSystem, datumOffset.sOffsetKJkgK).value;
            return (
              <g key={`x-${val}`}>
                <line x1={x} y1={PAD.top} x2={x} y2={PAD.top + PLOT_H} stroke="var(--adw-hairline)" strokeWidth={1} />
                <text
                  x={x}
                  y={PAD.top + PLOT_H + 18}
                  textAnchor="middle"
                  fill="var(--adw-fg-muted)"
                  className="font-mono text-[11px]"
                >
                  {mode === 'ph' ? Math.round(dispVal) : dispVal.toFixed(2)}
                </text>
              </g>
            );
          })}

          {yTicks.map((val) => {
            const y = mapY(val);
            if (y < PAD.top - 1 || y > PAD.top + PLOT_H + 1) return null;
            const dispVal =
              mode === 'ph'
                ? convertPressureFromBar(val, unitSystem, pressureBasis, siPressureUnit).value
                : convertTempFromC(val, unitSystem).value;
            return (
              <g key={`y-${val}`}>
                <line x1={PAD.left} y1={y} x2={PAD.left + PLOT_W} y2={y} stroke="var(--adw-hairline)" strokeWidth={1} />
                <text
                  x={PAD.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--adw-fg-muted)"
                  className="font-mono text-[11px]"
                >
                  {mode === 'ph'
                    ? Math.abs(dispVal) < 10
                      ? dispVal.toFixed(1)
                      : Math.round(dispVal)
                    : Math.round(dispVal)}
                </text>
              </g>
            );
          })}

          <g clipPath={`url(#${plotClipId})`}>
            {(() => {
              const critLabelStr = `Pcrit (${critTDisp.value.toFixed(1)} ${tUnit} / ${critPDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} ${critPDisp.unit})`;
              const critW = estimateLabelWidth(critLabelStr, 10);
              const critLabelX = critX > PAD.left + PLOT_W * 0.58 ? critX - 8 - critW : critX + 7;

              return (
                <>
                  {isothermsPh.map((iso) => {
                    const d = iso.pts
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.h).toFixed(1)},${mapY(pt.P_bar).toFixed(1)}`)
                      .join(' ');
                    const labelPt = iso.pts[Math.floor(iso.pts.length * 0.24)];
                    const lx = labelPt ? mapX(labelPt.h) + 4 : -1;
                    const ly = labelPt ? mapY(labelPt.P_bar) - 4 : -1;
                    const labelVisible =
                      labelPt &&
                      lx > PAD.left + 8 &&
                      lx < PAD.left + PLOT_W - 38 &&
                      ly > PAD.top + 14 &&
                      ly < PAD.top + PLOT_H - 12;
                    const tDisp = convertTempFromC(iso.T_C, unitSystem).value;
                    return (
                      <g key={`iso-${iso.T_C}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke="var(--adw-success)"
                          strokeOpacity={0.35}
                          strokeWidth={1}
                          strokeDasharray="3 3"
                        />
                        {labelVisible && (
                          <text
                            data-property-label="isotherm"
                            x={lx}
                            y={ly}
                            fill="var(--adw-success)"
                            fillOpacity={0.85}
                            className="font-mono text-[9.5px]"
                          >
                            {Math.round(tDisp)}
                            {tUnit}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {isentropesPh.map((isen) => {
                    const d = isen.pts
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.h).toFixed(1)},${mapY(pt.P_bar).toFixed(1)}`)
                      .join(' ');
                    const labelPt = isen.pts[Math.floor(isen.pts.length * 0.82)];
                    const lx = labelPt ? mapX(labelPt.h) + 3 : -1;
                    const ly = labelPt ? mapY(labelPt.P_bar) + 10 : -1;
                    const sDisp = convertEntropyFromKJkgK(isen.sVal, unitSystem, datumOffset.sOffsetKJkgK).value;
                    const sLabelStr = `s=${sDisp.toFixed(2)}`;
                    const sW = estimateLabelWidth(sLabelStr, 9);
                    const overlapsCrit =
                      lx + sW > critLabelX - 4 &&
                      lx < critLabelX + critW + 4 &&
                      ly > critY - 19 &&
                      ly - 10 < critY + 2;
                    const labelVisible =
                      labelPt &&
                      !overlapsCrit &&
                      lx > PAD.left + 8 &&
                      lx < PAD.left + PLOT_W - 44 &&
                      ly > PAD.top + 14 &&
                      ly < PAD.top + PLOT_H - 10;
                    return (
                      <g key={`isen-${isen.sVal.toFixed(3)}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke="var(--adw-purple)"
                          strokeOpacity={0.28}
                          strokeWidth={1}
                          strokeDasharray="5 3"
                        />
                        {labelVisible && (
                          <text
                            data-property-label="isentrope"
                            x={lx}
                            y={ly}
                            fill="var(--adw-purple)"
                            fillOpacity={0.8}
                            className="font-mono text-[9px]"
                          >
                            s={sDisp.toFixed(2)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {isobarsTs.map((isob) => {
                    const d = isob.pts
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${mapX(pt.s).toFixed(1)},${mapY(pt.T_C).toFixed(1)}`)
                      .join(' ');
                    const labelPt = isob.pts[Math.floor(isob.pts.length * 0.85)];
                    const lx = labelPt ? mapX(labelPt.s) - 36 : -1;
                    const ly = labelPt ? mapY(labelPt.T_C) - 4 : -1;
                    const labelVisible =
                      labelPt &&
                      lx > PAD.left + 8 &&
                      lx < PAD.left + PLOT_W - 36 &&
                      ly > PAD.top + 12 &&
                      ly < PAD.top + PLOT_H - 10;
                    const pDisp = convertPressureFromBar(isob.P_bar, unitSystem, pressureBasis, siPressureUnit);
                    return (
                      <g key={`isob-${isob.P_bar}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke="var(--adw-success)"
                          strokeOpacity={0.35}
                          strokeWidth={1}
                          strokeDasharray="4 3"
                        />
                        {labelVisible && (
                          <text
                            data-property-label="isobar"
                            x={lx}
                            y={ly}
                            fill="var(--adw-success)"
                            fillOpacity={0.85}
                            className="font-mono text-[9px]"
                          >
                            {pDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} {pDisp.unit}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </>
              );
            })()}

            {qualityLines.map(({ q, d }) => (
              <path
                key={`q-${q}`}
                d={d}
                fill="none"
                stroke="var(--adw-border)"
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            ))}

            {showLiquidLine && (
              <path d={liquidPath} fill="none" stroke="var(--adw-accent-text)" strokeWidth={2.2} />
            )}
            {showVaporLine && (
              <path d={vaporPath} fill="none" stroke="var(--adw-accent)" strokeWidth={2.2} />
            )}

            <circle cx={critX} cy={critY} r={4} fill="var(--adw-accent)" />
            <text
              data-property-label="pcrit"
              x={critX > PAD.left + PLOT_W * 0.58 ? critX - 8 : critX + 7}
              y={critY - 5}
              textAnchor={critX > PAD.left + PLOT_W * 0.58 ? 'end' : 'start'}
              fill="var(--adw-fg)"
              stroke="var(--adw-card-bg)"
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="font-mono text-[10px] font-semibold"
            >
              P<tspan dy="2" fontSize="7.5">crit</tspan>
              <tspan dy="-2">
                {' '}
                ({critTDisp.value.toFixed(1)} {tUnit} /{' '}
                {critPDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} {critPDisp.unit})
              </tspan>
            </text>

            <g
              data-chart-diagnostics-failed={chartLayout.failedDiagCount}
              data-chart-diagnostics-ids={chartLayout.arrowDiagnostics
                .filter((d) => d.status !== 'placed')
                .map((d) => d.pipeOrProcessId ?? '?')
                .join(',')}
              data-chart-diagnostics-detail={chartLayout.arrowDiagnostics
                .filter((d) => d.status !== 'placed')
                .map((d) => `${d.pipeOrProcessId ?? '?'}:${d.status}`)
                .join(',')}
            >
              {/* Baseline reference path */}
              {baselineSvgPath && showBaselineCycle && (
                <path
                  d={baselineSvgPath}
                  fill="none"
                  stroke="var(--adw-purple)"
                  strokeWidth={2.0}
                  strokeDasharray="6 4"
                  strokeOpacity={0.8}
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* Fallback cycle path (only when no auxiliaryPaths supplied) */}
              {cycleSvgPath && showActiveCycle && auxiliaryPaths.length === 0 && (
                <path
                  d={cycleSvgPath}
                  fill="none"
                  stroke="var(--adw-orange)"
                  strokeWidth={2.6}
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* Process path strokes (all 7 architectures) */}
              {chartLayout.renderedAux.map(({ seg, isMain, strokeColor, dash, d }) => (
                <g
                  key={`aux-${seg.id}`}
                  data-aux-path={seg.id}
                  data-process-id={seg.id}
                  data-aux-type={seg.type}
                  pointerEvents="none"
                >
                  <title>{seg.label}</title>
                  <path
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isMain ? 2.6 : 2.1}
                    strokeDasharray={dash}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              ))}

              {/* Isentropic theoretical compression paths */}
              {chartLayout.renderedIsentropic.map(({ seg, d }) => (
                <path
                  key={`ideal-${seg.label}`}
                  data-isentropic-path={seg.label}
                  data-process-id={`ideal-${seg.label}`}
                  d={d}
                  fill="none"
                  stroke="var(--adw-fg-muted)"
                  strokeWidth={1.7}
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                  opacity={0.85}
                  pointerEvents="none"
                />
              ))}

              {/* Discrete leader lines for callout flow arrows when on-path space is tight */}
              {chartLayout.placedProcessArrows
                .filter((item) => item.arrow.placement === 'callout' && item.arrow.leaderFrom && item.arrow.leaderTo)
                .map((item, idx) => (
                  <line
                    key={`arrow-leader-${item.id}-${idx}`}
                    data-arrow-callout-leader={item.id}
                    x1={item.arrow.leaderFrom!.x.toFixed(1)}
                    y1={item.arrow.leaderFrom!.y.toFixed(1)}
                    x2={item.arrow.leaderTo!.x.toFixed(1)}
                    y2={item.arrow.leaderTo!.y.toFixed(1)}
                    stroke={item.color}
                    strokeWidth={0.95}
                    strokeOpacity={0.62}
                    strokeDasharray="2.5 2.5"
                    pointerEvents="none"
                  />
                ))}

              {/* Flow direction arrows layer (above lines, strictly collision-free) */}
              {chartLayout.placedProcessArrows.map((item, idx) => (
                <g
                  key={`arrow-${item.id}-${idx}`}
                  data-chart-arrow={item.id}
                  data-flow-arrow={item.id}
                  data-process-id={item.id}
                  data-arrow-kind={item.kind}
                  data-arrow-placement={item.arrow.placement}
                  data-arrow-angle={item.arrow.angleDeg.toFixed(1)}
                  data-arrow-scale={item.arrow.scale.toFixed(2)}
                  data-arrow-compact={item.arrow.compact ? 'true' : 'false'}
                  data-arrow-status="placed"
                  transform={`translate(${item.arrow.x.toFixed(1)},${item.arrow.y.toFixed(1)}) rotate(${item.arrow.angleDeg.toFixed(1)}) scale(${item.arrow.scale.toFixed(2)})`}
                  pointerEvents="none"
                >
                  <polygon
                    points="-6.0,-4.4 6.4,0 -6.0,4.4 -3.4,0"
                    fill={item.color}
                    fillOpacity={item.dim ? 0.86 : 1}
                    stroke="var(--adw-card-bg)"
                    strokeWidth={item.kind === 'isentropic' ? 2.0 : 2.2}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  />
                </g>
              ))}

              {/* Leader lines only for labels shifted significantly to prevent collision */}
              {chartLayout.placedLabels
                .filter((l) => l.needsLeader)
                .map((l) => (
                  <line
                    key={`leader-${l.id}`}
                    x1={l.anchorX.toFixed(1)}
                    y1={l.anchorY.toFixed(1)}
                    x2={l.leaderEndX.toFixed(1)}
                    y2={l.leaderEndY.toFixed(1)}
                    stroke="var(--adw-fg-subtle)"
                    strokeWidth={0.9}
                    strokeOpacity={0.75}
                    pointerEvents="none"
                  />
                ))}

              {/* State markers: fixed-geometry visuals (pointerEvents=none) + fixed transparent hitboxes */}
              {chartLayout.markerCoords.map(({ pt, cx, cy, isIsentropic }) => {
                const isSelected = selectedPointId === pt.id || activePointIds.includes(pt.id);
                const isHovered = hoveredPointId === pt.id;
                const isHighlighted = isSelected || isHovered;
                const lbl = chartLayout.labelById.get(pt.id);
                return (
                  <g
                    key={pt.id}
                    data-chart-point={pt.id}
                    data-point-kind={pt.kind ?? 'thermodynamic'}
                    data-marker-kind={isIsentropic ? 'isentropic-diamond' : 'real-circle'}
                    data-selected={isSelected ? 'true' : 'false'}
                    data-hovered={isHovered ? 'true' : 'false'}
                  >
                    <g pointerEvents="none" aria-hidden="true">
                      {isHighlighted && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={10}
                          fill="var(--adw-accent)"
                          fillOpacity={isSelected ? 0.24 : 0.14}
                        />
                      )}
                      {isIsentropic ? (
                        <polygon
                          points={`${cx},${cy - 5.6} ${cx + 5.6},${cy} ${cx},${cy + 5.6} ${cx - 5.6},${cy}`}
                          fill="var(--adw-card-bg)"
                          stroke={isHighlighted ? 'var(--adw-accent)' : 'var(--adw-fg-muted)'}
                          strokeWidth={2.0}
                          strokeLinejoin="round"
                        />
                      ) : (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={5.5}
                          fill={isHighlighted ? 'var(--adw-accent)' : 'var(--adw-orange)'}
                          stroke="var(--adw-card-bg)"
                          strokeWidth={1.8}
                        />
                      )}
                      {lbl && (
                        <text
                          data-chart-label={pt.id}
                          x={lbl.x.toFixed(1)}
                          y={lbl.y.toFixed(1)}
                          textAnchor={lbl.textAnchor}
                          fill={
                            isHighlighted
                              ? 'var(--adw-accent-text)'
                              : isIsentropic
                                ? 'var(--adw-fg-muted)'
                                : 'var(--adw-fg)'
                          }
                          stroke="var(--adw-card-bg)"
                          strokeWidth={3.2}
                          paintOrder="stroke"
                          className="font-mono text-[11px] font-bold"
                        >
                          {pt.id}
                        </text>
                      )}
                    </g>
                    <circle
                      data-chart-hitbox={pt.id}
                      cx={cx}
                      cy={cy}
                      r={13}
                      fill="transparent"
                      pointerEvents="all"
                      className={onSelectPoint || onHoverPoint ? 'cursor-pointer' : undefined}
                      role="button"
                      tabIndex={0}
                      aria-label={
                        isIsentropic
                          ? `Referência isentrópica ideal ${pt.id} — ${pt.label}`
                          : `Ponto de estado ${pt.id} — ${pt.label}`
                      }
                      aria-pressed={isSelected}
                      onMouseDown={(e) => e.stopPropagation()}
                      onPointerEnter={() => onHoverPoint?.(pt.id)}
                      onPointerLeave={() => onHoverPoint?.(null)}
                      onFocus={() => onHoverPoint?.(pt.id)}
                      onBlur={() => onHoverPoint?.(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPoint?.(selectedPointId === pt.id ? null : pt.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectPoint?.(selectedPointId === pt.id ? null : pt.id);
                        }
                      }}
                    />
                  </g>
                );
              })}
            </g>

            {dragBox && !dragBox.isPan && (
              <rect
                x={Math.min(dragBox.startX, dragBox.curX)}
                y={Math.min(dragBox.startY, dragBox.curY)}
                width={Math.abs(dragBox.curX - dragBox.startX)}
                height={Math.abs(dragBox.curY - dragBox.startY)}
                fill="var(--adw-accent)"
                fillOpacity={0.14}
                stroke="var(--adw-accent)"
                strokeWidth={1.4}
                strokeDasharray="4 2"
                pointerEvents="none"
              />
            )}

            {probe && !dragBox && (
              <g pointerEvents="none">
                <line
                  x1={probe.svgX}
                  y1={PAD.top}
                  x2={probe.svgX}
                  y2={PAD.top + PLOT_H}
                  stroke="var(--adw-fg-subtle)"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
                <line
                  x1={PAD.left}
                  y1={probe.svgY}
                  x2={PAD.left + PLOT_W}
                  y2={probe.svgY}
                  stroke="var(--adw-fg-subtle)"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
              </g>
            )}
          </g>

          <rect
            x={PAD.left}
            y={PAD.top}
            width={PLOT_W}
            height={PLOT_H}
            fill="none"
            stroke="var(--adw-border)"
            strokeWidth={1.2}
          />

          <text
            x={PAD.left + PLOT_W / 2}
            y={H - 12}
            textAnchor="middle"
            fill="var(--adw-fg-muted)"
            className="text-xs font-medium"
          >
            {mode === 'ph' ? `Entalpia específica h [${hUnit}]` : `Entropia específica s [${sUnit}]`}
          </text>
          <text
            x={18}
            y={PAD.top + PLOT_H / 2}
            textAnchor="middle"
            transform={`rotate(-90 18 ${PAD.top + PLOT_H / 2})`}
            fill="var(--adw-fg-muted)"
            className="text-xs font-medium"
          >
            {mode === 'ph'
              ? `Pressão ${pressureBasis === 'gauge' ? 'manométrica' : 'absoluta'} P [${pUnit}] (esc. log)`
              : `Temperatura T [${tUnit}]`}
          </text>
        </svg>

        <div
          className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono tabular-nums"
          style={{ borderTop: '1px solid var(--adw-hairline)', color: 'var(--adw-fg-muted)' }}
        >
          {probe ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                {probe.phaseText}
              </span>
              {probe.P_bar !== undefined && (
                <span>
                  P = {convertPressureFromBar(probe.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 1 : 2)} {pUnit}
                </span>
              )}
              {probe.T_C !== undefined && (
                <span>
                  T = {convertTempFromC(probe.T_C, unitSystem).value.toFixed(1)} {tUnit}
                </span>
              )}
              {probe.h !== undefined && (
                <span>
                  h = {convertEnthalpyFromKJkg(probe.h, unitSystem, datumOffset.hOffsetKJkg).value.toFixed(1)} {hUnit}
                </span>
              )}
              {probe.s !== undefined && (
                <span>
                  s = {convertEntropyFromKJkgK(probe.s, unitSystem, datumOffset.sOffsetKJkgK).value.toFixed(3)} {sUnit}
                </span>
              )}
            </div>
          ) : (
            <span className="font-sans text-[11.5px]">
              Passe o cursor para ler o estado · Arraste uma área para ampliar (Shift+arraste move, duplo clique reseta).
            </span>
          )}
          <div className="flex flex-wrap items-center gap-3 text-[11px] adw-no-print">
            <button
              type="button"
              onClick={() => setShowLiquidLine((v) => !v)}
              className="inline-flex items-center gap-1.5 transition-opacity"
              style={{ opacity: showLiquidLine ? 1 : 0.4 }}
            >
              <span className="inline-block h-0.5 w-4" style={{ backgroundColor: 'var(--adw-accent-text)' }} />
              Líq. saturado (x=0)
            </button>
            <button
              type="button"
              onClick={() => setShowVaporLine((v) => !v)}
              className="inline-flex items-center gap-1.5 transition-opacity"
              style={{ opacity: showVaporLine ? 1 : 0.4 }}
            >
              <span className="inline-block h-0.5 w-4" style={{ backgroundColor: 'var(--adw-accent)' }} />
              Vap. saturado (x=1)
            </button>
            {cyclePoints.length > 0 && (
              <button
                type="button"
                onClick={() => setShowActiveCycle((v) => !v)}
                className="inline-flex items-center gap-1.5 transition-opacity"
                style={{ opacity: showActiveCycle ? 1 : 0.4 }}
              >
                <span className="inline-block h-0.5 w-4" style={{ backgroundColor: 'var(--adw-orange)' }} />
                Ciclo real
              </button>
            )}
            {cyclePoints.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <svg width="12" height="12" aria-hidden="true">
                  <circle cx="6" cy="6" r="4" fill="var(--adw-orange)" stroke="var(--adw-card-bg)" strokeWidth="1.2" />
                </svg>
                Estado real
              </span>
            )}
            {cyclePoints.some((p) => p.kind === 'isentropic-reference') && (
              <span className="inline-flex items-center gap-1.5">
                <svg width="12" height="12" aria-hidden="true">
                  <polygon points="6,1.2 10.8,6 6,10.8 1.2,6" fill="var(--adw-card-bg)" stroke="var(--adw-fg-muted)" strokeWidth="1.6" />
                </svg>
                Referência isentrópica ideal (losango)
              </span>
            )}
            {auxiliaryPaths.some((p) => p.type !== 'main' && p.type !== 'throttling') && (
              <button
                type="button"
                onClick={() => setShowAuxiliaryPaths((v) => !v)}
                className="inline-flex items-center gap-1.5 transition-opacity"
                style={{ opacity: showAuxiliaryPaths ? 1 : 0.4 }}
              >
                <span
                  className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                  style={{ borderColor: 'var(--adw-teal, #0d9488)' }}
                />
                {auxiliaryPaths.some((p) => p.type === 'economizer')
                  ? 'Sangria / Economizer'
                  : auxiliaryPaths.some((p) => p.type === 'flash-separation')
                    ? 'Separação flash / fases'
                    : 'Ramificação / expansão'}
              </button>
            )}
            {auxiliaryPaths.some((p) => p.type === 'mixing' || p.id === 'flash-intercool-2-3') && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-4 border-t-2 border-dotted"
                  style={{ borderColor: 'var(--adw-purple)' }}
                />
                {auxiliaryPaths.some((p) => p.type === 'mixing')
                  ? 'Mistura (2+6v→3)'
                  : 'Resfr. interm. (2→3)'}
              </span>
            )}
            {isentropicPaths.length > 0 && (
              <button
                type="button"
                onClick={() => setShowIdealIsentropic((v) => !v)}
                className="inline-flex items-center gap-1.5 transition-opacity"
                style={{ opacity: showIdealIsentropic ? 1 : 0.4 }}
              >
                <span
                  className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                  style={{ borderColor: 'var(--adw-fg-muted)' }}
                />
                Isentrópica (s = cte)
              </button>
            )}
            {baselinePath.length > 0 && (
              <button
                type="button"
                onClick={() => setShowBaselineCycle((v) => !v)}
                className="inline-flex items-center gap-1.5 transition-opacity"
                style={{ opacity: showBaselineCycle ? 1 : 0.4 }}
              >
                <span
                  className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                  style={{ borderColor: 'var(--adw-purple)' }}
                />
                {baselineLabel ?? 'Referência'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
