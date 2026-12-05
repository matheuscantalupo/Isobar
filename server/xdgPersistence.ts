import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PERSISTENCE_SCHEMA_VERSION = 2;

export interface PersistedEngineeringSettings {
  unitSystem: 'SI' | 'IP';
  siPressureUnit: 'bar' | 'kPa';
  pressureBasis: 'abs' | 'gauge';
  enthalpyDatum: 'IIR' | 'ASHRAE';
}

export interface PersistedScenario {
  id: string;
  name: string;
  savedAt: string;
  updatedAt?: string;
  notes?: string;
  config: Record<string, unknown>;
}

export interface SettingsDocumentV2 {
  schemaVersion: 2;
  updatedAt: string;
  settings: PersistedEngineeringSettings;
}

export interface ScenariosDocumentV2 {
  schemaVersion: 2;
  updatedAt: string;
  scenarios: PersistedScenario[];
}

export interface XdgPaths {
  configDir: string;
  dataDir: string;
  settingsFile: string;
  scenariosFile: string;
  migrationFile: string;
}

export const DEFAULT_PERSISTED_SETTINGS: PersistedEngineeringSettings = {
  unitSystem: 'SI',
  siPressureUnit: 'bar',
  pressureBasis: 'abs',
  enthalpyDatum: 'IIR',
};

export function resolveXdgPaths(env: NodeJS.ProcessEnv = process.env): XdgPaths {
  const home = env.HOME && env.HOME.trim() ? path.resolve(env.HOME) : os.homedir();
  const xdgConfigHome =
    env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim()
      ? path.resolve(env.XDG_CONFIG_HOME)
      : path.join(home, '.config');
  const xdgDataHome =
    env.XDG_DATA_HOME && env.XDG_DATA_HOME.trim()
      ? path.resolve(env.XDG_DATA_HOME)
      : path.join(home, '.local', 'share');

  const configDir = path.join(xdgConfigHome, 'isobar');
  const dataDir = path.join(xdgDataHome, 'isobar');

  return {
    configDir,
    dataDir,
    settingsFile: path.join(configDir, 'settings.v2.json'),
    scenariosFile: path.join(dataDir, 'scenarios.v2.json'),
    migrationFile: path.join(dataDir, 'migration-state.json'),
  };
}

function assertConfinedPath(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Acesso negado fora do diretório XDG autorizado: ${resolvedTarget}`);
  }
  return resolvedTarget;
}

export function atomicWriteJsonFile(baseDir: string, targetPath: string, payload: unknown): void {
  const safeBase = path.resolve(baseDir);
  const safeTarget = assertConfinedPath(safeBase, targetPath);
  fs.mkdirSync(safeBase, { recursive: true, mode: 0o700 });

  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  const tmpPath = assertConfinedPath(
    safeBase,
    path.join(
      safeBase,
      `.${path.basename(safeTarget)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`
    )
  );

  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, serialized, 0, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, safeTarget);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
    throw err;
  }
}

export function normalizeSettings(raw: unknown): PersistedEngineeringSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    unitSystem: obj.unitSystem === 'IP' ? 'IP' : 'SI',
    siPressureUnit: obj.siPressureUnit === 'kPa' ? 'kPa' : 'bar',
    pressureBasis: obj.pressureBasis === 'gauge' ? 'gauge' : 'abs',
    enthalpyDatum: obj.enthalpyDatum === 'ASHRAE' ? 'ASHRAE' : 'IIR',
  };
}

export function normalizeScenario(raw: unknown, index = 0): PersistedScenario | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const cfg = obj.config && typeof obj.config === 'object' ? (obj.config as Record<string, unknown>) : null;
  if (!name || !cfg || typeof cfg.refrigerantId !== 'string' || typeof cfg.tEvapC !== 'number') {
    return null;
  }
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 120)
      : `migrated-${Date.now()}-${index}`;
  const savedAt =
    typeof obj.savedAt === 'string' && !Number.isNaN(Date.parse(obj.savedAt))
      ? obj.savedAt
      : new Date().toISOString();
  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : savedAt;
  const notes = typeof obj.notes === 'string' ? obj.notes.slice(0, 2000) : undefined;
  return {
    id,
    name: name.slice(0, 180),
    savedAt,
    updatedAt,
    ...(notes ? { notes } : {}),
    config: cfg,
  };
}

export function normalizeScenariosArray(raw: unknown): PersistedScenario[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: PersistedScenario[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = normalizeScenario(raw[i], i);
    if (!item) continue;
    let uniqueId = item.id;
    if (seenIds.has(uniqueId)) {
      uniqueId = `${item.id}-${i}`;
    }
    seenIds.add(uniqueId);
    out.push({ ...item, id: uniqueId });
    if (out.length >= 64) break;
  }
  return out;
}

function readJsonSafe(filePath: string): unknown | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) return null;
  return JSON.parse(raw);
}

export function loadOrMigrateXdgState(env: NodeJS.ProcessEnv = process.env): {
  paths: XdgPaths;
  settings: PersistedEngineeringSettings;
  scenarios: PersistedScenario[];
  migratedFromV1: boolean;
  warnings: string[];
} {
  const paths = resolveXdgPaths(env);
  const warnings: string[] = [];
  let migratedFromV1 = false;

  // Settings: v2 -> legacy v1 fallback
  let settings: PersistedEngineeringSettings = { ...DEFAULT_PERSISTED_SETTINGS };
  try {
    const v2 = readJsonSafe(paths.settingsFile) as Partial<SettingsDocumentV2> | null;
    if (v2 && typeof v2 === 'object') {
      settings = normalizeSettings((v2 as { settings?: unknown }).settings ?? v2);
    } else {
      const legacyCandidates = [
        path.join(paths.configDir, 'settings.v1.json'),
        path.join(paths.configDir, 'settings.json'),
      ];
      for (const leg of legacyCandidates) {
        if (!fs.existsSync(leg)) continue;
        const parsed = readJsonSafe(leg);
        if (parsed && typeof parsed === 'object') {
          settings = normalizeSettings((parsed as { settings?: unknown }).settings ?? parsed);
          atomicWriteJsonFile(paths.configDir, paths.settingsFile, {
            schemaVersion: 2,
            updatedAt: new Date().toISOString(),
            settings,
          } satisfies SettingsDocumentV2);
          migratedFromV1 = true;
          break;
        }
      }
    }
  } catch (err) {
    warnings.push(
      `Falha ao ler configurações em ${paths.settingsFile}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // Scenarios: v2 -> legacy v1 fallback
  let scenarios: PersistedScenario[] = [];
  try {
    const v2 = readJsonSafe(paths.scenariosFile) as Partial<ScenariosDocumentV2> | unknown[] | null;
    if (Array.isArray(v2)) {
      scenarios = normalizeScenariosArray(v2);
    } else if (v2 && typeof v2 === 'object' && Array.isArray((v2 as { scenarios?: unknown }).scenarios)) {
      scenarios = normalizeScenariosArray((v2 as { scenarios?: unknown }).scenarios);
    } else {
      const legacyCandidates = [
        path.join(paths.dataDir, 'scenarios.v1.json'),
        path.join(paths.dataDir, 'scenarios.json'),
      ];
      for (const leg of legacyCandidates) {
        if (!fs.existsSync(leg)) continue;
        const parsed = readJsonSafe(leg);
        const rawList = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { scenarios?: unknown }).scenarios)
            ? (parsed as { scenarios: unknown[] }).scenarios
            : null;
        if (rawList) {
          scenarios = normalizeScenariosArray(rawList);
          atomicWriteJsonFile(paths.dataDir, paths.scenariosFile, {
            schemaVersion: 2,
            updatedAt: new Date().toISOString(),
            scenarios,
          } satisfies ScenariosDocumentV2);
          migratedFromV1 = true;
          break;
        }
      }
    }
  } catch (err) {
    warnings.push(
      `Falha ao ler cenários em ${paths.scenariosFile}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return { paths, settings, scenarios, migratedFromV1, warnings };
}

export function saveSettingsXdg(
  rawSettings: unknown,
  env: NodeJS.ProcessEnv = process.env
): { paths: XdgPaths; document: SettingsDocumentV2 } {
  const paths = resolveXdgPaths(env);
  const document: SettingsDocumentV2 = {
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    settings: normalizeSettings(rawSettings),
  };
  atomicWriteJsonFile(paths.configDir, paths.settingsFile, document);
  return { paths, document };
}

export function saveScenariosXdg(
  rawScenarios: unknown,
  env: NodeJS.ProcessEnv = process.env
): { paths: XdgPaths; document: ScenariosDocumentV2 } {
  const paths = resolveXdgPaths(env);
  const document: ScenariosDocumentV2 = {
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    scenarios: normalizeScenariosArray(rawScenarios),
  };
  atomicWriteJsonFile(paths.dataDir, paths.scenariosFile, document);
  return { paths, document };
}

export function mergeLocalStorageMigrationXdg(
  payload: { settings?: unknown; scenarios?: unknown },
  env: NodeJS.ProcessEnv = process.env
): {
  paths: XdgPaths;
  settings: PersistedEngineeringSettings;
  scenarios: PersistedScenario[];
  mergedScenariosCount: number;
  mergedSettings: boolean;
} {
  const current = loadOrMigrateXdgState(env);
  let nextSettings = current.settings;
  let mergedSettings = false;

  if (!fs.existsSync(current.paths.settingsFile) && payload.settings) {
    nextSettings = normalizeSettings(payload.settings);
    saveSettingsXdg(nextSettings, env);
    mergedSettings = true;
  }

  const incoming = normalizeScenariosArray(payload.scenarios);
  const existingKeys = new Set(
    current.scenarios.map((s) => `${s.id}::${s.name.toLowerCase()}`)
  );
  const existingIds = new Set(current.scenarios.map((s) => s.id));
  const additions: PersistedScenario[] = [];

  for (const item of incoming) {
    const key = `${item.id}::${item.name.toLowerCase()}`;
    if (existingKeys.has(key) || existingIds.has(item.id)) continue;
    existingIds.add(item.id);
    additions.push(item);
  }

  let nextScenarios = current.scenarios;
  if (additions.length > 0) {
    nextScenarios = [...current.scenarios, ...additions].slice(0, 64);
    saveScenariosXdg(nextScenarios, env);
  }

  atomicWriteJsonFile(current.paths.dataDir, current.paths.migrationFile, {
    schemaVersion: 2,
    migratedLocalStorageAt: new Date().toISOString(),
    mergedScenariosCount: additions.length,
    mergedSettings,
  });

  return {
    paths: current.paths,
    settings: nextSettings,
    scenarios: nextScenarios,
    mergedScenariosCount: additions.length,
    mergedSettings,
  };
}
