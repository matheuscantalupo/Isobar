import { jsPDF } from 'jspdf';
import { drawRichText } from './pdfRichText';
import { ModuleTab, SavedCycleScenario } from '../context/EngineeringContext';
import { CoolPropRuntimeStatus } from '../thermo/coolpropEngine';
import { MODULE_FUNDAMENTALS } from '../thermo/references';
import {
  EnthalpyDatum,
  PressureBasis,
  SiPressureUnit,
  UnitSystem,
  getPressureUnitLabel,
} from '../thermo/units';
import { GWP_METHODOLOGY_SOURCE } from '../thermo/refrigerants';
import { ISOBAR_VERSION } from '../version';

export interface CapturedChartPng {
  title: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}

export interface PdfReportSections {
  includeMetadataAndParams: boolean;
  includeResultsAndTables: boolean;
  includeCharts: boolean;
  includeAssumptionsAndLimits: boolean;
  includeReferences: boolean;
}

export interface TechnicalPdfReportOptions {
  reportTitle: string;
  projectName: string;
  authorName: string;
  notes: string;
  activeTab: ModuleTab;
  moduleTitle: string;
  moduleSubtitle: string;
  unitSystem: UnitSystem;
  siPressureUnit: SiPressureUnit;
  pressureBasis: PressureBasis;
  enthalpyDatum: EnthalpyDatum;
  coolpropStatus: CoolPropRuntimeStatus;
  savedScenarios: SavedCycleScenario[];
  sections: PdfReportSections;
  charts?: CapturedChartPng[];
}

interface ScrapedCardSummary {
  title: string;
  rows: Array<[string, string]>;
  tables: Array<{ headers: string[]; rows: string[][] }>;
  alerts: string[];
}

function resolveCssVarsForPrint(rawValue: string, computedRoot: CSSStyleDeclaration): string {
  if (!rawValue || !rawValue.includes('var(')) return rawValue;
  const printMap: Record<string, string> = {
    '--adw-window-bg': '#ffffff',
    '--adw-card-bg': '#ffffff',
    '--adw-card-alt': '#f8fafc',
    '--adw-popover-bg': '#ffffff',
    '--adw-fg': '#0f172a',
    '--adw-fg-muted': '#475569',
    '--adw-fg-subtle': '#64748b',
    '--adw-hairline': '#cbd5e1',
    '--adw-border': '#94a3b8',
    '--adw-accent': '#1c71d8',
    '--adw-accent-text': '#1a5fb4',
    '--adw-accent-soft': '#e8f1fc',
    '--adw-success': '#1b7f4b',
    '--adw-success-soft': '#e6f6ed',
    '--adw-warning': '#a16207',
    '--adw-warning-soft': '#fef3c7',
    '--adw-error': '#c01c28',
    '--adw-error-soft': '#fde8e8',
  };

  return rawValue.replace(/var\((--[a-zA-Z0-9-]+)(?:,\s*([^)]+))?\)/g, (_m, varName, fallback) => {
    if (printMap[varName]) return printMap[varName];
    const resolved = computedRoot.getPropertyValue(varName).trim();
    return resolved || fallback || '#334155';
  });
}

function findChartCaption(svg: SVGSVGElement): string {
  const aria = svg.getAttribute('aria-label');
  if (aria && aria.trim()) return aria.trim();
  const card = svg.closest('.adw-card, section, div');
  if (card) {
    const h = card.querySelector('h2, h3, h4');
    if (h && h.textContent?.trim()) return h.textContent.trim();
  }
  return 'Gráfico / Esquemático Técnico';
}

export async function captureVisibleChartsAsPng(
  rootEl?: HTMLElement | null
): Promise<CapturedChartPng[]> {
  if (typeof document === 'undefined') return [];
  const container = rootEl ?? document.querySelector('main');
  if (!container) return [];

  const computedRoot = getComputedStyle(document.documentElement);
  const svgs = Array.from(container.querySelectorAll('svg')).filter((svg) => {
    const rect = svg.getBoundingClientRect();
    return rect.width >= 220 && rect.height >= 120;
  });

  const results: CapturedChartPng[] = [];

  for (const svg of svgs.slice(0, 6)) {
    try {
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox?.baseVal;
      const w = Math.max(400, Math.round(vb && vb.width > 0 ? vb.width : rect.width));
      const h = Math.max(180, Math.round(vb && vb.height > 0 ? vb.height : rect.height));

      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(w));
      clone.setAttribute('height', String(h));
      if (!clone.getAttribute('viewBox')) {
        clone.setAttribute('viewBox', `0 0 ${w} ${h}`);
      }

      // Inject solid white print backdrop first inside SVG
      const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bgRect.setAttribute('x', '0');
      bgRect.setAttribute('y', '0');
      bgRect.setAttribute('width', String(w));
      bgRect.setAttribute('height', String(h));
      bgRect.setAttribute('fill', '#ffffff');
      clone.insertBefore(bgRect, clone.firstChild);

      // Resolve CSS variables & ensure readable dark ink on print canvas
      const allNodes = [clone, ...Array.from(clone.querySelectorAll('*'))];
      for (const el of allNodes) {
        if (!(el instanceof Element)) continue;
        for (const attr of ['fill', 'stroke', 'color', 'stop-color']) {
          const val = el.getAttribute(attr);
          if (val && val.includes('var(')) {
            el.setAttribute(attr, resolveCssVarsForPrint(val, computedRoot));
          }
        }
        const styleAttr = el.getAttribute('style');
        if (styleAttr && styleAttr.includes('var(')) {
          el.setAttribute('style', resolveCssVarsForPrint(styleAttr, computedRoot));
        }
        if (el.tagName.toLowerCase() === 'text') {
          const curFill = el.getAttribute('fill');
          if (!curFill || curFill === 'currentColor') {
            el.setAttribute('fill', '#0f172a');
          }
          el.setAttribute('font-family', 'IBM Plex Sans, Cantarell, Arial, sans-serif');
        }
      }

      const xml = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);

      try {
        const pngData = await new Promise<string | null>((resolve) => {
          const img = new Image();
          const timer = window.setTimeout(() => resolve(null), 3500);
          img.onload = () => {
            window.clearTimeout(timer);
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = w * scale;
            canvas.height = h * scale;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/png'));
          };
          img.onerror = () => {
            window.clearTimeout(timer);
            resolve(null);
          };
          img.src = blobUrl;
        });

        if (pngData) {
          results.push({
            title: findChartCaption(svg),
            dataUrl: pngData,
            widthPx: w,
            heightPx: h,
          });
        }
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch {
      /* skip single failing chart */
    }
  }

  return results;
}

function scrapeActiveDomData(): {
  kpis: Array<[string, string]>;
  inputs: Array<[string, string]>;
  tables: Array<{ title: string; headers: string[]; rows: string[][] }>;
  alerts: string[];
} {
  if (typeof document === 'undefined') {
    return { kpis: [], inputs: [], tables: [], alerts: [] };
  }
  const main = document.querySelector('main');
  if (!main) {
    return { kpis: [], inputs: [], tables: [], alerts: [] };
  }

  // Extract metric tiles (.adw-card small label + mono strong value)
  const kpis: Array<[string, string]> = [];
  const seenKpi = new Set<string>();
  const cards = Array.from(main.querySelectorAll('.adw-card'));

  for (const card of cards) {
    const tiles = Array.from(card.querySelectorAll('div'));
    for (const tile of tiles) {
      if (tile.querySelector('table, h2, h3, h4, svg, button')) continue;
      if (tile.children.length < 2 || tile.children.length > 4) continue;
      const first = tile.children[0]?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      const second = tile.children[1]?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      if (
        first &&
        second &&
        first.length <= 42 &&
        second.length <= 48 &&
        !first.includes('\n') &&
        !first.includes('→') &&
        /[0-9]/.test(second) &&
        !seenKpi.has(first)
      ) {
        seenKpi.add(first);
        kpis.push([first, second]);
      }
    }
  }

  // Extract visible labeled controls (inputs & selects)
  const inputs: Array<[string, string]> = [];
  const seenIn = new Set<string>();
  const formEls = Array.from(main.querySelectorAll('input, select'));
  for (const el of formEls) {
    const id = el.getAttribute('id');
    let label = '';
    if (id) {
      const lbl = main.querySelector(`label[for="${CSS.escape(id)}"]`);
      label = lbl?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }
    if (!label) {
      const row = el.closest('.adw-row, div');
      const lblNode = row?.querySelector('label, span');
      label = lblNode?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }
    let val = '';
    if (el instanceof HTMLSelectElement) {
      val = el.options[el.selectedIndex]?.text ?? el.value;
    } else if (el instanceof HTMLInputElement) {
      if (el.type === 'checkbox') val = el.checked ? 'Ativo' : 'Desativado';
      else val = el.value;
    }
    if (label && val && !seenIn.has(label) && label.length <= 55) {
      seenIn.add(label);
      inputs.push([label, val]);
    }
  }

  // Extract visible tables
  const tables: Array<{ title: string; headers: string[]; rows: string[][] }> = [];
  const tableEls = Array.from(main.querySelectorAll('table'));
  for (const tbl of tableEls.slice(0, 5)) {
    const headers = Array.from(tbl.querySelectorAll('thead th')).map((th) =>
      (th.textContent ?? '').replace(/\s+/g, ' ').trim()
    );
    const bodyRows = Array.from(tbl.querySelectorAll('tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) =>
        (td.textContent ?? '').replace(/\s+/g, ' ').trim()
      )
    );
    if (headers.length > 0 && bodyRows.length > 0) {
      const parentCard = tbl.closest('.adw-card');
      const title =
        parentCard?.querySelector('h2, h3')?.textContent?.replace(/\s+/g, ' ').trim() ||
        'Tabela de Resultados';
      tables.push({ title, headers, rows: bodyRows.slice(0, 28) });
    }
  }

  // Extract visible status banners / warnings
  const alerts: string[] = [];
  const banners = Array.from(main.querySelectorAll('[role="status"], [role="alert"]'));
  for (const b of banners) {
    const txt = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (txt && txt.length > 5 && !alerts.includes(txt)) {
      alerts.push(txt);
    }
  }

  void (null as unknown as ScrapedCardSummary);
  return {
    kpis: kpis.slice(0, 18),
    inputs: inputs.slice(0, 24),
    tables,
    alerts: alerts.slice(0, 10),
  };
}

let cachedFontRegularB64: string | null = null;
let cachedFontBoldB64: string | null = null;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function resolveFontsBaseUrl(): string {
  try {
    const base = (import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL;
    if (typeof base === 'string' && base.length > 0) {
      return `${base.endsWith('/') ? base : `${base}/`}fonts/`;
    }
  } catch {
    /* ignore */
  }
  return '/fonts/';
}

async function tryEmbedUnicodeFonts(pdf: jsPDF): Promise<'DejaVuSans' | 'helvetica'> {
  try {
    const baseUrl = resolveFontsBaseUrl();
    if (!cachedFontRegularB64) {
      const res = await fetch(`${baseUrl}DejaVuSans.ttf`);
      if (!res.ok) return 'helvetica';
      cachedFontRegularB64 = arrayBufferToBase64(await res.arrayBuffer());
    }
    if (!cachedFontBoldB64) {
      const res = await fetch(`${baseUrl}DejaVuSans-Bold.ttf`);
      if (!res.ok) return 'helvetica';
      cachedFontBoldB64 = arrayBufferToBase64(await res.arrayBuffer());
    }
    pdf.addFileToVFS('DejaVuSans.ttf', cachedFontRegularB64);
    pdf.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
    pdf.addFileToVFS('DejaVuSans-Bold.ttf', cachedFontBoldB64);
    pdf.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
    pdf.setFont('DejaVuSans', 'normal');
    return 'DejaVuSans';
  } catch {
    return 'helvetica';
  }
}

export { tokenizeScientificText } from './pdfRichText';

export async function generateTechnicalPdfReport(
  options: TechnicalPdfReportOptions
): Promise<{ filename: string; pageCount: number; chartsIncluded: number }> {
  const charts =
    options.charts ??
    (options.sections.includeCharts ? await captureVisibleChartsAsPng() : []);
  const scraped = scrapeActiveDomData();
  const docRef = MODULE_FUNDAMENTALS[options.activeTab] ?? MODULE_FUNDAMENTALS.cycles;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const fontFamily = await tryEmbedUnicodeFonts(pdf);
  const drawText = (
    text: string,
    xPos: number,
    yPos: number,
    fontSizePt: number,
    fontStyle: 'normal' | 'bold' = 'normal',
    opts?: { maxWidthMm?: number; lineHeightMm?: number; align?: 'left' | 'right' | 'center'; maxLines?: number }
  ) =>
    drawRichText(pdf, text, xPos, yPos, {
      fontFamily,
      fontStyle,
      fontSizePt,
      ...opts,
    });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  let y = 16;

  const drawPageHeader = () => {
    pdf.setFillColor(28, 113, 216);
    pdf.rect(0, 0, pageW, 20, 'F');
    pdf.setTextColor(255, 255, 255);
    drawText(
      options.reportTitle || `ISOBAR ${ISOBAR_VERSION.toUpperCase()} — RELATÓRIO TÉCNICO`,
      marginX,
      9.5,
      12.5,
      'bold'
    );

    drawText(`Módulo: ${options.moduleTitle}`, marginX, 15.5, 8.2, 'normal');
    const stamp = new Date().toLocaleString('pt-BR');
    drawText(`Emitido em ${stamp}`, pageW - marginX, 15.5, 8.2, 'normal', {
      align: 'right',
    });
    y = 28;
    pdf.setTextColor(15, 23, 42);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      pdf.addPage();
      drawPageHeader();
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    y += 2;
    pdf.setDrawColor(28, 113, 216);
    pdf.setLineWidth(0.55);
    pdf.line(marginX, y, marginX + contentW, y);
    y += 5;
    pdf.setTextColor(26, 95, 180);
    drawText(title, marginX, y, 10.5, 'bold');
    y += 5.5;
    pdf.setTextColor(15, 23, 42);
  };

  const drawKeyValueGrid = (pairs: Array<[string, string]>) => {
    if (pairs.length === 0) return;
    const colW = contentW / 2 - 2;
    for (let i = 0; i < pairs.length; i += 2) {
      ensureSpace(10);
      for (let c = 0; c < 2; c++) {
        const item = pairs[i + c];
        if (!item) continue;
        const x = marginX + c * (colW + 4);
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(226, 232, 240);
        pdf.roundedRect(x, y, colW, 8.5, 1.5, 1.5, 'FD');

        pdf.setTextColor(71, 85, 105);
        drawText(item[0], x + 2.5, y + 5.2, 7.2, 'normal', {
          maxWidthMm: colW * 0.56,
          maxLines: 1,
        });

        pdf.setTextColor(15, 23, 42);
        drawText(item[1], x + colW - 2.5, y + 5.2, 7.9, 'bold', {
          maxWidthMm: colW * 0.42,
          align: 'right',
          maxLines: 1,
        });
      }
      y += 10.2;
    }
  };

  const drawTable = (title: string, headers: string[], rows: string[][]) => {
    if (headers.length === 0 || rows.length === 0) return;
    ensureSpace(22);
    y += 3;
    pdf.setTextColor(30, 41, 59);
    drawText(title, marginX, y, 9.2, 'bold');
    y += 4.5;

    const weights = headers.map((h, idx) => {
      const maxChars = Math.max(
        h.length,
        ...rows.slice(0, 20).map((r) => (r[idx] ?? '').length)
      );
      return Math.min(34, Math.max(7, maxChars));
    });
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    const colWidths = weights.map((w) => (w / totalWeight) * contentW);
    const colOffsets: number[] = [];
    let runningX = marginX;
    for (const cw of colWidths) {
      colOffsets.push(runningX);
      runningX += cw;
    }

    const headerRowH = 6.5;

    const drawHeaderRow = () => {
      pdf.setFillColor(232, 241, 252);
      pdf.setDrawColor(203, 213, 225);
      pdf.rect(marginX, y, contentW, headerRowH, 'FD');
      pdf.setTextColor(26, 95, 180);
      headers.forEach((h, idx) => {
        const cellX = colOffsets[idx] + 1.4;
        drawText(h, cellX, y + 4.3, 6.9, 'bold', {
          maxWidthMm: colWidths[idx] - 2.8,
          maxLines: 1,
        });
      });
      y += headerRowH;
    };

    drawHeaderRow();

    rows.forEach((row, rIdx) => {
      const estimatedLines = Math.max(
        1,
        ...headers.map((_h, idx) => {
          const text = row[idx] ?? '';
          const charsPerLine = Math.max(8, Math.floor((colWidths[idx] - 2.8) / 1.35));
          return Math.min(2, Math.ceil(text.length / charsPerLine));
        })
      );
      const rowH = estimatedLines > 1 ? 9.8 : 6.5;
      if (y + rowH > pageH - 18) {
        pdf.addPage();
        drawPageHeader();
        drawHeaderRow();
      }
      pdf.setFillColor(
        rIdx % 2 === 0 ? 255 : 248,
        rIdx % 2 === 0 ? 255 : 250,
        rIdx % 2 === 0 ? 255 : 252
      );
      pdf.setDrawColor(226, 232, 240);
      pdf.rect(marginX, y, contentW, rowH, 'FD');
      pdf.setTextColor(15, 23, 42);
      headers.forEach((_h, idx) => {
        const cellX = colOffsets[idx] + 1.4;
        const raw = row[idx] ?? '';
        drawText(raw, cellX, y + 4.2, 6.8, 'normal', {
          maxWidthMm: colWidths[idx] - 2.8,
          lineHeightMm: 3.4,
          maxLines: 2,
        });
      });
      y += rowH;
    });
    y += 4;
  };

  drawPageHeader();

  // Subtitle intro
  pdf.setTextColor(71, 85, 105);
  const subRes = drawText(options.moduleSubtitle, marginX, y, 8.8, 'normal', {
    maxWidthMm: contentW,
    lineHeightMm: 4.5,
  });
  y += subRes.lineCount * 4.5 + 3;

  // 1. Metadata & Parameters
  if (options.sections.includeMetadataAndParams) {
    drawSectionHeading('1. Identificação, Unidades & Motor Termodinâmico');
    const pUnitLabel = getPressureUnitLabel(
      options.unitSystem,
      options.pressureBasis,
      options.siPressureUnit
    );
    drawKeyValueGrid([
      ['Projeto / Unidade', options.projectName || 'Não especificado'],
      ['Responsável Técnico', options.authorName || `Engenharia / Isobar ${ISOBAR_VERSION}`],
      ['Sistema de Unidades', `${options.unitSystem} (${pUnitLabel})`],
      ['Datum Entalpia / Entropia', options.enthalpyDatum === 'IIR' ? 'IIR (0 °C)' : 'ASHRAE (-40 °C)'],
      [
        'Motor Termodinâmico',
        options.coolpropStatus.ready
          ? `CoolProp ${options.coolpropStatus.version ?? '8.0'} (HEOS offline)`
          : 'Correlação Alternativa (CoolProp indisponível)',
      ],
      ['Base GWP', GWP_METHODOLOGY_SOURCE],
      ['Cenários Salvos', `${options.savedScenarios.length} cenário(s)`],
    ]);

    if (options.notes.trim()) {
      ensureSpace(16);
      drawText('Observações Técnicas:', marginX, y, 8.2, 'bold');
      y += 4.5;
      const noteRes = drawText(options.notes.trim(), marginX, y, 8.2, 'normal', {
        maxWidthMm: contentW,
        lineHeightMm: 4.2,
      });
      y += noteRes.lineCount * 4.2 + 3;
    }

    if (scraped.inputs.length > 0) {
      drawKeyValueGrid(scraped.inputs);
    }
  }

  // 2. Results & Tables
  if (options.sections.includeResultsAndTables) {
    drawSectionHeading('2. Resultados Principais & Tabelas de Cálculo');
    if (scraped.kpis.length > 0) {
      drawKeyValueGrid(scraped.kpis);
    }
    for (const tbl of scraped.tables) {
      drawTable(tbl.title, tbl.headers, tbl.rows);
    }
  }

  // 3. Embedded Charts
  if (options.sections.includeCharts && charts.length > 0) {
    const firstChart = charts[0];
    const firstDrawH = Math.min(110, contentW * (firstChart.heightPx / Math.max(1, firstChart.widthPx)));
    ensureSpace(Math.min(120, firstDrawH + 28));
    drawSectionHeading('3. Gráficos & Diagramas Capturados');
    for (const ch of charts) {
      const maxImgW = contentW;
      const aspect = ch.heightPx / Math.max(1, ch.widthPx);
      const drawW = maxImgW;
      const drawH = Math.min(110, drawW * aspect);
      ensureSpace(drawH + 14);
      pdf.setTextColor(30, 41, 59);
      drawText(ch.title, marginX, y, 8.5, 'bold', { maxWidthMm: contentW, maxLines: 1 });
      y += 3.5;
      pdf.setDrawColor(203, 213, 225);
      pdf.rect(marginX, y, drawW, drawH);
      pdf.addImage(ch.dataUrl, 'PNG', marginX, y, drawW, drawH);
      y += drawH + 6;
    }
  }

  // 4. Alerts, Hypotheses & Limits
  if (options.sections.includeAssumptionsAndLimits) {
    drawSectionHeading('4. Alertas, Hipóteses & Limites de Validade');

    if (scraped.alerts.length > 0) {
      pdf.setTextColor(161, 98, 7);
      drawText('Alertas e Condições Sinalizadas na Execução:', marginX, y, 8.2, 'bold');
      y += 4.5;
      pdf.setTextColor(15, 23, 42);
      for (const a of scraped.alerts) {
        ensureSpace(10);
        const res = drawText(`• ${a}`, marginX, y, 7.9, 'normal', {
          maxWidthMm: contentW,
          lineHeightMm: 4.1,
        });
        y += res.lineCount * 4.1 + 1.5;
      }
      y += 2;
    }

    pdf.setTextColor(30, 41, 59);
    drawText('Hipóteses de Modelagem:', marginX, y, 8.2, 'bold');
    y += 4.5;
    for (const h of docRef.hypotheses) {
      ensureSpace(10);
      const res = drawText(`• ${h}`, marginX, y, 7.9, 'normal', {
        maxWidthMm: contentW,
        lineHeightMm: 4.1,
      });
      y += res.lineCount * 4.1 + 1.5;
    }

    y += 2;
    ensureSpace(10);
    drawText('Limites de Validade:', marginX, y, 8.2, 'bold');
    y += 4.5;
    for (const lim of docRef.validityLimits) {
      ensureSpace(10);
      const res = drawText(`• ${lim}`, marginX, y, 7.9, 'normal', {
        maxWidthMm: contentW,
        lineHeightMm: 4.1,
      });
      y += res.lineCount * 4.1 + 1.5;
    }

    y += 2;
    ensureSpace(10);
    const discRes = drawText(
      `Nota de transparência: valores GWP referenciados em ${GWP_METHODOLOGY_SOURCE}. Recomendações de tubulação, economias operacionais e análises sazonais por bins sintéticos possuem caráter preliminar.`,
      marginX,
      y,
      7.6,
      'normal',
      { maxWidthMm: contentW, lineHeightMm: 4.0 }
    );
    y += discRes.lineCount * 4.0 + 1.5;
  }

  // 5. References & Validation Status
  if (options.sections.includeReferences) {
    drawSectionHeading('5. Equacionamento & Referências Bibliográficas');
    for (const eq of docRef.equations) {
      ensureSpace(10);
      const txt = `${eq.name}: ${eq.formula}`;
      const res = drawText(txt, marginX, y, 7.8, 'bold', {
        maxWidthMm: contentW,
        lineHeightMm: 4.3,
      });
      y += res.lineCount * 4.3 + 1.5;
    }

    y += 2;
    for (const ref of docRef.references) {
      ensureSpace(10);
      const tag = ref.status === 'pendente_validacao' ? '[Pendente de validação]' : '[Validado]';
      const line = `${tag} ${ref.authorOrOrg} — ${ref.work} (${ref.details})`;
      const res = drawText(line, marginX, y, 7.8, 'normal', {
        maxWidthMm: contentW,
        lineHeightMm: 4.1,
      });
      y += res.lineCount * 4.1 + 2;
    }
  }

  // Stamp footer with total pages
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, pageH - 13, pageW - marginX, pageH - 13);
    pdf.setTextColor(100, 116, 139);
    drawText(
      `Isobar ${ISOBAR_VERSION} · Suíte Termodinâmica Offline (CoolProp 8.0 HEOS)`,
      marginX,
      pageH - 8.5,
      7.2,
      'normal'
    );
    drawText(`Página ${p} de ${pageCount}`, pageW - marginX, pageH - 8.5, 7.2, 'normal', {
      align: 'right',
    });
  }

  const slug = options.activeTab.replace(/[^a-z0-9_-]/gi, '_');
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `isobar-${ISOBAR_VERSION}-${slug}-${dateTag}.pdf`;
  pdf.save(filename);

  return { filename, pageCount, chartsIncluded: charts.length };
}
