import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LS_FALLBACK_SCENARIOS_KEY,
  LS_FALLBACK_SETTINGS_KEY,
  createWebAdapter,
} from './webAdapter.ts';

interface DummySettings {
  unitSystem: 'SI' | 'IP';
}
interface DummyScenario {
  id: string;
  name: string;
}

const sanitize = (raw: unknown): DummySettings => ({
  unitSystem: (raw as { unitSystem?: string })?.unitSystem === 'IP' ? 'IP' : 'SI',
});

function createMemoryStorage(shouldThrowOnSet = false): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (shouldThrowOnSet) {
        throw new Error('QuotaExceededError');
      }
      map.set(key, value);
    },
  };
}

function withGlobals(
  overrides: { indexedDB?: unknown; localStorage?: unknown },
  fn: () => Promise<void>
): Promise<void> {
  const prevIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const prevLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: overrides.indexedDB,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: overrides.localStorage,
  });

  return fn().finally(() => {
    if (prevIdb) Object.defineProperty(globalThis, 'indexedDB', prevIdb);
    else delete (globalThis as { indexedDB?: unknown }).indexedDB;

    if (prevLs) Object.defineProperty(globalThis, 'localStorage', prevLs);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  });
}

test('webAdapter falls back to reading and writing localStorage when indexedDB is missing', async () => {
  const ls = createMemoryStorage();
  await withGlobals({ indexedDB: undefined, localStorage: ls }, async () => {
    const adapter = createWebAdapter<DummySettings, DummyScenario>(sanitize);

    const saveS = await adapter.saveSettings({ unitSystem: 'IP' });
    assert.equal(saveS.ok, true);
    assert.equal(saveS.mode, 'local_fallback');
    assert.ok(saveS.warning && saveS.warning.includes('localStorage'));

    const saveSc = await adapter.saveScenarios([{ id: 'sc-1', name: 'Teste R290' }]);
    assert.equal(saveSc.ok, true);
    assert.equal(saveSc.mode, 'local_fallback');

    const boot = await adapter.bootstrap();
    assert.equal(boot.mode, 'local_fallback');
    assert.deepEqual(boot.settings, { unitSystem: 'IP' });
    assert.deepEqual(boot.scenarios, [{ id: 'sc-1', name: 'Teste R290' }]);
    assert.equal(boot.paths, null);
    assert.ok(boot.warnings.length >= 1);
  });
});

test('webAdapter falls back cleanly when indexedDB.open throws SecurityError', async () => {
  const ls = createMemoryStorage();
  ls.setItem(LS_FALLBACK_SETTINGS_KEY, JSON.stringify({ unitSystem: 'IP' }));
  ls.setItem(LS_FALLBACK_SCENARIOS_KEY, JSON.stringify([{ id: 'sc-2', name: 'Salvo antes' }]));

  const brokenIdb = {
    open() {
      throw new Error('SecurityError: IndexedDB bloqueado');
    },
  };

  await withGlobals({ indexedDB: brokenIdb, localStorage: ls }, async () => {
    const adapter = createWebAdapter<DummySettings, DummyScenario>(sanitize);
    const boot = await adapter.bootstrap();
    assert.equal(boot.mode, 'local_fallback');
    assert.deepEqual(boot.settings, { unitSystem: 'IP' });
    assert.deepEqual(boot.scenarios, [{ id: 'sc-2', name: 'Salvo antes' }]);
    assert.ok(boot.warnings.some((w) => w.includes('SecurityError')));

    const saveSc = await adapter.saveScenarios([
      { id: 'sc-2', name: 'Salvo antes' },
      { id: 'sc-3', name: 'Novo' },
    ]);
    assert.equal(saveSc.ok, true);
    assert.equal(saveSc.mode, 'local_fallback');
    assert.equal(JSON.parse(ls.getItem(LS_FALLBACK_SCENARIOS_KEY) || '[]').length, 2);
  });
});

test('webAdapter returns ok: false when both indexedDB and localStorage writes fail', async () => {
  const quotaLs = createMemoryStorage(true);
  await withGlobals({ indexedDB: undefined, localStorage: quotaLs }, async () => {
    const adapter = createWebAdapter<DummySettings, DummyScenario>(sanitize);
    const resSettings = await adapter.saveSettings({ unitSystem: 'SI' });
    assert.equal(resSettings.ok, false);
    assert.equal(resSettings.mode, 'local_fallback');
    assert.ok(resSettings.error && resSettings.error.includes('QuotaExceededError'));

    const resScenarios = await adapter.saveScenarios([{ id: 'x', name: 'X' }]);
    assert.equal(resScenarios.ok, false);
    assert.equal(resScenarios.mode, 'local_fallback');
    assert.ok(resScenarios.error && resScenarios.error.includes('QuotaExceededError'));
  });
});

test('webAdapter ignores corrupted JSON in localStorage without crashing', async () => {
  const ls = createMemoryStorage();
  ls.setItem(LS_FALLBACK_SETTINGS_KEY, '{invalid-json');
  ls.setItem(LS_FALLBACK_SCENARIOS_KEY, JSON.stringify({ not: 'an array' }));

  await withGlobals({ indexedDB: undefined, localStorage: ls }, async () => {
    const adapter = createWebAdapter<DummySettings, DummyScenario>(sanitize);
    const boot = await adapter.bootstrap();
    assert.equal(boot.mode, 'local_fallback');
    assert.equal(boot.settings, null);
    assert.deepEqual(boot.scenarios, []);
    assert.ok(boot.warnings.length >= 2);
  });
});
