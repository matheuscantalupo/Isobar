import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Download, Pin, PinOff, RotateCcw, Trash2, Upload } from 'lucide-react';
import { GWP_METHODOLOGY_NOTE, REFRIGERANT_LIST, REFRIGERANTS } from '../thermo/refrigerants';
import {
  CycleArchitecture,
  CycleInput,
  SUBCRITICAL_MARGIN_K,
  screenRefrigerantsCycle,
  solveCycle,
} from '../thermo/cycles';
import { useEngineering } from '../context/EngineeringContext';
import {
  convertEnthalpyFromKJkg,
  convertEntropyFromKJkgK,
  convertMassFlowFromKgH,
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  convertVolFlowFromM3H,
  downloadCsvFile,
  downloadJsonFile,
  getDatumOffset,
  getPressureUnitLabel,
} from '../thermo/units';
import { DiagramCoordinate, DiagramMode, ThermoChart } from './ThermoChart';
import { CycleSchematic } from './CycleSchematic';
import { Sym } from './MathText';
import {
  AdwBanner,
  AdwComboRow,
  AdwMetricTile,
  AdwPreferencesGroup,
  AdwSelect,
  AdwSliderRow,
  AdwUnitSpinRow,
  AdwViewSwitcher,
} from './AdwWidgets';

interface PresetSpec {
  id: string;
  label: string;
  config: CycleInput;
}

interface BaselineSnapshot {
  label: string;
  refrigerantId: string;
  copCooling: number;
  shaftPowerKW: number;
  dischargeTempC: number;
  diagramPath: DiagramCoordinate[];
}

const PRESETS: PresetSpec[] = [
  {
    id: 'commercial',
    label: 'Comercial (-10 / 40 °C)',
    config: {
      refrigerantId: 'R134a',
      architecture: 'single',
      tEvapC: -10,
      tCondC: 40,
      pGasCoolerBar: 95,
      superheatK: 7,
      suctionLineSuperheatK: 3,
      subcoolK: 3,
      ihxEffectiveness: 0.5,
      etaIsentropic: 0.72,
      etaVolumetric: 0.82,
      etaMechElec: 0.9,
      coolingCapacityKW: 25,
      htRefrigerantId: 'R134a',
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      recirculationRatio: 3,
      pumpDeltaPBar: 1.2,
      pumpEfficiency: 0.55,
    },
  },
  {
    id: 'freezer',
    label: '2 Estágios NH₃ (-35 / 35 °C)',
    config: {
      refrigerantId: 'R717',
      architecture: 'two_stage',
      tEvapC: -35,
      tCondC: 35,
      pGasCoolerBar: 95,
      superheatK: 5,
      suctionLineSuperheatK: 2,
      subcoolK: 3,
      ihxEffectiveness: 0.5,
      etaIsentropic: 0.74,
      etaVolumetric: 0.84,
      etaMechElec: 0.92,
      coolingCapacityKW: 120,
      htRefrigerantId: 'R717',
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      recirculationRatio: 3.5,
      pumpDeltaPBar: 1.4,
      pumpEfficiency: 0.55,
    },
  },
  {
    id: 'cascade',
    label: 'Cascata CO₂ / NH₃ (-42 / 35 °C)',
    config: {
      refrigerantId: 'R744',
      htRefrigerantId: 'R717',
      architecture: 'cascade',
      tEvapC: -42,
      tCondC: 35,
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      pGasCoolerBar: 95,
      superheatK: 5,
      suctionLineSuperheatK: 2,
      subcoolK: 3,
      ihxEffectiveness: 0.5,
      etaIsentropic: 0.73,
      etaVolumetric: 0.84,
      etaMechElec: 0.91,
      coolingCapacityKW: 85,
      recirculationRatio: 3,
      pumpDeltaPBar: 1.2,
      pumpEfficiency: 0.55,
    },
  },
  {
    id: 'co2',
    label: 'CO₂ Transcrítico (-8 / 95 bar)',
    config: {
      refrigerantId: 'R744',
      architecture: 'transcritical',
      tEvapC: -8,
      tCondC: 36,
      pGasCoolerBar: 95,
      superheatK: 6,
      suctionLineSuperheatK: 2,
      subcoolK: 0,
      ihxEffectiveness: 0.55,
      etaIsentropic: 0.71,
      etaVolumetric: 0.85,
      etaMechElec: 0.9,
      coolingCapacityKW: 45,
      htRefrigerantId: 'R134a',
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      recirculationRatio: 3,
      pumpDeltaPBar: 1.2,
      pumpEfficiency: 0.55,
    },
  },
  {
    id: 'flooded',
    label: 'Inundado Bomba NH₃ (-20 °C)',
    config: {
      refrigerantId: 'R717',
      architecture: 'flooded',
      tEvapC: -20,
      tCondC: 35,
      pGasCoolerBar: 95,
      superheatK: 0,
      suctionLineSuperheatK: 1,
      subcoolK: 2,
      ihxEffectiveness: 0.5,
      etaIsentropic: 0.75,
      etaVolumetric: 0.85,
      etaMechElec: 0.92,
      coolingCapacityKW: 150,
      htRefrigerantId: 'R134a',
      tCascadeEvapC: -10,
      cascadeDeltaTK: 5,
      recirculationRatio: 3.5,
      pumpDeltaPBar: 1.4,
      pumpEfficiency: 0.55,
    },
  },
];

const ARCH_OPTIONS: Array<{ value: CycleArchitecture; label: string }> = [
  { value: 'single', label: '1 Estágio (Simples)' },
  { value: 'ihx', label: '1 Estágio + Trocador Interno (IHX)' },
  { value: 'two_stage', label: '2 Estágios (Flash Tank)' },
  { value: 'two_stage_subcooler', label: '2 Estágios (Subresfriador / Economizer)' },
  { value: 'cascade', label: 'Ciclo em Cascata (BT / AT)' },
  { value: 'flooded', label: 'Evaporador Inundado (Bomba)' },
  { value: 'transcritical', label: 'Transcrítico (Gas Cooler)' },
];

const SCREENING_GROUPS: Record<string, { label: string; ids: string[] }> = {
  commercial: {
    label: 'Refrigeração Comercial / Baixo GWP',
    ids: ['R134a', 'R404A', 'R448A', 'R449A', 'R452A', 'R407F', 'R290', 'R1234yf'],
  },
  ac_chiller: {
    label: 'Climatização / Chillers / R22 Retrofit',
    ids: ['R22', 'R410A', 'R32', 'R454B', 'R407C', 'R513A', 'R1234ze', 'R290'],
  },
  industrial: {
    label: 'Industrial / Alta Temperatura',
    ids: ['R717', 'R744', 'R1270', 'R290', 'R600a', 'R1233zd', 'R245fa'],
  },
};

export const CycleModule: React.FC = () => {
  const {
    unitSystem,
    siPressureUnit,
    pressureBasis,
    enthalpyDatum,
    savedScenarios,
    saveScenario,
    deleteScenario,
    importScenariosDetailed,
    coolpropStatus,
    coolpropTick,
    setActiveTab,
    cycleSeed,
    sendToPiping,
    sendToValve,
    sendToHx,
  } = useEngineering();

  const [viewMode, setViewMode] = useState<'simulate' | 'compare'>('simulate');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('commercial');
  const [input, setInput] = useState<CycleInput>(PRESETS[0].config);
  const [diagramMode, setDiagramMode] = useState<DiagramMode>('ph');
  const [showIsotherms, setShowIsotherms] = useState(true);
  const [cascadeLoop, setCascadeLoop] = useState<'lt' | 'ht'>('lt');
  const [screenGroup, setScreenGroup] = useState<string>('commercial');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [hoveredPointId, setHoveredPointId] = useState<string | null>(null);
  const [activeStepPointIds, setActiveStepPointIds] = useState<string[]>([]);
  const [baseline, setBaseline] = useState<BaselineSnapshot | null>(null);
  const [scenariosOpen, setScenariosOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [archNotice, setArchNotice] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!cycleSeed) return;
    setSelectedPresetId('custom');
    setViewMode('simulate');
    setInput((prev) =>
      cycleSeed.fullConfig
        ? { ...cycleSeed.fullConfig }
        : {
            ...prev,
            ...(cycleSeed.coolingCapacityKW !== undefined
              ? { coolingCapacityKW: Number(Math.max(0.5, cycleSeed.coolingCapacityKW).toFixed(2)) }
              : {}),
            ...(cycleSeed.tEvapC !== undefined ? { tEvapC: cycleSeed.tEvapC } : {}),
            ...(cycleSeed.tCondC !== undefined ? { tCondC: cycleSeed.tCondC } : {}),
          }
    );
  }, [cycleSeed]);

  const deferredInput = useDeferredValue(input);
  const spec = REFRIGERANTS[deferredInput.refrigerantId];
  const tCritC = spec.Tc - 273.15;
  const result = useMemo(
    () => solveCycle(deferredInput),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [deferredInput, coolpropTick]
  );

  // Compute multi-fluid screening ONLY when the comparison tab is active
  const screeningRows = useMemo(
    () =>
      viewMode === 'compare'
        ? screenRefrigerantsCycle(
            deferredInput,
            Array.from(new Set([deferredInput.refrigerantId, ...SCREENING_GROUPS[screenGroup].ids]))
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [viewMode, deferredInput, screenGroup, coolpropTick]
  );

  const update = <K extends keyof CycleInput>(key: K, value: CycleInput[K]) => {
    setSelectedPresetId('custom');
    setInput((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (id: string) => {
    const found = PRESETS.find((p) => p.id === id);
    if (!found) return;
    setSelectedPresetId(found.id);
    setArchNotice(null);
    setInput(found.config);
    setSelectedPointId(null);
    setHoveredPointId(null);
  };

  const toggleBaseline = () => {
    if (baseline) {
      setBaseline(null);
      return;
    }
    const tEv = convertTempFromC(deferredInput.tEvapC, unitSystem).value.toFixed(0);
    const tCd = convertTempFromC(deferredInput.tCondC, unitSystem).value.toFixed(0);
    const tU = unitSystem === 'IP' ? '°F' : '°C';
    setBaseline({
      label: `${deferredInput.refrigerantId} (${tEv}/${tCd} ${tU})`,
      refrigerantId: deferredInput.refrigerantId,
      copCooling: result.copCooling,
      shaftPowerKW: result.compressorShaftPowerKW + result.pumpPowerKW,
      dischargeTempC: result.dischargeTempC,
      diagramPath: result.diagramPath,
    });
  };

  const handleSaveScenario = (e: React.FormEvent) => {
    e.preventDefault();
    const tEv = convertTempFromC(input.tEvapC, unitSystem).value.toFixed(0);
    const tCd = convertTempFromC(input.tCondC, unitSystem).value.toFixed(0);
    const tU = unitSystem === 'IP' ? '°F' : '°C';
    const defaultName = `${input.refrigerantId} (${tEv}/${tCd} ${tU})`;
    saveScenario(scenarioName.trim() || defaultName, input);
    setScenarioName('');
  };

  const isCascadeHtView = Boolean(result.cascadeSummary && cascadeLoop === 'ht');
  const activeDiagramRefId =
    isCascadeHtView && result.cascadeSummary
      ? result.cascadeSummary.htRefrigerantId
      : deferredInput.refrigerantId;
  const activeDiagramPath =
    isCascadeHtView && result.cascadeSummary
      ? result.cascadeSummary.htDiagramPath
      : result.diagramPath;
  const activeAuxiliaryPaths =
    isCascadeHtView && result.cascadeSummary
      ? result.cascadeSummary.htAuxiliaryPaths
      : result.auxiliaryPaths;
  const activeTablePoints = useMemo(() => {
    if (isCascadeHtView && result.cascadeSummary) {
      return result.cascadeSummary.htPoints.map((pt) => {
        const mappedId = `${pt.id}H`;
        return {
          ...pt,
          id: mappedId,
          label: pt.label.replace(new RegExp(`^${pt.id}\\b`), mappedId) + ' (AT)',
        };
      });
    }
    return result.points;
  }, [isCascadeHtView, result.cascadeSummary, result.points]);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.scenarios) ? parsed.scenarios : null;
      const report = importScenariosDetailed(list);
      if (report.valid.length > 0) {
        const extra = [
          report.skipped > 0 ? `${report.skipped} ignorado(s)` : '',
          report.deduplicatedIds > 0 ? `${report.deduplicatedIds} ID(s) renomeado(s)` : '',
        ]
          .filter(Boolean)
          .join(', ');
        setImportNotice(
          `${report.valid.length} cenário(s) importado(s)${extra ? ` (${extra})` : ''}.`
        );
      } else {
        setImportNotice(
          report.errors[0] ?? 'Nenhum cenário válido encontrado no arquivo JSON.'
        );
      }
    } catch {
      setImportNotice('Arquivo JSON inválido ou malformado.');
    }
  };

  const pUnitLabel = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);
  const pDecimals = unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 2;

  const handleExportPointsCsv = () => {
    const pUnit = pUnitLabel;
    const tUnit = unitSystem === 'IP' ? '°F' : '°C';
    const hUnit = unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg';
    const sUnit = unitSystem === 'IP' ? 'BTU/(lb·R)' : 'kJ/(kg·K)';
    const activeDatum = getDatumOffset(activeDiagramRefId, enthalpyDatum);

    const vUnit = unitSystem === 'IP' ? 'ft3/lb' : 'm3/kg';
    const vFactor = unitSystem === 'IP' ? 16.018463 : 1;

    const exp = downloadCsvFile(
      `isobar-ciclo-${activeDiagramRefId}${isCascadeHtView ? '-AT' : ''}.csv`,
      ['ID', 'Ponto', `P [${pUnit}]`, `T [${tUnit}]`, `h [${hUnit}]`, `s [${sUnit}]`, `v [${vUnit}]`, 'Fase'],
      activeTablePoints.map((pt) => [
        pt.id,
        pt.label,
        convertPressureFromBar(pt.state.P_bar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 1 : 3),
        convertTempFromC(pt.state.T_C, unitSystem).value.toFixed(2),
        convertEnthalpyFromKJkg(pt.state.h, unitSystem, activeDatum.hOffsetKJkg).value.toFixed(2),
        convertEntropyFromKJkgK(pt.state.s, unitSystem, activeDatum.sOffsetKJkgK).value.toFixed(4),
        (pt.state.v * vFactor).toFixed(unitSystem === 'IP' ? 3 : 5),
        pt.state.phase === 'saturated' && pt.state.x !== null
          ? `Bifásico x=${(pt.state.x * 100).toFixed(1)}%`
          : pt.state.phase,
      ])
    );
    if (!exp.ok) setImportNotice(exp.error ?? 'Falha ao exportar CSV.');
  };

  const handleExportScreeningCsv = () => {
    const pUnit = pUnitLabel;
    const tUnit = unitSystem === 'IP' ? '°F' : '°C';
    const exp = downloadCsvFile(
      `isobar-retrofit-${screenGroup}.csv`,
      ['Fluido', 'Status', 'Arq. Efetiva', 'Segurança', 'GWP (100 anos)', 'Fonte GWP', `P_evap [${pUnit}]`, `P_cond [${pUnit}]`, 'COP', 'COP Rel [%]', 'Cap Vol [kJ/m3]', 'Cap Rel [%]', `T_desc [${tUnit}]`],
      screeningRows.map((r) => [
        r.refrigerantId,
        r.statusLabel,
        r.effectiveArchitecture,
        r.safetyClass,
        r.gwp,
        r.gwpSource,
        r.pEvapBar !== null ? convertPressureFromBar(r.pEvapBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals) : 'N/D',
        r.pCondBar !== null ? convertPressureFromBar(r.pCondBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals) : 'N/D',
        r.copCooling !== null ? r.copCooling.toFixed(2) : 'N/D',
        r.relativeCopPct !== null ? r.relativeCopPct.toFixed(0) : 'N/D',
        r.volumetricCapacityKJm3 !== null ? r.volumetricCapacityKJm3.toFixed(0) : 'N/D',
        r.relativeCapacityPct !== null ? r.relativeCapacityPct.toFixed(0) : 'N/D',
        r.dischargeTempC !== null ? convertTempFromC(r.dischargeTempC, unitSystem).value.toFixed(1) : 'N/D',
      ])
    );
    if (!exp.ok) setImportNotice(exp.error ?? 'Falha ao exportar CSV.');
  };

  const totalShaftPower = convertPowerFromKW(
    result.totalShaftPowerKW ?? result.compressorShaftPowerKW + result.pumpPowerKW,
    unitSystem
  );
  const elecPowerDisp = convertPowerFromKW(
    result.totalElecPowerKW ?? result.compressorElecPowerKW,
    unitSystem
  );
  const qCondDisp = convertPowerFromKW(result.condenserHeatKW, unitSystem);
  const pumpPowerDisp = convertPowerFromKW(result.pumpPowerKW, unitSystem);
  const dischargeTDisp = convertTempFromC(result.dischargeTempC, unitSystem);
  const massFlowDisp = convertMassFlowFromKgH(result.massFlowKgS * 3600, unitSystem);
  const volFlowDisp = convertVolFlowFromM3H(result.sweptVolumeM3H, unitSystem);
  const pEvapDisp = convertPressureFromBar(result.pEvapBar, unitSystem, pressureBasis, siPressureUnit);
  const pCondDisp = convertPressureFromBar(result.pCondBar, unitSystem, pressureBasis, siPressureUnit);
  const pInterDisp = result.pInterBar ? convertPressureFromBar(result.pInterBar, unitSystem, pressureBasis, siPressureUnit) : null;
  const critPDisp = convertPressureFromBar(spec.Pc, unitSystem, pressureBasis, siPressureUnit);
  const critTDisp = convertTempFromC(tCritC, unitSystem);

  const copDelta = baseline ? result.copCooling - baseline.copCooling : 0;
  const powerDeltaPct =
    baseline && baseline.shaftPowerKW > 0
      ? ((result.compressorShaftPowerKW + result.pumpPowerKW - baseline.shaftPowerKW) / baseline.shaftPowerKW) * 100
      : 0;

  return (
    <div className="space-y-5">
      {/* GNOME 51 Contextual Sub-View Bar & Compact Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 adw-no-print">
        <AdwViewSwitcher
          value={viewMode}
          onChange={(v) => setViewMode(v as 'simulate' | 'compare')}
          items={[
            { id: 'simulate', label: 'Simulador do Ciclo' },
            { id: 'compare', label: 'Comparação & Retrofit de Fluidos' },
          ]}
        />

        <div className="relative flex flex-wrap items-center gap-2">
          <AdwSelect
            ariaLabel="Cenário predefinido"
            value={selectedPresetId}
            onChange={(v) => applyPreset(v)}
            options={[
              ...(selectedPresetId === 'custom'
                ? [{ value: 'custom', label: 'Personalizado' }]
                : []),
              ...PRESETS.map((p) => {
                const tE = Math.round(convertTempFromC(p.config.tEvapC, unitSystem).value);
                const tC = Math.round(convertTempFromC(p.config.tCondC, unitSystem).value);
                const tUnitLabel = unitSystem === 'IP' ? '°F' : '°C';
                if (p.id === 'co2') {
                  const pDisp = convertPressureFromBar(
                    p.config.pGasCoolerBar,
                    unitSystem,
                    pressureBasis,
                    siPressureUnit
                  );
                  return {
                    value: p.id,
                    label: `CO₂ Transcrítico (${tE} ${tUnitLabel} / ${Math.round(pDisp.value)} ${pDisp.unit})`,
                  };
                }
                if (p.id === 'flooded') {
                  return {
                    value: p.id,
                    label: `Inundado Bomba NH₃ (${tE} ${tUnitLabel})`,
                  };
                }
                const prefix =
                  p.id === 'commercial'
                    ? 'Comercial'
                    : p.id === 'freezer'
                      ? '2 Estágios NH₃'
                      : 'Cascata CO₂ / NH₃';
                return {
                  value: p.id,
                  label: `${prefix} (${tE} / ${tC} ${tUnitLabel})`,
                };
              }),
            ]}
          />

          <button
            type="button"
            onClick={toggleBaseline}
            data-testid="btn-pin-reference"
            data-state={baseline ? 'active' : 'idle'}
            aria-pressed={Boolean(baseline)}
            className="adw-pin-btn"
          >
            {baseline ? <PinOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Pin className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{baseline ? 'Limpar Referência' : 'Fixar Referência'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setScenariosOpen((v) => !v)}
              data-testid="btn-saved-scenarios"
              data-state={scenariosOpen ? 'open' : 'idle'}
              aria-expanded={scenariosOpen}
              className={`adw-saved-btn ${scenariosOpen ? 'relative z-40' : ''}`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salvos ({savedScenarios.length})</span>
            </button>

            {scenariosOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setScenariosOpen(false)} aria-hidden="true" />
                <div
                  className="absolute right-0 top-10 z-40 w-80 rounded-xl p-3"
                  style={{
                    backgroundColor: 'var(--adw-popover-bg)',
                    boxShadow: 'var(--adw-shadow-popover)',
                  }}
                >
                  <form onSubmit={handleSaveScenario} className="flex gap-1.5">
                    <input
                      type="text"
                      value={scenarioName}
                      onChange={(e) => setScenarioName(e.target.value)}
                      placeholder={`${input.refrigerantId} (${convertTempFromC(input.tEvapC, unitSystem).value.toFixed(0)}/${convertTempFromC(input.tCondC, unitSystem).value.toFixed(0)} ${dischargeTDisp.unit})`}
                      className="adw-input-inline min-w-0 flex-1"
                    />
                    <button
                      type="submit"
                      className="rounded-lg px-2.5 py-1 text-[12px] font-semibold"
                      style={{ backgroundColor: 'var(--adw-accent)', color: '#ffffff' }}
                    >
                      Salvar
                    </button>
                  </form>

                  <div className="mt-2.5 max-h-52 space-y-1 overflow-y-auto">
                    {savedScenarios.length === 0 ? (
                      <p className="py-2 text-center text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                        Nenhum cenário salvo neste navegador ainda.
                      </p>
                    ) : (
                      savedScenarios.map((sc) => (
                        <div
                          key={sc.id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:opacity-90"
                          style={{ backgroundColor: 'var(--adw-card-alt)' }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPresetId('custom');
                              setInput(sc.config);
                              setScenariosOpen(false);
                            }}
                            className="min-w-0 flex-1 truncate text-left font-medium"
                            style={{ color: 'var(--adw-fg)' }}
                          >
                            {sc.name}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover cenário ${sc.name}`}
                            onClick={() => deleteScenario(sc.id)}
                            className="p-1 opacity-60 hover:opacity-100"
                            style={{ color: 'var(--adw-error)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div
                    className="mt-2.5 flex items-center justify-between gap-1.5 pt-2"
                    style={{ borderTop: '1px solid var(--adw-hairline)' }}
                  >
                    <button
                      type="button"
                      disabled={savedScenarios.length === 0}
                      onClick={() => {
                        const exp = downloadJsonFile('isobar-cenarios.json', {
                          app: 'Isobar',
                          version: 2,
                          exportedAt: new Date().toISOString(),
                          scenarios: savedScenarios,
                        });
                        setImportNotice(
                          exp.ok
                            ? `Backup exportado: ${exp.filename}`
                            : exp.error ?? 'Falha ao exportar JSON.'
                        );
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium disabled:opacity-40"
                      style={{ backgroundColor: 'var(--adw-card-alt)', color: 'var(--adw-fg)' }}
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>Exportar JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                      style={{ backgroundColor: 'var(--adw-card-alt)', color: 'var(--adw-fg)' }}
                    >
                      <Upload className="h-3 w-3" aria-hidden="true" />
                      <span>Importar JSON</span>
                    </button>
                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportJson}
                      className="hidden"
                    />
                  </div>
                  {importNotice && (
                    <div className="mt-1.5 text-center text-[11px]" style={{ color: 'var(--adw-accent-text)' }}>
                      {importNotice}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: GNOME Boxed-List Inspector + Stage */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 space-y-4 lg:w-[360px] adw-no-print">
          <AdwPreferencesGroup
            title="Fluido &amp; Arquitetura"
            description={
              <span>
                {spec.formula} · Segurança {spec.safetyClass} · GWP {spec.gwp} ·{' '}
                <Sym base="P" sub="crit" /> {critPDisp.value.toFixed(unitSystem === 'SI' && siPressureUnit === 'kPa' ? 0 : 1)} {critPDisp.unit} ({critTDisp.value.toFixed(1)}{' '}
                {critTDisp.unit}) · Motor: {result.engineLabel}
                {coolpropStatus.version ? ` (${coolpropStatus.version})` : ''}
              </span>
            }
            action={
              <button
                type="button"
                onClick={() => applyPreset('commercial')}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium"
                style={{ color: 'var(--adw-accent-text)' }}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Redefinir</span>
              </button>
            }
          >
            <AdwComboRow
              id="cycle-refrigerant"
              label={input.architecture === 'cascade' ? 'Fluido Etapa BT' : 'Fluido Refrigerante'}
              subtitle={`NBP ${convertTempFromC(spec.nbpC, unitSystem).value.toFixed(1)} ${dischargeTDisp.unit}`}
              value={input.refrigerantId}
              onChange={(id) => {
                setSelectedPresetId('custom');
                setArchNotice(null);
                setInput((prev) => {
                  const tcC = REFRIGERANTS[id] ? REFRIGERANTS[id].Tc - 273.15 : 999;
                  return {
                    ...prev,
                    refrigerantId: id,
                    architecture:
                      id === 'R744' &&
                      prev.tCondC >= tcC - SUBCRITICAL_MARGIN_K &&
                      prev.architecture !== 'cascade'
                        ? 'transcritical'
                        : prev.architecture,
                  };
                });
              }}
              options={REFRIGERANT_LIST.map((r) => ({
                value: r.id,
                label: `${r.id} (${r.safetyClass}, GWP ${r.gwp})`,
              }))}
            />
            <AdwComboRow
              id="cycle-arch"
              label="Arquitetura"
              value={input.architecture}
              onChange={(v) => {
                const arch = v as CycleArchitecture;
                setSelectedPresetId('custom');
                if (arch === 'transcritical' && input.refrigerantId !== 'R744') {
                  const pGc = input.pGasCoolerBar >= 75 ? input.pGasCoolerBar : 95;
                  setArchNotice(
                    `Arquitetura transcrítica requer CO₂ (R744): fluido ajustado explicitamente de ${input.refrigerantId} para R744 (P_gc = ${pGc} bar).`
                  );
                  setInput((prev) => ({
                    ...prev,
                    architecture: arch,
                    refrigerantId: 'R744',
                    pGasCoolerBar: pGc,
                  }));
                  return;
                }
                setArchNotice(null);
                setInput((prev) => {
                  if (arch === 'cascade') {
                    const curCasc = prev.tCascadeEvapC ?? -10;
                    const validCasc =
                      curCasc >= prev.tEvapC + 6 && curCasc <= prev.tCondC - 6
                        ? curCasc
                        : Math.round((prev.tEvapC + prev.tCondC) / 2);
                    return { ...prev, architecture: arch, tCascadeEvapC: validCasc };
                  }
                  return { ...prev, architecture: arch };
                });
              }}
              options={ARCH_OPTIONS}
            />
            {input.architecture === 'cascade' && (
              <AdwComboRow
                id="cycle-ht-ref"
                label="Fluido Etapa AT"
                subtitle="Circuito superior do cascata"
                value={input.htRefrigerantId ?? 'R134a'}
                onChange={(v) => update('htRefrigerantId', v)}
                options={REFRIGERANT_LIST.map((r) => ({
                  value: r.id,
                  label: `${r.id} (${r.safetyClass})`,
                }))}
              />
            )}
          </AdwPreferencesGroup>

          <AdwPreferencesGroup title="Regime Térmico &amp; Pressões">
            <AdwUnitSpinRow
              id="t-evap"
              quantity="temp"
              ariaLabel="Temperatura de Evaporação"
              label={
                <span>
                  <Sym base="T" sub="evap" /> (Evaporação)
                </span>
              }
              step={1}
              min={Math.max(-55, spec.minTempC)}
              max={25}
              value={input.tEvapC}
              onChange={(v) => update('tEvapC', v)}
            />
            <AdwUnitSpinRow
              id="t-cond"
              quantity="temp"
              ariaLabel="Temperatura de Condensação"
              label={
                result.isTranscritical ? (
                  <span>
                    <Sym base="T" sub="gc" /> (Saída Gas Cooler)
                  </span>
                ) : (
                  <span>
                    <Sym base="T" sub="cond" /> (Condensação)
                  </span>
                )
              }
              step={1}
              min={5}
              max={85}
              value={input.tCondC}
              onChange={(v) => update('tCondC', v)}
            />
            {input.architecture === 'cascade' && (
              <>
                <AdwUnitSpinRow
                  id="t-casc-evap"
                  quantity="temp"
                  label="T Evap. Cascata (AT)"
                  step={1}
                  min={input.tEvapC + 6}
                  max={input.tCondC - 6}
                  value={input.tCascadeEvapC ?? -10}
                  onChange={(v) => update('tCascadeEvapC', v)}
                />
                <AdwUnitSpinRow
                  id="casc-dt"
                  quantity="deltaT"
                  label="ΔT Trocador Cascata"
                  step={1}
                  min={2}
                  max={15}
                  value={input.cascadeDeltaTK ?? 5}
                  onChange={(v) => update('cascadeDeltaTK', v)}
                />
              </>
            )}
            {result.isTranscritical && (
              <AdwSliderRow
                id="p-gc"
                label="Pressão Gas Cooler"
                hint={{
                  title: 'Pressão ótima transcrítica',
                  body: 'Em CO₂ acima de 31 °C, pressão e temperatura são independentes. Pressão baixa reduz o salto entálpico no evaporador; pressão excessiva eleva o trabalho do compressor.',
                }}
                valueLabel={`${convertPressureFromBar(input.pGasCoolerBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(0)} ${pEvapDisp.unit}`}
                min={Math.ceil(spec.Pc + 4)}
                max={135}
                step={1}
                value={input.pGasCoolerBar}
                onChange={(v) => update('pGasCoolerBar', v)}
              />
            )}
            <AdwUnitSpinRow
              id="superheat"
              quantity="deltaT"
              label="Superaquecimento Útil"
              hint={{
                title: 'Superaquecimento na saída do evaporador',
                body: 'Garante vapor seco na válvula de expansão termostática/eletrônica (tipicamente 5 a 8 K), protegendo o compressor contra golpe de líquido.',
              }}
              step={1}
              min={0}
              max={30}
              value={input.superheatK}
              onChange={(v) => update('superheatK', v)}
            />
            <AdwUnitSpinRow
              id="suction-sh"
              quantity="deltaT"
              label="Ganho Linha de Sucção"
              hint={{
                title: 'Superaquecimento não útil na sucção',
                body: 'Calor absorvido pela tubulação entre a saída do evaporador e a aspiração do compressor. Eleva a temperatura de descarga sem gerar refrigeração útil.',
              }}
              step={1}
              min={0}
              max={25}
              value={input.suctionLineSuperheatK}
              onChange={(v) => update('suctionLineSuperheatK', v)}
            />
            <AdwUnitSpinRow
              id="subcool"
              quantity="deltaT"
              label="Subresfriamento"
              hint={{
                title: 'Subresfriamento de líquido',
                body: 'Reduz o flash gas após a válvula de expansão e aumenta o efeito frigorífico líquido (Δh) no evaporador sem elevar o trabalho específico de compressão.',
              }}
              step={1}
              min={0}
              max={25}
              value={input.subcoolK}
              onChange={(v) => update('subcoolK', v)}
            />
          </AdwPreferencesGroup>

          <AdwPreferencesGroup title="Máquinas &amp; Carga">
            <AdwUnitSpinRow
              id="q0-kw"
              quantity="power"
              ariaLabel="Capacidade Frigorífica Q0"
              label={
                <span>
                  Capacidade Frigorífica <Sym base="Q" sub="0" />
                </span>
              }
              step={5}
              min={0.5}
              max={5000}
              value={input.coolingCapacityKW}
              onChange={(v) => update('coolingCapacityKW', v)}
            />
            <AdwSliderRow
              id="eta-is"
              label={
                <span>
                  Eficiência Isentrópica (<Sym base="η" sub="is" />)
                </span>
              }
              hint={{
                title: 'Eficiência isentrópica de compressão',
                body: 'Razão entre o trabalho isentrópico ideal e o trabalho real transmitido ao gás. Valores menores aumentam a entalpia e a temperatura de descarga.',
              }}
              valueLabel={`${(input.etaIsentropic * 100).toFixed(0)}%`}
              min={0.45}
              max={0.92}
              step={0.01}
              value={input.etaIsentropic}
              onChange={(v) => update('etaIsentropic', v)}
            />
            {(input.architecture === 'ihx' || input.architecture === 'two_stage_subcooler') && (
              <AdwSliderRow
                id="ihx-eff"
                label={input.architecture === 'ihx' ? 'Efetividade IHX' : 'Efetividade Economizer'}
                valueLabel={`${(input.ihxEffectiveness * 100).toFixed(0)}%`}
                min={0.1}
                max={0.85}
                step={0.05}
                value={input.ihxEffectiveness}
                onChange={(v) => update('ihxEffectiveness', v)}
              />
            )}
            {input.architecture === 'flooded' && (
              <>
                <AdwSliderRow
                  id="flooded-n"
                  label="Razão de Recirculação (n)"
                  valueLabel={`${(input.recirculationRatio ?? 3).toFixed(1)}×`}
                  min={1.5}
                  max={6.0}
                  step={0.5}
                  value={input.recirculationRatio ?? 3}
                  onChange={(v) => update('recirculationRatio', v)}
                />
                <AdwUnitSpinRow
                  id="flooded-dp"
                  quantity="deltaP"
                  label="Altura Manométrica Bomba"
                  step={0.2}
                  min={0.4}
                  max={4.0}
                  value={input.pumpDeltaPBar ?? 1.2}
                  onChange={(v) => update('pumpDeltaPBar', v)}
                />
              </>
            )}
          </AdwPreferencesGroup>

          <AdwPreferencesGroup
            title="Avançado (Perdas &amp; Misturas)"
            collapsible
            defaultOpen={false}
          >
            <AdwUnitSpinRow
              id="suction-dp"
              quantity="deltaP"
              label={
                <span>
                  Perda <Sym base="ΔP" sub="sucção" />
                </span>
              }
              subtitle="Reduz pressão efetiva na aspiração do compressor"
              step={0.05}
              min={0}
              max={1.5}
              value={input.suctionDropBar ?? 0}
              onChange={(v) => update('suctionDropBar', v)}
            />
            <AdwUnitSpinRow
              id="condenser-dp"
              quantity="deltaP"
              label={
                <span>
                  Perda <Sym base="ΔP" sub="descarga" />
                </span>
              }
              subtitle="Sobrepõe pressão extra antes do condensador"
              step={0.05}
              min={0}
              max={2.5}
              value={input.condenserDropBar ?? 0}
              onChange={(v) => update('condenserDropBar', v)}
            />
            <AdwSliderRow
              id="heat-loss-fq"
              label={
                <span>
                  Perda Carcaça (<Sym base="f" sub="Q" />)
                </span>
              }
              hint={{
                title: 'Fração de calor dissipada pela carcaça do compressor',
                body: 'Reduz a entalpia final de descarga (T₂) sem alterar o trabalho de eixo consumido.',
              }}
              valueLabel={`${((input.compressorHeatLossFrac ?? 0) * 100).toFixed(0)}%`}
              min={0}
              max={0.35}
              step={0.01}
              value={input.compressorHeatLossFrac ?? 0}
              onChange={(v) => update('compressorHeatLossFrac', v)}
            />
            {result.glideInfo && (
              <div className="adw-row">
                <div className="w-full space-y-1 text-xs">
                  <div className="font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                    Equilíbrio Zeotrópico VLE ({result.glideInfo.glideK.toFixed(2)} K evap ·{' '}
                    {result.glideInfo.condGlideK.toFixed(2)} K cond)
                  </div>
                  <div className="font-mono text-[10.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                    {result.glideInfo.compositionSummary}
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                    <span>
                      Evap. Bolha→Orvalho:{' '}
                      {convertTempFromC(result.glideInfo.evapBubbleC, unitSystem).value.toFixed(1)} →{' '}
                      {convertTempFromC(result.glideInfo.evapDewC, unitSystem).value.toFixed(1)} {dischargeTDisp.unit}
                    </span>
                    <span>
                      Cond. Orvalho→Bolha:{' '}
                      {convertTempFromC(result.glideInfo.condDewC, unitSystem).value.toFixed(1)} →{' '}
                      {convertTempFromC(result.glideInfo.condBubbleC, unitSystem).value.toFixed(1)} {dischargeTDisp.unit}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </AdwPreferencesGroup>
        </aside>

        {/* Primary View Stage */}
        <div className="min-w-0 flex-1 space-y-4">
          {result.valid && result.isApproximate && (
            <AdwBanner tone="warning">
              Motor aproximado em uso ({result.engineLabel}): o fluido ou estado selecionado não está coberto integralmente pelo CoolProp HEOS neste ponto.
            </AdwBanner>
          )}
          {archNotice && (
            <AdwBanner tone="info">{archNotice}</AdwBanner>
          )}
          {result.regimeNotice && (
            <AdwBanner tone="info">{result.regimeNotice}</AdwBanner>
          )}
          {result.warnings.length > 0 && (
            <AdwBanner tone="warning">{result.warnings.join(' ')}</AdwBanner>
          )}

          {baseline && viewMode === 'simulate' && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
              style={{
                backgroundColor: 'var(--adw-purple-soft)',
                color: 'var(--adw-purple)',
                border: '1px solid var(--adw-hairline)',
              }}
            >
              <span className="font-semibold">
                Referência fixada: {baseline.label} · COP {baseline.copCooling.toFixed(2)}
              </span>
              <span className="font-mono tabular-nums font-semibold">
                ΔCOP {copDelta >= 0 ? '+' : ''}
                {copDelta.toFixed(2)} ({((copDelta / Math.max(0.01, baseline.copCooling)) * 100).toFixed(1)}%) · ΔPotência{' '}
                {powerDeltaPct >= 0 ? '+' : ''}
                {powerDeltaPct.toFixed(1)}%
              </span>
            </div>
          )}

          {viewMode === 'simulate' ? (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <AdwMetricTile
                  highlight
                  testId="kpi-cop"
                  label="COP Frigorífico Global"
                  value={result.valid && Number.isFinite(result.copCooling) ? result.copCooling.toFixed(2) : '—'}
                  unit={result.valid ? 'kW/kW' : ''}
                  detail={
                    result.valid
                      ? result.carnotEfficiencyPct !== null
                        ? `Carnot ${result.carnotEfficiencyPct.toFixed(1)}% · AQ ${result.copHeating.toFixed(2)}`
                        : `Carnot N/A — regime transcrítico · AQ ${result.copHeating.toFixed(2)}`
                      : 'Condição inválida ou incompatível'
                  }
                />
                <AdwMetricTile
                  label="Potência Total"
                  value={result.valid && Number.isFinite(totalShaftPower.value) ? totalShaftPower.value.toFixed(2) : '—'}
                  unit={result.valid ? `${totalShaftPower.unit} eixo` : ''}
                  detail={
                    result.valid ? (
                      <span>
                        Elét. {elecPowerDisp.value.toFixed(2)} {elecPowerDisp.unit} ·{' '}
                        <Sym base="r" sub="p" />{' '}
                        {result.pressureRatio !== null
                          ? result.pressureRatio.toFixed(2)
                          : input.architecture === 'cascade'
                            ? 'BT/AT'
                            : 'N/D'}
                      </span>
                    ) : (
                      '—'
                    )
                  }
                />
                <AdwMetricTile
                  label={input.architecture === 'flooded' ? 'Vazão Compressor / Bomba' : 'Vazão & Deslocamento'}
                  value={result.valid && Number.isFinite(massFlowDisp.value) ? massFlowDisp.value.toFixed(1) : '—'}
                  unit={result.valid ? massFlowDisp.unit : ''}
                  detail={
                    !result.valid
                      ? '—'
                      : input.architecture === 'flooded' && result.massFlowHighKgS
                        ? `Circ. ${convertMassFlowFromKgH(result.massFlowHighKgS * 3600, unitSystem).value.toFixed(0)} ${massFlowDisp.unit} · Bomba ${pumpPowerDisp.value.toFixed(2)} ${pumpPowerDisp.unit}`
                        : `${volFlowDisp.value.toFixed(1)} ${volFlowDisp.unit} · ${result.volumetricCapacityKJm3.toFixed(0)} kJ/m³`
                  }
                />
                <AdwMetricTile
                  label="Descarga &amp; Rejeição"
                  value={result.valid && Number.isFinite(dischargeTDisp.value) ? dischargeTDisp.value.toFixed(1) : '—'}
                  unit={result.valid ? dischargeTDisp.unit : ''}
                  detail={
                    result.valid ? (
                      <span>
                        <Sym base="Q" sub="cond" /> {qCondDisp.value.toFixed(1)} {qCondDisp.unit} ·{' '}
                        <Sym base="x" sub="evap" /> {(result.evapInletQuality * 100).toFixed(1)}%
                      </span>
                    ) : (
                      '—'
                    )
                  }
                />
              </div>

              {result.cascadeSummary && (
                <div className="adw-card p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold" style={{ color: 'var(--adw-fg)' }}>
                      Acoplamento em Cascata: {result.cascadeSummary.ltRefrigerantId} (BT) ↔{' '}
                      {result.cascadeSummary.htRefrigerantId} (AT)
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--adw-accent-text)' }}>
                      <Sym base="Q" sub="cascata" /> ={' '}
                      {convertPowerFromKW(result.cascadeSummary.cascadeHeatKW, unitSystem).value.toFixed(2)}{' '}
                      {qCondDisp.unit}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums sm:grid-cols-4">
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Cond. BT / Evap. AT</div>
                      <div className="font-semibold">
                        {convertTempFromC(result.cascadeSummary.ltTCondC, unitSystem).value.toFixed(1)} /{' '}
                        {convertTempFromC(result.cascadeSummary.htTEvapC, unitSystem).value.toFixed(1)}{' '}
                        {dischargeTDisp.unit}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>COP BT / COP AT</div>
                      <div className="font-semibold">
                        {result.cascadeSummary.ltCop.toFixed(2)} / {result.cascadeSummary.htCop.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Potência BT / AT</div>
                      <div className="font-semibold">
                        {convertPowerFromKW(result.cascadeSummary.ltShaftPowerKW, unitSystem).value.toFixed(1)} /{' '}
                        {convertPowerFromKW(result.cascadeSummary.htShaftPowerKW, unitSystem).value.toFixed(1)}{' '}
                        {totalShaftPower.unit}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Vazão BT / AT</div>
                      <div className="font-semibold">
                        {convertMassFlowFromKgH(result.cascadeSummary.ltMassFlowKgS * 3600, unitSystem).value.toFixed(0)} /{' '}
                        {convertMassFlowFromKgH(result.cascadeSummary.htMassFlowKgS * 3600, unitSystem).value.toFixed(0)}{' '}
                        {massFlowDisp.unit}
                      </div>
                    </div>
                  </div>
                  <div
                    className="mt-2.5 grid grid-cols-2 gap-3 pt-2.5 text-xs font-mono tabular-nums sm:grid-cols-4"
                    style={{ borderTop: '1px solid var(--adw-hairline)' }}
                  >
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>r_p BT / AT</div>
                      <div className="font-semibold">
                        {result.cascadeSummary.ltPressureRatio.toFixed(2)} / {result.cascadeSummary.htPressureRatio.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Desloc. BT / AT</div>
                      <div className="font-semibold">
                        {convertVolFlowFromM3H(result.cascadeSummary.ltSweptVolumeM3H, unitSystem).value.toFixed(1)} /{' '}
                        {convertVolFlowFromM3H(result.cascadeSummary.htSweptVolumeM3H, unitSystem).value.toFixed(1)}{' '}
                        {volFlowDisp.unit}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Regime AT</div>
                      <div className="font-semibold">
                        {result.cascadeSummary.htIsTranscritical ? 'Transcrítico' : 'Subcrítico'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--adw-fg-muted)' }}>Resíduo Troc. Cascata</div>
                      <div className="font-semibold">
                        {result.cascadeSummary.cascadeHeatBalanceResidualKW.toExponential(2)} kW
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Cross-module workflow handoff bar */}
              <div
                className="adw-no-print flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
                style={{
                  backgroundColor: 'var(--adw-card-bg)',
                  border: '1px solid var(--adw-hairline)',
                }}
              >
                <span className="font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                  Enviar estado do ciclo para dimensionamento:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      sendToPiping({
                        refrigerantId: deferredInput.refrigerantId,
                        coolingCapacityKW: deferredInput.coolingCapacityKW,
                        tEvapC: deferredInput.tEvapC,
                        tCondC: deferredInput.tCondC,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-all duration-[140ms] hover:brightness-95 active:scale-[0.99] cursor-pointer"
                    style={{ backgroundColor: 'var(--adw-accent-soft)', color: 'var(--adw-accent-text)' }}
                  >
                    <span>Tubulações</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendToValve({
                        refrigerantId: deferredInput.refrigerantId,
                        coolingCapacityKW: deferredInput.coolingCapacityKW,
                        tEvapC: deferredInput.tEvapC,
                        tCondC: deferredInput.tCondC,
                        subcoolK: deferredInput.subcoolK,
                        superheatK: deferredInput.superheatK,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-all duration-[140ms] hover:brightness-95 active:scale-[0.99] cursor-pointer"
                    style={{ backgroundColor: 'var(--adw-accent-soft)', color: 'var(--adw-accent-text)' }}
                  >
                    <span>Válvula Kv</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendToHx({
                        refrigerantId: deferredInput.refrigerantId,
                        heatDutyKW: deferredInput.coolingCapacityKW,
                        tRefSatC: deferredInput.tEvapC,
                        type: 'plate_evap',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-all duration-[140ms] hover:brightness-95 active:scale-[0.99] cursor-pointer"
                    style={{ backgroundColor: 'var(--adw-accent-soft)', color: 'var(--adw-accent-text)' }}
                  >
                    <span>Trocadores</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('compare')}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-all duration-[140ms] hover:brightness-95 active:scale-[0.99] cursor-pointer"
                    style={{ backgroundColor: 'var(--adw-purple-soft)', color: 'var(--adw-purple)' }}
                  >
                    <span>Comparador</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <CycleSchematic
                architecture={deferredInput.architecture}
                points={result.points}
                htPoints={result.cascadeSummary?.htPoints}
                equipmentPowers={result.equipmentPowers}
                selectedPointId={selectedPointId}
                hoveredPointId={hoveredPointId}
                onSelectPoint={setSelectedPointId}
                onHoverPoint={setHoveredPointId}
                activeStepPointIds={activeStepPointIds}
                onSelectStep={(ids, circuit) => {
                  setActiveStepPointIds(ids);
                  if (deferredInput.architecture === 'cascade' && (circuit === 'lt' || circuit === 'ht')) {
                    setCascadeLoop(circuit);
                  }
                }}
                coolingCapacityKW={result.coolingCapacityKW}
                condenserHeatKW={result.condenserHeatKW}
                shaftPowerKW={result.totalShaftPowerKW ?? result.compressorShaftPowerKW + result.pumpPowerKW}
                cycleValid={result.valid}
              />

              {result.cascadeSummary && (
                <div className="adw-no-print flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                    Inspecionar no diagrama e na tabela de estados:
                  </span>
                  <AdwViewSwitcher
                    value={cascadeLoop}
                    onChange={(v) => {
                      setCascadeLoop(v as 'lt' | 'ht');
                      setSelectedPointId(null);
                      setHoveredPointId(null);
                      setActiveStepPointIds([]);
                    }}
                    items={[
                      { id: 'lt', label: `Ciclo BT (${result.cascadeSummary.ltRefrigerantId})` },
                      { id: 'ht', label: `Ciclo AT (${result.cascadeSummary.htRefrigerantId})` },
                    ]}
                  />
                </div>
              )}

              <ThermoChart
                refrigerantId={activeDiagramRefId}
                mode={diagramMode}
                onModeChange={setDiagramMode}
                cyclePoints={activeTablePoints}
                diagramPath={activeDiagramPath}
                auxiliaryPaths={activeAuxiliaryPaths}
                isentropicPaths={
                  isCascadeHtView
                    ? result.cascadeSummary?.htIsentropicPaths ?? []
                    : result.isentropicPaths
                }
                baselinePath={
                  !isCascadeHtView && baseline && baseline.refrigerantId === deferredInput.refrigerantId
                    ? baseline.diagramPath
                    : []
                }
                baselineLabel={baseline?.label}
                selectedPointId={selectedPointId}
                hoveredPointId={hoveredPointId}
                activePointIds={activeStepPointIds}
                onSelectPoint={setSelectedPointId}
                onHoverPoint={setHoveredPointId}
                showIsotherms={showIsotherms}
                onToggleIsotherms={() => setShowIsotherms((v) => !v)}
                titleOverride={(() => {
                  const refPts = activeTablePoints.filter((p) => p.kind === 'isentropic-reference');
                  const physCount = activeTablePoints.length - refPts.length;
                  const modeLabel = diagramMode === 'ph' ? 'P-h' : 'T-s';
                  const refSuffix =
                    refPts.length === 1
                      ? ` (+ 1 referência isentrópica: ${refPts[0].id})`
                      : refPts.length > 1
                        ? ` (+ ${refPts.length} referências isentrópicas: ${refPts.map((p) => p.id).join(', ')})`
                        : '';
                  if (result.cascadeSummary) {
                    return `${modeLabel} — Circuito ${isCascadeHtView ? 'AT' : 'BT'} (${activeDiagramRefId}), ${physCount} estados físicos${refSuffix}`;
                  }
                  const archLabel =
                    result.effectiveArchitecture === 'two_stage'
                      ? 'Dois estágios (Flash)'
                      : result.effectiveArchitecture === 'two_stage_subcooler'
                        ? 'Dois estágios (Economizer)'
                        : result.effectiveArchitecture === 'flooded'
                          ? 'Evaporador Inundado'
                          : result.effectiveArchitecture === 'ihx'
                            ? 'IHX'
                            : result.effectiveArchitecture === 'transcritical'
                              ? 'Transcrítico'
                              : '1 Estágio';
                  return `${modeLabel} — ${archLabel} (${activeDiagramRefId}), ${physCount} estados físicos${refSuffix}`;
                })()}
              />

              {result.valid && result.effectiveArchitecture === 'two_stage' && (
                <div className="px-1 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                  Separação flash à pressão intermediária: a mistura bifásica <strong>6</strong> (entre líquido saturado <strong>7</strong> e vapor saturado <strong>3</strong>) separa vapor para o estágio AP e líquido para a segunda expansão (7→8); a descarga BP (<strong>2</strong>) é resfriada até <strong>3</strong>.
                </div>
              )}
              {result.valid && result.effectiveArchitecture === 'two_stage_subcooler' && (
                <div className="px-1 text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                  Economizer fechado: a sangria <strong>5→6</strong> vaporiza em <strong>6→6v</strong> (P_inter) subresfriando a linha principal (<strong>5→7</strong>). Junção adiabática: h₃ = (ṁ_BP·h₂ + ṁ_sangria·h₆v) / (ṁ_BP + ṁ_sangria).
                </div>
              )}

              <div className="adw-card overflow-hidden">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  style={{ borderBottom: '1px solid var(--adw-hairline)' }}
                >
                  <h3 className="text-[12px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                    Tabela de Estados Termodinâmicos
                    {(() => {
                      const refPts = activeTablePoints.filter((p) => p.kind === 'isentropic-reference');
                      const physCount = activeTablePoints.length - refPts.length;
                      const suffix =
                        refPts.length > 0
                          ? ` (+ ${refPts.length} ref. ${refPts.length === 1 ? 'isentrópica' : 'isentrópicas'}: ${refPts.map((p) => p.id).join('/')})`
                          : '';
                      if (result.cascadeSummary) {
                        return ` · Circuito ${isCascadeHtView ? 'AT' : 'BT'} (${activeDiagramRefId}), ${physCount} estados físicos${suffix}`;
                      }
                      return ` · ${physCount} estados físicos${suffix}`;
                    })()}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--adw-fg-muted)' }}>
                      {result.cascadeSummary ? (
                        isCascadeHtView ? (
                          <>
                            <Sym base="P" sub="evap,AT" /> ={' '}
                            {convertPressureFromBar(result.cascadeSummary.htPEvapBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)}{' '}
                            {pEvapDisp.unit} · <Sym base="P" sub="alta,AT" /> ={' '}
                            {convertPressureFromBar(result.cascadeSummary.htPCondBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)}{' '}
                            {pEvapDisp.unit}
                          </>
                        ) : (
                          <>
                            <Sym base="P" sub="evap,BT" /> ={' '}
                            {convertPressureFromBar(result.cascadeSummary.ltPEvapBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)}{' '}
                            {pEvapDisp.unit} · <Sym base="P" sub="cond,BT" /> ={' '}
                            {convertPressureFromBar(result.cascadeSummary.ltPCondBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)}{' '}
                            {pEvapDisp.unit}
                          </>
                        )
                      ) : (
                        <>
                          <Sym base="P" sub="evap" /> = {pEvapDisp.value.toFixed(pDecimals)} {pEvapDisp.unit} ·{' '}
                          <Sym base="P" sub="alta" /> = {pCondDisp.value.toFixed(pDecimals)} {pCondDisp.unit}
                          {pInterDisp && (
                            <>
                              {' '}
                              · <Sym base="P" sub="int" /> = {pInterDisp.value.toFixed(pDecimals)} {pInterDisp.unit}
                            </>
                          )}
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={handleExportPointsCsv}
                      className="adw-no-print adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead
                      style={{
                        backgroundColor: 'var(--adw-card-alt)',
                        borderBottom: '1px solid var(--adw-hairline)',
                        color: 'var(--adw-fg-muted)',
                      }}
                    >
                      <tr>
                        <th className="px-4 py-2 font-semibold">Ponto</th>
                        <th className="px-4 py-2 font-semibold text-right">P [{pEvapDisp.unit}]</th>
                        <th className="px-4 py-2 font-semibold text-right">T [{dischargeTDisp.unit}]</th>
                        <th className="px-4 py-2 font-semibold text-right">
                          h [{unitSystem === 'IP' ? 'BTU/lb' : 'kJ/kg'}]
                        </th>
                        <th className="hidden px-4 py-2 font-semibold text-right md:table-cell">
                          s [{unitSystem === 'IP' ? 'BTU/(lb·°R)' : 'kJ/kg·K'}]
                        </th>
                        <th className="hidden px-4 py-2 font-semibold text-right lg:table-cell">
                          v [{unitSystem === 'IP' ? 'ft³/lb' : 'm³/kg'}]
                        </th>
                        <th className="px-4 py-2 font-semibold">Fase / Título</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {activeTablePoints.map((pt) => {
                        const rowDatum = getDatumOffset(activeDiagramRefId, enthalpyDatum);
                        const pD = convertPressureFromBar(pt.state.P_bar, unitSystem, pressureBasis, siPressureUnit);
                        const tD = convertTempFromC(pt.state.T_C, unitSystem);
                        const hD = convertEnthalpyFromKJkg(pt.state.h, unitSystem, rowDatum.hOffsetKJkg);
                        const sD = convertEntropyFromKJkgK(pt.state.s, unitSystem, rowDatum.sOffsetKJkgK);
                        const isSelected =
                          selectedPointId === pt.id || activeStepPointIds.includes(pt.id);
                        const isHovered = hoveredPointId === pt.id;
                        const isRef = pt.kind === 'isentropic-reference';
                        return (
                          <tr
                            key={pt.id}
                            data-table-point={pt.id}
                            data-point-kind={isRef ? 'isentropic-reference' : 'thermodynamic'}
                            data-selected={isSelected ? 'true' : 'false'}
                            data-hovered={isHovered ? 'true' : 'false'}
                            className="cursor-pointer transition-colors"
                            onPointerEnter={() => setHoveredPointId(pt.id)}
                            onPointerLeave={() => setHoveredPointId((prev) => (prev === pt.id ? null : prev))}
                            onClick={() => setSelectedPointId((prev) => (prev === pt.id ? null : pt.id))}
                            style={{
                              borderTop: '1px solid var(--adw-hairline)',
                              backgroundColor: isSelected || isHovered ? 'var(--adw-accent-soft)' : 'transparent',
                            }}
                          >
                            <td className="px-4 py-2 font-sans font-medium" style={{ color: 'var(--adw-fg)' }}>
                              <div>{pt.label}</div>
                              {isRef && (
                                <div className="text-[10px] font-normal" style={{ color: 'var(--adw-fg-muted)' }}>
                                  Referência isentrópica ideal — não é um estado real de operação.
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2 text-right">{pD.value.toFixed(pDecimals)}</td>
                            <td className="px-4 py-2 text-right">{tD.value.toFixed(1)}</td>
                            <td className="px-4 py-2 text-right font-semibold">{hD.value.toFixed(1)}</td>
                            <td className="hidden px-4 py-2 text-right md:table-cell">{sD.value.toFixed(4)}</td>
                            <td className="hidden px-4 py-2 text-right lg:table-cell">
                              {(pt.state.v * (unitSystem === 'IP' ? 16.018463 : 1)).toFixed(unitSystem === 'IP' ? 3 : 4)}
                            </td>
                            <td className="px-4 py-2 font-sans" style={{ color: 'var(--adw-fg-muted)' }}>
                              {pt.state.phase === 'saturated' && pt.state.x !== null
                                ? `Bifásico (x = ${(pt.state.x * 100).toFixed(1)}%)`
                                : pt.state.phase === 'subcooled'
                                  ? 'Líquido subresfriado'
                                  : pt.state.phase === 'superheated'
                                    ? 'Vapor superaquecido'
                                    : 'Fluido supercrítico'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="adw-card overflow-hidden">
              <div
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                style={{ borderBottom: '1px solid var(--adw-hairline)' }}
              >
                <div>
                  <h3 className="text-[13px] font-semibold" style={{ color: 'var(--adw-fg)' }}>
                    Triagem Comparativa &amp; Retrofit (Base: {deferredInput.refrigerantId} a{' '}
                    {convertTempFromC(deferredInput.tEvapC, unitSystem).value.toFixed(0)} /{' '}
                    {convertTempFromC(deferredInput.tCondC, unitSystem).value.toFixed(0)} {dischargeTDisp.unit})
                  </h3>
                  <p className="text-[11.5px]" style={{ color: 'var(--adw-fg-muted)' }}>
                    Avaliação paralela de capacidade volumétrica, pressão, descarga e COP relativo à linha de base · {GWP_METHODOLOGY_NOTE}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 adw-no-print">
                  <AdwSelect
                    ariaLabel="Grupo de fluidos para comparação"
                    value={screenGroup}
                    onChange={(v) => setScreenGroup(v)}
                    align="right"
                    options={Object.entries(SCREENING_GROUPS).map(([id, g]) => ({
                      value: id,
                      label: g.label,
                    }))}
                  />
                  <button
                    type="button"
                    onClick={handleExportScreeningCsv}
                    className="adw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead
                    style={{
                      backgroundColor: 'var(--adw-card-alt)',
                      borderBottom: '1px solid var(--adw-hairline)',
                      color: 'var(--adw-fg-muted)',
                    }}
                  >
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Fluido</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Seg. / GWP</th>
                      <th className="px-3 py-2.5 font-semibold text-right">
                        <Sym base="P" sub="evap" /> [{pEvapDisp.unit}]
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right">
                        <Sym base="P" sub="cond" /> [{pEvapDisp.unit}]
                      </th>
                      <th className="px-3 py-2.5 font-semibold text-right">COP</th>
                      <th className="hidden px-3 py-2.5 font-semibold text-right sm:table-cell">COP Rel.</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Cap. Vol. [kJ/m³]</th>
                      <th className="hidden px-3 py-2.5 font-semibold text-right sm:table-cell">Cap. Rel.</th>
                      <th className="px-4 py-2.5 font-semibold text-right">
                        <Sym base="T" sub="desc" /> [{dischargeTDisp.unit}]
                      </th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {screeningRows.map((r) => {
                      const isBase = r.refrigerantId === deferredInput.refrigerantId;
                      const statusColor =
                        r.statusLabel === 'Comparável'
                          ? 'var(--adw-success)'
                          : r.statusLabel === 'Não suportado'
                            ? 'var(--adw-error)'
                            : 'var(--adw-warning)';
                      return (
                        <tr
                          key={r.refrigerantId}
                          style={{
                            borderTop: '1px solid var(--adw-hairline)',
                            backgroundColor: isBase ? 'var(--adw-accent-soft)' : 'transparent',
                          }}
                        >
                          <td className="px-4 py-2.5 font-sans font-semibold" style={{ color: 'var(--adw-fg)' }}>
                            {r.refrigerantId} {isBase ? '· Base' : ''}
                          </td>
                          <td className="px-3 py-2.5 font-sans text-[11px] font-semibold" style={{ color: statusColor }}>
                            {r.statusLabel}
                          </td>
                          <td className="hidden px-3 py-2.5 md:table-cell" style={{ color: 'var(--adw-fg-muted)' }}>
                            {r.safetyClass} · {r.gwp}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {r.pEvapBar !== null
                              ? convertPressureFromBar(r.pEvapBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)
                              : 'N/D'}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {r.pCondBar !== null
                              ? convertPressureFromBar(r.pCondBar, unitSystem, pressureBasis, siPressureUnit).value.toFixed(pDecimals)
                              : 'N/D'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold" style={{ color: 'var(--adw-accent-text)' }}>
                            {r.copCooling !== null ? r.copCooling.toFixed(2) : 'N/D'}
                          </td>
                          <td className="hidden px-3 py-2.5 text-right sm:table-cell">
                            {r.relativeCopPct !== null ? `${r.relativeCopPct.toFixed(0)}%` : 'N/D'}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {r.volumetricCapacityKJm3 !== null ? r.volumetricCapacityKJm3.toFixed(0) : 'N/D'}
                          </td>
                          <td className="hidden px-3 py-2.5 text-right sm:table-cell">
                            {r.relativeCapacityPct !== null ? `${r.relativeCapacityPct.toFixed(0)}%` : 'N/D'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {r.dischargeTempC !== null
                              ? convertTempFromC(r.dischargeTempC, unitSystem).value.toFixed(1)
                              : 'N/D'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
