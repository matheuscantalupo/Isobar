import { ISOBAR_RELEASES_LATEST_URL, ISOBAR_VERSION } from '../version';
import type {
  AppImageBuildInfo,
  BootstrapResult,
  MigrationPayload,
  MigrationResult,
  PlatformAdapter,
  SaveResult,
} from './types';

const IDB_NAME = 'isobar-web-db';
const IDB_VERSION = 1;
const STORE_KV = 'kv';
const KEY_SETTINGS = 'engineeringSettings.v2';
const KEY_SCENARIOS = 'savedScenarios.v2';

export const LS_FALLBACK_SETTINGS_KEY = 'isobar.engineeringSettings.v1';
export const LS_FALLBACK_SCENARIOS_KEY = 'isobar.savedScenarios.v1';

const FALLBACK_WARNING_MSG =
  'IndexedDB indisponível ou bloqueado; usando armazenamento secundário (localStorage). Exporte backups JSON regularmente.';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined' || localStorage === null) return null;
    return localStorage;
  } catch {
    return null;
  }
}

function readFallbackSettings<TSettings>(
  sanitizeSettings: (raw: unknown) => TSettings
): { settings: TSettings | null; warning?: string } {
  const ls = getLocalStorage();
  if (!ls) {
    return {
      settings: null,
      warning: 'localStorage também está indisponível neste navegador.',
    };
  }
  try {
    const raw = ls.getItem(LS_FALLBACK_SETTINGS_KEY);
    if (!raw) return { settings: null };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { settings: null, warning: 'Configurações locais em formato inválido foram ignoradas.' };
    }
    return { settings: sanitizeSettings(parsed) };
  } catch (err) {
    return {
      settings: null,
      warning: `Falha ao ler configurações do localStorage (${err instanceof Error ? err.message : String(err)}).`,
    };
  }
}

function readFallbackScenarios<TScenario extends { id: string }>(): {
  scenarios: TScenario[];
  warning?: string;
} {
  const ls = getLocalStorage();
  if (!ls) {
    return { scenarios: [] };
  }
  try {
    const raw = ls.getItem(LS_FALLBACK_SCENARIOS_KEY);
    if (!raw) return { scenarios: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { scenarios: [], warning: 'Cenários locais em formato inválido foram ignorados.' };
    }
    const valid = parsed.filter(
      (item): item is TScenario =>
        Boolean(item) && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
    );
    return { scenarios: valid };
  } catch (err) {
    return {
      scenarios: [],
      warning: `Falha ao ler cenários do localStorage (${err instanceof Error ? err.message : String(err)}).`,
    };
  }
}

function writeFallbackJson(key: string, value: unknown): { ok: true } | { ok: false; error: string } {
  const ls = getLocalStorage();
  if (!ls) {
    return { ok: false, error: 'localStorage indisponível ou bloqueado pelo navegador.' };
  }
  try {
    ls.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `Falha ao gravar no localStorage (cota excedida ou acesso negado): ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(IDB_NAME, IDB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba ou política do navegador'));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error ?? new Error(`Falha ao ler "${key}" no IndexedDB`));
    });
  } finally {
    db.close();
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Falha ao gravar "${key}" no IndexedDB`));
      tx.onabort = () => reject(tx.error ?? new Error(`Transação abortada ao gravar "${key}"`));
    });
  } finally {
    db.close();
  }
}

export function createWebAdapter<TSettings, TScenario extends { id: string }>(
  sanitizeSettings: (raw: unknown) => TSettings
): PlatformAdapter<TSettings, TScenario> {
  const bootstrapFallback = (reason?: string): BootstrapResult<TSettings, TScenario> => {
    const sRes = readFallbackSettings(sanitizeSettings);
    const scRes = readFallbackScenarios<TScenario>();
    const warnings: string[] = [
      reason
        ? `Falha ao acessar IndexedDB (${reason}); usando armazenamento secundário (localStorage). Exporte backups JSON regularmente.`
        : FALLBACK_WARNING_MSG,
    ];
    if (sRes.warning) warnings.push(sRes.warning);
    if (scRes.warning) warnings.push(scRes.warning);

    return {
      mode: 'local_fallback',
      settings: sRes.settings,
      scenarios: scRes.scenarios,
      paths: null,
      warnings,
      persistentStorageGranted: false,
    };
  };

  return {
    target: 'web',
    isWebBuild: true,
    storageLabel: 'Armazenamento local do navegador (IndexedDB / localStorage)',

    async bootstrap(): Promise<BootstrapResult<TSettings, TScenario>> {
      if (!hasIndexedDb()) {
        return bootstrapFallback();
      }

      const warnings: string[] = [];
      let rawSettings: unknown;
      let rawScenarios: unknown;

      try {
        [rawSettings, rawScenarios] = await Promise.all([
          idbGet<unknown>(KEY_SETTINGS),
          idbGet<unknown>(KEY_SCENARIOS),
        ]);
      } catch (err) {
        return bootstrapFallback(err instanceof Error ? err.message : String(err));
      }

      let persistentStorageGranted = false;
      try {
        if (
          typeof navigator !== 'undefined' &&
          navigator.storage &&
          typeof navigator.storage.persisted === 'function'
        ) {
          persistentStorageGranted = await navigator.storage.persisted();
        }
      } catch {
        persistentStorageGranted = false;
      }

      return {
        mode: 'indexeddb',
        settings: rawSettings ? sanitizeSettings(rawSettings) : null,
        scenarios: Array.isArray(rawScenarios) ? (rawScenarios as TScenario[]) : [],
        paths: null,
        warnings,
        persistentStorageGranted,
      };
    },

    async migrateFromLocalStorage(
      payload: MigrationPayload<TSettings, TScenario>
    ): Promise<MigrationResult<TSettings, TScenario>> {
      if (!hasIndexedDb()) {
        return { ok: false, mergedScenariosCount: 0, mergedSettings: false };
      }

      try {
        const existingSettings = await idbGet<unknown>(KEY_SETTINGS);
        const existingScenariosRaw = await idbGet<unknown>(KEY_SCENARIOS);
        const existingScenarios = Array.isArray(existingScenariosRaw)
          ? (existingScenariosRaw as TScenario[])
          : [];

        let mergedSettings = false;
        let nextSettings: TSettings | null = existingSettings
          ? sanitizeSettings(existingSettings)
          : null;
        if (!existingSettings && payload.settings) {
          nextSettings = sanitizeSettings(payload.settings);
          await idbSet(KEY_SETTINGS, nextSettings);
          mergedSettings = true;
        }

        const existingIds = new Set(existingScenarios.map((s) => s.id));
        const newItems = payload.scenarios.filter((s) => s && !existingIds.has(s.id));
        const mergedList = [...existingScenarios, ...newItems].slice(0, 64);
        if (newItems.length > 0) {
          await idbSet(KEY_SCENARIOS, mergedList);
        }

        return {
          ok: true,
          settings: nextSettings,
          scenarios: mergedList,
          mergedScenariosCount: newItems.length,
          mergedSettings,
          notice:
            newItems.length > 0 || mergedSettings
              ? `Dados locais anteriores migrados com sucesso para IndexedDB (${newItems.length} cenário(s)).`
              : null,
        };
      } catch {
        return { ok: false, mergedScenariosCount: 0, mergedSettings: false };
      }
    },

    async saveSettings(settings: TSettings): Promise<SaveResult> {
      if (hasIndexedDb()) {
        try {
          await idbSet(KEY_SETTINGS, settings);
          return { ok: true, mode: 'indexeddb' };
        } catch (idbErr) {
          const fb = writeFallbackJson(LS_FALLBACK_SETTINGS_KEY, settings);
          if (fb.ok) {
            return {
              ok: true,
              mode: 'local_fallback',
              warning: `IndexedDB falhou (${idbErr instanceof Error ? idbErr.message : String(idbErr)}); configurações salvas no armazenamento secundário (localStorage).`,
            };
          }
          return {
            ok: false,
            mode: 'local_fallback',
            error: `Erro ao gravar configurações no IndexedDB e no localStorage: ${fb.error}`,
          };
        }
      }

      const fb = writeFallbackJson(LS_FALLBACK_SETTINGS_KEY, settings);
      if (fb.ok) {
        return {
          ok: true,
          mode: 'local_fallback',
          warning: FALLBACK_WARNING_MSG,
        };
      }
      return {
        ok: false,
        mode: 'local_fallback',
        error: `Erro ao gravar configurações no localStorage (fallback): ${fb.error}`,
      };
    },

    async saveScenarios(scenarios: TScenario[]): Promise<SaveResult> {
      if (hasIndexedDb()) {
        try {
          await idbSet(KEY_SCENARIOS, scenarios);
          return { ok: true, mode: 'indexeddb' };
        } catch (idbErr) {
          const fb = writeFallbackJson(LS_FALLBACK_SCENARIOS_KEY, scenarios);
          if (fb.ok) {
            return {
              ok: true,
              mode: 'local_fallback',
              warning: `IndexedDB falhou (${idbErr instanceof Error ? idbErr.message : String(idbErr)}); cenários salvos no armazenamento secundário (localStorage).`,
            };
          }
          return {
            ok: false,
            mode: 'local_fallback',
            error: `Erro ao gravar cenários no IndexedDB e no localStorage: ${fb.error}`,
          };
        }
      }

      const fb = writeFallbackJson(LS_FALLBACK_SCENARIOS_KEY, scenarios);
      if (fb.ok) {
        return {
          ok: true,
          mode: 'local_fallback',
          warning: FALLBACK_WARNING_MSG,
        };
      }
      return {
        ok: false,
        mode: 'local_fallback',
        error: `Erro ao gravar cenários no localStorage (fallback): ${fb.error}`,
      };
    },

    async requestPersistentStorage(): Promise<boolean> {
      try {
        if (
          typeof navigator !== 'undefined' &&
          navigator.storage &&
          typeof navigator.storage.persist === 'function'
        ) {
          return await navigator.storage.persist();
        }
      } catch {
        return false;
      }
      return false;
    },

    async getDistributionInfo(): Promise<AppImageBuildInfo> {
      return {
        available: false,
        filename: `Isobar-${ISOBAR_VERSION}-x86_64.AppImage`,
        version: ISOBAR_VERSION,
        arch: 'x86_64',
        externalReleasesUrl: ISOBAR_RELEASES_LATEST_URL,
        note: 'As Releases oficiais para Linux AppImage são publicadas no GitHub Releases do repositório matheuscantalupo/Isobar.',
      };
    },
  };
}
