# Histórico de Alterações — Isobar

## [2.2.0-rc.9] — 2026-12-27

Correção do tremor dos diagramas, separação entre hover e seleção, restauração dos marcadores isentrópicos ideais e completude das setas de processo (sem alterar os cálculos termodinâmicos aprovados; sem sincronização com GitHub):

- **Estabilidade de hover / fim do tremor (`src/components/CycleModule.tsx`, `src/components/CycleSchematic.tsx`, `src/components/ThermoChart.tsx`, `src/components/HeatExchangersModule.tsx`)**:
  - Separação explícita entre `selectedPointId` (seleção persistente por clique/teclado) e `hoveredPointId` (realce temporário por ponteiro), com callbacks independentes `onSelectPoint` e `onHoverPoint`.
  - Hitboxes transparentes fixas (`data-hitbox` / `data-chart-hitbox`, `pointerEvents="all"`) concentrando os handlers de ponteiro, foco e clique/teclado, enquanto círculos, losangos, halos, rótulos, linhas de chamada e mira (`probe`) usam `pointerEvents="none"` e `aria-hidden="true"`.
  - Tamanhos geométricos de marcadores mantidos estritamente fixos durante hover/seleção (`r=10` no esquemático, `r=5.5` e semidiagonal `5.6` em P–h/T–s).
  - Geometria visível, posicionamento de setas e layout de rótulos memoizados (`useMemo`) sem depender de `hoveredPointId`, `selectedPointId` ou `probe`; atualização da mira P–h/T–s suavizada via `requestAnimationFrame`.
- **Restauração de todos os marcadores isentrópicos ideais (`src/thermo/cycles.ts`, `src/components/ThermoChart.tsx`, `src/components/CycleModule.tsx`)**:
  - Novos metadados explícitos `kind?: 'thermodynamic' | 'isentropic-reference'` em `CycleStatePoint` e `endPointId?: string` em `IsentropicSegment`, eliminando heurísticas por prefixo/regex de ID.
  - Losangos restaurados e consistentes em todas as 7 arquiteturas: `single` (`2s`), `transcritical` (`2s`), `ihx` (`2s`), `two_stage` (`2sBP`, `4sAP`), `two_stage_subcooler` (`2sBP`, `4sAP`), `flooded` (`2s`) e `cascade` (`2sL` BT, `2sH` AT).
  - Tabela de estados e painel de informações distinguem claramente estados reais de operação e referências isentrópicas ideais.
- **Completude das setas de processo (`src/components/diagram/flowArrows.ts`, `src/components/CycleSchematic.tsx`, `src/components/ThermoChart.tsx`, `src/components/PsychroModule.tsx`, `src/components/HeatExchangersModule.tsx`)**:
  - Novo modo `allowCallout?: boolean` (desativado por padrão para preservar o comportamento estrito dos testes unitários existentes) e campo `placement: 'on-path' | 'compact-on-path' | 'callout'` com `leaderFrom`/`leaderTo`.
  - Quando um trecho físico é curto demais ou congestionado para posicionamento direto seguro, busca posição radial externa alinhada à tangente do segmento com folga estrita contra todos os obstáculos e bordas, desenhando linha de chamada tracejada discreta (`data-arrow-callout-leader`).
  - Exposição de `data-arrow-placement` em todas as setas de esquemáticos, P–h/T–s, psicrometria e trocadores de calor.

## [2.2.0-rc.8] — 2026-12-27

Posicionamento seguro das setas, prevenção real de colisões e clareza dos diagramas (sem alterar os cálculos termodinâmicos aprovados; referências funcionais ISO 10628-1:2014 e ISO 10628-2:2012, sem declarar conformidade integral de P&ID industrial; sem sincronização com GitHub):

- **Motor geométrico estrito (`src/components/diagram/flowArrows.ts`)**:
  - Eliminado o fallback absoluto inseguro (`allowCompactFallback` ignorado): nenhuma seta é emitida sem folga efetiva `>= minClearance` contra obstáculos e bordas do diagrama.
  - Modelo completo de polígono transformado (`DEFAULT_ARROW_POLYGON`, `transformArrowPolygon`, `polygonBoundingBox`, `distancePolygonToPolygon`, `distancePolygonToObstacle`, `evaluateArrowPlacementClearance`, `arrowToObstacle`) considerando rotação, escala, `strokeWidth` e halo de contraste.
  - Diagnósticos tipados por seta (`ArrowPlacementStatus`: `placed`, `no_safe_position`, `invalid_path`, `too_short`, `unsupported_geometry`, `invalid_obstacle`) e integração direta em `placeDiagramLabels()` para evitar polígonos de setas já posicionadas.
- **Fonte única de obstáculos de equipamentos (`src/components/schematic/equipmentObstacles.ts`, `src/components/CycleSchematic.tsx`)**:
  - Compartilhada entre o renderizador React e os testes Node.js, protegendo círculos e potências de compressores, nomes e potências de eixo/hidráulica de bombas, rótulos laterais de válvulas e setas de calor de condensadores/evaporadores/gas coolers.
  - Exposição de atributos de auditoria (`data-pipe-id`, `data-flow-arrow`, `data-arrow-kind`, `data-arrow-scale`, `data-arrow-status`, `data-equipment-label`, `data-circuit-label`, `data-arrow-diagnostics-failed`).
- **Diagramas P–h, T–s e Psicrometria (`src/components/ThermoChart.tsx`, `src/components/PsychroModule.tsx`)**:
  - Rótulos de propriedades (`isotherm`, `isentrope`, `isobar`, `pcrit`, `enthalpy`, `rh`) marcados com `data-property-label` e incluídos como obstáculos obrigatórios antes do posicionamento de setas.
  - Fluxo bifásico em `ThermoChart.tsx`: posicionamento estrito de setas de processo e isentrópicas na fase 1, seguido por `placeDiagramLabels()` na fase 2 evitando marcadores, rótulos de propriedade e polígonos de setas.
  - Validação por segmento em todos os 4 processos psicrométricos (`cooling_coil`, `heating`, `mixing`, `humidification`).
- **Trocadores de Calor (`src/components/HeatExchangersModule.tsx`)**:
  - Legenda explícita: `Coordenada normalizada do perfil térmico — não representa a geometria espacial do escoamento.`
  - Novo componente `FlowDirectionInset` no cabeçalho com suporte visual a `counterflow`, `parallel` e `crossflow` (setas perpendiculares no fluxo cruzado). Nota: o solver termodinâmico aprovado `solveHeatExchanger()` permanece inalterado e calcula apenas `'counterflow' | 'crossflow'`.
- **Testes**: `src/components/diagram/flowArrows.test.ts` ampliado para cobrir rejeição de fallback inseguro, diagnósticos tipados, colisões reais de polígonos transformados, obstáculos compartilhados nas 7 arquiteturas, P–h/T–s, psicrometria e trocadores; `tests/e2e/isobar.spec.ts` ampliado com verificação DOM real via `getBoundingClientRect()` e zero falhas de diagnóstico.

## [2.2.0-rc.7] — 2026-12-27

Setas de direção em todos os processos, marcadores de estado consistentes, prevenção de colisões e refinamento dos diagramas (referências funcionais ISO 10628-1:2014 e ISO 10628-2:2012, sem declarar conformidade integral de P&ID industrial; sem sincronização com GitHub):

- **Motor geométrico unificado (`src/components/diagram/flowArrows.ts`)**: funções puras e testáveis em Node (`computePolylineSegments`, `placeFlowArrows`, `isArrowAlignedWithSegment`, `placeDiagramLabels`, `boxesIntersect`) com desvio automático de obstáculos (nós de estado, equipamentos, junções, rótulos e bordas), fallback compacto para trechos curtos, posicionamento radial de rótulos sem colisões preservando coordenadas termodinâmicas reais e linhas de chamada discretas quando necessário.
- **Esquemáticos topológicos (`src/components/CycleSchematic.tsx`)**:
  - Todas as tubulações visíveis nas 7 arquiteturas (incluindo `p_eco_tap` do economizer) exibem automaticamente ao menos uma seta orientada da origem ao destino, com halo de contraste adaptável aos temas claro/escuro.
  - Ordem estrita de camadas SVG: (1) rótulos de circuito, (2) tubulações, (3) acoplamentos térmicos, (4) equipamentos, (5) marcadores de estado, (6) setas de direção (`pointerEvents="none"`), (7) rótulos T/P com halo `paintOrder="stroke"`.
  - Estados definidos na topologia sem propriedades calculadas não usam mais círculo vermelho tracejado: exibem círculo neutro numerado + pequeno triângulo de aviso separado com tooltip `"Estado definido na topologia, mas sem propriedades termodinâmicas calculadas."` e `N/D` no painel/etiqueta; ciclo global inválido exibe aviso neutro no cabeçalho do esquemático.
  - Legenda detalhada atualizada com `Estado calculado` e `Sem propriedades (N/D)`.
- **Diagramas P–h e T–s (`src/thermo/cycles.ts`, `src/components/ThermoChart.tsx`)**:
  - `cycles.ts` passa a emitir `auxiliaryPaths` explícitos por processo com `arrow: true` para `single`, `transcritical` e `ihx` (herdados automaticamente pelos circuitos BT e AT de `cascade`), e separa `eco-comp-ap`/`eco-cond-5`/`eco-sub-5-7`, `flash-comp-ap`/`flash-cond-4-5` e `flood-comp-1-2`/`flood-cond-2-3`.
  - Setas automáticas em todos os processos reais e nas curvas isentrópicas (`1→2s`, `3→4s`), mantendo isolinhas de propriedade (isotermas, isóbaras, isentrópicas de fundo, título, curvas de saturação, grade e eixos) estritamente sem setas.
  - Estado ideal isentrópico (`2s`, `2sL`, `2sH`) alterado de círculo vazado para losango de contorno sólido com entrada dedicada na legenda (`Estado real` e `Estado ideal isentrópico (2s)`).
  - Rótulos posicionados via `placeDiagramLabels()`, eliminando sobreposições como estados `4` e `7` no evaporador inundado R717 em P–h e T–s.
- **Psicrometria e Trocadores de Calor (`src/components/PsychroModule.tsx`, `src/components/HeatExchangersModule.tsx`)**:
  - Carta psicrométrica exibe setas em todos os segmentos de processo (`seg.from → seg.to`) e rótulos anticolisão, sem setas em curvas de UR, entalpia ou saturação.
  - Perfil térmico de trocadores de calor exibe setas nas curvas do refrigerante e do fluido secundário respeitando `flowConfig` (contracorrente em sentidos opostos; fluxo cruzado no sentido 1D esquerda→direita) com legenda direcional.
- **Testes**: adicionada suíte `src/components/diagram/flowArrows.test.ts` e ampliados os testes E2E Playwright (`tests/e2e/isobar.spec.ts`) com auditoria de setas por tubulação, ordem de camadas SVG, losango `2s`, psicrometria, trocadores e checagem real de colisão via `getBBox()` no Chromium para as 7 arquiteturas em P–h e T–s.

## [2.2.0-rc.6] — 2026-12-26

Integridade das propriedades de saturação, avaliação transcrítica, consistência dos processos P–h, confiabilidade das ferramentas auxiliares e validação científica final (sem sincronização com GitHub):

- **Domínio de saturação (`src/thermo/refrigerants.ts`)**: exportadas `validateSaturationTemp`, `getMinSaturationPressureBar` e `validateSaturationPressure`; consultas supercríticas (`T >= Tc`, `P >= Pc`), abaixo do domínio mínimo ou não finitas agora lançam `RangeError` explícito (sem clamps silenciosos em saturação, fallback, cache ou `getTwoPhaseAtTx`).
- **Avaliação operacional, válvulas, retorno de óleo, carga e conversor (`src/thermo/evaluation.ts`, `src/thermo/piping.ts`)**:
  - `evaluateSystemOperation()`: trata `R744` transcrítico com `isTranscritical: true`, `idealCarnotCop: null`, `carnotRatioPct: null` e `actualSubcoolK: null`, capturando erros de domínio de saturação em `missingOrInvalidReasons` (retornando `hasInsufficientData: true` sem travar).
  - `sizeExpansionValve()`: removidos pisos artificiais `Math.max`; valida `ΔP` real positivo e `Q₀ > 0`; declara `R744` transcrítico como não suportado sem fabricar `Kv`.
  - `checkRiserOilReturn()` e `sizeRefrigerationPipe()`: removidos pisos e promessas absolutas de arraste/garantia de óleo; adicionados `valid`, `errors`, `warnings`, `hypotheses`, `limitations` e rejeição explícita para `R744` supercrítico.
  - `estimateRefrigerantCharge()`: validação sem clamps silenciosos, suporte opcional a `maxStorageTempC`, rejeição de densidade de líquido saturado acima do ponto crítico e enquadramento explícito do fator de 80% como referência preliminar (não regra universal).
  - `convertEngineeringUnits()`: lança `RangeError` para valores não finitos, categorias desconhecidas ou unidades inválidas.
- **Carnot transcrítico e estado `1e` explícito (`src/thermo/cycles.ts`, `CycleModule.tsx`, `CompareModule.tsx`)**: `carnotCopCooling` e `carnotEfficiencyPct` são `null` em ciclos transcríticos (`N/A — regime transcrítico` na UI); separação explícita do estado `1e` (saída do evaporador/separador) do estado `1` (entrada do compressor após linha de sucção) em `single`, `transcritical`, `two_stage`, `two_stage_subcooler`, `flooded`, `ihx` (`1a→1e→1`) e `cascade` (via `single`).
- **Psicrometria (`src/thermo/coolpropEngine.ts`, `src/thermo/psychrometrics.ts`)**: `cpHumidAirFromTW()` e `solvePsychrometricsFromTW()` preservam o `W` solicitado na supersaturação (`isSupersaturated`, `wSatGKg`, `condensateGKg`) sem cortar para `100% UR`; `mixing` conserva vapor durante a bissecção e define `sensibleHeatRatio: null`; serpentina úmida substitui o resíduo tautológico pelo termo entálpico exato do condensado omitido (`|m_cond · h_f(T_cond)|`).
- **Trocadores de calor e câmara frigorífica (`src/thermo/heatExchangers.ts`, `src/thermo/coldRoomLoad.ts`)**: rejeita trocadores quando o fluido secundário é inválido (`props.valid === false`); valida temperaturas de produto, `surfaceResistanceM2KW`, `lightingHoursPerDay`, `peopleHoursPerDay`, `personHeatKW`, avisa quando `tOut >= tIn`; valida entradas do transiente e adiciona `roomTargetReached`, `productTargetReached` e `warnings`.
- **UI, referências e testes**: `PropertiesModule.tsx`, `EvaluationModule.tsx`, `AuxiliaryModule.tsx` e `PipingModule.tsx` atualizados para erros inline e campos anuláveis; `src/thermo/references.ts` inclui Stoecker & Jabardo (2018) Cap. 10; criadas `src/thermo/refrigerants.test.ts` e `src/thermo/piping.test.ts` (registradas em `package.json`) e ampliadas as suítes `evaluation`, `psychrometrics`, `heatExchangers`, `coldRoomLoad` e `cyclesPhysics`.

## [2.2.0-rc.5] — 2026-12-26

Balanços termodinâmicos independentes, representação dos ciclos em múltiplos estágios, gráficos P–h auxiliares e confiabilidade dos modelos de engenharia (sem sincronização com GitHub):

- **Balanços independentes e caminhos P–h auxiliares (`src/thermo/cycles.ts`, `ThermoChart.tsx`, `CycleModule.tsx`)**:
  - **Cascata (`cascade`)**: mantém os 8 nós (`1L–4L`, `1H–4H`) no esquemático e separa rigorosamente 4 estados por circuito ativo no P–h/tabela/CSV com títulos explícitos `P-h — Circuito BT/AT (Ref), 4 estados`; balanço independente do trocador cascata (`cascadeHxEnergyErrorPct`) e verificação de `approach` integrados em `cascadeValid`; `pressureRatio` e `specificWorkKJkg` globais permanecem `null`.
  - **Dois estágios com vaso flash (`two_stage`)**: exige título bifásico real em `st6`, adiciona balanço independente de partição de fases (`flashPhaseMassErrorPct`) e energia (`flashTankEnergyErrorPct`) em `valid`, e renderiza caminhos P–h separados (`1→2`, `2→3` resfr. interm., `3→4→5`, `5→6`, `6→3`, `6→7`, `7→8`, `8→1`).
  - **Dois estágios com economizer (`two_stage_subcooler`)**: inclui estado explícito `6v` em `points`, tabela e P–h; resíduos independentes `economizerEnergyErrorPct` e `mixingEnthalpyErrorPct` em `valid`; caminhos P–h separados destacando a junção de mistura `2+6v→3`.
  - **Evaporador inundado (`flooded`)**: verificação independente de partição de fases com `x4`/`x7` reais (`separatorPhaseMassErrorPct`), energia do separador/evaporador/bomba em `valid` e caminhos P–h separados de recirculação/separação.
- **Psicrometria (`src/thermo/psychrometrics.ts`, `PsychroModule.tsx`)**: suporte limpo a ar seco (`W = 0` / `RH = 0`), alinhamento de altitude até `5000 m`, remoção do corte silencioso acima de `70 °C` no aquecimento sensível, balanço real de entalpia da água na umidificação adiabática e `sensibleHeatRatio: null` (`N/A`).
- **Trocadores de calor (`src/thermo/heatExchangers.ts`)**: removidos clamps silenciosos (`0.9999`/`0.994`); efetividades assintóticas/impossíveis são rejeitadas informando efetividade solicitada vs. máxima admissível.
- **Avaliação operacional (`src/thermo/evaluation.ts`)**: removidos clamps nas temperaturas/pressões medidas (sucção úmida e flashing expostos sem alteração); caminho explícito `R744` transcrítico via propriedades `(P, T)`.
- **Análise sazonal e compressor (`src/thermo/systemAnalysis.ts`)**: validação estrita de `solveCycle()`, entradas numéricas e bins climáticos (`8760 h`), eliminação do piso artificial `Math.max(0.8, COP)` e exposição explícita das hipóteses.
- **Fluidos secundários (`src/thermo/secondaryFluids.ts`, `SecondaryFluidsModule.tsx`)**: exposição de `effectiveConcentrationPct` e `effectiveTemperatureC`, invalidação explícita (`valid: false`) quando fora de faixa/extrapolado ou abaixo de limites físicos, sem mascarar pisos de propriedades.
- **Câmara frigorífica e transiente (`src/thermo/coldRoomLoad.ts`, `ColdRoomModule.tsx`, `TransientModule.tsx`)**: limite mínimo `operatingHoursPerDay = 4 h/dia` unificado, rejeição de `floorUValueWM2K` inválido e de entradas negativas/`NaN`, suporte opcional a `targetProductTempC` explícito e verificação de convergência dos tempos de chegada do ar e do produto.
- **Referência bibliográfica**: adicionada *STOECKER, Wilbert F.; JABARDO, José Maria Sáiz. Refrigeração industrial. 3ª ed. São Paulo: Blucher, 2018. ISBN 9788521212645* (`Caps. 2, 3, 7, 9, 11`, [Blucher](https://www.blucher.com.br/refrigeracao-industrial_9788521212645)) em `src/thermo/references.ts` e na documentação.
- **Testes científicos e E2E**: criada `src/thermo/psychrometrics.test.ts` (registrada em `package.json`), ampliadas `cyclesPhysics.test.ts` (balanços independentes + testes de perturbação deliberada), `heatExchangers.test.ts`, `evaluation.test.ts`, `secondaryFluids.test.ts`, `systemAnalysis.test.ts` e `coldRoomLoad.test.ts`; adicionadas capturas Playwright P–h de cascata BT/AT, vaso flash, economizer (`6` e `6v`) e inundado.

## [2.2.0-rc.4] — 2026-12-26

Auditoria científica, consistência dos modelos termodinâmicos, transparência de aproximações e endurecimento de qualidade (sem sincronização com GitHub):

- **Refrigerantes & GWP (`src/thermo/refrigerants.ts`)**: explicitada a metodologia `IPCC AR4 (100 anos)` (`GWP_METHODOLOGY_SOURCE` e `gwpSource` nos 22 fluidos) e reconciliada a descrição do `R1234yf` (AR4: 4; AR5/AR6: < 1).
- **Fluidos secundários (`src/thermo/secondaryFluids.ts`, `SecondaryFluidsModule.tsx`)**: explicitado que os modelos são correlações polinomiais paramétricas aproximadas inspiradas em Melinder/ASHRAE (não EOS Helmholtz). Removidos pisos silenciosos; hidráulica retorna `null` e `valid: false` quando congelado, `flowRateM3H <= 0` ou `pipeIdMm <= 0`; badge de modelo aproximado na UI.
- **Tubulações (`src/thermo/piping.ts`, `PipingModule.tsx`)**: validação com `RangeError` para entradas fora de domínio e reclassificação honesta dos vereditos como critérios preliminares (`Recomendação Preliminar` / `Atende aos critérios preliminares`).
- **Psicrometria (`src/thermo/psychrometrics.ts`, `PsychroModule.tsx`)**: motor alternativo renomeado para `arden_buck_ideal_gas`, validação estrita de vazões/efetividades (`RangeError`), equilíbrio saturado com condensação em mistura supersaturada, remoção de corte silencioso no aquecimento acima de 70 °C e exibição de `energyBalanceResidualKW`.
- **Trocadores de calor (`src/thermo/heatExchangers.ts`, `HeatExchangersModule.tsx`)**: exportado `FOULING_DEFAULTS_M2KW` com controle configurável na UI, inversão numérica consistente de fluxo cruzado não misturado (Incropera & DeWitt eq. 11.32) para cálculo exato de `F`, invalidação explícita (`null`) para direções invertidas, `pinch <= 0,2 K`, congelamento ou efetividade inatingível, e propagação de `isApproximate`.
- **Avaliação operacional (`src/thermo/evaluation.ts`, `EvaluationModule.tsx`)**: eliminada a mistura arbitrária `0,65/0,35` e os clamps/pisos artificiais; exposição separada de `η_is,P` e `η_is,h`, alerta de divergência `> 12 pp`, sinalização de eficiências `> 100%`, retornos `null` para dados insuficientes e aviso de incerteza preliminar (`±35%–50%`).
- **Câmara frigorífica & transiente (`src/thermo/coldRoomLoad.ts`, `ColdRoomModule.tsx`, `TransientModule.tsx`)**: validação estrita (`RangeError`) sem fallback silencioso para `PRODUCT_CATALOG[0]`, suporte opcional a `floorUValueWM2K` com indicação de compartilhamento de `U`, e diagnóstico automático de convergência numérica (`Δt` vs. `Δt/2`) no resfriamento transiente.
- **Ciclos frigoríficos (`src/thermo/cycles.ts`, `CycleModule.tsx`, `CompareModule.tsx`, `scenarioValidation.ts`, `systemAnalysis.ts`)**: `classifyCycleRegime()` centralizado (eliminado `>= 29`), conversão explícita de `R744 single` acima de `Tc - 1,5 K`, rejeição de arquiteturas incompatíveis sem fallback silencioso, balanços e resíduos explícitos (`balanceResiduals`) incluindo `suctionLineHeatGainKW` e `compressorShellLossKW`, energia consistente de bomba/separador no inundado, `pressureRatio` e `specificWorkKJkg` nulos na cascata com métricas BT/AT separadas, comparabilidade explícita na triagem de refrigerantes, `pGasCoolerBar` configurável para R744 e banner de bins sintéticos.
- **Topologia & CI/CD (`topology.ts`, `build-appimage.sh`, `release.yml`, `preview-appimage.yml`)**: `parseSvgPolyline` rejeita comandos fora de `M`/`L`/`m`/`l`; `validateTopology` valida `pipeId` explícito e conectividade de `FlowStep` por BFS; `isobar-webview.c` compilado com `-Wall -Wextra -Werror`; permissões mínimas por job em `release.yml` e `preview-appimage.yml`.
- **Testes científicos**: adicionadas 5 novas suítes (`heatExchangers.test.ts`, `evaluation.test.ts`, `coldRoomLoad.test.ts`, `secondaryFluids.test.ts`, `systemAnalysis.test.ts`) e ampliadas `cyclesPhysics.test.ts`, `thermo.test.ts` e `topology.test.ts`.

## [2.2.0-rc.3] — 2026-12-25

Correções de completude topológica na Visão geral, endurecimento do scanner GLIBC e padronização dos workflows (sem sincronização com GitHub):

- **Completude física dos circuitos na Visão geral (`src/components/schematic/topology.ts`)**: introduzida distinção explícita entre `overviewRequired`, `overviewVisible` e `detailOnly`. Restaurados como sempre visíveis em Visão geral neutra (mesmo sem etapa selecionada): `p_evap_sep` e nós `5, 6, 7` no evaporador inundado; `p_clt_ic`, `p_ic_vlp` e nós `2, 6, 7` no dois estágios (Flash Tank); `valve_bleed`, `p_eco_tap`, `p_eco_bleed_in`, `p_eco_inj` e nós `6, 7` no dois estágios com economizer. Permanecem `detailOnly` exclusivamente os marcadores secundários `1a`/`3b` (IHX) e `2` (Economizer), sem desconectar tubulações ou equipamentos.
- **Acoplamentos térmicos visíveis na Visão geral (`src/components/CycleSchematic.tsx`)**: `thermalLinks` (troca térmica sem mistura) agora permanecem visíveis tanto na Visão geral quanto na Visão detalhada em `ihx`, `two_stage_subcooler` e `cascade`. Adicionados atributos `data-overview-required`, `data-detail-only` e `data-thermal-link`, além de texto honesto no badge da Visão geral.
- **Validador e testes de completude (`validateOverviewCompleteness` + `topology.test.ts`)**: nova verificação garantindo que nenhum elemento `overviewRequired` fique oculto, nenhuma tubulação visível referencie equipamento oculto, todas as portas/junções visíveis possuam grau adequado (`>= 2`), `thermalLinks` estejam presentes e os circuitos essenciais de Flooded, Two-Stage e Economizer estejam completos na Visão geral neutra.
- **CI/CD em `ubuntu-22.04` e GLIBC `<= 2.34`**: padronizados `ci.yml`, `preview-appimage.yml` e `release.yml` para `ubuntu-22.04` com comentário de migração antes da descontinuação; corrigida nota de `GLIBC<=2.35` para `GLIBC<=2.34` em `preview-appimage.yml`.
- **Scanner ELF/GLIBC ampliado (`appimage/build-appimage.sh`)**: varredura por assinatura mágica `\x7fELF` sobre **todos** os arquivos do `AppDir` (independente da extensão) mais inspeção obrigatória de `appimage/runtime-x86_64`, falhando em caso de ausência/erro de `objdump`, runtime ilegível ou símbolo `> GLIBC_2.34`.
- **Pacote fonte (`scripts/package-source.mjs`)**: adicionadas exclusões explícitas para `coverage`, `playwright-report` e `test-results`.
- **Playwright E2E (`tests/e2e/isobar.spec.ts`)**: asserções diretas em Visão geral neutra (nenhuma etapa selecionada) para Flooded, Two-Stage, Economizer, IHX e Cascade (claro e escuro), além de capturas de Visão geral e Visão detalhada das 7 arquiteturas.

## [2.2.0-rc.2] — 2026-12-25

Correções estruturais, geométricas, interativas e de validação identificadas na auditoria independente do `2.2.0-rc.1` (sem sincronização com GitHub):

- **Integridade topológica e geométrica dos esquemáticos**: portas explícitas (`ports`) e raio (`r`) em todos os equipamentos de `src/components/schematic/topology.ts`, com ligações `fromPort`/`toPort` exatas (`≤ 1` unidade SVG). Corrigido o ponto `1` do ciclo inundado (anteriormente deslocado 26 unidades fora de `p_sep_comp`), corrigidos todos os offsets de compressores (`r=19`/`r=22`), válvulas (`y±13`) e bomba (`x±16`), e alinhados os IDs do circuito BT do ciclo em cascata para `1L..4L` (correspondência 1:1 com `src/thermo/cycles.ts`, eliminando ocultação silenciosa).
- **Visibilidade em `Seguir o fluxo` (Visão geral e Detalhada)**: selecionar qualquer etapa torna visíveis equipamento, tubulações, pontos inicial/final e estados associados mesmo quando possuem `overviewVisible: false` (ex.: `p_evap_sep` e ponto `7` no inundado), preservando a simplificação quando nenhuma etapa está selecionada.
- **Testes automatizados de topologia**: nova suíte `src/components/schematic/topology.test.ts` validando unicidade de IDs, ausência de referências órfãs, continuidade geométrica `≤ 1` unidade SVG em portas e nós, isolamento físico do cascata, alinhamento real com `solveCycle()` (CoolProp) e visibilidade das etapas no modo simplificado.
- **Concavidade da isentrópica do ícone P–h**: `COMPRESSION_CTRL` invertido de `[422, 285]` para `[390, 257]` (`(x1+x2)*0.5 - 16`, `(Y_LP+Y_HP)*0.5 - 14`) em `scripts/icon-geometry.mjs`, coerente com a tendência real da curva `s = cte` calculada no CoolProp HEOS para R134a (`P₁=2,43 bar, T₁=0 °C → P₂=11,60 bar, T₂s=55,38 °C, wₛ=33,43 kJ/kg`, desvio negativo em todos os pontos internos). Todos os SVGs/PNGs regenerados da mesma fonte.
- **Hover e estados distintos em `Fixar Referência` e `Salvos`**: novas classes `.adw-pin-btn` e `.adw-saved-btn` em `src/index.css` com `data-state` explícito, feedback de hover visível em claro/escuro (distinto do estado ativo roxo/azul), foco acessível e feedback de pressão; nenhum hover executa ação.
- **Rolagem independente Sidebar / Área Principal**: shell desktop travado em `100dvh` com `overflow: hidden` e `min-height: 0`; `SidebarHeader` e `HeaderBar` permanecem fixos; `<nav>` lateral e `<main>` possuem `overflow-y: auto` e `overscroll-behavior-y: contain` independentes, preservando o drawer móvel em `390×844`.
- **Workflows, segurança e GLIBC**: verificação `GLIBC <= 2.34` em `appimage/build-appimage.sh` convertida de aviso para falha obrigatória cobrindo todos os binários ELF empacotados; `ci.yml`, `preview-appimage.yml` e `release.yml` endurecidos com `npm audit --audit-level=high` completo + produção, gates de typecheck/lint/testes/E2E antes de Draft Releases e política de custo zero (sem uploads redundantes).
- **Persistência e E2E**: ampliados `webAdapter.test.ts` (falha de cota/`localStorage` retornando `ok: false`) e `tests/e2e/isobar.spec.ts` (hover e clique de `AdwSelect`, `Fixar Referência` e `Salvos`, rolagem independente com verificação real de `scrollTop`, recuperação de cenários em `localStorage` após reload, visibilidade de etapa no inundado em modo geral e nós BT `1L..4L` na cascata).

## [2.2.0-rc.1] — 2026-12-24

Correções estruturais e de consistência identificadas na auditoria independente do código-fonte antes da sincronização com o GitHub:

- **Consistência de versão**: versão elevada para `2.2.0-rc.1` em `package.json`, `package-lock.json`, `src/version.ts`, `metadata.json`, `server.ts`, `isobar.desktop`, `isobar.appdata.xml`, documentação e suítes de teste (histórico preservado).
- **Hover e acessibilidade de `AdwSelect`**: estados visuais independentes (`selected`, `hovered`, `kbdActive`, `disabled`), alto contraste nos temas claro e escuro (`:root[data-theme="light"|"dark"]`), navegação por teclado pulando opções desabilitadas e `aria-activedescendant`.
- **Ícone termodinâmico P-h em fonte única**: geometria unificada em `scripts/icon-geometry.mjs` com validações matemáticas garantindo Estado 3 à esquerda da curva de líquido saturado, Estado 4 dentro do domo (expansão vertical 3→4), Estado 1 à direita do vapor saturado e Estado 2 estritamente fora do domo (`x₂ > x₁`). Todos os SVGs/PNGs regenerados a partir dessa fonte.
- **Esquemáticos topológicos e `Seguir o fluxo`**: novo modelo tipado em `src/components/schematic/topology.ts` para todas as 7 arquiteturas (`single`, `ihx`, `two_stage`, `two_stage_subcooler`, `cascade`, `flooded`, `transcritical`), diferença estrutural real entre **Visão geral** e **Visão detalhada**, circuito BT/AT fisicamente separados na cascata e **Seguir o fluxo** orientado a processos sincronizado com `ThermoChart` e tabela de estados.
- **Tipografia matemática real no PDF**: novo módulo `src/reports/pdfRichText.ts` com tokenização, quebra de linha atômica e composição com subscritos/sobrescritos deslocados na linha de base (escala 72%) e símbolos gregos/matemáticos via `DejaVuSans` / `DejaVuSans-Bold`.
- **Fallback real em `localStorage`**: `src/platform/webAdapter.ts` lê e grava configurações e cenários validados em `localStorage` quando IndexedDB está ausente/bloqueado/falha, nunca retorna `ok: true` em falha de gravação e informa claramente o armazenamento secundário. Diálogo **Sobre** exibe com precisão XDG (desktop), IndexedDB ou `localStorage` (fallback).
- **Qualidade, CI e E2E**: eliminados os avisos desnecessários do ESLint (mantendo apenas anotações explícitas para `coolpropTick`), `.gitignore` ampliado, nova suíte reproduzível `@playwright/test` em `tests/e2e/isobar.spec.ts` integrada ao `.github/workflows/ci.yml` sem upload de artefatos (Pages permanece desabilitado).

## [2.1.2-rc.2 — Evolução Multiplataforma Linux AppImage + Web PWA] — 2026-12-24

### Arquitetura Multiplataforma & Web PWA (GitHub Pages)
- Criados adaptadores em `src/platform/` (`types.ts`, `desktopAdapter.ts` XDG HTTP, `webAdapter.ts` **IndexedDB** `isobar-web-db` v1 com migração automática de `localStorage` e suporte a `navigator.storage.persist()`).
- Configurado build dual em `vite.config.ts`: `build:desktop` (`dist-desktop/`, `base: '/'`, PWA desabilitado) e `build:web` (`dist-web/`, `base: '/Isobar/'`, Workbox Service Worker precacheando `coolprop.wasm`, fontes e assets até `12 MiB`).
- Adicionados `src/hooks/usePWAInstall.ts`, `src/pwa/register.ts`, versão canônica `src/version.ts` e UI em `GnomeShell.tsx` para instalação PWA (incluindo guia iOS Safari), status offline/atualização e download da versão Linux.

### Núcleo Científico, Validação & Relatórios PDF Unicode
- `coolpropEngine.ts`: `resolveWasmBaseUrl()` via `BASE_URL` e reset de promise em falha para retry.
- `piping.ts`: exportado `frictionFactorHaaland()` com `64/Re` exato no regime laminar e `RangeError` em domínio inválido.
- `psychrometrics.ts`, `secondaryFluids.ts`, `heatExchangers.ts`, `refrigerants.ts`: validação unificada, remoção de clamps artificiais/inicializadores redundantes (`no-useless-assignment`).
- `cycles.ts`: adicionados `equipmentPowers` nas 7 arquiteturas, curvas reais `isentropicPaths` (`s = cte`) e separação explícita de potências do ciclo inundado (`compressorShaftPowerKW`, `pumpHydraulicPowerKW`, `pumpPowerKW`, elétricas e totais).
- `units.ts`: CSV RFC 4180 estrito com `CRLF` e retorno `FileExportResult`; novo `src/utils/scenarioValidation.ts` para validação e deduplicação de cenários importados.
- `pdfReport.ts`: carregamento e embutimento offline de `DejaVuSans.ttf` / `DejaVuSans-Bold.ttf` (`public/fonts/`, licença em `licenses/DejaVu-Fonts-LICENSE.txt`) para suporte Unicode completo nos PDFs.

### Interface GNOME, Esquemáticos P&ID & Ícones Vetoriais
- `CycleSchematic.tsx`: título atualizado, toggle **Visão geral / Visão detalhada**, rastreador **Seguir o fluxo**, estilo distinto `Líquido BP (Bomba)` (`#0e7490` traço-ponto), potências individuais por equipamento (2 casas decimais para `< 1 kW` e rótulo empilhado sem sobreposição com o nó `6` no modo inundado).
- `ThermoChart.tsx`: curvas reais **Isentrópicas (`s = cte`)** com toggle independente na legenda.
- `AdwWidgets.tsx` & `index.css`: corrigida navegação por teclado em `AdwSelect` (`Home`/`End`/`scrollIntoView`) e trilha preenchida proporcional (`--slider-pct`) em `AdwSliderRow`.
- Ícones vetoriais mestres em `public/` (`icon.svg`, `favicon.svg`, `icon-symbolic.svg`, `icon-maskable.svg`) e gerador determinístico `scripts/generate-icons.mjs` (`pngjs`, sem deps nativas).

### Qualidade, Empacotamento & GitHub Actions
- Habilitado `strict: true` em `tsconfig.json`, criada configuração `eslint.config.js` (ESLint 9+ flat config com `typescript@5.8.3`), adicionados `npm run typecheck`, `npm run lint` (`eslint .`), `npm run icons` e suíte `src/thermo/cyclesPhysics.test.ts` (31 testes totais).
- Atualizados `scripts/package-source.mjs` e `appimage/build-appimage.sh` (versão dinâmica, reuso de `dist-desktop/`, verificação `objdump -T` `GLIBC_2.34`).
- Atualizado `.github/workflows/ci.yml` (Node `26.x` e `24.x`, sem `actions/upload-artifact`) e criados `preview-appimage.yml` e `release.yml` (Pages condicional via `vars.ENABLE_PAGES == 'true'`).

---

## [2.1.2-rc.2] — 2026-12-07

### Metadados, Identidade e Padronização de Lockfiles
- Corrigido `metadata.json`: substituído o nome residual `CoolTools` por `Isobar` (`Isobar 2.1.2-rc.2`, identificador `org.isobar.Isobar`), preservando `requestFramePermissions` e `majorCapabilities` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`) por requisito estrutural da plataforma Google AI Studio (aplicação permanece 100% offline e sem chamadas à Gemini API).
- Regenerado `bun.lock` diretamente com `bun install --lockfile-only` (`Bun 1.4.5`), substituindo a identificação residual de workspace `react-example` por `isobar`.
- Atualizados `package.json`, `package-lock.json`, `server.ts`, `index.html`, `GnomeShell.tsx`, `pdfReport.ts`, `isobar.desktop`, `isobar.appdata.xml`, `build-appimage.sh`, `package-source.mjs`, `.github/workflows/ci.yml`, `SECURITY.md`, `LICENSES.md`, `THIRD_PARTY_NOTICES.md`, `README.md`, `BUILD.md` e suítes de teste para `2.1.2-rc.2`.

### Validação de Dependências, Licenças e Downloads
- Confirmado `npm ci` limpo sem `--legacy-peer-deps`, `npm ls` íntegro e `npm audit` com 0 vulnerabilidades em produção e desenvolvimento.
- Conferidos todos os `41` arquivos de licença em `licenses/` e as versões reais instaladas frente a `THIRD_PARTY_NOTICES.md`.
- Preservada a proteção de `server.ts` (loopback `127.0.0.1`, DNS rebinding, CSRF, token administrativo) com isenção controlada para downloads `GET` em `/api/appimage/download`, `/api/source/download` e `/api/checksums/download`, além de botões diretos na mesma origem em **Sobre o Isobar**.

---

## [2.1.2-rc.1] — 2026-12-06

### Limpeza de Identidade, Dependências e Build Reproduzível
- Padronizada a identidade do projeto para `isobar` versão `2.1.2-rc.1` em `package.json`, interface (`GnomeShell.tsx`), `index.html`, relatórios PDF (`pdfReport.ts`), `.desktop`, `isobar.appdata.xml`, scripts e documentação.
- Resolvido o conflito de peer dependency entre `vite@8.4.1` e `esbuild` (`^0.28.0`) e regenerados `package-lock.json` e `bun.lock`: `npm ci` agora conclui sem `--legacy-peer-deps`.
- Removidos pacotes não utilizados (`@google/genai` e `dotenv`), saneado `.env.example` e ampliado `.gitignore` para artefatos de build, backups e arquivos temporários.
- Documentado requisito exato de Node.js (`^20.19.0 || >=22.12.0`).

### Licenciamento e Transparência (`licenses/`)
- Criado diretório [`licenses/`](./licenses/) com textos integrais de todas as bibliotecas diretas, dependências transitivas empacotadas (`react`, `scheduler`, `jspdf`, `fflate`, `fast-png`, `iobuffer`, `pako` `MIT AND Zlib`, `qrcode`, `dijkstrajs`, `motion`, `tslib` `0BSD`, `lucide-react` `ISC`, `katex`, `coolprop-node`), fontes (`SIL OFL 1.1`), ferramentas de build/teste (`Apache-2.0`, `MPL-2.0`) e runtime AppImage Type 2.
- Atualizado [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) e incluído `licenses/` dentro do AppImage em `usr/share/doc/isobar/licenses/`.

### Segurança do Servidor de Desenvolvimento (`server.ts`)
- Alterado o endereço padrão de escuta do servidor Express de `0.0.0.0` para `127.0.0.1` (`ISOBAR_ALLOW_REMOTE=1` exigido para bind remoto).
- Adicionada validação estrita de `Host` (proteção contra DNS rebinding), verificação de `Origin` / `Sec-Fetch-Site` e `Content-Type` em APIs/mutações, cabeçalhos de CORS restritos à mesma origem (sem wildcard `*`) e proteção por token administrativo (`ISOBAR_ADMIN_TOKEN`) para `POST /api/appimage/build` e `?rebuild=1`, desabilitados em `NODE_ENV=production`.
- Adicionado endpoint `/api/checksums/download` para `Isobar-2.1.2-rc.1-SHA256SUMS.txt` e confinamento estrito de caminho em `.appimage-out/`.

### Empacotamento AppImage Type 2, CI e Documentação
- Removido o fallback silencioso `appimage/runtime.c` + `tar.gz` de `appimage/build-appimage.sh` e `server.ts`, exigindo empacotamento Type 2 genuíno (`AI\x02` + `SquashFS`) com verificação pós-build.
- Adicionado fluxo GitHub Actions em [`.github/workflows/ci.yml`](./.github/workflows/ci.yml), políticas [`SECURITY.md`](./SECURITY.md) e [`CONTRIBUTING.md`](./CONTRIBUTING.md), e guia completo de instalação via Gear Lever no [`README.md`](./README.md).

---

## [2.1.1] — 2026-12-05

### Servidor Nativo e Portabilidade Linux
- Substituído o uso de Node.js (`local-server.mjs`) e Python 3 (`local_server.py`) na inicialização do servidor HTTP/XDG do AppImage pelo binário nativo compilado em C `appimage/isobar-server.c` (`usr/bin/isobar-server`), ligado exclusivamente à `libc.so.6`.
- Mantido vínculo estrito ao endereço loopback `127.0.0.1`, suporte completo a porta efêmera (`0`) ou porta específica com erro claro quando ocupada, leitura/escrita atômica em `~/.config/isobar/` e `~/.local/share/isobar/`, migração `v1 -> v2` e de `localStorage`, limite de corpo de 2 MiB e encerramento limpo sem processos órfãos via `SIGTERM`/`SIGINT`.
- Adicionada proteção rigorosa contra travessia de diretório (`..`, `%2e%2e`, `\`, symlinks escapando de `dist/`) com resposta HTTP `403`/`400`.
- Atualizado `appimage/AppDir/AppRun` para iniciar diretamente `usr/bin/isobar-server`, mantendo a cadeia `isobar-webview` (GTK4/WebKitGTK 6.0 ou GTK3/WebKit2GTK) -> navegadores Chromium/Chrome/Brave/Edge/Vivaldi -> Firefox -> fallback opcional QtWebEngine / `xdg-open`.

### Licenciamento e Transparência
- Padronizada a licença principal do projeto como **MIT** em `LICENSE`, `LICENSES.md` e `appimage/AppDir/usr/share/metainfo/isobar.appdata.xml` (`<project_license>MIT</project_license>`).
- Criado `THIRD_PARTY_NOTICES.md` com levantamento real de versões, autores e licenças de dependências de execução, fontes (`SIL OFL 1.1`, `MIT`) e ferramentas de build/teste (`Apache-2.0`, `ISC`, `BSD-2-Clause`, `MIT`).

### Empacotamento, Testes e Documentação
- Adicionado lockfile `package-lock.json` e script `scripts/package-source.mjs` para geração do arquivo limpo `Isobar-2.1.1-source.zip`.
- Adicionados `BUILD.md`, `CHANGELOG.md`, `TEST_REPORT.md` e suíte de testes dedicada do servidor C em `tests/isobarServer.test.ts`.
- Atualizada a numeração de versão para `2.1.1` na interface, título HTML, `.desktop`, AppStream e relatórios PDF.

---

## [2.1.0] — 2026-12-04

- Renderização científica offline com KaTeX (fontes empacotadas em `dist/`) em **Fundamentos & Referências** e subscritos/sobrescritos tipográficos consistentes na UI e PDF.
- Refinamentos de interface GNOME/Adwaita: remoção de setas nativas duplicadas em campos numéricos, `AdwSelect` unificado, estados de hover/foco, `prefers-reduced-motion` e tooltips com posicionamento inteligente.
- Integração desktop Linux compatível com **Gear Lever** (`isobar-webview.c`, Type 2 SquashFS runtime oficial).
- Janela interna **Apoie o Isobar** para contribuição voluntária via Pix estático offline (EMVCo/BCB BR Code + QR Code + Copia e Cola).

---

## [2.0.0] — 2026-12-03

- Migração para marca **Isobar**, persistência XDG independente de porta e navegador, módulo de comparação de cenários e exportação de relatórios técnicos em PDF.
