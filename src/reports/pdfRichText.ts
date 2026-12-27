import type { jsPDF } from 'jspdf';

export type ScriptKind = 'normal' | 'sub' | 'sup';

export interface RichTextToken {
  text: string;
  script: ScriptKind;
}

const UNICODE_SUB_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  '₊': '+',
  '₋': '-',
  '₌': '=',
  '₍': '(',
  '₎': ')',
  'ₐ': 'a',
  'ₑ': 'e',
  'ₒ': 'o',
  'ₓ': 'x',
  'ₕ': 'h',
  'ₖ': 'k',
  'ₗ': 'l',
  'ₘ': 'm',
  'ₙ': 'n',
  'ₚ': 'p',
  'ₛ': 's',
  'ₜ': 't',
};

const UNICODE_SUP_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-',
  '⁼': '=',
  '⁽': '(',
  '⁾': ')',
  'ⁿ': 'n',
  'ⁱ': 'i',
};

const PT_TO_MM = 25.4 / 72; // ~0.352778 mm/pt
export const SCRIPT_SIZE_RATIO = 0.72;
export const SUB_OFFSET_EM = 0.28;
export const SUP_OFFSET_EM = -0.34;

/**
 * Fallback ASCII mapping used ONLY if embedded DejaVuSans TTF failed to load
 * and jsPDF falls back to Latin-1 Helvetica.
 */
export function normalizeFallbackGlyphs(text: string, unicodeReady: boolean): string {
  if (unicodeReady) return text;
  return text
    .replace(/ṁ/g, 'dm/dt')
    .replace(/Q̇/g, 'Qdot')
    .replace(/Ẇ/g, 'Wdot')
    .replace(/η/g, 'eta')
    .replace(/Δ/g, 'Delta ')
    .replace(/ρ/g, 'rho')
    .replace(/μ/g, 'mu')
    .replace(/φ/g, 'UR')
    .replace(/ε/g, 'eps')
    .replace(/α/g, 'alpha')
    .replace(/β/g, 'beta')
    .replace(/λ/g, 'lambda')
    .replace(/π/g, 'pi')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/−/g, '-')
    .replace(/·/g, ' * ')
    .replace(/√/g, 'sqrt')
    .replace(/∝/g, '~')
    .replace(/∈/g, 'em')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/≈/g, '~=');
}

function pushToken(out: RichTextToken[], text: string, script: ScriptKind): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.script === script) {
    last.text += text;
  } else {
    out.push({ text, script });
  }
}

function emitTextWithUnicodeScripts(
  out: RichTextToken[],
  segment: string,
  baseScript: ScriptKind,
  unicodeReady: boolean
): void {
  const normalized = normalizeFallbackGlyphs(segment, unicodeReady);
  if (baseScript !== 'normal') {
    pushToken(out, normalized, baseScript);
    return;
  }
  for (const ch of normalized) {
    if (UNICODE_SUB_MAP[ch] !== undefined) {
      pushToken(out, UNICODE_SUB_MAP[ch], 'sub');
    } else if (UNICODE_SUP_MAP[ch] !== undefined) {
      pushToken(out, UNICODE_SUP_MAP[ch], 'sup');
    } else {
      pushToken(out, ch, 'normal');
    }
  }
}

/**
 * Tokenizes scientific text containing `_{...}`, `^{...}`, and Unicode sub/superscript
 * characters into structured runs for genuine typographic PDF rendering.
 * Regular underscores (e.g. `foo_bar`, file paths) are preserved literally.
 */
export function tokenizeScientificText(
  input: string,
  unicodeReady = true
): RichTextToken[] {
  const tokens: RichTextToken[] = [];
  const markupRe = /([_^])\{([^}]+)\}/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = markupRe.exec(input)) !== null) {
    if (match.index > lastIdx) {
      emitTextWithUnicodeScripts(
        tokens,
        input.slice(lastIdx, match.index),
        'normal',
        unicodeReady
      );
    }
    const kind: ScriptKind = match[1] === '_' ? 'sub' : 'sup';
    emitTextWithUnicodeScripts(tokens, match[2], kind, unicodeReady);
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < input.length) {
    emitTextWithUnicodeScripts(tokens, input.slice(lastIdx), 'normal', unicodeReady);
  }

  return tokens;
}

export function measureRichTokensWidth(
  tokens: RichTextToken[],
  baseFontSizePt: number,
  measureWidth: (text: string, fontSizePt: number) => number
): number {
  let total = 0;
  for (const tok of tokens) {
    const fs = tok.script === 'normal' ? baseFontSizePt : baseFontSizePt * SCRIPT_SIZE_RATIO;
    total += measureWidth(tok.text, fs);
  }
  return total;
}

/**
 * Splits a token stream into whitespace-delimited words while keeping attached
 * sub/superscripts glued to their base symbol (e.g., `P_{crit}` never breaks across lines).
 */
function groupIntoAtomicClusters(tokens: RichTextToken[]): RichTextToken[][] {
  const clusters: RichTextToken[][] = [];
  let current: RichTextToken[] = [];

  const flush = () => {
    if (current.length > 0) {
      clusters.push(current);
      current = [];
    }
  };

  for (const tok of tokens) {
    if (tok.script !== 'normal') {
      current.push(tok);
      continue;
    }
    const parts = tok.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        flush();
        clusters.push([{ text: part.includes('\n') ? '\n' : ' ', script: 'normal' }]);
      } else {
        current.push({ text: part, script: 'normal' });
      }
    }
  }
  flush();
  return clusters;
}

export function wrapRichTokens(
  tokens: RichTextToken[],
  maxWidthMm: number,
  baseFontSizePt: number,
  measureWidth: (text: string, fontSizePt: number) => number
): RichTextToken[][] {
  const clusters = groupIntoAtomicClusters(tokens);
  const lines: RichTextToken[][] = [];
  let currentLine: RichTextToken[] = [];
  let currentWidth = 0;

  const commitLine = () => {
    // Trim trailing spaces
    while (
      currentLine.length > 0 &&
      currentLine[currentLine.length - 1].script === 'normal' &&
      /^\s+$/.test(currentLine[currentLine.length - 1].text)
    ) {
      currentLine.pop();
    }
    lines.push(currentLine);
    currentLine = [];
    currentWidth = 0;
  };

  for (const cluster of clusters) {
    if (cluster.length === 1 && cluster[0].script === 'normal' && cluster[0].text === '\n') {
      commitLine();
      continue;
    }
    const isSpace =
      cluster.length === 1 && cluster[0].script === 'normal' && cluster[0].text === ' ';
    if (isSpace && currentLine.length === 0) {
      continue;
    }
    const w = measureRichTokensWidth(cluster, baseFontSizePt, measureWidth);
    if (currentLine.length > 0 && currentWidth + w > maxWidthMm && !isSpace) {
      commitLine();
    }
    for (const tok of cluster) {
      pushToken(currentLine, tok.text, tok.script);
    }
    currentWidth += w;
  }

  if (currentLine.length > 0 || lines.length === 0) {
    commitLine();
  }
  return lines;
}

export interface DrawRichTextOptions {
  fontFamily: 'DejaVuSans' | 'helvetica';
  fontStyle?: 'normal' | 'bold';
  fontSizePt: number;
  maxWidthMm?: number;
  lineHeightMm?: number;
  align?: 'left' | 'right' | 'center';
  maxLines?: number;
}

/**
 * Renders scientific text with genuine baseline-shifted, scaled subscripts and superscripts
 * using jsPDF's active embedded font (`DejaVuSans` preferred).
 */
export function drawRichText(
  pdf: jsPDF,
  text: string,
  x: number,
  y: number,
  options: DrawRichTextOptions
): { lineCount: number; bottomY: number; lines: RichTextToken[][] } {
  const {
    fontFamily,
    fontStyle = 'normal',
    fontSizePt,
    maxWidthMm,
    lineHeightMm = fontSizePt * PT_TO_MM * 1.42,
    align = 'left',
    maxLines,
  } = options;
  const unicodeReady = fontFamily === 'DejaVuSans';

  const measureWidth = (segment: string, fsPt: number): number => {
    pdf.setFont(fontFamily, fontStyle);
    pdf.setFontSize(fsPt);
    return pdf.getTextWidth(segment);
  };

  const tokens = tokenizeScientificText(text, unicodeReady);
  const rawLines = maxWidthMm
    ? wrapRichTokens(tokens, maxWidthMm, fontSizePt, measureWidth)
    : [tokens];
  const lines = maxLines ? rawLines.slice(0, maxLines) : rawLines;

  let curY = y;
  for (const line of lines) {
    const lineW = measureRichTokensWidth(line, fontSizePt, measureWidth);
    let curX = x;
    if (align === 'right') curX = x - lineW;
    else if (align === 'center') curX = x - lineW / 2;

    for (const tok of line) {
      const fs = tok.script === 'normal' ? fontSizePt : fontSizePt * SCRIPT_SIZE_RATIO;
      const yShiftMm =
        tok.script === 'sub'
          ? fontSizePt * PT_TO_MM * SUB_OFFSET_EM
          : tok.script === 'sup'
            ? fontSizePt * PT_TO_MM * SUP_OFFSET_EM
            : 0;

      pdf.setFont(fontFamily, fontStyle);
      pdf.setFontSize(fs);
      pdf.text(tok.text, curX, curY + yShiftMm);
      curX += pdf.getTextWidth(tok.text);
    }
    curY += lineHeightMm;
  }

  // Restore base font size
  pdf.setFont(fontFamily, fontStyle);
  pdf.setFontSize(fontSizePt);

  return { lineCount: lines.length, bottomY: curY, lines };
}
