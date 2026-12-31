import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '/Isobar/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const withoutTrailing = withLeading.replace(/\/+$/, '');
  return withoutTrailing.length === 0 ? '/' : `${withoutTrailing}/`;
}

export default defineConfig(({ command }) => {
  const appTarget = process.env.APP_TARGET; // 'desktop' | 'web' | undefined (preview/default)
  const isWebBuild = appTarget === 'web';
  const isDesktopBuild = appTarget === 'desktop';
  const base = isWebBuild ? normalizeBasePath(process.env.APP_BASE_PATH) : '/';
  const outDir = isWebBuild ? 'dist-web' : isDesktopBuild ? 'dist-desktop' : 'dist';
  const enablePwa = !isDesktopBuild;

  return {
    base,
    define: {
      __ISOBAR_VERSION__: JSON.stringify(pkg.version),
      'import.meta.env.VITE_APP_TARGET': JSON.stringify(isWebBuild ? 'web' : 'desktop'),
      'import.meta.env.VITE_ENABLE_PWA': JSON.stringify(
        enablePwa && command === 'build' ? 'true' : 'false'
      ),
    },
    build: {
      outDir,
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(enablePwa
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              injectRegister: null,
              includeAssets: [
                'favicon.svg',
                'icon.svg',
                'icon-symbolic.svg',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
              ],
              manifest: {
                id: base,
                name: 'Isobar — Engenharia de Refrigeração',
                short_name: 'Isobar',
                description:
                  'Suíte offline de engenharia de refrigeração e termodinâmica aplicada com CoolProp HEOS/VLE, esquemáticos interativos e relatórios PDF.',
                lang: 'pt-BR',
                theme_color: '#1a2748',
                background_color: '#1a2748',
                display: 'standalone',
                start_url: base,
                scope: base,
                icons: [
                  {
                    src: `${base}pwa-192x192.png`,
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: `${base}pwa-512x512.png`,
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: `${base}pwa-maskable-512x512.png`,
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,wasm,ttf}'],
                maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
                navigateFallback: `${base}index.html`,
                navigateFallbackDenylist: [/^\/api\//],
                cleanupOutdatedCaches: true,
              },
              devOptions: {
                enabled: false,
              },
            }),
          ]
        : []),
      // Copies src/assets into outDir if present so root-relative URLs still resolve.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const resolvedOut = path.resolve(__dirname, outDir);
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const outAssets = path.resolve(resolvedOut, 'src/assets');
          if (fs.existsSync(resolvedOut) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, outAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
