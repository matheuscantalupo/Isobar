import React, { Suspense, lazy } from 'react';
import { EngineeringProvider, ModuleTab, useEngineering } from './context/EngineeringContext';
import { GnomeShell } from './components/GnomeShell';

const CycleModule = lazy(() =>
  import('./components/CycleModule').then((m) => ({ default: m.CycleModule }))
);
const CompareModule = lazy(() =>
  import('./components/CompareModule').then((m) => ({ default: m.CompareModule }))
);
const PropertiesModule = lazy(() =>
  import('./components/PropertiesModule').then((m) => ({ default: m.PropertiesModule }))
);
const SecondaryFluidsModule = lazy(() =>
  import('./components/SecondaryFluidsModule').then((m) => ({ default: m.SecondaryFluidsModule }))
);
const PsychroModule = lazy(() =>
  import('./components/PsychroModule').then((m) => ({ default: m.PsychroModule }))
);
const PipingModule = lazy(() =>
  import('./components/PipingModule').then((m) => ({ default: m.PipingModule }))
);
const HeatExchangersModule = lazy(() =>
  import('./components/HeatExchangersModule').then((m) => ({ default: m.HeatExchangersModule }))
);
const AuxiliaryModule = lazy(() =>
  import('./components/AuxiliaryModule').then((m) => ({ default: m.AuxiliaryModule }))
);
const ColdRoomModule = lazy(() =>
  import('./components/ColdRoomModule').then((m) => ({ default: m.ColdRoomModule }))
);
const TransientModule = lazy(() =>
  import('./components/TransientModule').then((m) => ({ default: m.TransientModule }))
);
const SystemAnalysisModule = lazy(() =>
  import('./components/SystemAnalysisModule').then((m) => ({ default: m.SystemAnalysisModule }))
);
const EvaluationModule = lazy(() =>
  import('./components/EvaluationModule').then((m) => ({ default: m.EvaluationModule }))
);

const MODULE_META: Record<ModuleTab, { title: string; subtitle: string }> = {
  cycles: {
    title: 'Análise de Ciclos Frigoríficos',
    subtitle: '1 e 2 estágios, economizer, cascata BT/AT, inundado, CO₂ transcrítico e comparação de 22 fluidos',
  },
  compare: {
    title: 'Comparador de Cenários',
    subtitle: 'Comparação lado a lado (Δ e Δ%), gráfico de desempenho e gestão de cenários persistidos em XDG',
  },
  diagrams: {
    title: 'Diagramas & Tabelas',
    subtitle: 'Explorador interativo log(P)–h / T–s, calculadora de estado único e tabelas de saturação',
  },
  brines: {
    title: 'Fluidos Secundários & Salmouras',
    subtitle: 'Água, etilenoglicol, propilenoglicol e salmouras NaCl/CaCl₂ — congelamento, viscosidade e perda de carga',
  },
  psychro: {
    title: 'Psicrometria & Processos do Ar',
    subtitle: 'Carta ASHRAE, estado do ar úmido, mistura de fluxos, serpentina (ADP/BF), aquecimento e umidificação',
  },
  piping: {
    title: 'Tubulações & Retorno de Óleo',
    subtitle: 'Seleção de bitolas (Darcy-Weisbach) e verificação de arraste de óleo em colunas verticais (risers)',
  },
  exchangers: {
    title: 'Trocadores de Calor',
    subtitle: 'Evaporadores, condensadores e placas por LMTD e ε-NTU com detecção de pinch e glide',
  },
  aux: {
    title: 'Válvulas, Carga & Unidades',
    subtitle: 'Dimensionamento Kv/Cv de válvulas de expansão, estimativa de carga de fluido e conversor HVAC/R',
  },
  loads: {
    title: 'Carga Térmica de Câmaras',
    subtitle: 'Balanço térmico de transmissão, produto, respiração, infiltração e cargas internas',
  },
  transient: {
    title: 'Simulação Transiente (Pull-Down)',
    subtitle: 'Evolução dinâmica da temperatura da câmara e produto com patamar de congelamento',
  },
  system: {
    title: 'Compressores & Análise Anual',
    subtitle: 'Envelopes volumétricos, inversor VFD e simulação energética sazonal por bins (8760 h)',
  },
  evaluation: {
    title: 'Avaliação em Campo & Diagnóstico',
    subtitle: 'Auditoria operacional a partir de pressões e temperaturas medidas com detecção de falhas e perdas',
  },
};

const ModuleLoadingFallback: React.FC = () => (
  <div className="adw-card flex h-64 items-center justify-center">
    <div className="text-center text-xs" style={{ color: 'var(--adw-fg-muted)' }}>
      Carregando módulo termodinâmico…
    </div>
  </div>
);

const AppContent: React.FC = () => {
  const { activeTab, setActiveTab } = useEngineering();
  const meta = MODULE_META[activeTab];

  return (
    <GnomeShell
      activeTab={activeTab}
      title={meta.title}
      subtitle={meta.subtitle}
      onSelectTab={setActiveTab}
    >
      <Suspense fallback={<ModuleLoadingFallback />}>
        {activeTab === 'cycles' && <CycleModule />}
        {activeTab === 'compare' && <CompareModule />}
        {activeTab === 'diagrams' && <PropertiesModule />}
        {activeTab === 'brines' && <SecondaryFluidsModule />}
        {activeTab === 'psychro' && <PsychroModule />}
        {activeTab === 'piping' && <PipingModule />}
        {activeTab === 'exchangers' && <HeatExchangersModule />}
        {activeTab === 'aux' && <AuxiliaryModule />}
        {activeTab === 'loads' && <ColdRoomModule />}
        {activeTab === 'transient' && <TransientModule />}
        {activeTab === 'system' && <SystemAnalysisModule />}
        {activeTab === 'evaluation' && <EvaluationModule />}
      </Suspense>
    </GnomeShell>
  );
};

export function App() {
  return (
    <EngineeringProvider>
      <AppContent />
    </EngineeringProvider>
  );
}

export default App;
