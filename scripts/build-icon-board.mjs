import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT_DIR = path.resolve('.playwright-cli/evidence');
fs.mkdirSync(OUT_DIR, { recursive: true });

function dataUri(relPath, mime) {
  const buf = fs.readFileSync(path.resolve(relPath));
  return `data:${mime};base64,${buf.toString('base64')}`;
}

const SIZES = [
  { label: '512×512', px: 128, src: 'public/pwa-512x512.png', mime: 'image/png' },
  { label: '256×256', px: 96, src: 'appimage/AppDir/usr/share/icons/hicolor/256x256/apps/isobar.png', mime: 'image/png' },
  { label: '128×128', px: 72, src: 'appimage/AppDir/usr/share/icons/hicolor/128x128/apps/isobar.png', mime: 'image/png' },
  { label: '64×64', px: 64, src: 'appimage/AppDir/usr/share/icons/hicolor/64x64/apps/isobar.png', mime: 'image/png' },
  { label: '32×32', px: 32, src: 'appimage/AppDir/usr/share/icons/hicolor/32x32/apps/isobar.png', mime: 'image/png' },
  { label: '16×16', px: 16, src: 'appimage/AppDir/usr/share/icons/hicolor/16x16/apps/isobar.png', mime: 'image/png' },
  { label: 'Maskable', px: 96, src: 'public/pwa-maskable-512x512.png', mime: 'image/png' },
  { label: 'Symbolic', px: 64, src: 'public/icon-symbolic.svg', mime: 'image/svg+xml' },
];

function renderPanel(title, bg, fg, border) {
  const cards = SIZES.map(
    (s) => `
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;min-width:110px;">
        <div style="height:140px;display:flex;align-items:center;justify-content:center;">
          <img src="${dataUri(s.src, s.mime)}" width="${s.px}" height="${s.px}" style="image-rendering:auto;" />
        </div>
        <div style="font:600 12px/1.2 'DejaVu Sans',sans-serif;color:${fg};">${s.label}</div>
      </div>`
  ).join('');
  return `
    <section style="background:${bg};border:1px solid ${border};border-radius:16px;padding:20px 24px;">
      <h2 style="margin:0 0 14px;font:700 14px/1.2 'DejaVu Sans',sans-serif;color:${fg};">${title}</h2>
      <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between;">${cards}</div>
    </section>`;
}

function renderComparisonPanel() {
  const rc1Svg = '.playwright-cli/evidence/icon-rc1/icon-rc1.svg';
  const rc1Png = '.playwright-cli/evidence/icon-rc1/icon-rc1-512.png';
  const rc2Png = 'public/pwa-512x512.png';
  const rc1Exists = fs.existsSync(path.resolve(rc1Png));
  const rc1SvgExists = fs.existsSync(path.resolve(rc1Svg));
  if (!rc1Exists && !rc1SvgExists) return '';
  const rc1Src = rc1Exists ? dataUri(rc1Png, 'image/png') : dataUri(rc1Svg, 'image/svg+xml');
  const rc2Src = dataUri(rc2Png, 'image/png');
  return `
    <section style="background:#ffffff;border:1px solid #d1d5db;border-radius:16px;padding:20px 24px;">
      <h2 style="margin:0 0 14px;font:700 14px/1.2 'DejaVu Sans',sans-serif;color:#111827;">
        Comparação Antes × Depois — Concavidade da Compressão Isentrópica (1 → 2)
      </h2>
      <div style="display:flex;gap:36px;align-items:center;justify-content:center;flex-wrap:wrap;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
          <img src="${rc1Src}" width="180" height="180" />
          <div style="font:700 12px/1.3 'DejaVu Sans',sans-serif;color:#991b1b;">2.2.0-rc.1 (Anterior — ctrl +16/+14)</div>
          <div style="font:400 11px/1.3 'DejaVu Sans',sans-serif;color:#4b5563;">Curvatura invertida (abaixo/direita da corda)</div>
        </div>
        <div style="font:700 28px/1 'DejaVu Sans',sans-serif;color:#3584e4;">→</div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
          <img src="${rc2Src}" width="180" height="180" />
          <div style="font:700 12px/1.3 'DejaVu Sans',sans-serif;color:#166534;">2.2.0-rc.9 (Atual — ctrl −16/−14)</div>
          <div style="font:400 11px/1.3 'DejaVu Sans',sans-serif;color:#4b5563;">Côncava para esquerda/cima (CoolProp HEOS R134a)</div>
        </div>
      </div>
    </section>`;
}

const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#e5e7eb;display:flex;flex-direction:column;gap:20px;width:1120px;box-sizing:border-box;">
  <h1 style="margin:0;font:700 18px/1.2 'DejaVu Sans',sans-serif;color:#111827;">
    Isobar 2.2.0-rc.8 — Prancha de Inspeção do Ícone Termodinâmico P–h (Fonte Única)
  </h1>
  ${renderComparisonPanel()}
  ${renderPanel('Fundo Claro (#f6f6f9)', '#f6f6f9', '#1e1e26', '#d1d5db')}
  ${renderPanel('Fundo Escuro (#1c1c21)', '#1c1c21', '#f3f4f6', '#374151')}
</body>
</html>`;

const htmlPath = path.join(OUT_DIR, 'icon-review-board.html');
fs.writeFileSync(htmlPath, html);

const containerChrome = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({
  headless: true,
  ...(fs.existsSync(containerChrome) ? { executablePath: containerChrome } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1168, height: 920 } });
await page.setContent(html, { waitUntil: 'load' });
await page.screenshot({ path: path.join(OUT_DIR, 'icon-review-board.png'), fullPage: true });
await browser.close();

console.log('Generated icon review board:', path.join(OUT_DIR, 'icon-review-board.png'));
