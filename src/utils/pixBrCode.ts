import QRCode from 'qrcode';
import { PIX_DONATION_CONFIG, PixBeneficiaryConfig } from '../config/donations';

function formatTlvField(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function sanitizeAsciiUpper(input: string, maxLen: number): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 .\-/]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) conforme padrão EMV QRCPS / BCB.
 */
export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Gera o BR Code Pix estático completo sem valor predefinido.
 */
export function buildPixBrCode(config: PixBeneficiaryConfig = PIX_DONATION_CONFIG): string {
  const pixKey = config.pixKey.trim();
  const merchantName = sanitizeAsciiUpper(config.merchantName, 25) || 'MATHEUS CANTALUPO';
  const merchantCity = sanitizeAsciiUpper(config.merchantCity, 15) || 'RIO DE JANEIRO';
  const countryCode = sanitizeAsciiUpper(config.countryCode, 2) || 'BR';
  const currencyCode = config.currencyCode.replace(/\D/g, '').slice(0, 3) || '986';
  const txid = (config.txid || '***').trim().slice(0, 25) || '***';

  const merchantAccountInfo =
    formatTlvField('00', 'br.gov.bcb.pix') + formatTlvField('01', pixKey);

  const additionalData = formatTlvField('05', txid);

  // Tag 54 (Transaction Amount) intencionalmente omitida para doação livre.
  const withoutCrc =
    formatTlvField('00', '01') +
    formatTlvField('26', merchantAccountInfo) +
    formatTlvField('52', '0000') +
    formatTlvField('53', currencyCode) +
    formatTlvField('58', countryCode) +
    formatTlvField('59', merchantName) +
    formatTlvField('60', merchantCity) +
    formatTlvField('62', additionalData) +
    '6304';

  const crc = computeCrc16Ccitt(withoutCrc);
  return `${withoutCrc}${crc}`;
}

export interface ParsedTlvMap {
  [tag: string]: string;
}

export function parseEmvTlv(payload: string): ParsedTlvMap {
  const out: ParsedTlvMap = {};
  let idx = 0;
  while (idx + 4 <= payload.length) {
    const tag = payload.slice(idx, idx + 2);
    const lenStr = payload.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      throw new Error(`Tamanho TLV inválido na posição ${idx} (tag ${tag})`);
    }
    const len = Number(lenStr);
    const valStart = idx + 4;
    const valEnd = valStart + len;
    if (valEnd > payload.length) {
      throw new Error(`Valor TLV truncado para tag ${tag}`);
    }
    out[tag] = payload.slice(valStart, valEnd);
    idx = valEnd;
  }
  if (idx !== payload.length) {
    throw new Error('Bytes excedentes após o último campo TLV');
  }
  return out;
}

export function verifyPixBrCode(payload: string): {
  valid: boolean;
  tags: ParsedTlvMap;
  merchantAccountTags: ParsedTlvMap;
  additionalDataTags: ParsedTlvMap;
  expectedCrc: string;
  actualCrc: string;
} {
  const tags = parseEmvTlv(payload);
  const bodyBeforeCrc = payload.slice(0, -4);
  const actualCrc = payload.slice(-4);
  const expectedCrc = computeCrc16Ccitt(bodyBeforeCrc);
  const merchantAccountTags = tags['26'] ? parseEmvTlv(tags['26']) : {};
  const additionalDataTags = tags['62'] ? parseEmvTlv(tags['62']) : {};

  return {
    valid:
      payload.endsWith(`6304${expectedCrc}`) &&
      actualCrc === expectedCrc &&
      tags['00'] === '01' &&
      tags['52'] === '0000' &&
      tags['53'] === '986' &&
      tags['54'] === undefined &&
      tags['58'] === 'BR' &&
      merchantAccountTags['00'] === 'br.gov.bcb.pix' &&
      Boolean(merchantAccountTags['01']),
    tags,
    merchantAccountTags,
    additionalDataTags,
    expectedCrc,
    actualCrc,
  };
}

export async function generatePixQrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 240,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}

export async function generatePixQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 320,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}
