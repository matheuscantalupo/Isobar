import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CycleInput } from '../thermo/cycles';
import {
  EngineeringSettings,
  EnthalpyDatum,
  PressureBasis,
  SiPressureUnit,
  UnitSystem,
} from '../thermo/units';
import {
  CoolPropRuntimeStatus,
  getCoolPropStatus,
  initCoolProp,
  subscribeCoolPropStatus,
} from '../thermo/coolpropEngine';

export type ModuleTab =
  | 'cycles'
  | 'compare'
  | 'diagrams'
  | 'brines'
  | 'psychro'
  | 'piping'
  | 'exchangers'
  | 'aux'
  | 'loads'
  | 'transient'
  | 'system'
  | 'evaluation';

export interface SavedCycleScenario {
  id: string;
  name: string;
  savedAt: string;
  updatedAt?: string;
  notes?: string;
  config: CycleInput;
}

export interface PersistencePaths {
  configDir: string;
  dataDir: string;
  settingsFile: string;
  scenariosFile: string;
}

export interface PersistenceStatus {
  mode: 'xdg' | 'local_fallback' | 'initializing';
  hydrated: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  lastError: string | null;
  migratedNotice: string | null;
  paths: PersistencePaths | null;
}

export interface CycleHandoffSeed {
  nonce: number;
  coolingCapacityKW?: number;
  tEvapC?: number;
  tCondC?: number;
  fullConfig?: CycleInput;
}

export interface PipingHandoffSeed {
  nonce: number;
  refrigerantId: string;
  coolingCapacityKW: number;
  tEvapC: number;
  tCondC: number;
}

export interface ValveHandoffSeed {
  nonce: number;
  refrigerantId: string;
  coolingCapacityKW: number;
  tEvapC: number;
  tCondC: number;
  subcoolK: number;
  superheatK: number;
}

export interface HxHandoffSeed {
  nonce: number;
  refrigerantId: string;
  heatDutyKW: number;
  tRefSatC: number;
  type: 'plate_evap' | 'plate_cond' | 'evaporator_air' | 'condenser_air';
}

interface EngineeringContextValue extends EngineeringSettings {
  activeTab: ModuleTab;
  setActiveTab: (tab: ModuleTab) => void;
  setUnitSystem: (u: UnitSystem) => void;
  setSiPressureUnit: (p: SiPressureUnit) => void;
  setPressureBasis: (p: PressureBasis) => void;
  setEnthalpyDatum: (d: EnthalpyDatum) => void;
  savedScenarios: SavedCycleScenario[];
  saveScenario: (name: string, config: CycleInput, notes?: string) => void;
  duplicateScenario: (id: string) => void;
  updateScenario: (id: string, patch: { name?: string; notes?: string; config?: CycleInput }) => void;
  deleteScenario: (id: string) => void;
  importScenarios: (items: SavedCycleScenario[]) => number;
  persistence: PersistenceStatus;
  dismissPersistenceError: () => void;
  dismissMigratedNotice: () => void;
  coolpropStatus: CoolPropRuntimeStatus;
  coolpropTick: number;
  cycleSeed: CycleHandoffSeed | null;
  sendToCycles: (seed: Omit<CycleHandoffSeed, 'nonce'>) => void;
  pipingSeed: PipingHandoffSeed | null;
  sendToPiping: (seed: Omit<PipingHandoffSeed, 'nonce'>) => void;
  valveSeed: ValveHandoffSeed | null;
  sendToValve: (seed: Omit<ValveHandoffSeed, 'nonce'>) => void;
  hxSeed: HxHandoffSeed | null;
  sendToHx: (seed: Omit<HxHandoffSeed, 'nonce'>) => void;
}

const LEGACY_SETTINGS_KEY = 'isobar.engineeringSettings.v1';
const LEGACY_SCENARIOS_KEY = 'isobar.savedScenarios.v1';
const XDG_MIGRATED_FLAG_KEY = 'isobar.xdgMigrated.v2';

const DEFAULT_SETTINGS: EngineeringSettings = {
  unitSystem: 'SI',
  siPressureUnit: 'bar',
  pressureBasis: 'abs',
  enthalpyDatum: 'IIR',
};

function sanitizeSettings(raw: unknown): EngineeringSettings {
  const parsed = raw && typeof raw === 'object' ? (raw as Partial<EngineeringSettings>) : {};
  return {
    unitSystem: parsed.unitSystem === 'IP' ? 'IP' : 'SI',
    siPressureUnit: parsed.siPressureUnit === 'kPa' ? 'kPa' : 'bar',
    pressureBasis: parsed.pressureBasis === 'gauge' ? 'gauge' : 'abs',
    enthalpyDatum: parsed.enthalpyDatum === 'ASHRAE' ? 'ASHRAE' : 'IIR',
  };
}

function readLocalCacheSettings(): EngineeringSettings | null {
  try {
    const raw = localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return null;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

function readLocalCacheScenarios(): SavedCycleScenario[] {
  try {
    const raw = localStorage.getItem(LEGACY_SCENARIOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const EngineeringContext = createContext<EngineeringContextValue | null>(null);

export const EngineeringProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<ModuleTab>('cycles');
  const [settings, setSettings] = useState<EngineeringSettings>(
    () => readLocalCacheSettings() ?? DEFAULT_SETTINGS
  );
  const [savedScenarios, setSavedScenarios] = useState<SavedCycleScenario[]>(() =>
    readLocalCacheScenarios()
  );

  const [persistence, setPersistence] = useState<PersistenceStatus>({
    mode: 'initializing',
    hydrated: false,
    saving: false,
    lastSavedAt: null,
    lastError: null,
    migratedNotice: null,
    paths: null,
  });

  const [cycleSeed, setCycleSeed] = useState<CycleHandoffSeed | null>(null);
  const [pipingSeed, setPipingSeed] = useState<PipingHandoffSeed | null>(null);
  const [valveSeed, setValveSeed] = useState<ValveHandoffSeed | null>(null);
  const [hxSeed, setHxSeed] = useState<HxHandoffSeed | null>(null);

  const [coolpropStatus, setCoolpropStatus] = useState<CoolPropRuntimeStatus>(() =>
    getCoolPropStatus()
  );
  const [coolpropTick, setCoolpropTick] = useState(0);

  const hydratedRef = useRef(false);
  const skipNextSettingsSyncRef = useRef(false);
  const skipNextScenariosSyncRef = useRef(false);

  // Initialize offline CoolProp WASM engine on startup and re-render modules once ready
  useEffect(() => {
    const unsub = subscribeCoolPropStatus(() => {
      setCoolpropStatus({ ...getCoolPropStatus() });
      setCoolpropTick((t) => t + 1);
    });
    void initCoolProp();
    return unsub;
  }, []);

  // Bootstrap from XDG storage + one-time migration from legacy localStorage
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/persistence/bootstrap', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const boot = (await res.json()) as {
          settings?: EngineeringSettings;
          scenarios?: SavedCycleScenario[];
          migratedFromV1?: boolean;
          paths?: PersistencePaths;
          warnings?: string[];
        };

        if (cancelled) return;

        let effectiveSettings = sanitizeSettings(boot.settings);
        let effectiveScenarios = Array.isArray(boot.scenarios) ? boot.scenarios : [];
        let notice: string | null = boot.migratedFromV1
          ? 'Dados legados em diretório XDG v1 migrados automaticamente para o formato v2.'
          : null;

        let alreadyMigratedLs = false;
        try {
          alreadyMigratedLs = localStorage.getItem(XDG_MIGRATED_FLAG_KEY) === '1';
        } catch {
          alreadyMigratedLs = false;
        }

        const localSettings = readLocalCacheSettings();
        const localScenarios = readLocalCacheScenarios();

        if (!alreadyMigratedLs && (localSettings || localScenarios.length > 0)) {
          const migRes = await fetch('/api/persistence/migrate-localstorage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              settings: localSettings,
              scenarios: localScenarios,
            }),
          });
          if (migRes.ok) {
            const migData = (await migRes.json()) as {
              settings?: EngineeringSettings;
              scenarios?: SavedCycleScenario[];
              mergedScenariosCount?: number;
              mergedSettings?: boolean;
            };
            if (!cancelled) {
              if (migData.settings) effectiveSettings = sanitizeSettings(migData.settings);
              if (Array.isArray(migData.scenarios)) effectiveScenarios = migData.scenarios;
              if ((migData.mergedScenariosCount ?? 0) > 0 || migData.mergedSettings) {
                notice = `Migração automática concluída: ${migData.mergedScenariosCount ?? 0} cenário(s) recuperado(s) do armazenamento local anterior para ~/.local/share/isobar/.`;
              }
              try {
                localStorage.setItem(XDG_MIGRATED_FLAG_KEY, '1');
              } catch {
                /* ignore */
              }
            }
          }
        }

        if (cancelled) return;

        skipNextSettingsSyncRef.current = true;
        skipNextScenariosSyncRef.current = true;
        hydratedRef.current = true;

        setSettings(effectiveSettings);
        setSavedScenarios(effectiveScenarios);
        setPersistence({
          mode: 'xdg',
          hydrated: true,
          saving: false,
          lastSavedAt: new Date().toISOString(),
          lastError:
            boot.warnings && boot.warnings.length > 0 ? boot.warnings.join(' | ') : null,
          migratedNotice: notice,
          paths: boot.paths ?? null,
        });
      } catch (err) {
        if (cancelled) return;
        hydratedRef.current = true;
        setPersistence({
          mode: 'local_fallback',
          hydrated: true,
          saving: false,
          lastSavedAt: null,
          lastError: `Persistência XDG indisponível (${err instanceof Error ? err.message : 'erro de conexão'}); usando cache local secundário.`,
          migratedNotice: null,
          paths: null,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist settings to XDG (~/.config/isobar/settings.v2.json) + cache mirror
  useEffect(() => {
    try {
      localStorage.setItem(LEGACY_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* secondary cache only */
    }
    if (!hydratedRef.current) return;
    if (skipNextSettingsSyncRef.current) {
      skipNextSettingsSyncRef.current = false;
      return;
    }

    let cancelled = false;
    setPersistence((prev) => ({ ...prev, saving: true }));
    fetch('/api/persistence/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.ok === false) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        if (!cancelled) {
          setPersistence((prev) => ({
            ...prev,
            mode: 'xdg',
            saving: false,
            lastSavedAt: new Date().toISOString(),
            lastError: null,
            paths: body.paths ?? prev.paths,
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPersistence((prev) => ({
            ...prev,
            saving: false,
            lastError: `Erro ao gravar configurações em ~/.config/isobar/: ${err instanceof Error ? err.message : String(err)}`,
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [settings]);

  // Persist scenarios to XDG (~/.local/share/isobar/scenarios.v2.json) + cache mirror
  useEffect(() => {
    try {
      localStorage.setItem(LEGACY_SCENARIOS_KEY, JSON.stringify(savedScenarios));
    } catch {
      /* secondary cache only */
    }
    if (!hydratedRef.current) return;
    if (skipNextScenariosSyncRef.current) {
      skipNextScenariosSyncRef.current = false;
      return;
    }

    let cancelled = false;
    setPersistence((prev) => ({ ...prev, saving: true }));
    fetch('/api/persistence/scenarios', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: savedScenarios }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.ok === false) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        if (!cancelled) {
          setPersistence((prev) => ({
            ...prev,
            mode: 'xdg',
            saving: false,
            lastSavedAt: new Date().toISOString(),
            lastError: null,
            paths: body.paths ?? prev.paths,
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPersistence((prev) => ({
            ...prev,
            saving: false,
            lastError: `Erro ao gravar cenários em ~/.local/share/isobar/: ${err instanceof Error ? err.message : String(err)}`,
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [savedScenarios]);

  const setUnitSystem = useCallback(
    (unitSystem: UnitSystem) => setSettings((p) => ({ ...p, unitSystem })),
    []
  );
  const setSiPressureUnit = useCallback(
    (siPressureUnit: SiPressureUnit) => setSettings((p) => ({ ...p, siPressureUnit })),
    []
  );
  const setPressureBasis = useCallback(
    (pressureBasis: PressureBasis) => setSettings((p) => ({ ...p, pressureBasis })),
    []
  );
  const setEnthalpyDatum = useCallback(
    (enthalpyDatum: EnthalpyDatum) => setSettings((p) => ({ ...p, enthalpyDatum })),
    []
  );

  const saveScenario = useCallback((name: string, config: CycleInput, notes?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const item: SavedCycleScenario = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      savedAt: now,
      updatedAt: now,
      ...(notes?.trim() ? { notes: notes.trim() } : {}),
      config,
    };
    setSavedScenarios((prev) => [item, ...prev].slice(0, 64));
  }, []);

  const duplicateScenario = useCallback((id: string) => {
    setSavedScenarios((prev) => {
      const target = prev.find((s) => s.id === id);
      if (!target) return prev;
      const now = new Date().toISOString();
      const copy: SavedCycleScenario = {
        ...target,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: `${target.name} (Cópia)`,
        savedAt: now,
        updatedAt: now,
        config: { ...target.config },
      };
      return [copy, ...prev].slice(0, 64);
    });
  }, []);

  const updateScenario = useCallback(
    (id: string, patch: { name?: string; notes?: string; config?: CycleInput }) => {
      setSavedScenarios((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                ...(patch.name !== undefined && patch.name.trim()
                  ? { name: patch.name.trim() }
                  : {}),
                ...(patch.notes !== undefined ? { notes: patch.notes.trim() || undefined } : {}),
                ...(patch.config ? { config: patch.config } : {}),
                updatedAt: new Date().toISOString(),
              }
            : s
        )
      );
    },
    []
  );

  const deleteScenario = useCallback((id: string) => {
    setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const importScenarios = useCallback((items: SavedCycleScenario[]): number => {
    const valid = items.filter(
      (x) =>
        x &&
        typeof x.name === 'string' &&
        x.config &&
        typeof x.config.refrigerantId === 'string' &&
        typeof x.config.tEvapC === 'number'
    );
    if (valid.length === 0) return 0;
    setSavedScenarios((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const fresh = valid.map((v, i) => ({
        ...v,
        id: existingIds.has(v.id)
          ? `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`
          : v.id,
      }));
      return [...fresh, ...prev].slice(0, 64);
    });
    return valid.length;
  }, []);

  const dismissPersistenceError = useCallback(
    () => setPersistence((prev) => ({ ...prev, lastError: null })),
    []
  );

  const dismissMigratedNotice = useCallback(
    () => setPersistence((prev) => ({ ...prev, migratedNotice: null })),
    []
  );

  const sendToCycles = useCallback((seed: Omit<CycleHandoffSeed, 'nonce'>) => {
    setCycleSeed({ ...seed, nonce: Date.now() });
    setActiveTab('cycles');
  }, []);

  const sendToPiping = useCallback((seed: Omit<PipingHandoffSeed, 'nonce'>) => {
    setPipingSeed({ ...seed, nonce: Date.now() });
    setActiveTab('piping');
  }, []);

  const sendToValve = useCallback((seed: Omit<ValveHandoffSeed, 'nonce'>) => {
    setValveSeed({ ...seed, nonce: Date.now() });
    setActiveTab('aux');
  }, []);

  const sendToHx = useCallback((seed: Omit<HxHandoffSeed, 'nonce'>) => {
    setHxSeed({ ...seed, nonce: Date.now() });
    setActiveTab('exchangers');
  }, []);

  return (
    <EngineeringContext.Provider
      value={{
        activeTab,
        setActiveTab,
        ...settings,
        setUnitSystem,
        setSiPressureUnit,
        setPressureBasis,
        setEnthalpyDatum,
        savedScenarios,
        saveScenario,
        duplicateScenario,
        updateScenario,
        deleteScenario,
        importScenarios,
        persistence,
        dismissPersistenceError,
        dismissMigratedNotice,
        coolpropStatus,
        coolpropTick,
        cycleSeed,
        sendToCycles,
        pipingSeed,
        sendToPiping,
        valveSeed,
        sendToValve,
        hxSeed,
        sendToHx,
      }}
    >
      {children}
    </EngineeringContext.Provider>
  );
};

export function useEngineering(): EngineeringContextValue {
  const ctx = useContext(EngineeringContext);
  if (!ctx) {
    throw new Error('useEngineering must be used inside EngineeringProvider');
  }
  return ctx;
}
