export interface PersistencePaths {
  configDir: string;
  dataDir: string;
  settingsFile: string;
  scenariosFile: string;
}

export type AppTarget = 'desktop' | 'web';

export type PersistenceMode = 'xdg' | 'indexeddb' | 'local_fallback' | 'initializing';

export interface BootstrapResult<TSettings, TScenario> {
  mode: 'xdg' | 'indexeddb' | 'local_fallback';
  settings: TSettings | null;
  scenarios: TScenario[];
  migratedFromV1?: boolean;
  migratedNotice?: string | null;
  paths: PersistencePaths | null;
  warnings: string[];
  persistentStorageGranted?: boolean;
}

export interface SaveResult {
  ok: boolean;
  mode: 'xdg' | 'indexeddb' | 'local_fallback';
  paths?: PersistencePaths | null;
  error?: string;
  warning?: string;
}

export interface MigrationPayload<TSettings, TScenario> {
  settings: TSettings | null;
  scenarios: TScenario[];
}

export interface MigrationResult<TSettings, TScenario> {
  ok: boolean;
  settings?: TSettings | null;
  scenarios?: TScenario[];
  mergedScenariosCount: number;
  mergedSettings: boolean;
  notice?: string | null;
}

export interface AppImageBuildInfo {
  available: boolean;
  filename: string;
  version: string;
  arch: string;
  sizeBytes?: number;
  sha256?: string;
  downloadUrl?: string;
  sourceUrl?: string;
  checksumsUrl?: string;
  externalReleasesUrl?: string;
  note?: string;
}

export interface PlatformAdapter<TSettings, TScenario> {
  readonly target: AppTarget;
  readonly isWebBuild: boolean;
  readonly storageLabel: string;
  bootstrap(): Promise<BootstrapResult<TSettings, TScenario>>;
  migrateFromLocalStorage(
    payload: MigrationPayload<TSettings, TScenario>
  ): Promise<MigrationResult<TSettings, TScenario>>;
  saveSettings(settings: TSettings): Promise<SaveResult>;
  saveScenarios(scenarios: TScenario[]): Promise<SaveResult>;
  requestPersistentStorage?(): Promise<boolean>;
  getDistributionInfo(): Promise<AppImageBuildInfo | null>;
}
