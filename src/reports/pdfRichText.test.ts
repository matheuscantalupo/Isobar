import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCRIPT_SIZE_RATIO,
  SUB_OFFSET_EM,
  SUP_OFFSET_EM,
  measureRichTokensWidth,
  tokenizeScientificText,
  wrapRichTokens,
} from './pdfRichText.ts';

test('tokenizes explicit _{...} and ^{...} markup without losing content', () => {
  const tokens = tokenizeScientificText('P_{crit} = 73.8 bar, COP^{real} = η_{is} · COP_{ideal}', true);
  assert.deepEqual(tokens, [
    { text: 'P', script: 'normal' },
    { text: 'crit', script: 'sub' },
    { text: ' = 73.8 bar, COP', script: 'normal' },
    { text: 'real', script: 'sup' },
    { text: ' = η', script: 'normal' },
    { text: 'is', script: 'sub' },
    { text: ' · COP', script: 'normal' },
    { text: 'ideal', script: 'sub' },
  ]);
});

test('converts Unicode subscripts and superscripts into real baseline-shifted script tokens', () => {
  const tokens = tokenizeScientificText('CO₂ em m³/h, T₁ → T₂', true);
  assert.deepEqual(tokens, [
    { text: 'CO', script: 'normal' },
    { text: '2', script: 'sub' },
    { text: ' em m', script: 'normal' },
    { text: '3', script: 'sup' },
    { text: '/h, T', script: 'normal' },
    { text: '1', script: 'sub' },
    { text: ' → T', script: 'normal' },
    { text: '2', script: 'sub' },
  ]);
});

test('preserves normal underscores in identifiers and file paths', () => {
  const tokens = tokenizeScientificText('isobar_report_v2.pdf', true);
  assert.deepEqual(tokens, [{ text: 'isobar_report_v2.pdf', script: 'normal' }]);
});

test('gracefully normalizes Greek/math glyphs only when unicodeReady is false', () => {
  const unicodeTokens = tokenizeScientificText('η_{is} ≥ 0.70, ΔP → 0', true);
  assert.equal(unicodeTokens[0].text, 'η');
  assert.ok(unicodeTokens.some((t) => t.text.includes('≥')));
  assert.ok(unicodeTokens.some((t) => t.text.includes('→')));

  const asciiTokens = tokenizeScientificText('η_{is} ≥ 0.70, ΔP → 0', false);
  assert.equal(asciiTokens[0].text, 'eta');
  assert.ok(asciiTokens.some((t) => t.text.includes('>=')));
  assert.ok(asciiTokens.some((t) => t.text.includes('->')));
});

test('wraps rich tokens without splitting base symbols from attached subscripts', () => {
  const measure = (text: string, fs: number) => text.length * fs * 0.5;
  const tokens = tokenizeScientificText('Calculando P_{evap} e T_{cond} no ciclo.', true);
  const lines = wrapRichTokens(tokens, 55, 10, measure);
  assert.ok(lines.length >= 2);
  // Ensure `P` and `evap` stay on the same line
  const lineWithEvap = lines.find((l) => l.some((t) => t.text === 'evap'));
  assert.ok(lineWithEvap, 'expected line containing sub token evap');
  assert.ok(
    lineWithEvap!.some((t) => t.text.endsWith('P')),
    'base symbol P must stay attached to subscript evap'
  );
  // Check script geometry constants
  assert.ok(SCRIPT_SIZE_RATIO > 0.6 && SCRIPT_SIZE_RATIO < 0.85);
  assert.ok(SUB_OFFSET_EM > 0);
  assert.ok(SUP_OFFSET_EM < 0);
  const fullW = measureRichTokensWidth(tokenizeScientificText('P_{evap}', true), 10, measure);
  assert.ok(fullW > 0 && fullW < measure('Pevap', 10));
});
