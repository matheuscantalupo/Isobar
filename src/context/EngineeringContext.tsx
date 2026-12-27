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
import {
  AppTarget,
  PersistenceMode,
  PersistencePaths,
  PlatformAdapter,
  createPlatformAdapter,
  createWebAdapter,
} from '../platform';
import {
  ScenarioBatchValidationResult,
  validateImportedScenarios,
} from '../utils/scenarioValidation';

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

export type { PersistencePaths };

export interface PersistenceStatus {
  target: AppTarget;
  mode: PersistenceMode;
  hydrated: boolean;
  saving: boolean;
  lastSavedAt: string | null;
  lastError: string | null;
  migratedNotice: string | null;
  paths: PersistencePaths | null;
  persistentStorageGranted: boolean;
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
  importScenariosDetailed: (
    items: unknown
  ) => ScenarioBatchValidationResult<SavedCycleScenario>;
  persistence: PersistenceStatus;
  requestPersistentStorage: () => Promise<boolean>;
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
const MIGRATED_FLAG_KEY = 'isobar.xdgMigrated.v2';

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

  const adapterRef = useRef<PlatformAdapter<EngineeringSettings, SavedCycleScenario> | null>(null);
  if (!adapterRef.current) {
    adapterRef.current = createPlatformAdapter<EngineeringSettings, SavedCycleScenario>(
      sanitizeSettings
    );
  }

  const [persistence, setPersistence] = useState<PersistenceStatus>(() => ({
    target: adapterRef.current!.target,
    mode: 'initializing',
    hydrated: false,
    saving: false,
    lastSavedAt: null,
    lastError: null,
    migratedNotice: null,
    paths: null,
    persistentStorageGranted: false,
  }));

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

  // Bootstrap from platform adapter (XDG on Linux Desktop, IndexedDB on Web PWA) + one-time legacy localStorage migration
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let adapter = adapterRef.current!;
      let boot;
      try {
        boot = await adapter.bootstrap();
      } catch (err) {
        if (cancelled) return;
        // If desktop loopback API is unavailable (e.g. static hosting fallback), transparently switch to IndexedDB web adapter
        if (adapter.target === 'desktop') {
          const fallbackWeb = createWebAdapter<EngineeringSettings, SavedCycleScenario>(
            sanitizeSettings
          );
          adapterRef.current = fallbackWeb;
          adapter = fallbackWeb;
          boot = await adapter.bootstrap();
        } else {
          hydratedRef.current = true;
          setPersistence({
            target: adapter.target,
            mode: 'local_fallback',
            hydrated: true,
            saving: false,
            lastSavedAt: null,
            lastError: `Persistência indisponível (${err instanceof Error ? err.message : 'erro de conexão'}); usando cache local secundário.`,
            migratedNotice: null,
            paths: null,
            persistentStorageGranted: false,
          });
          return;
        }
      }

      if (cancelled) return;

      let effectiveSettings = boot.settings ? sanitizeSettings(boot.settings) : readLocalCacheSettings() ?? DEFAULT_SETTINGS;
      let effectiveScenarios = Array.isArray(boot.scenarios) ? boot.scenarios : [];
      let notice: string | null = boot.migratedNotice ?? null;

      let alreadyMigratedLs: boolean;
      try {
        alreadyMigratedLs = localStorage.getItem(MIGRATED_FLAG_KEY) === '1';
      } catch {
        alreadyMigratedLs = false;
      }

      const localSettings = readLocalCacheSettings();
      const localScenarios = readLocalCacheScenarios();

      if (
        boot.mode !== 'local_fallback' &&
        !alreadyMigratedLs &&
        (localSettings || localScenarios.length > 0)
      ) {
        const mig = await adapter.migrateFromLocalStorage({
          settings: localSettings,
          scenarios: localScenarios,
        });
        if (mig.ok && !cancelled) {
          if (mig.settings) effectiveSettings = sanitizeSettings(mig.settings);
          if (Array.isArray(mig.scenarios)) effectiveScenarios = mig.scenarios;
          if (mig.notice) notice = mig.notice;
          try {
            localStorage.setItem(MIGRATED_FLAG_KEY, '1');
          } catch {
            /* ignore */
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
        target: adapter.target,
        mode: boot.mode,
        hydrated: true,
        saving: false,
        lastSavedAt: boot.mode === 'local_fallback' ? null : new Date().toISOString(),
        lastError: boot.warnings.length > 0 ? boot.warnings.join(' | ') : null,
        migratedNotice: notice,
        paths: boot.paths ?? null,
        persistentStorageGranted: Boolean(boot.persistentStorageGranted),
      });
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist settings via active platform adapter + secondary cache mirror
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
    void adapterRef.current!.saveSettings(settings).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setPersistence((prev) => ({
          ...prev,
          mode: result.mode,
          saving: false,
          lastSavedAt: new Date().toISOString(),
          lastError: result.warning ?? null,
          paths: result.paths ?? prev.paths,
        }));
      } else {
        setPersistence((prev) => ({
          ...prev,
          saving: false,
          lastError: result.error ?? 'Erro ao salvar configurações.',
        }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [settings]);

  // Persist scenarios via active platform adapter + secondary cache mirror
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
    void adapterRef.current!.saveScenarios(savedScenarios).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setPersistence((prev) => ({
          ...prev,
          mode: result.mode,
          saving: false,
          lastSavedAt: new Date().toISOString(),
          lastError: result.warning ?? null,
          paths: result.paths ?? prev.paths,
        }));
      } else {
        setPersistence((prev) => ({
          ...prev,
          saving: false,
          lastError: result.error ?? 'Erro ao salvar cenários.',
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

  const savedScenariosRef = useRef<SavedCycleScenario[]>(savedScenarios);
  useEffect(() => {
    savedScenariosRef.current = savedScenarios;
  }, [savedScenarios]);

  const importScenariosDetailed = useCallback(
    (items: unknown): ScenarioBatchValidationResult<SavedCycleScenario> => {
      const existingIds = savedScenariosRef.current.map((s) => s.id);
      const result = validateImportedScenarios(items, existingIds);
      if (result.valid.length > 0) {
        setSavedScenarios((prev) => {
          const prevIds = new Set(prev.map((p) => p.id));
          const deduped = result.valid.map((v, i) => ({
            ...v,
            id: prevIds.has(v.id)
              ? `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`
              : v.id,
          }));
          return [...deduped, ...prev].slice(0, 64);
        });
      }
      return result;
    },
    []
  );

  const importScenarios = useCallback(
    (items: SavedCycleScenario[]): number => {
      return importScenariosDetailed(items).valid.length;
    },
    [importScenariosDetailed]
  );

  const requestPersistentStorage = useCallback(async (): Promise<boolean> => {
    const adapter = adapterRef.current;
    if (!adapter?.requestPersistentStorage) return false;
    const granted = await adapter.requestPersistentStorage();
    setPersistence((prev) => ({ ...prev, persistentStorageGranted: granted }));
    return granted;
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
        importScenariosDetailed,
        persistence,
        requestPersistentStorage,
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
