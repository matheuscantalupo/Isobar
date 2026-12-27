// Standardized offline CoolProp 8.0.1dev WASM engine & compatibility registry

export type ThermoEngineId = 'coolprop_heos' | 'coolprop_mix' | 'alternative_eos' | 'estimado';

export interface FluidMixtureComponent {
  fluid: string;
  massPct: number;
}

export interface FluidCompatibilityEntry {
  id: string;
  coolpropName: string | null;
  transportFallbackFluid?: string | null;
  modelType: 'pure_heos' | 'predefined_mixture_heos' | 'alternative_eos';
  isZeotropic: boolean;
  components: FluidMixtureComponent[];
  supportsVLE: boolean;
  supportsTransportViscosity: boolean;
  supportsTransportConductivity: boolean;
  validationStatus: 'validado_eos' | 'parcial_transporte_estimado' | 'correlacao_alternativa';
  notes: string;
}

export const FLUID_COMPATIBILITY_TABLE: Record<string, FluidCompatibilityEntry> = {
  R134a: {
    id: 'R134a',
    coolpropName: 'R134a',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R134a', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equação de estado multiparâmetro HEOS (Tillner-Roth & Baehr) + transporte validado.',
  },
  R22: {
    id: 'R22',
    coolpropName: 'R22',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R22', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS pura (Kamei et al.) e propriedades de transporte completas.',
  },
  R32: {
    id: 'R32',
    coolpropName: 'R32',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R32', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS pura (Tillner-Roth & Yokozeki) + transporte completo.',
  },
  R290: {
    id: 'R290',
    coolpropName: 'R290',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R290', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS de referência para propano (Lemmon et al.) + transporte completo.',
  },
  R600a: {
    id: 'R600a',
    coolpropName: 'R600a',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R600a', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS para isobutano (Bücker & Wagner) + transporte completo.',
  },
  R1270: {
    id: 'R1270',
    coolpropName: 'R1270',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R1270', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS para propeno (Lemmon et al.) + transporte completo.',
  },
  R717: {
    id: 'R717',
    coolpropName: 'R717',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R717', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS para amônia (Gao et al. / Tillner-Roth) normalizada ao datum IIR (0 °C).',
  },
  R744: {
    id: 'R744',
    coolpropName: 'R744',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R744', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'EOS Span & Wagner para CO₂ incluindo região transcrítica/supercrítica.',
  },
  R1234yf: {
    id: 'R1234yf',
    coolpropName: 'R1234yf',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R1234yf', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS Richter et al. para HFO-1234yf + transporte completo.',
  },
  R1234ze: {
    id: 'R1234ze',
    coolpropName: 'R1234ze(E)',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R1234ze(E)', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS Thol & Lemmon para R1234ze(E) + transporte completo.',
  },
  R1233zd: {
    id: 'R1233zd',
    coolpropName: 'R1233zd(E)',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R1233zd(E)', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: false,
    supportsTransportConductivity: false,
    validationStatus: 'parcial_transporte_estimado',
    notes: 'HEOS termodinâmica completa (Mondejar et al.); μ e k estimados por ausência de correlação no CoolProp WASM.',
  },
  R245fa: {
    id: 'R245fa',
    coolpropName: 'R245fa',
    modelType: 'pure_heos',
    isZeotropic: false,
    components: [{ fluid: 'R245fa', massPct: 100 }],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'HEOS Lemmon & Span + transporte completo.',
  },
  R410A: {
    id: 'R410A',
    coolpropName: 'R410A.mix',
    transportFallbackFluid: 'R410A',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 50.0 },
      { fluid: 'R125', massPct: 50.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equilíbrio líquido-vapor real via HEOS mistura (glide < 0,15 K); transporte apoiado no pseudo-puro R410A quando necessário.',
  },
  R404A: {
    id: 'R404A',
    coolpropName: 'R404A.mix',
    transportFallbackFluid: 'R404A',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R125', massPct: 44.0 },
      { fluid: 'R143a', massPct: 52.0 },
      { fluid: 'R134a', massPct: 4.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equilíbrio de fases HEOS ternário (bolha/orvalho distintos, ~0,5–0,8 K de glide).',
  },
  R507A: {
    id: 'R507A',
    coolpropName: 'R507A.mix',
    transportFallbackFluid: 'R507A',
    modelType: 'predefined_mixture_heos',
    isZeotropic: false,
    components: [
      { fluid: 'R125', massPct: 50.0 },
      { fluid: 'R143a', massPct: 50.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Mistura quase-azeotrópica resolvida via HEOS binário R125/R143a.',
  },
  R407C: {
    id: 'R407C',
    coolpropName: 'R407C.mix',
    transportFallbackFluid: 'R407C',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 23.0 },
      { fluid: 'R125', massPct: 25.0 },
      { fluid: 'R134a', massPct: 52.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equilíbrio líquido-vapor zeotrópico HEOS (bolha, orvalho, glide dependente de P e composições de fase).',
  },
  R407F: {
    id: 'R407F',
    coolpropName: 'R407F.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 30.0 },
      { fluid: 'R125', massPct: 30.0 },
      { fluid: 'R134a', massPct: 40.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equilíbrio líquido-vapor zeotrópico HEOS ternário com bolha/orvalho reais.',
  },
  R448A: {
    id: 'R448A',
    coolpropName: 'R448A.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 26.0 },
      { fluid: 'R125', massPct: 26.0 },
      { fluid: 'R134a', massPct: 21.0 },
      { fluid: 'R1234yf', massPct: 20.0 },
      { fluid: 'R1234ze(E)', massPct: 7.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: false,
    validationStatus: 'parcial_transporte_estimado',
    notes: 'Equilíbrio zeotrópico HEOS de 5 componentes + viscosidade via CoolProp; condutividade k estimada por ausência de correlação na mistura WASM.',
  },
  R449A: {
    id: 'R449A',
    coolpropName: 'R449A.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 24.3 },
      { fluid: 'R125', massPct: 24.7 },
      { fluid: 'R134a', massPct: 25.7 },
      { fluid: 'R1234yf', massPct: 25.3 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: false,
    validationStatus: 'parcial_transporte_estimado',
    notes: 'Equilíbrio zeotrópico HEOS de 4 componentes + viscosidade via CoolProp; condutividade k estimada por ausência na mistura WASM.',
  },
  R452A: {
    id: 'R452A',
    coolpropName: 'R452A.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 11.0 },
      { fluid: 'R125', massPct: 59.0 },
      { fluid: 'R1234yf', massPct: 30.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: false,
    validationStatus: 'parcial_transporte_estimado',
    notes: 'Equilíbrio zeotrópico HEOS de 3 componentes + viscosidade via CoolProp; condutividade k estimada.',
  },
  R454B: {
    id: 'R454B',
    coolpropName: 'R454B.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: true,
    components: [
      { fluid: 'R32', massPct: 68.9 },
      { fluid: 'R1234yf', massPct: 31.1 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Equilíbrio zeotrópico HEOS binário A2L (~1,4 K de glide).',
  },
  R513A: {
    id: 'R513A',
    coolpropName: 'R513A.mix',
    modelType: 'predefined_mixture_heos',
    isZeotropic: false,
    components: [
      { fluid: 'R1234yf', massPct: 56.0 },
      { fluid: 'R134a', massPct: 44.0 },
    ],
    supportsVLE: true,
    supportsTransportViscosity: true,
    supportsTransportConductivity: true,
    validationStatus: 'validado_eos',
    notes: 'Mistura azeotrópica/quase-azeotrópica via HEOS binário R1234yf/R134a.',
  },
};

export interface CoolPropAbstractState {
  update(inputPair: unknown, value1: number, value2: number): void;
  T(): number;
  p(): number;
  Q(): number;
  hmass(): number;
  smass(): number;
  rhomass(): number;
  cpmass(): number;
  cvmass(): number;
  viscosity(): number;
  conductivity(): number;
  speed_sound(): number;
  Prandtl(): number;
  mole_fractions_liquid(): number[];
  mole_fractions_vapor(): number[];
  get_mole_fractions(): number[];
  get_mass_fractions(): number[];
  delete(): void;
}

interface CoolPropWasmApi {
  PropsSI(out: string, n1: string, v1: number, n2: string, v2: number, fluid: string): number;
  HAPropsSI(
    out: string,
    n1: string,
    v1: number,
    n2: string,
    v2: number,
    n3: string,
    v3: number
  ): number;
  factory(backend: string, fluid: string): CoolPropAbstractState;
  get_global_param_string(param: string): string;
  input_pairs: {
    QT_INPUTS: unknown;
    PQ_INPUTS: unknown;
    PT_INPUTS: unknown;
    HmassP_INPUTS: unknown;
    PSmass_INPUTS: unknown;
  };
}

export interface CoolPropRuntimeStatus {
  ready: boolean;
  loading: boolean;
  error: string | null;
  version: string | null;
}

let cpInstance: CoolPropWasmApi | null = null;
let cpLoadPromise: Promise<CoolPropRuntimeStatus> | null = null;
let cpStatus: CoolPropRuntimeStatus = {
  ready: false,
  loading: false,
  error: null,
  version: null,
};

const abstractStatePool = new Map<string, CoolPropAbstractState>();
const datumOffsetCache = new Map<string, { dh0: number; ds0: number }>();
const satTempRawCache = new Map<string, CoolPropSatResult>();
const satPresRawCache = new Map<string, CoolPropSatResult>();
const readyListeners = new Set<() => void>();

export function subscribeCoolPropStatus(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

function notifyListeners(): void {
  for (const fn of readyListeners) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

export function getCoolPropStatus(): CoolPropRuntimeStatus {
  return cpStatus;
}

export function isCoolPropReady(): boolean {
  return cpInstance !== null && cpStatus.ready;
}

export function getFluidCompatibility(refId: string): FluidCompatibilityEntry {
  return (
    FLUID_COMPATIBILITY_TABLE[refId] ?? {
      id: refId,
      coolpropName: null,
      modelType: 'alternative_eos',
      isZeotropic: false,
      components: [],
      supportsVLE: false,
      supportsTransportViscosity: false,
      supportsTransportConductivity: false,
      validationStatus: 'correlacao_alternativa',
      notes: 'Fluido sem mapeamento HEOS no CoolProp; utiliza correlação alternativa Peng-Robinson / Ambrose-Walton.',
    }
  );
}

export function getAllFluidCompatibility(): FluidCompatibilityEntry[] {
  return Object.values(FLUID_COMPATIBILITY_TABLE);
}

function resolveWasmBaseUrl(): string {
  const viteBase =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const rawBase = typeof viteBase === 'string' && viteBase.length > 0 ? viteBase : '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return new URL(`${normalizedBase}wasm/`, window.location.origin).href;
}

export async function initCoolProp(): Promise<CoolPropRuntimeStatus> {
  if (cpStatus.ready && cpInstance) return cpStatus;
  if (cpLoadPromise) return cpLoadPromise;

  cpStatus = { ...cpStatus, loading: true, error: null };
  notifyListeners();

  cpLoadPromise = (async () => {
    try {
      let modFactory: (opts?: Record<string, unknown>) => Promise<CoolPropWasmApi>;
      let locateOpts: Record<string, unknown>;

      if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.node) {
        const nodePathId = 'node:path';
        const pathMod = await import(/* @vite-ignore */ nodePathId);
        const wasmDir = pathMod.resolve(process.cwd(), 'public', 'wasm');
        const cpNodeId = 'coolprop-node/coolprop/coolprop.js';
        const mod = await import(/* @vite-ignore */ cpNodeId);
        modFactory = (mod.default || mod) as typeof modFactory;
        locateOpts = {
          locateFile: (file: string) => pathMod.join(wasmDir, file),
        };
      } else {
        const wasmBaseUrl = resolveWasmBaseUrl();
        const scriptUrl = new URL('coolprop.js', wasmBaseUrl).href;
        const wasmUrl = new URL('coolprop.wasm', wasmBaseUrl).href;
        const resp = await fetch(scriptUrl);
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status} ao carregar ${scriptUrl}`);
        }
        const scriptText = await resp.text();
        const blobUrl = URL.createObjectURL(new Blob([scriptText], { type: 'text/javascript' }));
        try {
          const mod = (await import(/* @vite-ignore */ blobUrl)) as {
            default?: typeof modFactory;
          };
          modFactory = (mod.default || mod) as typeof modFactory;
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
        locateOpts = {
          locateFile: (file: string) => (file.endsWith('.wasm') ? wasmUrl : file),
        };
      }

      const instance = await modFactory(locateOpts);
      const version = instance.get_global_param_string?.('version') || '8.0';
      cpInstance = instance;
      abstractStatePool.clear();
      datumOffsetCache.clear();
      satTempRawCache.clear();
      satPresRawCache.clear();
      cpStatus = {
        ready: true,
        loading: false,
        error: null,
        version,
      };
      notifyListeners();
      return cpStatus;
    } catch (err) {
      cpInstance = null;
      cpLoadPromise = null;
      cpStatus = {
        ready: false,
        loading: false,
        error: err instanceof Error ? err.message : String(err),
        version: null,
      };
      notifyListeners();
      return cpStatus;
    }
  })();

  return cpLoadPromise;
}

function getAbstractState(coolpropFluid: string): CoolPropAbstractState | null {
  if (!cpInstance) return null;
  let st = abstractStatePool.get(coolpropFluid);
  if (!st) {
    st = cpInstance.factory('HEOS', coolpropFluid);
    abstractStatePool.set(coolpropFluid, st);
  }
  return st;
}

function safeCall(fn: () => number): number | undefined {
  try {
    const val = fn();
    return Number.isFinite(val) ? val : undefined;
  } catch {
    return undefined;
  }
}

function safeArray(fn: () => number[]): number[] | null {
  try {
    const arr = fn();
    return Array.isArray(arr) && arr.length > 0 ? arr : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes enthalpy (kJ/kg) and entropy (kJ/(kg·K)) onto IIR 0°C saturated liquid datum (hf=200, sf=1.0).
 * Ensures seamless consistency across pure fluids (including R717) and predefined .mix blends.
 */
function getIirDatumOffset(coolpropFluid: string): { dh0: number; ds0: number } {
  const cached = datumOffsetCache.get(coolpropFluid);
  if (cached) return cached;
  const st = getAbstractState(coolpropFluid);
  if (!st || !cpInstance) return { dh0: 0, ds0: 0 };

  try {
    st.update(cpInstance.input_pairs.QT_INPUTS, 0, 273.15);
    const h0 = st.hmass() / 1000;
    const s0 = st.smass() / 1000;
    const offset = {
      dh0: Number.isFinite(h0) ? 200.0 - h0 : 0,
      ds0: Number.isFinite(s0) ? 1.0 - s0 : 0,
    };
    datumOffsetCache.set(coolpropFluid, offset);
    return offset;
  } catch {
    return { dh0: 0, ds0: 0 };
  }
}

function readTransportWithFallback(
  compat: FluidCompatibilityEntry,
  st: CoolPropAbstractState,
  mode: { type: 'PT'; P_Pa: number; T_K: number } | { type: 'PQ'; P_Pa: number; Q: number }
): { muPaS?: number; kWMK?: number; transportSource: 'coolprop' | 'correlacao_estimada' } {
  let mu = compat.supportsTransportViscosity ? safeCall(() => st.viscosity()) : undefined;
  let k = compat.supportsTransportConductivity ? safeCall(() => st.conductivity()) : undefined;

  if ((mu === undefined || k === undefined) && compat.transportFallbackFluid && cpInstance) {
    const fbSt = getAbstractState(compat.transportFallbackFluid);
    if (fbSt) {
      try {
        if (mode.type === 'PT') {
          fbSt.update(cpInstance.input_pairs.PT_INPUTS, mode.P_Pa, mode.T_K);
        } else {
          fbSt.update(cpInstance.input_pairs.PQ_INPUTS, mode.P_Pa, mode.Q);
        }
        if (mu === undefined && compat.supportsTransportViscosity) mu = safeCall(() => fbSt.viscosity());
        if (k === undefined && compat.supportsTransportConductivity) k = safeCall(() => fbSt.conductivity());
      } catch {
        /* ignore fallback failure */
      }
    }
  }

  return {
    muPaS: mu,
    kWMK: k,
    transportSource: mu !== undefined && k !== undefined ? 'coolprop' : 'correlacao_estimada',
  };
}

export interface CoolPropSatResult {
  T_C: number;
  T_K: number;
  P_bar: number;
  T_bubble_C: number;
  T_dew_C: number;
  glideK: number;
  hf: number;
  hg: number;
  hfg: number;
  sf: number;
  sg: number;
  vf: number;
  vg: number;
  rhof: number;
  rhog: number;
  cpLiq?: number;
  cpVap?: number;
  muLiqPaS?: number;
  muVapPaS?: number;
  kLiqWMK?: number;
  kVapWMK?: number;
  liquidMoleFractions?: number[] | null;
  vaporMoleFractions?: number[] | null;
  engineUsed: 'coolprop_heos' | 'coolprop_mix';
  transportSource: 'coolprop' | 'correlacao_estimada';
}

export function cpSaturationAtTemp(refId: string, T_C: number): CoolPropSatResult | null {
  if (!cpInstance) return null;
  const cacheKey = `${refId}:${T_C.toFixed(4)}`;
  const cached = satTempRawCache.get(cacheKey);
  if (cached) return cached;

  const compat = getFluidCompatibility(refId);
  if (!compat.coolpropName) return null;

  const st = getAbstractState(compat.coolpropName);
  if (!st) return null;

  try {
    const T_K = T_C + 273.15;
    const { dh0, ds0 } = getIirDatumOffset(compat.coolpropName);

    // Liquid bubble point at given T
    st.update(cpInstance.input_pairs.QT_INPUTS, 0, T_K);
    const P_bub_Pa = st.p();
    const P_bar = P_bub_Pa / 1e5;
    const hf = st.hmass() / 1000 + dh0;
    const sf = st.smass() / 1000 + ds0;
    const rhof = st.rhomass();
    const vf = 1 / Math.max(1e-6, rhof);
    const cpLiq = safeCall(() => st.cpmass() / 1000);
    const liqTrans = readTransportWithFallback(compat, st, { type: 'PQ', P_Pa: P_bub_Pa, Q: 0 });
    let liquidMoleFractions = compat.isZeotropic ? safeArray(() => st.mole_fractions_liquid()) : null;
    let vaporMoleFractions = compat.isZeotropic ? safeArray(() => st.mole_fractions_vapor()) : null;

    // Saturated vapor (dew point) at same pressure P_bub_Pa
    st.update(cpInstance.input_pairs.PQ_INPUTS, P_bub_Pa, 1);
    const T_dew_K = st.T();
    const T_dew_C = T_dew_K - 273.15;
    const hg = st.hmass() / 1000 + dh0;
    const sg = st.smass() / 1000 + ds0;
    const rhog = st.rhomass();
    const vg = 1 / Math.max(1e-6, rhog);
    const cpVap = safeCall(() => st.cpmass() / 1000);
    const vapTrans = readTransportWithFallback(compat, st, { type: 'PQ', P_Pa: P_bub_Pa, Q: 1 });

    // Coexisting VLE phase compositions at midpoint Q = 0.5 for zeotropic mixtures
    if (compat.isZeotropic) {
      try {
        st.update(cpInstance.input_pairs.PQ_INPUTS, P_bub_Pa, 0.5);
        liquidMoleFractions = safeArray(() => st.mole_fractions_liquid()) ?? liquidMoleFractions;
        vaporMoleFractions = safeArray(() => st.mole_fractions_vapor()) ?? vaporMoleFractions;
      } catch {
        /* keep bubble incipient compositions */
      }
    }

    const res: CoolPropSatResult = {
      T_C,
      T_K,
      P_bar,
      T_bubble_C: T_C,
      T_dew_C,
      glideK: Math.max(0, T_dew_C - T_C),
      hf,
      hg,
      hfg: Math.max(0, hg - hf),
      sf,
      sg,
      vf,
      vg,
      rhof,
      rhog,
      cpLiq,
      cpVap,
      muLiqPaS: liqTrans.muPaS,
      muVapPaS: vapTrans.muPaS,
      kLiqWMK: liqTrans.kWMK,
      kVapWMK: vapTrans.kWMK,
      liquidMoleFractions,
      vaporMoleFractions,
      engineUsed: compat.modelType === 'predefined_mixture_heos' ? 'coolprop_mix' : 'coolprop_heos',
      transportSource:
        liqTrans.transportSource === 'coolprop' && vapTrans.transportSource === 'coolprop'
          ? 'coolprop'
          : 'correlacao_estimada',
    };
    satTempRawCache.set(cacheKey, res);
    return res;
  } catch {
    return null;
  }
}

export function cpSaturationAtPressure(refId: string, P_bar: number): CoolPropSatResult | null {
  if (!cpInstance) return null;
  const cacheKey = `${refId}:${P_bar.toFixed(5)}`;
  const cached = satPresRawCache.get(cacheKey);
  if (cached) return cached;

  const compat = getFluidCompatibility(refId);
  if (!compat.coolpropName) return null;

  const st = getAbstractState(compat.coolpropName);
  if (!st) return null;

  try {
    const P_Pa = P_bar * 1e5;
    const { dh0, ds0 } = getIirDatumOffset(compat.coolpropName);

    // Bubble point (Q = 0 at P)
    st.update(cpInstance.input_pairs.PQ_INPUTS, P_Pa, 0);
    const T_bub_K = st.T();
    const T_bubble_C = T_bub_K - 273.15;
    const hf = st.hmass() / 1000 + dh0;
    const sf = st.smass() / 1000 + ds0;
    const rhof = st.rhomass();
    const vf = 1 / Math.max(1e-6, rhof);
    const cpLiq = safeCall(() => st.cpmass() / 1000);
    const liqTrans = readTransportWithFallback(compat, st, { type: 'PQ', P_Pa, Q: 0 });
    let liquidMoleFractions = compat.isZeotropic ? safeArray(() => st.mole_fractions_liquid()) : null;
    let vaporMoleFractions = compat.isZeotropic ? safeArray(() => st.mole_fractions_vapor()) : null;

    // Dew point (Q = 1 at P)
    st.update(cpInstance.input_pairs.PQ_INPUTS, P_Pa, 1);
    const T_dew_K = st.T();
    const T_dew_C = T_dew_K - 273.15;
    const hg = st.hmass() / 1000 + dh0;
    const sg = st.smass() / 1000 + ds0;
    const rhog = st.rhomass();
    const vg = 1 / Math.max(1e-6, rhog);
    const cpVap = safeCall(() => st.cpmass() / 1000);
    const vapTrans = readTransportWithFallback(compat, st, { type: 'PQ', P_Pa, Q: 1 });

    if (compat.isZeotropic) {
      try {
        st.update(cpInstance.input_pairs.PQ_INPUTS, P_Pa, 0.5);
        liquidMoleFractions = safeArray(() => st.mole_fractions_liquid()) ?? liquidMoleFractions;
        vaporMoleFractions = safeArray(() => st.mole_fractions_vapor()) ?? vaporMoleFractions;
      } catch {
        /* keep bubble incipient compositions */
      }
    }

    const res: CoolPropSatResult = {
      T_C: T_bubble_C,
      T_K: T_bub_K,
      P_bar,
      T_bubble_C,
      T_dew_C,
      glideK: Math.max(0, T_dew_C - T_bubble_C),
      hf,
      hg,
      hfg: Math.max(0, hg - hf),
      sf,
      sg,
      vf,
      vg,
      rhof,
      rhog,
      cpLiq,
      cpVap,
      muLiqPaS: liqTrans.muPaS,
      muVapPaS: vapTrans.muPaS,
      kLiqWMK: liqTrans.kWMK,
      kVapWMK: vapTrans.kWMK,
      liquidMoleFractions,
      vaporMoleFractions,
      engineUsed: compat.modelType === 'predefined_mixture_heos' ? 'coolprop_mix' : 'coolprop_heos',
      transportSource:
        liqTrans.transportSource === 'coolprop' && vapTrans.transportSource === 'coolprop'
          ? 'coolprop'
          : 'correlacao_estimada',
    };
    satPresRawCache.set(cacheKey, res);
    return res;
  } catch {
    return null;
  }
}

export interface CoolPropStateResult {
  T_C: number;
  T_K: number;
  P_bar: number;
  h: number;
  s: number;
  v: number;
  rho: number;
  x: number | null;
  phase: 'subcooled' | 'saturated' | 'superheated' | 'supercritical';
  T_sat_C: number | null;
  T_bubble_C: number | null;
  T_dew_C: number | null;
  glideK: number;
  cp?: number;
  muPaS?: number;
  kWMK?: number;
  prandtl?: number;
  speedSoundMS?: number;
  liquidMoleFractions?: number[] | null;
  vaporMoleFractions?: number[] | null;
  engineUsed: 'coolprop_heos' | 'coolprop_mix';
  transportSource: 'coolprop' | 'correlacao_estimada';
}

function buildStateFromAbstract(
  compat: FluidCompatibilityEntry,
  st: CoolPropAbstractState,
  dh0: number,
  ds0: number,
  satHint: { T_bubble_C: number | null; T_dew_C: number | null; glideK: number },
  critBar: number,
  critK: number
): CoolPropStateResult {
  const T_K = st.T();
  const T_C = T_K - 273.15;
  const P_Pa = st.p();
  const P_bar = P_Pa / 1e5;
  const rho = st.rhomass();
  const v = 1 / Math.max(1e-6, rho);
  const h = st.hmass() / 1000 + dh0;
  const s = st.smass() / 1000 + ds0;
  const qRaw = safeCall(() => st.Q());
  const inTwoPhase = qRaw !== undefined && qRaw >= 0 && qRaw <= 1;

  let phase: CoolPropStateResult['phase'];
  if (P_bar >= critBar || T_K >= critK) {
    phase = 'supercritical';
  } else if (inTwoPhase) {
    phase = 'saturated';
  } else if (satHint.T_bubble_C !== null && T_C < satHint.T_bubble_C) {
    phase = 'subcooled';
  } else {
    phase = 'superheated';
  }

  const cp = safeCall(() => st.cpmass() / 1000);
  const trans = readTransportWithFallback(compat, st, { type: 'PT', P_Pa, T_K });
  const prandtl = safeCall(() => st.Prandtl());
  const speedSoundMS = safeCall(() => st.speed_sound());

  const liquidMoleFractions =
    inTwoPhase && compat.isZeotropic ? safeArray(() => st.mole_fractions_liquid()) : null;
  const vaporMoleFractions =
    inTwoPhase && compat.isZeotropic ? safeArray(() => st.mole_fractions_vapor()) : null;

  return {
    T_C,
    T_K,
    P_bar,
    h,
    s,
    v,
    rho,
    x: inTwoPhase ? qRaw! : null,
    phase,
    T_sat_C: satHint.T_dew_C ?? satHint.T_bubble_C,
    T_bubble_C: satHint.T_bubble_C,
    T_dew_C: satHint.T_dew_C,
    glideK: satHint.glideK,
    cp,
    muPaS: trans.muPaS,
    kWMK: trans.kWMK,
    prandtl,
    speedSoundMS,
    liquidMoleFractions,
    vaporMoleFractions,
    engineUsed: compat.modelType === 'predefined_mixture_heos' ? 'coolprop_mix' : 'coolprop_heos',
    transportSource: trans.transportSource,
  };
}

export function cpStateFromPT(
  refId: string,
  P_bar: number,
  T_C: number,
  critBar: number,
  critK: number
): CoolPropStateResult | null {
  if (!cpInstance) return null;
  const compat = getFluidCompatibility(refId);
  if (!compat.coolpropName) return null;

  const st = getAbstractState(compat.coolpropName);
  if (!st) return null;

  try {
    const { dh0, ds0 } = getIirDatumOffset(compat.coolpropName);
    let satHint: { T_bubble_C: number | null; T_dew_C: number | null; glideK: number } = {
      T_bubble_C: null,
      T_dew_C: null,
      glideK: 0,
    };
    if (P_bar < critBar) {
      const sat = cpSaturationAtPressure(refId, P_bar);
      if (sat) {
        satHint = {
          T_bubble_C: sat.T_bubble_C,
          T_dew_C: sat.T_dew_C,
          glideK: sat.glideK,
        };
      }
    }
    st.update(cpInstance.input_pairs.PT_INPUTS, P_bar * 1e5, T_C + 273.15);
    return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
  } catch {
    return null;
  }
}

export function cpStateFromPh(
  refId: string,
  P_bar: number,
  h_IIR_kJkg: number,
  critBar: number,
  critK: number
): CoolPropStateResult | null {
  if (!cpInstance) return null;
  const compat = getFluidCompatibility(refId);
  if (!compat.coolpropName) return null;

  const st = getAbstractState(compat.coolpropName);
  if (!st) return null;

  try {
    const { dh0, ds0 } = getIirDatumOffset(compat.coolpropName);
    let sat: CoolPropSatResult | null = null;
    let satHint: { T_bubble_C: number | null; T_dew_C: number | null; glideK: number } = {
      T_bubble_C: null,
      T_dew_C: null,
      glideK: 0,
    };
    if (P_bar < critBar) {
      sat = cpSaturationAtPressure(refId, P_bar);
      if (sat) {
        satHint = {
          T_bubble_C: sat.T_bubble_C,
          T_dew_C: sat.T_dew_C,
          glideK: sat.glideK,
        };
      }
    }

    const P_Pa = P_bar * 1e5;
    if (compat.modelType === 'predefined_mixture_heos' && sat) {
      // Fast pure-CoolProp two-phase PQ secant (~12ms vs 1800ms HmassP flash)
      if (h_IIR_kJkg >= sat.hf && h_IIR_kJkg <= sat.hg && sat.hfg > 1e-3) {
        let q = Math.max(0.0001, Math.min(0.9999, (h_IIR_kJkg - sat.hf) / sat.hfg));
        for (let iter = 0; iter < 5; iter++) {
          st.update(cpInstance.input_pairs.PQ_INPUTS, P_Pa, q);
          const hCur = st.hmass() / 1000 + dh0;
          const err = h_IIR_kJkg - hCur;
          if (Math.abs(err) < 0.01) break;
          q = Math.max(0.0001, Math.min(0.9999, q + err / sat.hfg));
        }
        return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
      }

      // Fast pure-CoolProp single-phase PT secant (~60ms vs 1200ms HmassP flash)
      const isSup = h_IIR_kJkg > sat.hg;
      let T1 = isSup ? sat.T_dew_C + 273.15 + 1.5 : sat.T_bubble_C + 273.15 - 1.5;
      st.update(cpInstance.input_pairs.PT_INPUTS, P_Pa, T1);
      let h1 = st.hmass() / 1000 + dh0;
      const cpApprox = Math.max(0.4, (isSup ? sat.cpVap : sat.cpLiq) ?? 1.0);
      let T2 = Math.max(150, Math.min(550, T1 + (h_IIR_kJkg - h1) / cpApprox));
      for (let iter = 0; iter < 6; iter++) {
        st.update(cpInstance.input_pairs.PT_INPUTS, P_Pa, T2);
        const h2 = st.hmass() / 1000 + dh0;
        const err = h_IIR_kJkg - h2;
        if (Math.abs(err) < 0.02) break;
        const denom = Math.abs(h2 - h1) > 1e-4 ? (h2 - h1) / (T2 - T1) : cpApprox;
        const nextT = Math.max(150, Math.min(550, T2 + err / denom));
        T1 = T2;
        h1 = h2;
        T2 = nextT;
      }
      return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
    }

    const hRawJkg = (h_IIR_kJkg - dh0) * 1000;
    st.update(cpInstance.input_pairs.HmassP_INPUTS, hRawJkg, P_Pa);
    return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
  } catch {
    return null;
  }
}

export function cpStateFromPs(
  refId: string,
  P_bar: number,
  s_IIR_kJkgK: number,
  critBar: number,
  critK: number
): CoolPropStateResult | null {
  if (!cpInstance) return null;
  const compat = getFluidCompatibility(refId);
  if (!compat.coolpropName) return null;

  const st = getAbstractState(compat.coolpropName);
  if (!st) return null;

  try {
    const { dh0, ds0 } = getIirDatumOffset(compat.coolpropName);
    let sat: CoolPropSatResult | null = null;
    let satHint: { T_bubble_C: number | null; T_dew_C: number | null; glideK: number } = {
      T_bubble_C: null,
      T_dew_C: null,
      glideK: 0,
    };
    if (P_bar < critBar) {
      sat = cpSaturationAtPressure(refId, P_bar);
      if (sat) {
        satHint = {
          T_bubble_C: sat.T_bubble_C,
          T_dew_C: sat.T_dew_C,
          glideK: sat.glideK,
        };
      }
    }

    const P_Pa = P_bar * 1e5;
    if (compat.modelType === 'predefined_mixture_heos' && sat) {
      const sfg = Math.max(1e-4, sat.sg - sat.sf);
      if (s_IIR_kJkgK >= sat.sf && s_IIR_kJkgK <= sat.sg) {
        let q = Math.max(0.0001, Math.min(0.9999, (s_IIR_kJkgK - sat.sf) / sfg));
        for (let iter = 0; iter < 5; iter++) {
          st.update(cpInstance.input_pairs.PQ_INPUTS, P_Pa, q);
          const sCur = st.smass() / 1000 + ds0;
          const err = s_IIR_kJkgK - sCur;
          if (Math.abs(err) < 0.00005) break;
          q = Math.max(0.0001, Math.min(0.9999, q + err / sfg));
        }
        return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
      }

      const isSup = s_IIR_kJkgK > sat.sg;
      let T1 = isSup ? sat.T_dew_C + 273.15 + 1.5 : sat.T_bubble_C + 273.15 - 1.5;
      st.update(cpInstance.input_pairs.PT_INPUTS, P_Pa, T1);
      let s1 = st.smass() / 1000 + ds0;
      const cpOverT = Math.max(0.001, ((isSup ? sat.cpVap : sat.cpLiq) ?? 1.0) / T1);
      let T2 = Math.max(150, Math.min(550, T1 + (s_IIR_kJkgK - s1) / cpOverT));
      for (let iter = 0; iter < 6; iter++) {
        st.update(cpInstance.input_pairs.PT_INPUTS, P_Pa, T2);
        const s2 = st.smass() / 1000 + ds0;
        const err = s_IIR_kJkgK - s2;
        if (Math.abs(err) < 0.00008) break;
        const slope = Math.abs(s2 - s1) > 1e-6 ? (s2 - s1) / (T2 - T1) : cpOverT;
        const nextT = Math.max(150, Math.min(550, T2 + err / slope));
        T1 = T2;
        s1 = s2;
        T2 = nextT;
      }
      return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
    }

    const sRawJkgK = (s_IIR_kJkgK - ds0) * 1000;
    st.update(cpInstance.input_pairs.PSmass_INPUTS, P_Pa, sRawJkgK);
    return buildStateFromAbstract(compat, st, dh0, ds0, satHint, critBar, critK);
  } catch {
    return null;
  }
}

export interface CoolPropHumidAirResult {
  dryBulbC: number;
  wetBulbC: number;
  dewPointC: number;
  relativeHumidityPct: number;
  pressureKPa: number;
  satVaporPressureKPa: number;
  vaporPressureKPa: number;
  humidityRatioGKg: number;
  enthalpyKJkg: number;
  specificVolumeM3Kg: number;
  densityKgM3: number;
}

export function cpHumidAirFromTRH(
  dryBulbC: number,
  relativeHumidityPct: number,
  pressureKPa: number
): CoolPropHumidAirResult | null {
  if (!cpInstance) return null;
  try {
    const T_K = dryBulbC + 273.15;
    const P_Pa = pressureKPa * 1000;
    const R = Math.max(0.005, Math.min(1.0, relativeHumidityPct / 100));

    const W = cpInstance.HAPropsSI('W', 'T', T_K, 'P', P_Pa, 'R', R);
    const H = cpInstance.HAPropsSI('H', 'T', T_K, 'P', P_Pa, 'R', R);
    const Tdp = cpInstance.HAPropsSI('Tdp', 'T', T_K, 'P', P_Pa, 'R', R);
    const Twb = cpInstance.HAPropsSI('B', 'T', T_K, 'P', P_Pa, 'R', R);
    const Vda = cpInstance.HAPropsSI('Vda', 'T', T_K, 'P', P_Pa, 'R', R);
    const Pw = cpInstance.HAPropsSI('P_w', 'T', T_K, 'P', P_Pa, 'R', R);
    const Pws = cpInstance.HAPropsSI('P_w', 'T', T_K, 'P', P_Pa, 'R', 1.0);

    if (
      !Number.isFinite(W) ||
      !Number.isFinite(H) ||
      !Number.isFinite(Tdp) ||
      !Number.isFinite(Twb) ||
      !Number.isFinite(Vda)
    ) {
      return null;
    }

    return {
      dryBulbC,
      wetBulbC: Twb - 273.15,
      dewPointC: Tdp - 273.15,
      relativeHumidityPct: R * 100,
      pressureKPa,
      satVaporPressureKPa: Pws / 1000,
      vaporPressureKPa: Pw / 1000,
      humidityRatioGKg: W * 1000,
      enthalpyKJkg: H / 1000,
      specificVolumeM3Kg: Vda,
      densityKgM3: (1 + W) / Math.max(0.05, Vda),
    };
  } catch {
    return null;
  }
}

export function cpHumidAirFromTW(
  dryBulbC: number,
  humidityRatioGKg: number,
  pressureKPa: number
): (CoolPropHumidAirResult & { isSupersaturated?: boolean; wSatGKg?: number }) | null {
  if (!cpInstance) return null;
  try {
    const T_K = dryBulbC + 273.15;
    const P_Pa = pressureKPa * 1000;
    const W = humidityRatioGKg / 1000;
    if (!Number.isFinite(W) || W <= 0) return null;
    const R = cpInstance.HAPropsSI('R', 'T', T_K, 'P', P_Pa, 'W', W);
    if (!Number.isFinite(R)) return null;
    if (R > 1.0005) {
      const sat = cpHumidAirFromTRH(dryBulbC, 100, pressureKPa);
      if (!sat) return null;
      return {
        ...sat,
        relativeHumidityPct: R * 100,
        humidityRatioGKg,
        isSupersaturated: true,
        wSatGKg: sat.humidityRatioGKg,
      };
    }
    return cpHumidAirFromTRH(dryBulbC, Math.min(100, Math.max(0.5, R * 100)), pressureKPa);
  } catch {
    return null;
  }
}
