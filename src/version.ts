declare const __ISOBAR_VERSION__: string | undefined;

/**
 * Single source of truth for the Isobar version string.
 * In Vite builds this is injected via `define.__ISOBAR_VERSION__` from `package.json`.
 * In direct Node.js / `tsx` execution (tests, scripts) it falls back to the constant below.
 */
export const ISOBAR_VERSION: string =
  typeof __ISOBAR_VERSION__ === 'string' && __ISOBAR_VERSION__.length > 0
    ? __ISOBAR_VERSION__
    : '2.2.0-rc.9';

export const ISOBAR_REPO_URL = 'https://github.com/matheuscantalupo/Isobar';
export const ISOBAR_RELEASES_LATEST_URL =
  'https://github.com/matheuscantalupo/Isobar/releases/latest';
