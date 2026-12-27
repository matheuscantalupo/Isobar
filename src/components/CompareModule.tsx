import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Edit3,
  GitCompare,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { SavedCycleScenario, useEngineering } from '../context/EngineeringContext';
import { CycleInput, SUBCRITICAL_MARGIN_K, solveCycle } from '../thermo/cycles';
import { REFRIGERANTS } from '../thermo/refrigerants';
import {
  convertMassFlowFromKgH,
  convertPowerFromKW,
  convertPressureFromBar,
  convertTempFromC,
  convertVolFlowFromM3H,
  downloadJsonFile,
  getPressureUnitLabel,
} from '../thermo/units';
import { AdwBanner, AdwMetricTile, AdwPreferencesGroup, AdwSelect } from './AdwWidgets';
import { Sym } from './MathText';

const QUICK_TEMPLATE_SINGLE: CycleInput = {
  refrigerantId: 'R448A',
  architecture: 'single',
  tEvapC: -10,
  tCondC: 40,
  pGasCoolerBar: 95,
  superheatK: 6,
  suctionLineSuperheatK: 2,
  subcoolK: 3,
  ihxEffectiveness: 0.5,
  etaIsentropic: 0.72,
  etaVolumetric: 0.82,
  etaMechElec: 0.9,
  coolingCapacityKW: 30,
};

const QUICK_TEMPLATE_IHX: CycleInput = {
  ...QUICK_TEMPLATE_SINGLE,
  refrigerantId: 'R448A',
  architecture: 'ihx',
  ihxEffectiveness: 0.55,
};

const ARCH_LABELS: Record<string, string> = {
  single: '1 Estágio',
  ihx: 'Com IHX',
  two_stage: '2 Estágios Flash',
  two_stage_subcooler: '2 Estágios Subresfr.',
  cascade: 'Cascata BT/AT',
  flooded: 'Inundado Bomba',
  transcritical: 'CO₂ Transcrítico',
};

function fmtDeltaPct(val: number, base: number, invertBetter = false): {
  text: string;
  color: string;
} {
  if (!Number.isFinite(base) || Math.abs(base) < 1e-6) {
    return { text: '—', color: 'var(--adw-fg-muted)' };
  }
  const pct = ((val - base) / Math.abs(base)) * 100;
  if (Math.abs(pct) < 0.05) {
    return { text: '0,0%', color: 'var(--adw-fg-muted)' };
  }
  const sign = pct > 0 ? '+' : '';
  const good = invertBetter ? pct < 0 : pct > 0;
  return {
    text: `${sign}${pct.toFixed(1)}%`,
    color: good ? 'var(--adw-success)' : 'var(--adw-warning)',
  };
}

export const CompareModule: React.FC = () => {
  const {
    savedScenarios,
    saveScenario,
    duplicateScenario,
    updateScenario,
    deleteScenario,
    importScenarios,
    sendToCycles,
    persistence,
    unitSystem,
    siPressureUnit,
    pressureBasis,
    coolpropTick,
  } = useEngineering();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    savedScenarios.slice(0, 4).map((s) => s.id)
  );
  const [baselineId, setBaselineId] = useState<string | null>(
    () => savedScenarios[0]?.id ?? null
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [newName, setNewName] = useState('');
  const [newRef, setNewRef] = useState('R448A');
  const [newTevap, setNewTevap] = useState(-10);
  const [newTcond, setNewTcond] = useState(40);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Keep selectedIds synced with savedScenarios as scenarios are added/deleted
  useEffect(() => {
    const validIds = new Set(savedScenarios.map((s) => s.id));
    setSelectedIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      if (filtered.length >= 2 || savedScenarios.length === 0) return filtered;
      const auto = savedScenarios.slice(0, Math.min(4, savedScenarios.length)).map((s) => s.id);
      return auto;
    });
    setBaselineId((prev) => {
      if (prev && validIds.has(prev)) return prev;
      return savedScenarios[0]?.id ?? null;
    });
  }, [savedScenarios]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const selectedScenarios = useMemo(
    () =>
      selectedIds
        .map((id) => savedScenarios.find((s) => s.id === id))
        .filter((s): s is SavedCycleScenario => Boolean(s)),
    [selectedIds, savedScenarios]
  );

  const solvedList = useMemo(
    () =>
      selectedScenarios.map((sc) => ({
        scenario: sc,
        result: solveCycle({ ...sc.config, includeDiagramPath: false }),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coolpropTick triggers recalculation after CoolProp WASM loads
    [selectedScenarios, coolpropTick]
  );

  const baselineEntry =
    solvedList.find((x) => x.scenario.id === baselineId) ?? solvedList[0] ?? null;

  const pUnitLabel = getPressureUnitLabel(unitSystem, pressureBasis, siPressureUnit);
  const tUnit = unitSystem === 'IP' ? '°F' : '°C';
  const qUnit = unitSystem === 'IP' ? 'TR' : 'kW';

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newName.trim() || `${newRef} (${newTevap}/${newTcond} °C)`;
    saveScenario(label, {
      ...QUICK_TEMPLATE_SINGLE,
      refrigerantId: newRef,
      tEvapC: newTevap,
      tCondC: newTcond,
      architecture:
        newRef === 'R744' &&
        newTcond >= REFRIGERANTS.R744.Tc - 273.15 - SUBCRITICAL_MARGIN_K
          ? 'transcritical'
          : 'single',
    });
    setNewName('');
    setStatusMsg(`Cenário "${label}" salvo em disco (${persistence.paths?.scenariosFile ?? 'XDG'}).`);
  };

  const handleSeedPair = () => {
    saveScenario('R404A Base (-10/40 °C)', { ...QUICK_TEMPLATE_SINGLE, refrigerantId: 'R404A' });
    saveScenario('R448A + IHX (-10/40 °C)', QUICK_TEMPLATE_IHX);
    setStatusMsg('Dois cenários de referência criados e persistidos em ~/.local/share/isobar/.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed?.scenarios;
      if (Array.isArray(list)) {
        const count = importScenarios(list);
        setStatusMsg(`${count} cenário(s) importado(s) com sucesso.`);
      } else {
        setStatusMsg('Arquivo JSON inválido: esperado array de cenários.');
      }
    } catch {
      setStatusMsg('Não foi possível ler o arquivo JSON selecionado.');
    } finally {
      e.target.value = '';
    }
  };

  const startEdit = (sc: SavedCycleScenario) => {
    setEditingId(sc.id);
    setEditName(sc.name);
    setEditNotes(sc.notes ?? '');
  };

  const commitEdit = (id: string) => {
    updateScenario(id, { name: editName, notes: editNotes });
    setEditingId(null);
  };

  // Comparative bar chart metrics
  const maxCop = Math.max(1, ...solvedList.map((x) => x.result.copCooling));
  const maxElec = Math.max(
    1,
    ...solvedList.map((x) => x.result.compressorElecPowerKW + x.result.pumpPowerKW)
  );

  return (
    <div className="space-y-5">
      {statusMsg && (
        <AdwBanner tone="info">{statusMsg}</AdwBanner>
      )}

      {/* Top Storage & Creation Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <AdwPreferencesGroup
            title="Novo Cenário Rápido (Persistência XDG)"
            description={`Armazenamento independente de porta: ${persistence.paths?.scenariosFile ?? '~/.local/share/isobar/scenarios.v2.json'}`}
          >
            <form onSubmit={handleQuickAdd} className="space-y-3 p-3.5 text-xs">
              <div>
                <label htmlFor="cmp-new-name" className="mb-1 block font-semibold">
                  Nome do Cenário
                </label>
                <input
                  id="cmp-new-name"
                  type="text"
                  placeholder="Ex.: R448A Câmara Média"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="adw-input w-full"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="cmp-new-ref" className="mb-1 block font-semibold">
                    Fluido
                  </label>
                  <AdwSelect
                    id="cmp-new-ref"
                    ariaLabel="Fluido"
                    value={newRef}
                    onChange={setNewRef}
                    options={['R134a', 'R448A', 'R449A', 'R404A', 'R407C', 'R290', 'R717', 'R744', 'R410A', 'R32'].map((id) => ({
                      value: id,
                      label: id,
                    }))}
                    maxWidthClass="w-full py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="cmp-new-tevap" className="mb-1 block font-semibold">
                    <Sym base="T" sub="evap" /> (°C)
                  </label>
                  <input
                    id="cmp-new-tevap"
                    type="number"
                    value={newTevap}
                    onChange={(e) => setNewTevap(Number(e.target.value))}
                    className="adw-input w-full text-center font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="cmp-new-tcond" className="mb-1 block font-semibold">
                    <Sym base="T" sub="cond" /> (°C)
                  </label>
                  <input
                    id="cmp-new-tcond"
                    type="number"
                    value={newTcond}
                    onChange={(e) => setNewTcond(Number(e.target.value))}
                    className="adw-input w-full text-center font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  className="adw-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Salvar Cenário</span>
                </button>
                {savedScenarios.length < 2 && (
                  <button
                    type="button"
                    onClick={handleSeedPair}
                    className="adw-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Criar Par Exemplo</span>
                  </button>
                )}
              </div>
            </form>
          </AdwPreferencesGroup>

          {/* Saved Scenarios Repository */}
          <AdwPreferencesGroup
            title={`Biblioteca de Cenários (${savedScenarios.length})`}
            description="Selecione até 4 cenários para comparação lado a lado."
            action={
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJson}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="adw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Importar</span>
                </button>
                {savedScenarios.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadJsonFile('isobar-cenarios-v2.json', savedScenarios)}
                    className="adw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>JSON</span>
                  </button>
                )}
              </div>
            }
          >
            {savedScenarios.length === 0 ? (
              <div className="p-4 text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
                Nenhum cenário salvo ainda. Crie acima ou salve diretamente no módulo de Ciclos Frigoríficos.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--adw-hairline)' }}>
                {savedScenarios.map((sc) => {
                  const isSelected = selectedIds.includes(sc.id);
                  const isBase = baselineEntry?.scenario.id === sc.id;
                  const isEditing = editingId === sc.id;

                  return (
                    <div key={sc.id} className="space-y-2 p-3 text-xs">
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="adw-input w-full"
                            aria-label="Editar nome do cenário"
                          />
                          <input
                            type="text"
                            value={editNotes}
                            placeholder="Notas técnicas opcionais"
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="adw-input w-full"
                            aria-label="Editar notas do cenário"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => commitEdit(sc.id)}
                              className="adw-btn-primary inline-flex items-center gap-1 px-3 py-1 text-[11px]"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Salvar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="adw-btn-secondary px-3 py-1 text-[11px] font-semibold"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex cursor-pointer items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(sc.id)}
                                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--adw-accent)]"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-semibold" style={{ color: 'var(--adw-fg)' }}>
                                  {sc.name}
                                </div>
                                <div className="font-mono text-[11px]" style={{ color: 'var(--adw-fg-muted)' }}>
                                  {sc.config.refrigerantId} · {ARCH_LABELS[sc.config.architecture] ?? sc.config.architecture} · {sc.config.tEvapC}/{sc.config.tCondC} °C · {sc.config.coolingCapacityKW} kW
                                </div>
                                {sc.notes && (
                                  <div className="mt-0.5 text-[11px]" style={{ color: 'var(--adw-fg-subtle)' }}>
                                    {sc.notes}
                                  </div>
                                )}
                              </div>
                            </label>

                            {isBase && (
                              <span
                                className="shrink-0 rounded px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: 'var(--adw-accent-soft)',
                                  color: 'var(--adw-accent-text)',
                                }}
                              >
                                Referência
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pl-6">
                            <button
                              type="button"
                              onClick={() => {
                                if (!isSelected) toggleSelect(sc.id);
                                setBaselineId(sc.id);
                              }}
                              className="adw-btn-secondary px-2 py-1 text-[11px]"
                            >
                              Definir Base
                            </button>
                            <button
                              type="button"
                              onClick={() => sendToCycles({ fullConfig: sc.config })}
                              className="adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                            >
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              <span>Carregar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(sc)}
                              aria-label={`Editar ${sc.name}`}
                              className="adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                            >
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateScenario(sc.id)}
                              aria-label={`Duplicar ${sc.name}`}
                              className="adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                            >
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteScenario(sc.id)}
                              aria-label={`Excluir ${sc.name}`}
                              className="adw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                              style={{ color: 'var(--adw-error)' }}
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </AdwPreferencesGroup>
        </div>

        {/* Comparison Canvas */}
        <div className="lg:col-span-7 space-y-4">
          {solvedList.length === 0 ? (
            <div className="adw-card flex h-64 flex-col items-center justify-center p-6 text-center">
              <GitCompare className="mb-2 h-8 w-8 opacity-40" aria-hidden="true" />
              <div className="text-sm font-semibold">Nenhum cenário selecionado para comparar</div>
              <p className="mt-1 max-w-md text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
                Marque de 2 a 4 cenários na lista ao lado ou clique em &ldquo;Criar Par Exemplo&rdquo; para comparar COP, potência elétrica, pressões, deslocamento e temperatura de descarga lado a lado.
              </p>
            </div>
          ) : (
            <>
              {/* Quick highlight tiles */}
              {baselineEntry && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <AdwMetricTile
                    label="Cenários Comparados"
                    value={String(solvedList.length)}
                    detail={`Base: ${baselineEntry.scenario.name}`}
                  />
                  <AdwMetricTile
                    label="Melhor COP"
                    value={Math.max(...solvedList.map((x) => x.result.copCooling)).toFixed(2)}
                    detail={
                      solvedList.reduce((a, b) =>
                        b.result.copCooling > a.result.copCooling ? b : a
                      ).scenario.name
                    }
                    highlight
                  />
                  <AdwMetricTile
                    label="Menor Potência Elétrica"
                    value={convertPowerFromKW(
                      Math.min(
                        ...solvedList.map(
                          (x) => x.result.compressorElecPowerKW + x.result.pumpPowerKW
                        )
                      ),
                      unitSystem
                    ).value.toFixed(2)}
                    unit={qUnit}
                    detail={
                      solvedList.reduce((a, b) =>
                        b.result.compressorElecPowerKW + b.result.pumpPowerKW <
                        a.result.compressorElecPowerKW + a.result.pumpPowerKW
                          ? b
                          : a
                      ).scenario.name
                    }
                  />
                  <AdwMetricTile
                    label={
                      <span>
                        Menor <Sym base="T" sub="descarga" />
                      </span>
                    }
                    value={convertTempFromC(
                      Math.min(...solvedList.map((x) => x.result.dischargeTempC)),
                      unitSystem
                    ).value.toFixed(1)}
                    unit={tUnit}
                    detail={
                      solvedList.reduce((a, b) =>
                        b.result.dischargeTempC < a.result.dischargeTempC ? b : a
                      ).scenario.name
                    }
                  />
                </div>
              )}

              {/* Side-by-side comparison table */}
              <div className="adw-card overflow-hidden">
                <div
                  className="flex items-center justify-between px-4 py-3"
                  style={{ borderBottom: '1px solid var(--adw-hairline)' }}
                >
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                      Tabela Comparativa Lado a Lado (Base: {baselineEntry?.scenario.name})
                    </h2>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead style={{ backgroundColor: 'var(--adw-card-alt)', color: 'var(--adw-fg-muted)' }}>
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Indicador</th>
                        {solvedList.map(({ scenario }) => (
                          <th key={scenario.id} className="px-3.5 py-2.5 font-semibold">
                            <div className="truncate max-w-[150px]">{scenario.name}</div>
                            {baselineEntry?.scenario.id === scenario.id && (
                              <span className="text-[10px] font-normal" style={{ color: 'var(--adw-accent-text)' }}>
                                (Referência)
                              </span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--adw-hairline)' }}>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Fluido / Arquitetura
                        </td>
                        {solvedList.map(({ scenario }) => (
                          <td key={scenario.id} className="px-3.5 py-2 font-mono text-[11px]">
                            {scenario.config.refrigerantId} · {ARCH_LABELS[scenario.config.architecture] ?? scenario.config.architecture}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Motor Termodinâmico
                        </td>
                        {solvedList.map(({ scenario, result }) => (
                          <td key={scenario.id} className="px-3.5 py-2 text-[11px]">
                            {result.engineLabel}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Capacidade ({qUnit})
                        </td>
                        {solvedList.map(({ scenario, result }) => (
                          <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                            {convertPowerFromKW(result.coolingCapacityKW, unitSystem).value.toFixed(1)} {qUnit}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          COP Frigorífico
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const d = baselineEntry
                            ? fmtDeltaPct(result.copCooling, baselineEntry.result.copCooling, false)
                            : null;
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono font-bold tabular-nums">
                              {result.copCooling.toFixed(2)}{' '}
                              {d && baselineEntry?.scenario.id !== scenario.id && (
                                <span className="ml-1 text-[10.5px]" style={{ color: d.color }}>
                                  ({d.text})
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Eficiência de Carnot (%)
                        </td>
                        {solvedList.map(({ scenario, result }) => (
                          <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                            {result.carnotEfficiencyPct !== null
                              ? `${result.carnotEfficiencyPct.toFixed(1)}%`
                              : 'N/A — transcrítico'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Potência Elétrica Total
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const tot = result.compressorElecPowerKW + result.pumpPowerKW;
                          const baseTot = baselineEntry
                            ? baselineEntry.result.compressorElecPowerKW +
                              baselineEntry.result.pumpPowerKW
                            : tot;
                          const d = fmtDeltaPct(tot, baseTot, true);
                          const disp = convertPowerFromKW(tot, unitSystem);
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                              {disp.value.toFixed(2)} {disp.unit}{' '}
                              {baselineEntry?.scenario.id !== scenario.id && (
                                <span className="ml-1 text-[10.5px]" style={{ color: d.color }}>
                                  ({d.text})
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Pressão Evap. / Cond. ({pUnitLabel})
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const pe = convertPressureFromBar(
                            result.pEvapBar,
                            unitSystem,
                            pressureBasis,
                            siPressureUnit
                          ).value;
                          const pc = convertPressureFromBar(
                            result.pCondBar,
                            unitSystem,
                            pressureBasis,
                            siPressureUnit
                          ).value;
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                              {pe.toFixed(2)} / {pc.toFixed(2)}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Temperatura de Descarga ({tUnit})
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const td = convertTempFromC(result.dischargeTempC, unitSystem).value;
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                              {td.toFixed(1)} {tUnit}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Vazão Mássica
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const mf = convertMassFlowFromKgH(result.massFlowKgS * 3600, unitSystem);
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                              {mf.value.toFixed(1)} {mf.unit}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Deslocamento Varrido
                        </td>
                        {solvedList.map(({ scenario, result }) => {
                          const vf = convertVolFlowFromM3H(result.sweptVolumeM3H, unitSystem);
                          return (
                            <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                              {vf.value.toFixed(1)} {vf.unit}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2 font-medium" style={{ color: 'var(--adw-fg-muted)' }}>
                          Glide Evap. / Cond. (VLE)
                        </td>
                        {solvedList.map(({ scenario, result }) => (
                          <td key={scenario.id} className="px-3.5 py-2 font-mono tabular-nums">
                            {result.glideInfo
                              ? `${result.glideInfo.glideK.toFixed(2)} / ${result.glideInfo.condGlideK.toFixed(2)} K`
                              : '0,00 K'}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Comparative Dual SVG Bar Chart */}
              <div className="adw-card p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--adw-fg-subtle)' }}>
                  Comparativo Visual: COP Frigorífico vs. Potência Elétrica Total
                </h3>
                <svg
                  viewBox="0 0 680 230"
                  className="w-full"
                  aria-label="Comparativo Gráfico de COP e Potência Elétrica entre Cenários"
                >
                  {solvedList.map(({ scenario, result }, idx) => {
                    const rowY = 22 + idx * 50;
                    const copWidth = (result.copCooling / maxCop) * 195;
                    const totElec = result.compressorElecPowerKW + result.pumpPowerKW;
                    const elecWidth = (totElec / maxElec) * 195;
                    const labelShort =
                      scenario.name.length > 22 ? `${scenario.name.slice(0, 21)}…` : scenario.name;

                    return (
                      <g key={scenario.id}>
                        <text
                          x="6"
                          y={rowY + 14}
                          fontSize="11.5"
                          fontWeight="600"
                          fill="var(--adw-fg)"
                        >
                          {labelShort}
                        </text>
                        <text
                          x="6"
                          y={rowY + 29}
                          fontSize="10"
                          fill="var(--adw-fg-muted)"
                        >
                          {scenario.config.refrigerantId} ({scenario.config.tEvapC}/{scenario.config.tCondC} °C)
                        </text>

                        {/* COP bar */}
                        <rect
                          x="190"
                          y={rowY + 2}
                          width={Math.max(8, copWidth)}
                          height="14"
                          rx="3"
                          fill="var(--adw-accent)"
                        />
                        <text
                          x={196 + Math.max(8, copWidth)}
                          y={rowY + 13}
                          fontSize="10.5"
                          fontWeight="700"
                          fill="var(--adw-fg)"
                        >
                          COP {result.copCooling.toFixed(2)}
                        </text>

                        {/* Elec bar */}
                        <rect
                          x="190"
                          y={rowY + 20}
                          width={Math.max(8, elecWidth)}
                          height="14"
                          rx="3"
                          fill="var(--adw-warning)"
                        />
                        <text
                          x={196 + Math.max(8, elecWidth)}
                          y={rowY + 31}
                          fontSize="10.5"
                          fontWeight="600"
                          fill="var(--adw-fg-muted)"
                        >
                          {totElec.toFixed(2)} kW
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
