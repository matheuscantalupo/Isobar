import { createDesktopAdapter } from './desktopAdapter';
import { createWebAdapter } from './webAdapter';
import type { AppTarget, PlatformAdapter } from './types';

export type {
  AppImageBuildInfo,
  AppTarget,
  BootstrapResult,
  MigrationPayload,
  MigrationResult,
  PersistenceMode,
  PersistencePaths,
  PlatformAdapter,
  SaveResult,
} from './types';

export function detectAppTarget(): AppTarget {
  try {
    const envTarget = (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_APP_TARGET;
    if (envTarget === 'web') return 'web';
    if (envTarget === 'desktop') return 'desktop';
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (path.startsWith('/Isobar/') || path === '/Isobar') {
      return 'web';
    }
  }
  return 'desktop';
}

export function isExplicitWebBuild(): boolean {
  try {
    return (
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_APP_TARGET === 'web'
    );
  } catch {
    return false;
  }
}

export function createPlatformAdapter<TSettings, TScenario extends { id: string }>(
  sanitizeSettings: (raw: unknown) => TSettings
): PlatformAdapter<TSettings, TScenario> {
  if (detectAppTarget() === 'web') {
    return createWebAdapter<TSettings, TScenario>(sanitizeSettings);
  }
  return createDesktopAdapter<TSettings, TScenario>(sanitizeSettings);
}

export { createWebAdapter, createDesktopAdapter };
