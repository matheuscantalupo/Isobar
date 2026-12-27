import { ModuleTab } from '../context/EngineeringContext';

export interface ReferenceEquation {
  name: string;
  formula: string;
  latex: string;
  notes?: string;
}

export interface ReferenceVariable {
  symbol: string;
  latex?: string;
  meaning: string;
  unit: string;
}

export interface BibliographicCitation {
  authorOrOrg: string;
  work: string;
  details: string;
  status: 'validado' | 'pendente_validacao';
}

export interface ModuleReferenceDoc {
  moduleId: ModuleTab;
  title: string;
  engineScope: string;
  methodSummary: string;
  equations: ReferenceEquation[];
  variables: ReferenceVariable[];
  hypotheses: string[];
  validityLimits: string[];
  references: BibliographicCitation[];
}

export const MODULE_FUNDAMENTALS: Record<ModuleTab, ModuleReferenceDoc> = {
  cycles: {
    moduleId: 'cycles',
    title: 'Ciclos Frigoríficos (1/2 Estágios, IHX, Cascata, Inundado e Transcrítico)',
    engineScope:
      'CoolProp 8.0.1dev (WASM offline) via backend HEOS para fluidos puros e misturas predefinidas (.mix), normalizado ao datum IIR (0 °C) ou ASHRAE (-40 °C). Fallback alternativo somente se CoolProp indisponível.',
    methodSummary:
      'Balanço de massa e energia em regime permanente por ponto de estado (sucção, descarga real via η_{is}, condensador/gas cooler, sub-resfriamento, estrangulamento isentálpico h = cte e evaporação), incluindo quedas de pressão nas linhas, perda térmica no corpo do compressor e equilíbrio líquido-vapor real (bolha/orvalho) em misturas zeotrópicas.',
    equations: [
      {
        name: 'Capacidade e vazão mássica',
        formula: 'ṁ = Q_{0} / (h_{evap,out} − h_{evap,in})',
        latex: '\\dot{m} = \\frac{Q_{0}}{h_{\\mathrm{evap,out}} - h_{\\mathrm{evap,in}}}',
        notes: 'No ciclo inundado, ṁ_{evap} = n · ṁ_{comp} (razão de recirculação n).',
      },
      {
        name: 'Compressão real e perda térmica na carcaça',
        formula: 'h_{2r} = h_{1} + (h_{2s} − h_{1}) / η_{is} − f_{Q} · (h_{2s} − h_{1}) / η_{is}',
        latex: 'h_{2r} = h_{1} + \\frac{h_{2s} - h_{1}}{\\eta_{\\mathrm{is}}} - f_{Q} \\cdot \\frac{h_{2s} - h_{1}}{\\eta_{\\mathrm{is}}}',
        notes: 'f_{Q} representa a fração do trabalho dissipada pela carcaça do compressor ao ambiente.',
      },
      {
        name: 'Potência de eixo, elétrica e COP',
        formula: 'W_{eixo} = ṁ · (h_{2r,adiab} − h_{1}),   W_{elét} = W_{eixo} / η_{m,e} + W_{bomba},   COP = Q_{0} / W_{elét}',
        latex: 'W_{\\mathrm{eixo}} = \\dot{m} \\cdot (h_{2r,\\mathrm{adiab}} - h_{1}), \\quad W_{\\mathrm{el\\acute{e}t}} = \\frac{W_{\\mathrm{eixo}}}{\\eta_{m,e}} + W_{\\mathrm{bomba}}, \\quad \\mathrm{COP} = \\frac{Q_{0}}{W_{\\mathrm{el\\acute{e}t}}}',
      },
      {
        name: 'Subresfriador / Economizador e 2 Estágios',
        formula: 'P_{inter} = √(P_{evap} · P_{cond});   ṁ_{AT} = ṁ_{BT} · (h_{2,BT} − h_{f,inter}) / (h_{g,inter} − h_{inj})',
        latex: 'P_{\\mathrm{inter}} = \\sqrt{P_{\\mathrm{evap}} \\cdot P_{\\mathrm{cond}}}, \\qquad \\dot{m}_{\\mathrm{AT}} = \\dot{m}_{\\mathrm{BT}} \\cdot \\frac{h_{2,\\mathrm{BT}} - h_{f,\\mathrm{inter}}}{h_{g,\\mathrm{inter}} - h_{\\mathrm{inj}}}',
      },
      {
        name: 'Cascata BT/AT',
        formula: 'Q_{cascata} = Q_{0} + W_{eixo,BT} + Q_{suc,BT};   ṁ_{AT} = Q_{cascata} / Δh_{evap,AT}',
        latex: 'Q_{\\mathrm{cascata}} = Q_{0} + W_{\\mathrm{eixo,BT}} + Q_{\\mathrm{suc,BT}}, \\qquad \\dot{m}_{\\mathrm{AT}} = \\frac{Q_{\\mathrm{cascata}}}{\\Delta h_{\\mathrm{evap,AT}}}',
      },
    ],
    variables: [
      { symbol: 'Q_{0}', latex: 'Q_{0}', meaning: 'Capacidade frigorífica líquida', unit: 'kW ou TR' },
      { symbol: 'ṁ', latex: '\\dot{m}', meaning: 'Vazão mássica de refrigerante', unit: 'kg/s' },
      { symbol: 'η_{is}', latex: '\\eta_{\\mathrm{is}}', meaning: 'Eficiência isentrópica global de compressão', unit: 'adim. (0–1)' },
      { symbol: 'η_{v}', latex: '\\eta_{v}', meaning: 'Eficiência volumétrica do compressor', unit: 'adim. (0–1)' },
      { symbol: 'η_{m,e}', latex: '\\eta_{m,e}', meaning: 'Rendimento mecânico-elétrico (eixo → rede)', unit: 'adim. (0–1)' },
      { symbol: 'T_{bolha} / T_{orv}', latex: 'T_{\\mathrm{bolha}} \\;/\\; T_{\\mathrm{orv}}', meaning: 'Temperaturas de bolha e orvalho em equilíbrio de fases', unit: '°C ou °F' },
    ],
    hypotheses: [
      'Regime permanente e trocadores isobáricos exceto pelas perdas de carga explícitas ΔP_{suc} e ΔP_{cond}.',
      'Expansão isentálpica (h = cte) nas válvulas de expansão.',
      'Misturas zeotrópicas resolvidas via equilíbrio de fases HEOS (sem offset constante de glide).',
      'Eficiências η_{is}, η_{v} e η_{m,e} informadas como parâmetros constantes do ponto nominal.',
    ],
    validityLimits: [
      'Ciclos subcríticos requerem T_{cond} < T_{crit} − 1,5 K e T_{evap} < T_{cond} − 2 K.',
      'Ciclo transcrítico específico para CO_{2} (R744) com P_{gas cooler} > P_{crit} (73,77 bar); COP e eficiência de Carnot retornam N/A sem definição explícita dos reservatórios externos.',
      'Quando há ganho térmico ou ΔP na linha de sucção, o estado 1e (saída do evaporador/separador) é explicitado separadamente do estado 1 (entrada do compressor): Q_{0} = ṁ(h_{1e} − h_{4}) e Q_{suc} = ṁ(h_{1} − h_{1e}).',
      'Viscosidade e condutividade térmica de R1233zd(E) marcadas como aproximadas quando usadas.',
    ],
    references: [
      {
        authorOrOrg: 'Bell, I. H., Wronski, J., Quoilin, S., & Lemort, V. (2014)',
        work: 'Pure and Pseudo-pure Fluid Thermophysical Property Evaluation and the Open-Source Thermophysical Property Library CoolProp',
        details: 'Industrial & Engineering Chemistry Research, 53(6), 2498–2508.',
        status: 'validado',
      },
      {
        authorOrOrg: 'ASHRAE',
        work: 'ASHRAE Handbook — Refrigeration / Fundamentals (Refrigeration Cycles)',
        details: 'Ciclos de compressão a vapor de 1/2 estágios, cascata, subresfriador e CO_{2} transcrítico.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Stoecker, W. F. & Jabardo, J. M. S. (2018)',
        work: 'Refrigeração industrial',
        details: '3ª ed. São Paulo: Blucher. ISBN 9788521212645. Caps. 2, 3, 7, 9 e 11 — estudo conceitual de ciclos em múltiplos estágios, vaso flash, economizer, cascata e evaporador inundado (https://www.blucher.com.br/refrigeracao-industrial_9788521212645).',
        status: 'validado',
      },
      {
        authorOrOrg: 'Dossat, R. J. / Stoecker, W. F. & Jones, J. W.',
        work: 'Princípios de Refrigeração / Refrigeração e Ar Condicionado',
        details: 'Equacionamento padrão de balanço de energia, pressão intermediária ótima e bombeamento de líquido.',
        status: 'validado',
      },
    ],
  },

  compare: {
    moduleId: 'compare',
    title: 'Comparador de Cenários & Persistência XDG',
    engineScope:
      'Recálculo ao vivo dos cenários armazenados em ~/.local/share/isobar/scenarios.v2.json com o mesmo motor CoolProp ativo no simulador de ciclos.',
    methodSummary:
      'Executa solveCycle() para cada cenário selecionado sob as unidades globais correntes, tomando um cenário-base de referência para apurar variações absolutas (Δ) e percentuais (%) de COP, potência elétrica, vazão mássica, deslocamento varrido e temperatura de descarga.',
    equations: [
      {
        name: 'Variação percentual frente à referência',
        formula: 'Δ% = ((Valor_{cenário} − Valor_{ref}) / Valor_{ref}) × 100%',
        latex: '\\Delta\\% = \\left(\\frac{\\mathrm{Valor}_{\\mathrm{cen\\acute{a}rio}} - \\mathrm{Valor}_{\\mathrm{ref}}}{\\mathrm{Valor}_{\\mathrm{ref}}}\\right) \\times 100\\%',
      },
      {
        name: 'Diferença absoluta',
        formula: 'Δ = Valor_{cenário} − Valor_{ref}',
        latex: '\\Delta = \\mathrm{Valor}_{\\mathrm{cen\\acute{a}rio}} - \\mathrm{Valor}_{\\mathrm{ref}}',
      },
    ],
    variables: [
      { symbol: 'COP_{ref}', latex: '\\mathrm{COP}_{\\mathrm{ref}}', meaning: 'COP frigorífico do cenário selecionado como referência', unit: 'kW/kW' },
      { symbol: 'W_{elét}', latex: 'W_{\\mathrm{el\\acute{e}t}}', meaning: 'Potência elétrica total (compressor + bombas)', unit: 'kW ou HP' },
      { symbol: 'V_{varr}', latex: 'V_{\\mathrm{varr}}', meaning: 'Deslocamento volumétrico requerido no compressor', unit: 'm³/h' },
    ],
    hypotheses: [
      'Cada cenário preserva integralmente sua arquitetura, fluido e eficiências configuradas no momento em que foi salvo.',
      'Escrita atômica em disco via arquivo temporário + fsync + rename em ~/.local/share/isobar/.',
    ],
    validityLimits: [
      'Comparação energética direta pressupõe condições de fronteira compatíveis ou interpretação normalizada por Δ% e kW/TR.',
      'Armazenamento limitado a 64 cenários por arquivo XDG v2.',
    ],
    references: [
      {
        authorOrOrg: 'freedesktop.org',
        work: 'XDG Base Directory Specification',
        details: 'Separação entre configurações ($XDG_CONFIG_HOME/isobar) e dados de usuário ($XDG_DATA_HOME/isobar).',
        status: 'validado',
      },
      {
        authorOrOrg: 'Bell, I. H. et al. (2014)',
        work: 'CoolProp HEOS Reference Thermophysical Library',
        details: 'Consistência de avaliação entre arquiteturas e misturas.',
        status: 'validado',
      },
    ],
  },

  diagrams: {
    moduleId: 'diagrams',
    title: 'Diagramas Termodinâmicos (log(P)–h / T–s) & Tabelas',
    engineScope:
      'CoolProp 8.0.1dev (HEOS pura e .mix VLE) para os 22 fluidos catalogados, incluindo ponto crítico, linhas de título, isoterma/isentrópica e isobárica.',
    methodSummary:
      'Gera a envoltória de saturação líquido/vapor (Q = 0 e Q = 1), curvas isentrópicas no diagrama log(P)–h, curvas isobáricas no diagrama T–s, consultas pontuais por (P, T), (P, h) ou (P, s) e frações molares líquido/vapor em duas fases para misturas zeotrópicas.',
    equations: [
      {
        name: 'Normalização de datum entálpico e entrópico',
        formula: 'h_{datum} = h_{bruto} + (h_{ref,0} − h_{sat,liq}(T_{ref}))',
        latex: 'h_{\\mathrm{datum}} = h_{\\mathrm{bruto}} + \\left(h_{\\mathrm{ref},0} - h_{\\mathrm{sat,liq}}(T_{\\mathrm{ref}})\\right)',
        notes: 'IIR: h_{f}(0 °C) = 200 kJ/kg, s_{f}(0 °C) = 1,0 kJ/(kg·K); ASHRAE: h_{f}(-40 °C) = 0, s_{f}(-40 °C) = 0.',
      },
      {
        name: 'Equilíbrio líquido-vapor zeotrópico',
        formula: 'T_{bolha}(P) = T(P, Q=0);   T_{orvalho}(P) = T(P, Q=1);   Glide(P) = T_{orvalho} − T_{bolha}',
        latex: 'T_{\\mathrm{bolha}}(P) = T(P, Q=0), \\quad T_{\\mathrm{orvalho}}(P) = T(P, Q=1), \\quad \\mathrm{Glide}(P) = T_{\\mathrm{orvalho}} - T_{\\mathrm{bolha}}',
      },
    ],
    variables: [
      { symbol: 'h', latex: 'h', meaning: 'Entalpia específica', unit: 'kJ/kg ou BTU/lb' },
      { symbol: 's', latex: 's', meaning: 'Entropia específica', unit: 'kJ/(kg·K) ou BTU/(lb·°R)' },
      { symbol: 'μ / k', latex: '\\mu \\;/\\; k', meaning: 'Viscosidade dinâmica e condutividade térmica', unit: 'Pa·s / W/(m·K)' },
      { symbol: 'x', latex: 'x', meaning: 'Título mássico em região bifásica', unit: '0 a 1 (adim.)' },
    ],
    hypotheses: [
      'Fração molar líquido/vapor (y_{i}, x_{i}) obtida diretamente do flash VLE da biblioteca CoolProp HEOS.',
      'No R1233zd(E), transporte (μ e k) marcado como estimado por limitação da compilação WASM.',
    ],
    validityLimits: [
      'Consultas de saturação limitadas abaixo da temperatura crítica (T_{c} − 0,3 K).',
      'Região supercrítica identificada automaticamente quando P ≥ P_{c} ou T ≥ T_{c}.',
    ],
    references: [
      {
        authorOrOrg: 'Bell, I. H. et al. (2014)',
        work: 'CoolProp Open-Source Thermophysical Property Library (v8.0)',
        details: 'Equações de estado multiparâmetro HEOS (Span-Wagner, Tillner-Roth, Lemmon).',
        status: 'validado',
      },
      {
        authorOrOrg: 'NIST Chemistry WebBook / ASHRAE Fundamentals',
        work: 'Thermophysical Properties of Fluid Systems',
        details: 'Convenções de referência de entalpia/entropia IIR e ASHRAE.',
        status: 'validado',
      },
    ],
  },

  brines: {
    moduleId: 'brines',
    title: 'Fluidos Secundários & Salmouras',
    engineScope:
      'Polinômios termofísicos baseados em Melinder / ASHRAE Fundamentals com validação estrita de faixa (flag outOfRange e avisos explícitos).',
    methodSummary:
      'Determina ponto de congelamento, massa específica, calor específico, viscosidade dinâmica/cinemática, condutividade térmica, Prandtl, Reynolds, regime de escoamento e perda de carga linear (Darcy-Weisbach + Haaland) em tubulação circular.',
    equations: [
      {
        name: 'Número de Reynolds e Prandtl',
        formula: 'Re = (ρ · v · D) / μ;   Pr = (c_{p} · μ) / k',
        latex: '\\mathrm{Re} = \\frac{\\rho \\cdot v \\cdot D}{\\mu}, \\qquad \\mathrm{Pr} = \\frac{c_{p} \\cdot \\mu}{k}',
      },
      {
        name: 'Perda de carga linear (Darcy-Weisbach)',
        formula: 'ΔP / L = f · (1 / D) · (ρ · v^{2} / 2)',
        latex: '\\frac{\\Delta P}{L} = f \\cdot \\frac{1}{D} \\cdot \\frac{\\rho \\cdot v^{2}}{2}',
        notes: 'Fator f por correlação explícita de Haaland (1983), rugosidade ε = 0,045 mm (aço).',
      },
    ],
    variables: [
      { symbol: 'ρ', latex: '\\rho', meaning: 'Massa específica da solução', unit: 'kg/m³' },
      { symbol: 'c_{p}', latex: 'c_{p}', meaning: 'Calor específico à pressão constante', unit: 'kJ/(kg·K)' },
      { symbol: 'μ', latex: '\\mu', meaning: 'Viscosidade dinâmica', unit: 'mPa·s (cP)' },
      { symbol: 'T_{cong}', latex: 'T_{\\mathrm{cong}}', meaning: 'Temperatura de início de congelamento', unit: '°C' },
    ],
    hypotheses: [
      'Soluções aquosas homogêneas monofásicas abaixo do ponto de ebulição e acima de T_{cong}.',
      'Polinômios calibrados em concentrações comerciais padrão.',
    ],
    validityLimits: [
      'Água pura: 0,1 a 90 °C (0%). Etilenoglicol: 10%–60% e -35 a +40 °C.',
      'Propilenoglicol: 10%–60% e -30 a +40 °C. NaCl: 5%–23% (-20 a +30 °C). CaCl_{2}: 10%–30% (-35 a +30 °C).',
      'Extrapolação fora de faixa emite aviso obrigatório; precisão fina fora dos nós polinomiais: pendente de validação tabular contra Melinder (2010).',
    ],
    references: [
      {
        authorOrOrg: 'Melinder, Å. (2007 / 2010)',
        work: 'Properties of Secondary Working Fluids for Indirect Systems',
        details: 'International Institute of Refrigeration (IIR) & ASHRAE Fundamentals Chapter on Secondary Coolants.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Isobar (Polinômios reduzidos)',
        work: 'Ajuste polinomial compacto implementado no módulo de salmouras',
        details: 'Pendente de validação ponto-a-ponto contra tabelas completas do pacote CoolProp INCOMP.',
        status: 'pendente_validacao',
      },
    ],
  },

  psychro: {
    moduleId: 'psychro',
    title: 'Psicrometria & Processos do Ar Úmido',
    engineScope:
      'CoolProp HAPropsSI (gás real úmido conforme ASHRAE RP-1485) com fallback explícito Arden Buck / gás ideal se WASM indisponível.',
    methodSummary:
      'Calcula razão de umidade W, entalpia específica h, temperatura de ponto de orvalho T_{dp}, bulbo úmido adiabático T_{wb}, volume específico por kg de ar seco v_{da} e pressão barométrica por altitude, resolvendo ainda mistura adiabática, serpentina de resfriamento/desumidificação (ADP + fator de bypass BF), aquecimento sensível e umidificação adiabática.',
    equations: [
      {
        name: 'Pressão atmosférica pela altitude',
        formula: 'P_{atm}(z) = 101,325 · (1 − 2,25577×10^{-5} · z)^{5,2559} [kPa]',
        latex: 'P_{\\mathrm{atm}}(z) = 101{,}325 \\cdot \\left(1 - 2{,}25577 \\times 10^{-5} \\cdot z\\right)^{5{,}2559}\\;[\\mathrm{kPa}]',
      },
      {
        name: 'Serpentina com fator de bypass (BF)',
        formula: 'W_{out} = BF·W_{in} + (1 − BF)·W_{sat}(ADP);   h_{out} = BF·h_{in} + (1 − BF)·h_{sat}(ADP)',
        latex: 'W_{\\mathrm{out}} = \\mathrm{BF}\\cdot W_{\\mathrm{in}} + (1 - \\mathrm{BF})\\cdot W_{\\mathrm{sat}}(\\mathrm{ADP}), \\qquad h_{\\mathrm{out}} = \\mathrm{BF}\\cdot h_{\\mathrm{in}} + (1 - \\mathrm{BF})\\cdot h_{\\mathrm{sat}}(\\mathrm{ADP})',
        notes: 'Se T_{ADP} > T_{dp,in}, o processo ocorre em regime de serpentina seca (W_{out} = W_{in}, SHR = 1,0).',
      },
      {
        name: 'Mistura adiabática de dois fluxos',
        formula: 'ṁ_{da} = ṁ_{da1} + ṁ_{da2};   W_{mix} = (ṁ_{da1}·W_{1} + ṁ_{da2}·W_{2}) / ṁ_{da};   h_{mix} = (ṁ_{da1}·h_{1} + ṁ_{da2}·h_{2}) / ṁ_{da}',
        latex: '\\dot{m}_{\\mathrm{da}} = \\dot{m}_{\\mathrm{da},1} + \\dot{m}_{\\mathrm{da},2}, \\quad W_{\\mathrm{mix}} = \\frac{\\dot{m}_{\\mathrm{da},1} W_{1} + \\dot{m}_{\\mathrm{da},2} W_{2}}{\\dot{m}_{\\mathrm{da}}}, \\quad h_{\\mathrm{mix}} = \\frac{\\dot{m}_{\\mathrm{da},1} h_{1} + \\dot{m}_{\\mathrm{da},2} h_{2}}{\\dot{m}_{\\mathrm{da}}}',
      },
    ],
    variables: [
      { symbol: 'T_{bs} / T_{bu} / T_{po}', latex: 'T_{\\mathrm{bs}} \\;/\\; T_{\\mathrm{bu}} \\;/\\; T_{\\mathrm{po}}', meaning: 'Temperaturas de bulbo seco, bulbo úmido e ponto de orvalho', unit: '°C ou °F' },
      { symbol: 'W', latex: 'W', meaning: 'Razão de umidade absoluta', unit: 'g_{água} / kg_{ar seco}' },
      { symbol: 'ADP / BF', latex: '\\mathrm{ADP} \\;/\\; \\mathrm{BF}', meaning: 'Temperatura efetiva da serpentina e fator de bypass', unit: '°C / adim.' },
      { symbol: 'SHR', latex: '\\mathrm{SHR}', meaning: 'Fator de calor sensível (Sensible Heat Ratio)', unit: '0 a 1' },
    ],
    hypotheses: [
      'Ar úmido tratado como mistura binária ar seco + vapor d’água conforme formulação virial do CoolProp HAPropsSI.',
      'Pressão total uniforme ao longo do equipamento (sem perda de carga barométrica no processo).',
    ],
    validityLimits: [
      'Faixa recomendada: -40 a +70 °C de bulbo seco, UR entre 0,5% e 100%, altitude de -500 a 5000 m.',
      'Região de supersaturação em mistura fria preserva W total sem descarte silencioso e resolve equilíbrio na curva de saturação com condensado explícito; SHR = N/A na mistura adiabática.',
      'Na serpentina úmida, Q_{total} reflete o lado do ar ṁ_{a}(h_{1} − h_{2}) e o resíduo reporta explicitamente a parcela entálpica do condensado drenado ṁ_{cond}·h_{f}(T_{cond}).',
    ],
    references: [
      {
        authorOrOrg: 'Hyland, R. W., & Wexler, A. (1983) / Herrmann, Kretzschmar, Gatley (ASHRAE RP-1485)',
        work: 'Thermodynamic Properties of Moist Air (implementado no CoolProp HAPropsSI)',
        details: 'ASHRAE Fundamentals — Psychrometrics Chapter.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Buck, A. L. (1981)',
        work: 'New equations for computing vapor pressure and enhancement factor',
        details: 'Journal of Applied Meteorology, 20, 1527–1532 (usada apenas no fallback).',
        status: 'validado',
      },
    ],
  },

  piping: {
    moduleId: 'piping',
    title: 'Dimensionamento de Tubulações & Retorno de Óleo',
    engineScope:
      'Propriedades termofísicas (ρ, μ, dP/dT) via CoolProp HEOS + equação hidráulica de Darcy-Weisbach com fator de atrito de Haaland (1983).',
    methodSummary:
      'Avalia todo o catálogo de diâmetros (Cobre ACR Tipo L ou Aço Sch 40), classificando cada bitola de forma estrita em Aprovada, Condicional ou Reprovada segundo ΔT_{sat} equivalente, velocidade máxima, retorno de óleo em carga plena e parcial (risers verticais), sem nunca recomendar bitola reprovada.',
    equations: [
      {
        name: 'Fator de atrito explícito de Haaland (1983)',
        formula: '1 / √f = −1,8 · log_{10}[(ε / (3,7·D))^{1,11} + 6,9 / Re]',
        latex: '\\frac{1}{\\sqrt{f}} = -1{,}8 \\cdot \\log_{10}\\!\\left[\\left(\\frac{\\varepsilon}{3{,}7 \\cdot D}\\right)^{1{,}11} + \\frac{6{,}9}{\\mathrm{Re}}\\right]',
      },
      {
        name: 'Queda de pressão e equivalência térmica',
        formula: 'ΔP = f · (L_{eq} / D) · (ρ · v^{2} / 2);   ΔT_{sat} = ΔP / (dP/dT)_{sat}',
        latex: '\\Delta P = f \\cdot \\frac{L_{\\mathrm{eq}}}{D} \\cdot \\frac{\\rho \\cdot v^{2}}{2}, \\qquad \\Delta T_{\\mathrm{sat}} = \\frac{\\Delta P}{(\\mathrm{d}P/\\mathrm{d}T)_{\\mathrm{sat}}}',
      },
      {
        name: 'Critério preliminar de arraste de óleo em riser vertical',
        formula: 'v_{min} ≈ C_{linha} / √ρ   [limitado entre 3,5 e 8,5 m/s]',
        latex: 'v_{\\min} \\approx \\frac{C_{\\mathrm{linha}}}{\\sqrt{\\rho}} \\quad [\\text{limitado entre } 3{,}5 \\text{ e } 8{,}5\\;\\mathrm{m/s}]',
        notes: 'Critério empírico preliminar escalonado por quantidade de movimento; validar com catálogo do fabricante do compressor.',
      },
    ],
    variables: [
      { symbol: 'L_{eq}', latex: 'L_{\\mathrm{eq}}', meaning: 'Comprimento equivalente total (reto + acessórios)', unit: 'm' },
      { symbol: 'ΔT_{sat}', latex: '\\Delta T_{\\mathrm{sat}}', meaning: 'Perda de carga convertida em queda de temperatura de saturação', unit: 'K' },
      { symbol: 'v', latex: 'v', meaning: 'Velocidade média do refrigerante na bitola', unit: 'm/s' },
      { symbol: 'ε', latex: '\\varepsilon', meaning: 'Rugosidade absoluta (0,0015 mm cobre; 0,045 mm aço)', unit: 'mm' },
    ],
    hypotheses: [
      'Escoamento monofásico permanente e incompressível avaliado na densidade nominal da linha.',
      'Sucção avaliada a +7 K de superaquecimento; descarga a +35 K acima de T_{cond}; líquido a 3 K de sub-resfriamento.',
    ],
    validityLimits: [
      'Velocidade máxima adotada: 1,8 m/s (líquido), 20 m/s (sucção) e 24 m/s (descarga).',
      'Fator empírico de velocidade mínima de retorno de óleo não substitui tabelas específicas de miscibilidade óleo/fluido do fabricante.',
    ],
    references: [
      {
        authorOrOrg: 'Haaland, S. E. (1983)',
        work: 'Simple and Explicit Formulas for the Friction Factor in Turbulent Pipe Flow',
        details: 'Journal of Fluids Engineering, ASME, 105(1), 89–90.',
        status: 'validado',
      },
      {
        authorOrOrg: 'ASHRAE',
        work: 'ASHRAE Handbook — Refrigeration (Refrigerant Piping & Oil Return)',
        details: 'Critérios gerais de ΔT_{sat} equivalente e duplo riser.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Stoecker, W. F. & Jabardo, J. M. S. (2018)',
        work: 'Refrigeração industrial',
        details: '3ª ed. São Paulo: Blucher. ISBN 9788521212645. Cap. 11 — referência conceitual para sistemas inundados e linhas de refrigerante.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Constantes empíricas v_{min} ∝ 1/√ρ do algoritmo de riser',
        work: 'Escalonamento simplificado para triagem preliminar de arraste',
        details: 'Pendente de validação por tipo específico de óleo (POE, mineral, PAG) e fração de circulação.',
        status: 'pendente_validacao',
      },
    ],
  },

  exchangers: {
    moduleId: 'exchangers',
    title: 'Trocadores de Calor (LMTD, Efetividade ε-NTU & Glide)',
    engineScope:
      'CoolProp VLE (bolha/orvalho) para refrigerantes + Melinder/ASHRAE para fluido secundário.',
    methodSummary:
      'Determina diferenças terminais de temperatura considerando T_{bolha} e T_{orvalho} em misturas zeotrópicas, LMTD efetiva, fator de correção F para fluxo cruzado, número de unidades de transferência NTU, razão de capacidades térmicas C_{r} = C_{min}/C_{max}, detecção de cruzamento térmico (pinch) e área de troca requerida.',
    equations: [
      {
        name: 'Média Logarítmica das Diferenças de Temperatura (LMTD)',
        formula: 'ΔT_{ml} = (ΔT_{1} − ΔT_{2}) / ln(ΔT_{1} / ΔT_{2});   UA = Q / (F · ΔT_{ml})',
        latex: '\\Delta T_{\\mathrm{ml}} = \\frac{\\Delta T_{1} - \\Delta T_{2}}{\\ln(\\Delta T_{1} / \\Delta T_{2})}, \\qquad UA = \\frac{Q}{F \\cdot \\Delta T_{\\mathrm{ml}}}',
      },
      {
        name: 'Efetividade ε-NTU para mudança de fase ou corrente contrária',
        formula: 'ε = 1 − exp(−NTU) [C_{r} = 0];   ε = [1 − exp(−NTU(1 − C_{r}))] / [1 − C_{r}·exp(−NTU(1 − C_{r}))] [C_{r} > 0]',
        latex: '\\varepsilon = 1 - e^{-\\mathrm{NTU}}\\;[C_{r}=0], \\qquad \\varepsilon = \\frac{1 - e^{-\\mathrm{NTU}(1 - C_{r})}}{1 - C_{r}\\,e^{-\\mathrm{NTU}(1 - C_{r})}}\\;[C_{r}>0]',
        notes: 'Em misturas zeotrópicas com glide > 0,15 K, C_{r} = C_{sec} / C_{ref,efetivo}.',
      },
      {
        name: 'Coeficiente global com incrustação',
        formula: 'U_{ef} = 1 / (1 / U_{limpo} + R_{fouling})',
        latex: 'U_{\\mathrm{ef}} = \\frac{1}{\\frac{1}{U_{\\mathrm{limpo}}} + R_{\\mathrm{fouling}}}',
      },
    ],
    variables: [
      { symbol: 'UA', latex: 'UA', meaning: 'Condutância térmica global requerida', unit: 'kW/K' },
      { symbol: 'A_{req}', latex: 'A_{\\mathrm{req}}', meaning: 'Área de troca térmica requerida', unit: 'm²' },
      { symbol: 'NTU / C_{r}', latex: '\\mathrm{NTU} \\;/\\; C_{r}', meaning: 'Número de unidades de transferência e razão de capacidades', unit: 'adim.' },
      { symbol: 'Pinch', latex: '\\mathrm{Pinch}', meaning: 'Menor ΔT terminal entre refrigerante e fluido secundário', unit: 'K' },
    ],
    hypotheses: [
      'Modelo de zona única bifásica sem discretização separada de desuperaquecimento ou sub-resfriamento.',
      'Variação linear da temperatura do refrigerante entre T_{bolha} e T_{orvalho} ao longo da troca de calor Q.',
    ],
    validityLimits: [
      'Exige ΔT mínimo de abordagem > 0,2 K em ambas as extremidades para evitar pinch inválido.',
      'Coeficiente U limpo deve ser informado pelo usuário segundo geometria do trocador.',
    ],
    references: [
      {
        authorOrOrg: 'Incropera, F. P., DeWitt, D. P., Bergman, T. L., & Lavine, A. S.',
        work: 'Fundamentals of Heat and Mass Transfer',
        details: 'Capítulos de Método LMTD, Fator F e Efetividade ε-NTU.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Kays, W. M., & London, A. L.',
        work: 'Compact Heat Exchangers',
        details: 'Relações ε-NTU contracorrente e escoamento cruzado.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Stoecker, W. F. & Jabardo, J. M. S. (2018)',
        work: 'Refrigeração industrial',
        details: '3ª ed. São Paulo: Blucher. ISBN 9788521212645. Caps. 7 e 9 — evaporadores e condensadores em refrigeração industrial.',
        status: 'validado',
      },
    ],
  },

  aux: {
    moduleId: 'aux',
    title: 'Válvulas de Expansão (Kv/Cv), Carga de Fluido & Conversor',
    engineScope:
      'CoolProp HEOS para densidade líquida, entalpia de vaporização, qualidade pós-expansão (flash gas) e massa específica bifásica estimada.',
    methodSummary:
      'Calcula fatores de vazão K_{v} e C_{v} para válvulas de expansão considerando queda na linha de líquido e distribuidor, estima o inventário de refrigerante por componente com verificação da capacidade de recolhimento (pump-down a 80%) e converte unidades de engenharia.',
    equations: [
      {
        name: 'Fator de vazão Kv (referência água 1000 kg/m³ a 1 bar)',
        formula: 'K_{v} = (ṁ_{kg/h} / ρ_{líq}) · √(ρ_{líq} / (1000 · ΔP_{líq,bar}));   C_{v} ≈ 1,156 · K_{v}',
        latex: 'K_{v} = \\frac{\\dot{m}_{\\mathrm{kg/h}}}{\\rho_{\\mathrm{l\\acute{i}q}}} \\cdot \\sqrt{\\frac{\\rho_{\\mathrm{l\\acute{i}q}}}{1000 \\cdot \\Delta P_{\\mathrm{l\\acute{i}q,bar}}}}, \\qquad C_{v} \\approx 1{,}156 \\cdot K_{v}',
      },
      {
        name: 'Capacidade segura máxima de reservatório (80%)',
        formula: 'M_{max,rec} = 0,80 · V_{rec} · ρ_{sat,líq}(T_{cond})',
        latex: 'M_{\\max,\\mathrm{rec}} = 0{,}80 \\cdot V_{\\mathrm{rec}} \\cdot \\rho_{\\mathrm{sat,l\\acute{i}q}}(T_{\\mathrm{cond}})',
      },
    ],
    variables: [
      { symbol: 'K_{v} / C_{v}', latex: 'K_{v} \\;/\\; C_{v}', meaning: 'Coeficiente métrico e imperial de capacidade da válvula', unit: 'm³/h / gpm' },
      { symbol: 'x_{in}', latex: 'x_{\\mathrm{in}}', meaning: 'Título na entrada do evaporador após expansão isentálpica', unit: '%' },
      { symbol: 'M_{total}', latex: 'M_{\\mathrm{total}}', meaning: 'Carga total estimada no circuito frigorífico', unit: 'kg' },
    ],
    hypotheses: [
      'Orifício da válvula modelado como escoamento líquido monofásico sem vaporização prévia (alerta flash-gas caso contrário).',
      'Frações médias de enchimento líquido nos trocadores dependem do preenchimento informado pelo usuário.',
    ],
    validityLimits: [
      'K_{v}/C_{v} líquido perde validade quantitativa se ocorrer flash-gas antes do orifício.',
      'Estimativa de carga por volume interno e fração média de enchimento é aproximada frente a correlações de void fraction locais.',
    ],
    references: [
      {
        authorOrOrg: 'IEC 60534 / ISA-75.01',
        work: 'Industrial-Process Control Valves — Sizing Equations for Liquid Flow',
        details: 'Definição padrão de K_{v} e C_{v} para líquido incompressível.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Stoecker, W. F. & Jabardo, J. M. S. (2018)',
        work: 'Refrigeração industrial',
        details: '3ª ed. São Paulo: Blucher. ISBN 9788521212645. Cap. 10 — dispositivos de expansão e linhas de líquido (https://www.blucher.com.br/refrigeracao-industrial_9788521212645).',
        status: 'validado',
      },
      {
        authorOrOrg: 'ASHRAE / EN 378 / PED',
        work: 'Referência preliminar de enchimento volumétrico (80%) de reservatórios de líquido',
        details: 'Fração de referência na temperatura máxima de armazenamento líquido; não substitui normas locais ou dimensionamento de alívio.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Modelo de inventário por fração volumétrica linear',
        work: 'Combinação linear f·ρ_{f} + (1−f)·ρ_{g} em evaporador e condensador',
        details: 'Pendente de validação contra correlações de fração de vazio (Zivi / Hughmark).',
        status: 'pendente_validacao',
      },
    ],
  },

  loads: {
    moduleId: 'loads',
    title: 'Carga Térmica de Câmaras Frigoríficas',
    engineScope:
      'Propriedades psicrométricas do ar externo e interno via CoolProp HAPropsSI + propriedades térmicas de produtos e isolantes.',
    methodSummary:
      'Soma as parcelas de transmissão por envoltória (paredes, teto e piso com resistências superficiais h_{ext}/h_{int} configuráveis), infiltração de ar por trocas diárias (diferença entálpica Δh via psicrometria real), resfriamento/congelamento/respiração de produto, iluminação, motores de ventiladores e ocupação.',
    equations: [
      {
        name: 'Transmissão térmica pelas superfícies',
        formula: 'Q_{trans} = U · A · ΔT;   U = 1 / (R_{sup} + e_{isol} / k_{isol})',
        latex: 'Q_{\\mathrm{trans}} = U \\cdot A \\cdot \\Delta T, \\qquad U = \\frac{1}{R_{\\mathrm{sup}} + \\frac{e_{\\mathrm{isol}}}{k_{\\mathrm{isol}}}}',
      },
      {
        name: 'Infiltração psicrométrica',
        formula: 'Q_{inf} = (N_{trocas} · V_{câmara} · ρ_{int} · (h_{ext} − h_{int})) / 86400',
        latex: 'Q_{\\mathrm{inf}} = \\frac{N_{\\mathrm{trocas}} \\cdot V_{\\mathrm{c\\hat{a}mara}} \\cdot \\rho_{\\mathrm{int}} \\cdot (h_{\\mathrm{ext}} - h_{\\mathrm{int}})}{86400}',
      },
      {
        name: 'Capacidade de pico do evaporador',
        formula: 'Q_{evap} = Q_{24h} · (1 + FS) · (24 / h_{op})',
        latex: 'Q_{\\mathrm{evap}} = Q_{24\\mathrm{h}} \\cdot (1 + \\mathrm{FS}) \\cdot \\frac{24}{h_{\\mathrm{op}}}',
      },
    ],
    variables: [
      { symbol: 'U', latex: 'U', meaning: 'Coeficiente global de transferência de calor do painel', unit: 'W/(m²·K)' },
      { symbol: 'N_{trocas}', latex: 'N_{\\mathrm{trocas}}', meaning: 'Número de renovações de ar por dia', unit: '1/dia' },
      { symbol: 'h_{op}', latex: 'h_{\\mathrm{op}}', meaning: 'Horas efetivas de operação diária da unidade', unit: 'h/dia' },
    ],
    hypotheses: [
      'Regime estacionário diário médio (24 h) posteriormente escalonado para horas efetivas de marcha.',
      'Entalpia específica do ar externo/interno inclui calor sensível e latente da umidade infiltrada.',
    ],
    validityLimits: [
      'A taxa de trocas de ar (renovações/dia) é informada pelo usuário e depende criticamente de cortinas de ar e frequência de abertura de portas.',
      'Propriedades de alimentos são representativas por classe; variedades específicas exigem conferência.',
    ],
    references: [
      {
        authorOrOrg: 'ASHRAE',
        work: 'ASHRAE Handbook — Refrigeration (Thermal Properties of Foods & Refrigeration Load)',
        details: 'Balanço de transmissão, infiltração psicrométrica, calor de produto e respiração.',
        status: 'validado',
      },
    ],
  },

  transient: {
    moduleId: 'transient',
    title: 'Simulação Transiente de Resfriamento (Pull-Down)',
    engineScope:
      'Integração numérica explícita (método de Euler, Δt = 0,025 h) acoplando capacidade térmica do ar/estrutura e massa de produto.',
    methodSummary:
      'Simula o rebaixamento térmico da câmara e da carga armazenada ao longo do tempo, capturando a redução da capacidade do evaporador conforme a temperatura da câmara cai e o patamar térmico durante a transição de calor latente de congelamento do produto.',
    equations: [
      {
        name: 'Capacidade térmica efetiva durante congelamento',
        formula: 'c_{p,ef}(T) = c_{p,antes} (T > T_{f});   c_{p,ef} = L_{f} / ΔT_{mushy} (T ∈ [T_{f}−1,5 K, T_{f}])',
        latex: 'c_{p,\\mathrm{ef}}(T) = c_{p,\\mathrm{antes}}\\;(T > T_{f}), \\qquad c_{p,\\mathrm{ef}} = \\frac{L_{f}}{\\Delta T_{\\mathrm{mushy}}}\\;\\left(T \\in [T_{f}-1{,}5\\;\\mathrm{K},\\, T_{f}]\\right)',
      },
      {
        name: 'Equações diferenciais acopladas',
        formula: 'C_{ar} · dT_{ar}/dt = Q_{trans} + Q_{troca,prod} − Q_{evap}(T_{ar});   m_{p}·c_{ef} · dT_{p}/dt = −UA_{p}·(T_{p} − T_{ar})',
        latex: 'C_{\\mathrm{ar}} \\cdot \\frac{\\mathrm{d}T_{\\mathrm{ar}}}{\\mathrm{d}t} = Q_{\\mathrm{trans}} + Q_{\\mathrm{troca,prod}} - Q_{\\mathrm{evap}}(T_{\\mathrm{ar}}), \\qquad m_{p}\\,c_{\\mathrm{ef}} \\cdot \\frac{\\mathrm{d}T_{p}}{\\mathrm{d}t} = -UA_{p}\\,(T_{p} - T_{\\mathrm{ar}})',
      },
    ],
    variables: [
      { symbol: 'Bi', latex: '\\mathrm{Bi}', meaning: 'Número de Biot do produto (validade da capacitância global)', unit: 'adim.' },
      { symbol: 'ΔT_{mushy}', latex: '\\Delta T_{\\mathrm{mushy}}', meaning: 'Janela de mudança de fase adotada (1,5 K)', unit: 'K' },
    ],
    hypotheses: [
      'Modelo de capacitância concentrada (lumped capacitance): assume temperatura uniforme no interior da massa do produto (válido quando Bi < 0,1).',
      'Passo de tempo fixo Δt = 0,025 h (90 s) com faixa mushy fixa de 1,5 K no ponto de congelamento.',
    ],
    validityLimits: [
      'Para peças espessas ou caixas paletizadas (Bi ≥ 0,1), o tempo real de congelamento no centro térmico será maior que o previsto pelo modelo concentrado.',
      'Degradação da capacidade do evaporador com T_{ar} estimada linearmente (≈ 2,5 %/K): pendente de validação por curva real do evaporador.',
    ],
    references: [
      {
        authorOrOrg: 'Incropera, F. P., & DeWitt, D. P.',
        work: 'Lumped Capacitance Method (Biot Number Criterion Bi < 0.1)',
        details: 'Fundamentals of Heat and Mass Transfer.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Isobar (Modelo Pull-Down simplificado)',
        work: 'Janela mushy de 1,5 K e inclinação linear de capacidade do evaporador (2,5 %/K)',
        details: 'Pendente de validação experimental para cada geometria de evaporador e embalagem.',
        status: 'pendente_validacao',
      },
    ],
  },

  system: {
    moduleId: 'system',
    title: 'Envelope de Compressor & Análise Sazonal por Bins (8760 h)',
    engineScope:
      'CoolProp HEOS para ponto de operação, massa específica de sucção e trabalho isentrópico + modelo volumétrico por volume nocivo.',
    methodSummary:
      'Estima o desempenho do compressor em função da rotação (VFD), relação de pressões e volume nocivo (clearance), construindo matriz de envelope operacional e simulando consumo anual por faixas térmicas (bins) comparando condensação fixa vs. flutuante.',
    equations: [
      {
        name: 'Eficiência volumétrica teórica por espaço nocivo',
        formula: 'η_{v} ≈ 1 − C_{noc} · [(P_{cond} / P_{evap})^{1/k} − 1]  (corrigida por perdas de sucção)',
        latex: '\\eta_{v} \\approx 1 - C_{\\mathrm{noc}} \\cdot \\left[\\left(\\frac{P_{\\mathrm{cond}}}{P_{\\mathrm{evap}}}\\right)^{1/k} - 1\\right] \\quad (\\text{corrigida por perdas de sucção})',
      },
      {
        name: 'Fluxo mássico real do compressor',
        formula: 'ṁ = (V_{desl} · (RPM%/100) / 3600) · η_{v} · ρ_{suc}',
        latex: '\\dot{m} = \\left(\\frac{V_{\\mathrm{desl}} \\cdot (\\mathrm{RPM}\\%/100)}{3600}\\right) \\cdot \\eta_{v} \\cdot \\rho_{\\mathrm{suc}}',
      },
    ],
    variables: [
      { symbol: 'C_{noc}', latex: 'C_{\\mathrm{noc}}', meaning: 'Fração de volume nocivo (clearance)', unit: '%' },
      { symbol: 'RPM%', latex: '\\mathrm{RPM}\\%', meaning: 'Relação de frequência / rotação (VFD)', unit: '%' },
      { symbol: 'SEER / COP_{saz}', latex: '\\mathrm{SEER} \\;/\\; \\mathrm{COP}_{\\mathrm{saz}}', meaning: 'COP médio ponderado nas 8760 h anuais', unit: 'kWh_{t} / kWh_{e}' },
    ],
    hypotheses: [
      'Distribuições térmicas climáticas estilizadas por perfil regional brasileiro (bins totalizando 8760 h/ano).',
      'Eficiência isentrópica e volumétrica obtidas por modelo físico-paramétrico generalizado (não substitui polinômios EN 12900 do fabricante).',
    ],
    validityLimits: [
      'Não inclui limites específicos de envelope de corrente máxima de motor ou injeção líquida de fabricantes comerciais.',
      'Perfis climáticos de bins representam cenários típicos e estão marcados como pendentes de validação com arquivos TMY/INMET locais.',
    ],
    references: [
      {
        authorOrOrg: 'EN 12900 / AHRI 540',
        work: 'Refrigerant Compressors — Rating conditions, tolerances and presentation of manufacturer performance data',
        details: 'Referência metodológica para comparação de envelopes.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Isobar (Bins climáticos e curva VFD)',
        work: 'Perfis horários sintéticos de temperatura e penalidade em baixa frequência',
        details: 'Pendente de validação contra dados meteorológicos TMY e curvas medidas de inversor.',
        status: 'pendente_validacao',
      },
    ],
  },

  evaluation: {
    moduleId: 'evaluation',
    title: 'Avaliação em Campo & Diagnóstico Operacional',
    engineScope:
      'CoolProp HEOS (incluindo ponto de bolha/orvalho em zeotrópicos) para conversão pressão↔temperatura e cálculo de entalpias medidas.',
    methodSummary:
      'Compara pressões/temperaturas medidas em campo com referências de projeto, calculando superaquecimento sobre T_{orvalho} e sub-resfriamento sobre T_{bolha}. Classifica cada aspecto estritamente na taxonomia de 4 níveis (favorável, merece atenção, potencialmente inadequada ou dados insuficientes) sempre acompanhado das medições que sustentam a conclusão.',
    equations: [
      {
        name: 'Superaquecimento e sub-resfriamento com equilíbrio de fases',
        formula: 'SH = T_{suc,med} − T_{orvalho}(P_{evap});   SC = T_{bolha}(P_{cond}) − T_{líq,med}',
        latex: '\\mathrm{SH} = T_{\\mathrm{suc,med}} - T_{\\mathrm{orvalho}}(P_{\\mathrm{evap}}), \\qquad \\mathrm{SC} = T_{\\mathrm{bolha}}(P_{\\mathrm{cond}}) - T_{\\mathrm{l\\acute{i}q,med}}',
      },
      {
        name: 'Approach de condensação e razão de Carnot',
        formula: 'ΔT_{cond} = T_{bolha,cond} − T_{amb/água};   η_{Carnot} = COP_{med} / [T_{evap} / (T_{cond} − T_{evap})]',
        latex: '\\Delta T_{\\mathrm{cond}} = T_{\\mathrm{bolha,cond}} - T_{\\mathrm{amb/\\acute{a}gua}}, \\qquad \\eta_{\\mathrm{Carnot}} = \\frac{\\mathrm{COP}_{\\mathrm{med}}}{T_{\\mathrm{evap}} / (T_{\\mathrm{cond}} - T_{\\mathrm{evap}})}',
      },
    ],
    variables: [
      { symbol: 'SH / SC', latex: '\\mathrm{SH} \\;/\\; \\mathrm{SC}', meaning: 'Superaquecimento útil e sub-resfriamento medidos', unit: 'K' },
      { symbol: 'r_{p}', latex: 'r_{p}', meaning: 'Relação de pressões P_{cond} / P_{evap}', unit: 'adim.' },
      { symbol: 'η_{vol,ap}', latex: '\\eta_{\\mathrm{vol,ap}}', meaning: 'Eficiência volumétrica aparente inferida', unit: '%' },
    ],
    hypotheses: [
      'Quando dados críticos estão ausentes ou fisicamente inconsistentes (Q_{0} ≤ 0, P_{cond} ≤ P_{evap}, T_{desc} < T_{cond}), o módulo bloqueia inferências numéricas e emite "Dados insuficientes para diagnóstico".',
      'Penalidades anuais em kW por approach elevado ou superaquecimento excessivo usam sensibilidades lineares preliminares.',
    ],
    validityLimits: [
      'Diagnóstico não substitui medição direta de vazão, ensaio de óleo ou teste de acidez/incondensáveis.',
      'Coeficientes de penalidade energética (2,6%/K no condensador e 1,1%/K no superaquecimento) marcados como estimativas empíricas preliminares.',
    ],
    references: [
      {
        authorOrOrg: 'ASHRAE',
        work: 'ASHRAE Guideline / Refrigeration Commissioning & Field Diagnostics Practices',
        details: 'Referência conceitual de SH, SC e approach de trocadores.',
        status: 'validado',
      },
      {
        authorOrOrg: 'Isobar (Coeficientes lineares de penalidade e faixas diagnósticas)',
        work: 'Sensibilidades preliminares de consumo (2,6%/K approach; 1,1%/K SH)',
        details: 'Pendente de validação por ensaio específico da instalação auditada.',
        status: 'pendente_validacao',
      },
    ],
  },
};

export const ALL_MODULE_REFERENCE_DOCS = Object.values(MODULE_FUNDAMENTALS);
