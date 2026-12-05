import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  REFRIGERANTS,
  generateIsentropePh,
  generateIsobarTs,
  generateIsothermPh,
  generateSaturationDome,
  getStateFromPh,
} from '../thermo/refrigerants';
import { CycleStatePoint } from '../thermo/cycles';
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
  baselinePath?: DiagramCoordinate[];
  baselineLabel?: string;
  activePointId?: string | null;
  onSelectPoint?: (id: string | null) => void;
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
  baselinePath = [],
  baselineLabel,
  activePointId = null,
  onSelectPoint,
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
    [refrigerantId, coolpropTick]
  );
  const datumOffset = useMemo(
    () => getDatumOffset(refrigerantId, enthalpyDatum),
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
  }, [refrigerantId, showIsentropes, mode, dome, coolpropTick]);

  const isobarsTs = useMemo(() => {
    if (!showIsobars || mode !== 'ts') return [];
    const candidates = [0.5, 1, 2, 5, 10, 20, 40, 75, 100];
    const valid = candidates.filter((p) => p >= dome.pMin * 1.05 && p <= dome.pMax * 0.95);
    return valid.slice(0, 7).map((P_bar) => ({
      P_bar,
      pts: generateIsobarTs(refrigerantId, P_bar, dome.tMin, dome.tMax),
    }));
  }, [refrigerantId, showIsobars, mode, dome, coolpropTick]);

  const mapX = (val: number) =>
    PAD.left + ((val - activeRange.xMin) / Math.max(1e-6, activeRange.xMax - activeRange.xMin)) * PLOT_W;

  const mapY = (val: number) => {
    const yCoord = mode === 'ph' ? Math.log10(Math.max(dome.pMin * 0.2, val)) : val;
    return (
      PAD.top +
      PLOT_H -
      ((yCoord - activeRange.yMin) / Math.max(1e-6, activeRange.yMax - activeRange.yMin)) * PLOT_H
    );
  };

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
  }, [dome, mode, activeRange]);

  const vaporPath = useMemo(() => {
    const cx = mapX(mode === 'ph' ? dome.criticalPoint.h : dome.criticalPoint.s);
    const cy = mapY(mode === 'ph' ? dome.criticalPoint.P_bar : dome.criticalPoint.T_C);
    const pts = [...dome.points].reverse().map((pt) => {
      const x = mapX(mode === 'ph' ? pt.hg : pt.sg);
      const y = mapY(mode === 'ph' ? pt.P_bar : pt.T_C);
      return `L${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return [`M${cx.toFixed(1)},${cy.toFixed(1)}`, ...pts].join(' ');
  }, [dome, mode, activeRange]);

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
  }, [dome, mode, showQuality, activeRange]);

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

  const toSvgPath = (coords: DiagramCoordinate[]) =>
    coords
      .map((pt, idx) => {
        const x = mapX(mode === 'ph' ? pt.h : pt.s);
        const y = mapY(mode === 'ph' ? pt.P_bar : pt.T_C);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const cycleSvgPath = useMemo(
    () => (diagramPath.length ? toSvgPath(diagramPath) : ''),
    [diagramPath, mode, activeRange]
  );
  const baselineSvgPath = useMemo(
    () => (baselinePath.length ? toSvgPath(baselinePath) : ''),
    [baselinePath, mode, activeRange]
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
      setProbe(null);
      return;
    }

    const coords = unmap(svgX, svgY);
    if (mode === 'ph' && coords.h !== undefined && coords.P_bar !== undefined) {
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
        svgX,
        svgY,
        h: coords.h,
        P_bar: coords.P_bar,
        T_C: st.T_C,
        phaseText: phaseLabel,
      });
    } else if (coords.s !== undefined && coords.T_C !== undefined) {
      setProbe({
        svgX,
        svgY,
        s: coords.s,
        T_C: coords.T_C,
        phaseText: 'Coordenada T–s',
      });
    }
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
            setProbe(null);
            setDragBox(null);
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
              const labelVisible =
                labelPt &&
                lx > PAD.left + 8 &&
                lx < PAD.left + PLOT_W - 44 &&
                ly > PAD.top + 14 &&
                ly < PAD.top + PLOT_H - 10;
              const sDisp = convertEntropyFromKJkgK(isen.sVal, unitSystem, datumOffset.sOffsetKJkgK).value;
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
              x={critX > PAD.left + PLOT_W * 0.58 ? critX - 8 : critX + 7}
              y={critY - 5}
              textAnchor={critX > PAD.left + PLOT_W * 0.58 ? 'end' : 'start'}
              fill="var(--adw-fg)"
              className="font-mono text-[10px] font-semibold"
            >
              P<tspan dy="2" fontSize="7.5">crit</tspan>
              <tspan dy="-2">
                {' '}
                ({critTDisp.value.toFixed(1)} {tUnit} /{' '}
                {critPDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} {critPDisp.unit})
              </tspan>
            </text>

            {baselineSvgPath && showBaselineCycle && (
              <path
                d={baselineSvgPath}
                fill="none"
                stroke="var(--adw-purple)"
                strokeWidth={2.0}
                strokeDasharray="6 4"
                strokeOpacity={0.8}
                strokeLinejoin="round"
              />
            )}

            {cycleSvgPath && showActiveCycle && (
              <path
                d={cycleSvgPath}
                fill="none"
                stroke="var(--adw-orange)"
                strokeWidth={2.6}
                strokeLinejoin="round"
              />
            )}

            {showActiveCycle &&
              cyclePoints.map((pt) => {
                const cx = mapX(mode === 'ph' ? pt.state.h : pt.state.s);
                const cy = mapY(mode === 'ph' ? pt.state.P_bar : pt.state.T_C);
                const isIsentropic = pt.id.startsWith('2s');
                const isSelected = activePointId === pt.id;
                return (
                  <g
                    key={pt.id}
                    className={onSelectPoint ? 'cursor-pointer' : undefined}
                    onMouseEnter={() => onSelectPoint?.(pt.id)}
                    onMouseLeave={() => onSelectPoint?.(null)}
                  >
                    {isSelected && (
                      <circle cx={cx} cy={cy} r={10} fill="var(--adw-accent)" fillOpacity={0.22} />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 7 : isIsentropic ? 4 : 5.5}
                      fill={isIsentropic ? 'var(--adw-card-bg)' : isSelected ? 'var(--adw-accent)' : 'var(--adw-orange)'}
                      stroke={isIsentropic ? 'var(--adw-fg-muted)' : 'var(--adw-card-bg)'}
                      strokeWidth={1.8}
                    />
                    <text
                      x={cx + 8}
                      y={cy - 6}
                      fill={isSelected ? 'var(--adw-accent-text)' : 'var(--adw-fg)'}
                      className="font-mono text-[11px] font-bold"
                    >
                      {pt.id}
                    </text>
                  </g>
                );
              })}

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
              />
            )}

            {probe && !dragBox && (
              <g>
                <line
                  x1={probe.svgX}
                  y1={PAD.top}
                  x2={probe.svgX}
                  y2={PAD.top + PLOT_H}
                  stroke="var(--adw-fg-subtle)"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />
                <line
                  x1={PAD.left}
                  y1={probe.svgY}
                  x2={PAD.left + PLOT_W}
                  y2={probe.svgY}
                  stroke="var(--adw-fg-subtle)"
                  strokeWidth={1}
                  strokeDasharray="4 3"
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
                Ciclo ativo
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
