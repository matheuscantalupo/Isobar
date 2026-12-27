import { REFRIGERANTS, getSaturationAtTemp } from './refrigerants';

export type UnitSystem = 'SI' | 'IP';
export type SiPressureUnit = 'bar' | 'kPa';
export type PressureBasis = 'abs' | 'gauge';
export type EnthalpyDatum = 'IIR' | 'ASHRAE';

export interface EngineeringSettings {
  unitSystem: UnitSystem;
  siPressureUnit: SiPressureUnit;
  pressureBasis: PressureBasis;
  enthalpyDatum: EnthalpyDatum;
}

export const ATM_BAR = 1.01325;
export const BAR_TO_PSI = 14.5037738;

export function getPressureUnitLabel(
  unitSystem: UnitSystem,
  basis: PressureBasis,
  siPressureUnit: SiPressureUnit = 'bar'
): string {
  if (unitSystem === 'IP') {
    return basis === 'gauge' ? 'psig' : 'psia';
  }
  if (siPressureUnit === 'kPa') {
    return basis === 'gauge' ? 'kPa(g)' : 'kPa(a)';
  }
  return basis === 'gauge' ? 'bar(g)' : 'bar(a)';
}

export function getDatumOffset(
  refId: string,
  datum: EnthalpyDatum
): { hOffsetKJkg: number; sOffsetKJkgK: number } {
  if (datum === 'IIR') {
    return { hOffsetKJkg: 0, sOffsetKJkgK: 0 };
  }
  // ASHRAE convention: h_f(-40 °C) = 0 kJ/kg, s_f(-40 °C) = 0 kJ/(kg·K)
  const spec = REFRIGERANTS[refId];
  const refTemp = Math.max(-40, spec ? spec.minTempC + 2 : -40);
  const sat = getSaturationAtTemp(refId, refTemp);
  return {
    hOffsetKJkg: -sat.hf,
    sOffsetKJkgK: -sat.sf,
  };
}

export function convertPressureFromBar(
  pBarAbs: number,
  unitSystem: UnitSystem,
  basis: PressureBasis,
  siPressureUnit: SiPressureUnit = 'bar'
): { value: number; unit: string } {
  const gaugeShift = basis === 'gauge' ? ATM_BAR : 0;
  const pBar = pBarAbs - gaugeShift;
  if (unitSystem === 'IP') {
    return {
      value: pBar * BAR_TO_PSI,
      unit: basis === 'gauge' ? 'psig' : 'psia',
    };
  }
  if (siPressureUnit === 'kPa') {
    return {
      value: pBar * 100,
      unit: basis === 'gauge' ? 'kPa(g)' : 'kPa',
    };
  }
  return {
    value: pBar,
    unit: basis === 'gauge' ? 'bar(g)' : 'bar',
  };
}

export function toSiPressureBar(
  displayVal: number,
  unitSystem: UnitSystem,
  basis: PressureBasis,
  siPressureUnit: SiPressureUnit = 'bar'
): number {
  const pBar =
    unitSystem === 'IP'
      ? displayVal / BAR_TO_PSI
      : siPressureUnit === 'kPa'
        ? displayVal / 100
        : displayVal;
  return basis === 'gauge' ? pBar + ATM_BAR : pBar;
}

export function convertDeltaPFromBar(
  dpBar: number,
  unitSystem: UnitSystem,
  siPressureUnit: SiPressureUnit = 'bar'
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: dpBar * BAR_TO_PSI, unit: 'psi' };
  }
  if (siPressureUnit === 'kPa') {
    return { value: dpBar * 100, unit: 'kPa' };
  }
  return { value: dpBar, unit: 'bar' };
}

export function toSiDeltaPBar(
  displayVal: number,
  unitSystem: UnitSystem,
  siPressureUnit: SiPressureUnit = 'bar'
): number {
  if (unitSystem === 'IP') return displayVal / BAR_TO_PSI;
  if (siPressureUnit === 'kPa') return displayVal / 100;
  return displayVal;
}

export function convertTempFromC(
  tempC: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: tempC * 1.8 + 32, unit: '°F' };
  }
  return { value: tempC, unit: '°C' };
}

export function toSiTempC(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? (displayVal - 32) / 1.8 : displayVal;
}

export function convertDeltaTFromK(
  deltaK: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: deltaK * 1.8, unit: '°R' };
  }
  return { value: deltaK, unit: 'K' };
}

export function toSiDeltaTK(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal / 1.8 : displayVal;
}

export function convertPowerFromKW(
  powerKW: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: powerKW / 3.5168528, unit: 'TR' };
  }
  return { value: powerKW, unit: 'kW' };
}

export function toSiPowerKW(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal * 3.5168528 : displayVal;
}

export function convertEnthalpyFromKJkg(
  hKJkg: number,
  unitSystem: UnitSystem,
  hOffsetKJkg = 0
): { value: number; unit: string } {
  const shifted = hKJkg + hOffsetKJkg;
  if (unitSystem === 'IP') {
    return { value: shifted * 0.4299226, unit: 'BTU/lb' };
  }
  return { value: shifted, unit: 'kJ/kg' };
}

export function toSiEnthalpyKJkg(
  displayVal: number,
  unitSystem: UnitSystem,
  hOffsetKJkg = 0
): number {
  const siShifted = unitSystem === 'IP' ? displayVal / 0.4299226 : displayVal;
  return siShifted - hOffsetKJkg;
}

export function convertEntropyFromKJkgK(
  sKJkgK: number,
  unitSystem: UnitSystem,
  sOffsetKJkgK = 0
): { value: number; unit: string } {
  const shifted = sKJkgK + sOffsetKJkgK;
  if (unitSystem === 'IP') {
    return { value: shifted * 0.2388459, unit: 'BTU/(lb·°R)' };
  }
  return { value: shifted, unit: 'kJ/(kg·K)' };
}

export function convertMassFlowFromKgH(
  kgH: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: kgH * 2.2046226, unit: 'lb/h' };
  }
  return { value: kgH, unit: 'kg/h' };
}

export function convertVolFlowFromM3H(
  m3H: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: m3H * 0.5885778, unit: 'CFM' };
  }
  return { value: m3H, unit: 'm³/h' };
}

export function toSiVolFlowM3H(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal / 0.5885778 : displayVal;
}

export function convertLengthFromM(
  meters: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: meters * 3.2808399, unit: 'ft' };
  }
  return { value: meters, unit: 'm' };
}

export function toSiLengthM(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal / 3.2808399 : displayVal;
}

export function convertDiameterFromMm(
  mm: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: mm / 25.4, unit: 'in' };
  }
  return { value: mm, unit: 'mm' };
}

export function toSiDiameterMm(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal * 25.4 : displayVal;
}

export function convertMassFromKg(
  kg: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: kg * 2.2046226, unit: 'lb' };
  }
  return { value: kg, unit: 'kg' };
}

export function toSiMassKg(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal / 2.2046226 : displayVal;
}

export function convertVelocityFromMS(
  ms: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: ms * 196.85039, unit: 'fpm' };
  }
  return { value: ms, unit: 'm/s' };
}

export function convertUFromWm2K(
  uWm2K: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: uWm2K * 0.1761102, unit: 'BTU/h·ft²·°F' };
  }
  return { value: uWm2K, unit: 'W/m²K' };
}

export function toSiUFromWm2K(displayVal: number, unitSystem: UnitSystem): number {
  return unitSystem === 'IP' ? displayVal / 0.1761102 : displayVal;
}

export function convertAreaFromM2(
  m2: number,
  unitSystem: UnitSystem
): { value: number; unit: string } {
  if (unitSystem === 'IP') {
    return { value: m2 * 10.76391, unit: 'ft²' };
  }
  return { value: m2, unit: 'm²' };
}

export function buildCsvString(
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '');
    if (/[",\r\n;]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export interface FileExportResult {
  ok: boolean;
  filename: string;
  error?: string;
}

export function triggerBlobDownload(
  filename: string,
  content: string,
  mimeType: string
): FileExportResult {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    return {
      ok: false,
      filename,
      error: 'Ambiente sem suporte a download direto de arquivos.',
    };
  }
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, filename };
  } catch (err) {
    return {
      ok: false,
      filename,
      error: err instanceof Error ? err.message : 'Falha ao iniciar download do arquivo.',
    };
  }
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): FileExportResult {
  const csv = buildCsvString(headers, rows);
  return triggerBlobDownload(filename, csv, 'text/csv;charset=utf-8;');
}

export function downloadJsonFile(filename: string, data: unknown): FileExportResult {
  try {
    const json = JSON.stringify(data, null, 2);
    return triggerBlobDownload(filename, json, 'application/json;charset=utf-8;');
  } catch (err) {
    return {
      ok: false,
      filename,
      error: err instanceof Error ? err.message : 'Falha ao serializar JSON para exportação.',
    };
  }
}
