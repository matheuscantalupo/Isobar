import { ISOBAR_RELEASES_LATEST_URL, ISOBAR_VERSION } from '../version';
import type {
  AppImageBuildInfo,
  BootstrapResult,
  MigrationPayload,
  MigrationResult,
  PersistencePaths,
  PlatformAdapter,
  SaveResult,
} from './types';

export function createDesktopAdapter<TSettings, TScenario>(
  sanitizeSettings: (raw: unknown) => TSettings
): PlatformAdapter<TSettings, TScenario> {
  return {
    target: 'desktop',
    isWebBuild: false,
    storageLabel: 'XDG (~/.config/isobar & ~/.local/share/isobar)',

    async bootstrap(): Promise<BootstrapResult<TSettings, TScenario>> {
      const res = await fetch('/api/persistence/bootstrap', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const boot = (await res.json()) as {
        settings?: unknown;
        scenarios?: TScenario[];
        migratedFromV1?: boolean;
        paths?: PersistencePaths;
        warnings?: string[];
      };
      return {
        mode: 'xdg',
        settings: sanitizeSettings(boot.settings),
        scenarios: Array.isArray(boot.scenarios) ? boot.scenarios : [],
        migratedFromV1: boot.migratedFromV1,
        migratedNotice: boot.migratedFromV1
          ? 'Dados legados em diretório XDG v1 migrados automaticamente para o formato v2.'
          : null,
        paths: boot.paths ?? null,
        warnings: Array.isArray(boot.warnings) ? boot.warnings : [],
      };
    },

    async migrateFromLocalStorage(
      payload: MigrationPayload<TSettings, TScenario>
    ): Promise<MigrationResult<TSettings, TScenario>> {
      const migRes = await fetch('/api/persistence/migrate-localstorage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!migRes.ok) {
        return { ok: false, mergedScenariosCount: 0, mergedSettings: false };
      }
      const migData = (await migRes.json()) as {
        settings?: unknown;
        scenarios?: TScenario[];
        mergedScenariosCount?: number;
        mergedSettings?: boolean;
      };
      const mergedScenariosCount = migData.mergedScenariosCount ?? 0;
      const mergedSettings = Boolean(migData.mergedSettings);
      return {
        ok: true,
        settings: migData.settings ? sanitizeSettings(migData.settings) : null,
        scenarios: Array.isArray(migData.scenarios) ? migData.scenarios : undefined,
        mergedScenariosCount,
        mergedSettings,
        notice:
          mergedScenariosCount > 0 || mergedSettings
            ? `Migração automática concluída: ${mergedScenariosCount} cenário(s) recuperado(s) do armazenamento local anterior para ~/.local/share/isobar/.`
            : null,
      };
    },

    async saveSettings(settings: TSettings): Promise<SaveResult> {
      try {
        const res = await fetch('/api/persistence/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          paths?: PersistencePaths;
        };
        if (!res.ok || body.ok === false) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        return { ok: true, mode: 'xdg', paths: body.paths ?? null };
      } catch (err) {
        return {
          ok: false,
          mode: 'xdg',
          error: `Erro ao gravar configurações em ~/.config/isobar/: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },

    async saveScenarios(scenarios: TScenario[]): Promise<SaveResult> {
      try {
        const res = await fetch('/api/persistence/scenarios', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenarios }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          paths?: PersistencePaths;
        };
        if (!res.ok || body.ok === false) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        return { ok: true, mode: 'xdg', paths: body.paths ?? null };
      } catch (err) {
        return {
          ok: false,
          mode: 'xdg',
          error: `Erro ao gravar cenários em ~/.local/share/isobar/: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },

    async getDistributionInfo(): Promise<AppImageBuildInfo | null> {
      try {
        const res = await fetch('/api/appimage/info', { cache: 'no-store' });
        if (!res.ok) return null;
        return (await res.json()) as AppImageBuildInfo;
      } catch {
        return {
          available: false,
          filename: `Isobar-${ISOBAR_VERSION}-x86_64.AppImage`,
          version: ISOBAR_VERSION,
          arch: 'x86_64',
          externalReleasesUrl: ISOBAR_RELEASES_LATEST_URL,
        };
      }
    },
  };
}
