import {
  CYCLE_INPUT_BOUNDS,
  type CycleArchitecture,
  type CycleInput,
} from '../thermo/cycles';
import { REFRIGERANTS } from '../thermo/refrigerants';

export interface ValidatedScenarioCandidate<T> {
  item: T;
  id: string;
}

export interface ScenarioBatchValidationResult<T> {
  valid: T[];
  skipped: number;
  deduplicatedIds: number;
  errors: string[];
}

const VALID_ARCHITECTURES = new Set<CycleArchitecture>([
  'single',
  'ihx',
  'two_stage',
  'two_stage_subcooler',
  'cascade',
  'flooded',
  'transcritical',
]);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function inBounds(v: number | undefined, b: { min: number; max: number }): boolean {
  if (v === undefined) return true;
  return isFiniteNum(v) && v >= b.min && v <= b.max;
}

export function isValidCycleConfig(raw: unknown): raw is CycleInput {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Partial<CycleInput>;

  if (typeof c.refrigerantId !== 'string' || !(c.refrigerantId in REFRIGERANTS)) {
    return false;
  }

  const arch = c.architecture ?? 'single';
  if (!VALID_ARCHITECTURES.has(arch)) {
    return false;
  }

  if (c.htRefrigerantId !== undefined) {
    if (typeof c.htRefrigerantId !== 'string' || !(c.htRefrigerantId in REFRIGERANTS)) {
      return false;
    }
  }

  if (!isFiniteNum(c.tEvapC) || !inBounds(c.tEvapC, CYCLE_INPUT_BOUNDS.tEvapC)) return false;
  if (!isFiniteNum(c.tCondC) || !inBounds(c.tCondC, CYCLE_INPUT_BOUNDS.tCondC)) return false;

  if (!inBounds(c.pGasCoolerBar, CYCLE_INPUT_BOUNDS.pGasCoolerBar)) return false;
  if (!inBounds(c.superheatK, CYCLE_INPUT_BOUNDS.superheatK)) return false;
  if (!inBounds(c.suctionLineSuperheatK, CYCLE_INPUT_BOUNDS.suctionLineSuperheatK)) return false;
  if (!inBounds(c.subcoolK, CYCLE_INPUT_BOUNDS.subcoolK)) return false;
  if (!inBounds(c.ihxEffectiveness, CYCLE_INPUT_BOUNDS.ihxEffectiveness)) return false;
  if (!inBounds(c.etaIsentropic, CYCLE_INPUT_BOUNDS.etaIsentropic)) return false;
  if (!inBounds(c.etaVolumetric, CYCLE_INPUT_BOUNDS.etaVolumetric)) return false;
  if (!inBounds(c.etaMechElec, CYCLE_INPUT_BOUNDS.etaMechElec)) return false;
  if (!inBounds(c.coolingCapacityKW, CYCLE_INPUT_BOUNDS.coolingCapacityKW)) return false;
  if (!inBounds(c.cascadeDeltaTK, CYCLE_INPUT_BOUNDS.cascadeDeltaTK)) return false;
  if (!inBounds(c.recirculationRatio, CYCLE_INPUT_BOUNDS.recirculationRatio)) return false;
  if (!inBounds(c.pumpDeltaPBar, CYCLE_INPUT_BOUNDS.pumpDeltaPBar)) return false;
  if (!inBounds(c.pumpEfficiency, CYCLE_INPUT_BOUNDS.pumpEfficiency)) return false;
  if (!inBounds(c.suctionDropBar, CYCLE_INPUT_BOUNDS.suctionDropBar)) return false;
  if (!inBounds(c.condenserDropBar, CYCLE_INPUT_BOUNDS.condenserDropBar)) return false;
  if (!inBounds(c.compressorHeatLossFrac, CYCLE_INPUT_BOUNDS.compressorHeatLossFrac)) return false;
  if (c.tCascadeEvapC !== undefined && !isFiniteNum(c.tCascadeEvapC)) return false;

  return true;
}

function normalizeCycleConfig(raw: CycleInput): CycleInput {
  return {
    ...raw,
    architecture: raw.architecture ?? 'single',
    pGasCoolerBar: isFiniteNum(raw.pGasCoolerBar) ? raw.pGasCoolerBar : 90,
    superheatK: isFiniteNum(raw.superheatK) ? raw.superheatK : 5,
    suctionLineSuperheatK: isFiniteNum(raw.suctionLineSuperheatK) ? raw.suctionLineSuperheatK : 0,
    subcoolK: isFiniteNum(raw.subcoolK) ? raw.subcoolK : 3,
    ihxEffectiveness: isFiniteNum(raw.ihxEffectiveness) ? raw.ihxEffectiveness : 0.5,
    etaIsentropic: isFiniteNum(raw.etaIsentropic) ? raw.etaIsentropic : 0.72,
    etaVolumetric: isFiniteNum(raw.etaVolumetric) ? raw.etaVolumetric : 0.82,
    etaMechElec: isFiniteNum(raw.etaMechElec) ? raw.etaMechElec : 0.9,
    coolingCapacityKW: isFiniteNum(raw.coolingCapacityKW) ? raw.coolingCapacityKW : 25,
  };
}

export interface GenericScenarioRecord {
  id: string;
  name: string;
  savedAt: string;
  updatedAt?: string;
  notes?: string;
  config: CycleInput;
}

export function validateImportedScenarios(
  rawItems: unknown,
  existingIds: Iterable<string> = []
): ScenarioBatchValidationResult<GenericScenarioRecord> {
  if (!Array.isArray(rawItems)) {
    return {
      valid: [],
      skipped: 0,
      deduplicatedIds: 0,
      errors: ['Arquivo inválido: esperado um array JSON de cenários.'],
    };
  }

  const seenIds = new Set<string>(existingIds);
  const valid: GenericScenarioRecord[] = [];
  const errors: string[] = [];
  let skipped = 0;
  let deduplicatedIds = 0;

  rawItems.forEach((raw, idx) => {
    const label = `Item #${idx + 1}`;
    if (!raw || typeof raw !== 'object') {
      skipped += 1;
      errors.push(`${label}: objeto inválido.`);
      return;
    }

    const item = raw as Record<string, unknown>;
    const rawName = typeof item.name === 'string' ? item.name.trim() : '';
    if (!rawName) {
      skipped += 1;
      errors.push(`${label}: nome ausente ou vazio.`);
      return;
    }

    if (!isValidCycleConfig(item.config)) {
      skipped += 1;
      errors.push(
        `${label} ("${rawName}"): configuração termodinâmica inválida ou fora das faixas admitidas pelo solver.`
      );
      return;
    }

    let id = typeof item.id === 'string' && item.id.trim().length > 0 ? item.id.trim() : '';
    if (!id || seenIds.has(id)) {
      if (id && seenIds.has(id)) deduplicatedIds += 1;
      id = `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
    }
    seenIds.add(id);

    const savedAt =
      typeof item.savedAt === 'string' && !Number.isNaN(Date.parse(item.savedAt))
        ? item.savedAt
        : new Date().toISOString();
    const updatedAt =
      typeof item.updatedAt === 'string' && !Number.isNaN(Date.parse(item.updatedAt))
        ? item.updatedAt
        : savedAt;
    const notes = typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined;

    valid.push({
      id,
      name: rawName.slice(0, 140),
      savedAt,
      updatedAt,
      ...(notes ? { notes: notes.slice(0, 2000) } : {}),
      config: normalizeCycleConfig(item.config),
    });
  });

  return { valid, skipped, deduplicatedIds, errors };
}
