import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import katex from 'katex';
import { PIX_DONATION_CONFIG } from '../config/donations';
import {
  buildPixBrCode,
  computeCrc16Ccitt,
  verifyPixBrCode,
} from './pixBrCode';
import { ALL_MODULE_REFERENCE_DOCS } from '../thermo/references';
import { formatSciPlainText } from '../components/MathText';

test('Pix BR Code estático segue EMVCo/BCB, CRC16-CCITT e omite valor predefinido (tag 54)', () => {
  const brCode = buildPixBrCode(PIX_DONATION_CONFIG);
  const check = verifyPixBrCode(brCode);

  assert.equal(check.valid, true, 'BR Code Pix deve ser válido');
  assert.equal(check.tags['00'], '01', 'Payload Format Indicator deve ser 01');
  assert.equal(check.merchantAccountTags['00'], 'br.gov.bcb.pix');
  assert.equal(
    check.merchantAccountTags['01'],
    'dc81880d-4bc4-43b8-bf05-9c6ddcaaeea1'
  );
  assert.equal(check.tags['52'], '0000', 'MCC deve ser 0000');
  assert.equal(check.tags['53'], '986', 'Moeda deve ser 986 (BRL)');
  assert.equal(
    check.tags['54'],
    undefined,
    'Tag 54 (Transaction Amount) deve estar ausente para doação voluntária livre'
  );
  assert.equal(check.tags['58'], 'BR');
  assert.equal(check.tags['59'], 'MATHEUS CANTALUPO');
  assert.equal(check.tags['60'], 'RIO DE JANEIRO');
  assert.equal(check.additionalDataTags['05'], '***');
  assert.equal(check.actualCrc, computeCrc16Ccitt(brCode.slice(0, -4)));
});

test('Verificador de Pix BR Code rejeita payload adulterado via CRC16', () => {
  const brCode = buildPixBrCode(PIX_DONATION_CONFIG);
  const lastChar = brCode.slice(-1);
  const tampered = brCode.slice(0, -1) + (lastChar === '0' ? '1' : '0');
  const check = verifyPixBrCode(tampered);

  assert.equal(check.valid, false);
  assert.notEqual(check.actualCrc, check.expectedCrc);
});

test('QR Code PNG gerado offline decodifica byte-a-byte igual ao Pix Copia e Cola', async () => {
  const brCode = buildPixBrCode(PIX_DONATION_CONFIG);
  const pngBuffer = await QRCode.toBuffer(brCode, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 320,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });

  const png = PNG.sync.read(pngBuffer);
  const decoded = jsQR(
    new Uint8ClampedArray(png.data),
    png.width,
    png.height
  );

  assert.ok(decoded, 'jsQR deve decodificar o PNG gerado offline');
  assert.equal(
    decoded.data,
    brCode,
    'Payload decodificado da imagem QR deve ser idêntico ao Copia e Cola'
  );
});

test('Documentação científica (Referências) não usa "_" para subscritos e renderiza 100% no KaTeX', () => {
  const rawUnderscoreSubscript = /[A-Za-zÀ-ÿα-ωΑ-ΩΔηρμλεṁ]_[A-Za-z0-9]/;

  assert.equal(ALL_MODULE_REFERENCE_DOCS.length, 12);

  for (const mod of ALL_MODULE_REFERENCE_DOCS) {
    assert.equal(
      rawUnderscoreSubscript.test(mod.methodSummary),
      false,
      `methodSummary de ${mod.moduleId} contém subscrito com "_": ${mod.methodSummary}`
    );

    for (const eq of mod.equations) {
      assert.equal(
        rawUnderscoreSubscript.test(eq.formula),
        false,
        `formula de ${mod.moduleId} ("${eq.name}") contém "_": ${eq.formula}`
      );
      if (eq.notes) {
        assert.equal(
          rawUnderscoreSubscript.test(eq.notes),
          false,
          `notes de ${mod.moduleId} ("${eq.name}") contém "_": ${eq.notes}`
        );
      }

      const rendered = katex.renderToString(eq.latex, {
        displayMode: true,
        throwOnError: true,
        strict: 'ignore',
        output: 'html',
      });
      assert.ok(rendered.includes('katex'), `KaTeX falhou ao renderizar ${eq.name}`);
    }

    for (const v of mod.variables) {
      for (const field of [v.symbol, v.meaning, v.unit]) {
        assert.equal(
          rawUnderscoreSubscript.test(field),
          false,
          `variável de ${mod.moduleId} contém "_": ${field}`
        );
      }
      if (v.latex) {
        const rendered = katex.renderToString(v.latex, {
          displayMode: false,
          throwOnError: true,
          strict: 'ignore',
          output: 'html',
        });
        assert.ok(rendered.includes('katex'));
      }
    }

    for (const h of mod.hypotheses) {
      assert.equal(rawUnderscoreSubscript.test(h), false, `hipótese de ${mod.moduleId} contém "_": ${h}`);
    }
    for (const lim of mod.validityLimits) {
      assert.equal(rawUnderscoreSubscript.test(lim), false, `limite de ${mod.moduleId} contém "_": ${lim}`);
    }
  }
});

test('formatSciPlainText remove marcadores _{...} e ^{...} sem deixar sublinhados', () => {
  assert.equal(
    formatSciPlainText('T_{evap} <= T_{bolha, cond} e 10^{-5} Pa·s'),
    'Tevap <= T(bolha, cond) e 10^-5 Pa·s'
  );
});
