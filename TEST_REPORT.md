# Relatório de Testes e Verificação — Isobar 2.2.0-rc.9 (com Histórico)

Data da verificação atual: `2026-12-27`  
Versão atual: **`2.2.0-rc.9`**  
Situação GitHub: alterações locais não sincronizadas (nenhum commit, push, tag, Release ou Pages ativado automaticamente). Nota: o diretório `.git/` não está presente no container local, portanto não foi possível executar `git status` / `git status --ignored` / `git ls-files`.  
Referência de desenho funcional: ISO 10628-1:2014 e ISO 10628-2:2012 (utilizadas exclusivamente como referência funcional, **sem declaração de conformidade integral de P&ID industrial**).

## 1. Isobar `2.2.0-rc.9` — Correção do Tremor nos Diagramas, Separação Hover/Seleção, Marcadores Isentrópicos e Setas Callout (2026-12-27)

### Resumo de Comandos Executados
| Verificação | Comando | Classificação / Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Executado e aprovado** (0 erros) |
| ESLint | `npm run lint` | **Executado e aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Executado e aprovado** (104/104 testes em 17 suítes, incluindo novos testes para `allowCallout` em `flowArrows.test.ts`, validação de metadados explícitos `kind='isentropic-reference'` e `endPointId` em `cyclesPhysics.test.ts` nas 7 arquiteturas, e alinhamento de `topology.test.ts`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Executado e aprovado** |
| Build Web PWA | `npm run build:web` | **Executado e aprovado** (Workbox precache de 191 entradas / 15179.92 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Executado e aprovado** (13/13 testes em Chromium headless — zero tremor em hover estacionado >= 1,6 s nos esquemáticos, P–h, T–s, losango isentrópico e tabela em `1440×900`, `1024×768` e `390×844` claro/escuro com 1 `pointerenter`/0 `pointerleave`; separação hover vs seleção persistente entre painéis; losangos `2s`, `2sBP`, `4sAP`, `2sL`, `2sH` em todas as 7 arquiteturas P–h e T–s; **zero processos omitidos** e zero colisões DOM reais) |
| Prancha visual separada (fora do ZIP/Git) | Script Playwright local | **Executado e aprovado**: `.playwright-cli/evidence/prancha-visual-2.2.0-rc.9.png` |
| Compilação C endurecida (`isobar-server.c`, `isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Executado e aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` + `--appimage-extract` | **Executado e aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9144824 bytes, runtime=944632 bytes, SHA-256 `e3421eda79fbb18ff9e7dea877442bc099e61975d4c5c695ae30dcd7170f447a`, `--appimage-extract` OK, `X-AppImage-Version=2.2.0-rc.9`) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Executado e aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Lockfile e instalação limpa (`npm ci`) | `npx npm@11 ci --dry-run` + `npm ci --no-audit` + `npm ci --dry-run` | **Executado e aprovado** (`package-lock.json` regenerado com `npm@11` (`11.21.3`) incluindo todos os `optionalDependencies` multiplataforma `@tailwindcss/oxide-*`, `lightningcss-*` e `@rolldown/binding-*` exigidos pelo `npm ci` no Node 24/26 do GitHub Actions; `added 581 packages` e suíte completa validada) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Executado e aprovado**: hashes idênticos registrados em `.appimage-out/Isobar-2.2.0-rc.9-SHA256SUMS.txt` (sem referência circular neste documento) |
| Validação de `.desktop` | `desktop-file-validate` | **Não executado** (ferramenta ausente no container Linux de build) |
| Inspeção Git local | `git status` / `git ls-files` | **Não executado** (diretório `.git/` ausente no container) |
| Testes manuais em ambiente externo (Gear Lever/WebKitGTK, PWA HTTPS mobile/desktop, Pix bancário, GitHub Actions remoto) | — | **Não executado** (requer hardware/ambiente externo ou sincronização autorizada com GitHub) |

### Notas de Engenharia e Transparência Técnica (`2.2.0-rc.9`)
- **Fim do tremor e separação hover/seleção**: `CycleModule.tsx` separa `selectedPointId` (clique/teclado persistente) de `hoveredPointId` (cursor temporário); `CycleSchematic.tsx` reserva barra de detalhe de altura fixa (`h-[36px]`), memoiza `visibleEquipment`/`visiblePipes`/`visibleNodes` e setas sem depender do hover, e move todos os handlers para `<circle data-hitbox>` fixo (`pointerEvents="all"`) mantendo círculos visuais com raio fixo (`r=10`) e `pointerEvents="none"`. `ThermoChart.tsx` aplica o mesmo padrão com `data-chart-hitbox` (`r=13`), tamanhos fixos de círculo (`r=5.5`) e losango (`5.6`), linhas de mira (`probe`) com `pointerEvents="none"` suavizadas via `requestAnimationFrame`, e memoização completa da geometria/setas/rótulos em `chartLayout`.
- **Restauração de todos os marcadores isentrópicos ideais**: `cycles.ts` emite `kind: 'isentropic-reference'` nos pontos e `endPointId` nos `IsentropicSegment`, restaurando losangos em `ihx` (`2s`), `two_stage` (`2sBP`, `4sAP`), `two_stage_subcooler` (`2sBP`, `4sAP`), `flooded` (`2s`), além de `single`/`transcritical` (`2s`) e `cascade` (`2sL`, `2sH`).
- **Setas callout sem omissões**: `flowArrows.ts` mantém `allowCallout: false` por padrão para preservar testes estritos de recusa e adiciona `tryPlaceCalloutArrow()` quando `allowCallout: true`, mantendo o ângulo tangente do processo e folga estrita com linha de chamada tracejada (`data-arrow-callout-leader`) e atributo `data-arrow-placement` (`'on-path' | 'compact-on-path' | 'callout'`). Confirmado visualmente para `flood-pump-5-6`, `flood-suction-line` (`1e→1`), `eco-sub-5-7`, `ihx` (`3→3b`, `1a→1`) e `ideal-1→2s` em cascata AT T–s.
- **Preservação do cálculo termodinâmico**: nenhuma equação termodinâmica ou balanço energético de `solveCycle`, `solveHeatExchanger` ou `solvePsychrometricProcess` foi alterado.

---

## Histórico — Isobar `2.2.0-rc.8` — Posicionamento Seguro das Setas, Prevenção Real de Colisões e Clareza dos Diagramas (2026-12-27)

### Resumo de Comandos Executados
| Verificação | Comando | Classificação / Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Executado e aprovado** (0 erros) |
| ESLint | `npm run lint` | **Executado e aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Executado e aprovado** (102/102 testes em 17 suítes, incluindo suíte `flowArrows.test.ts` ampliada para 8 testes estritos de polígono transformado, rejeição do fallback inseguro, diagnósticos tipados e `buildEquipmentObstacles` compartilhado nas 7 arquiteturas) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Executado e aprovado** |
| Build Web PWA | `npm run build:web` | **Executado e aprovado** (Workbox precache de 191 entradas / 15171.03 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Executado e aprovado** (12/12 testes em Chromium headless — verificação DOM real via `getBoundingClientRect()` em todos os 7 esquemáticos, 7 ciclos em P–h e T–s, todos os 4 processos psicrométricos (`cooling_coil`, `heating`, `mixing`, `humidification`), trocadores contracorrente e fluxo cruzado com legenda e inset 90°, fallback `localStorage`, PDFs e responsividade) |
| Prancha visual separada (fora do ZIP/Git) | Script Playwright local | **Executado e aprovado**: `.playwright-cli/evidence/prancha-visual-2.2.0-rc.8.png` (20 capturas em temas claro e escuro) |
| Compilação C endurecida (`isobar-server.c`, `isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Executado e aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` + `--appimage-extract` | **Executado e aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9136632 bytes, runtime=944632 bytes, SHA-256 `c57312e3e679e62af2320f3c2859864214e1407ddf864e8ef5ee8adb428f6c12`, `--appimage-extract` OK, `X-AppImage-Version=2.2.0-rc.8`) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Executado e aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Executado e aprovado**: hashes registrados em `.appimage-out/Isobar-2.2.0-rc.8-SHA256SUMS.txt` (sem referência circular neste documento) |
| Validação de `.desktop` | `desktop-file-validate` | **Não executado** (ferramenta ausente no container Linux de build) |
| Inspeção Git local | `git status` / `git ls-files` | **Não executado** (diretório `.git/` ausente no container) |
| Testes manuais em ambiente externo (Gear Lever/WebKitGTK, PWA HTTPS mobile/desktop, Pix bancário, GitHub Actions remoto) | — | **Não executado** (requer hardware/ambiente externo ou sincronização autorizada com GitHub) |

### Notas de Engenharia e Transparência Técnica (`2.2.0-rc.8`)
- **Eliminação do fallback inseguro (`src/components/diagram/flowArrows.ts`)**: `placeFlowArrowsWithDiagnostics()` recusa permanentemente emitir qualquer seta cuja geometria real (polígono transformado com rotação, escala, `strokeWidth/2 * scale` e `haloPad`) viole `minClearance` ou as bordas do gráfico. Em zoom padrão, trechos fisicamente menores que os marcadores (`flood-pump-5-6` e `flood-suction-line` no inundado R717 P–h, e a linha secundária `ideal-1→2s` em cascata AT T–s) são honestamente omitidos com status tipado exposto via `data-chart-diagnostics-detail` (zero falhas inesperadas e zero colisões forçadas).
- **Fonte única de obstáculos de equipamentos (`src/components/schematic/equipmentObstacles.ts`)**: compartilhada entre `CycleSchematic.tsx` e `flowArrows.test.ts`, protegendo rótulos de potência de compressores, nome e linhas duplas `Eixo`/`Hidr.` da bomba, rótulos laterais de válvulas e setas de calor.
- **Trocadores de calor (`src/components/HeatExchangersModule.tsx`)**: legenda explícita `Coordenada normalizada do perfil térmico — não representa a geometria espacial do escoamento.` e `FlowDirectionInset` com suporte visual a `counterflow`, `parallel` e `crossflow` (setas perpendiculares 90°). O solver termodinâmico aprovado `solveHeatExchanger()` permaneceu **inalterado** e calcula exclusivamente `'counterflow' | 'crossflow'`.
- **Evidências visuais inspecionadas**: `prancha-visual-2.2.0-rc.8.png` (20 capturas em `.playwright-cli/evidence/`, excluída do `source.zip` e do Git) confirmando todos os 7 esquemáticos (claro e escuro no economizer), P–h/T–s (inundado, transcrítico, economizer `6v`, cascata BT/AT), psicrometria (claro e escuro), trocadores contracorrente e fluxo cruzado 90° (claro e escuro) e diálogo Sobre `2.2.0-rc.8`.

---

## 2. Histórico — Isobar `2.2.0-rc.7` — Setas Direcionais Unificadas, Marcadores de Estado, Anticolisão e Refinamento Visual (2026-12-27)

### Resumo de Comandos Executados
| Verificação | Comando | Classificação / Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Executado e aprovado** (0 erros) |
| ESLint | `npm run lint` | **Executado e aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Executado e aprovado** (99/99 testes em 17 suítes, incluindo nova suíte geométrica `src/components/diagram/flowArrows.test.ts` e validação de versão `2.2.0-rc.7` em `tests/isobarServer.test.ts`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Executado e aprovado** |
| Build Web PWA | `npm run build:web` | **Executado e aprovado** (Workbox precache de 191 entradas / 15157.44 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Executado e aprovado** (12/12 testes em Chromium headless — incluindo setas em todas as tubulações e `p_eco_tap`, camada SVG correta, `getBBox()` sem colisão de rótulos nas 7 arquiteturas em P-h e T-s, marcadores losango `2s`/`2sL`/`2sH`, setas na psicrometria e contracorrente nos trocadores, responsividade 1440×900 / 1024×768 / 390×844) |
| Compilação C endurecida (`isobar-server.c`, `isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Executado e aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` + `--appimage-extract` | **Executado e aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9128440 bytes, runtime=944632 bytes, SHA-256 `f88c39d5b84963730933f11b26bf2c206d5a0d00efc03a953d9643d0d1ba4733`, `--appimage-extract` OK) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Executado e aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Executado e aprovado**: hashes registrados em `.appimage-out/Isobar-2.2.0-rc.7-SHA256SUMS.txt` (sem referência circular neste documento) |
| Validação de `.desktop` | `desktop-file-validate` | **Não executado** (ferramenta ausente no container Linux de build) |
| Inspeção Git local | `git status` / `git ls-files` | **Não executado** (diretório `.git/` ausente no container) |
| Testes manuais em ambiente externo (Gear Lever/WebKitGTK, PWA HTTPS mobile/desktop, Pix bancário, GitHub Actions remoto) | — | **Não executado** (requer hardware/ambiente externo ou sincronização autorizada com GitHub) |

### Correções Principais Consolidadas na `2.2.0-rc.7`
- **Motor geométrico compartilhado (`src/components/diagram/flowArrows.ts`)**: posicionamento automático de setas (`placeFlowArrows`) e anticolisão de rótulos (`placeDiagramLabels`) puramente determinístico e testado sem DOM (`flowArrows.test.ts`), com folga mínima de obstáculos e alinhamento tangente estrito origem → destino.
- **Esquemáticos topológicos (`src/components/CycleSchematic.tsx`, `src/components/CycleModule.tsx`)**: ordem de camadas SVG em 7 níveis colocando `FlowArrow` (com `paintOrder="stroke"` e halo nítido) acima de tubulações, equipamentos e nós; todas as linhas visíveis (incluindo `p_eco_tap`) exibem ao menos uma seta direcional; estados ausentes/sem propriedades passam a usar círculo neutro numerado + emblema triangular de aviso + `N/D` + tooltip descritivo (sem círculo vermelho tracejado), e ciclo inválido exibe banner neutro (`cycleValid`).
- **Diagramas termodinâmicos P–h e T–s (`src/thermo/cycles.ts`, `src/components/ThermoChart.tsx`)**: caminhos auxiliares por processo emitidos com `arrow: true` em todas as 7 arquiteturas (mantendo BT/AT independentes na cascata); setas destacadas com `paintOrder="stroke"` exclusivamente em processos (nunca em isolinhas de propriedade); estado ideal isentrópico `2s` (`2sL`/`2sH`) em losango sólido contornado com legenda explícita; prevenção de colisão em rótulos (`placeDiagramLabels`, linhas-guia e supressão de rótulo `s=` de fundo atrás de `Pcrit` em R744 transcrítico, com halo `paintOrder="stroke"` em `Pcrit`).
- **Psicrometria e trocadores (`src/components/PsychroModule.tsx`, `src/components/HeatExchangersModule.tsx`)**: setas direcionais nos segmentos de processo `seg.from → seg.to` (zero setas em curvas de UR/entalpia/saturação) e setas de escoamento nas curvas de refrigerante e fluido secundário respeitando `flowConfig` (`counterflow` opostas; `crossflow` 1D no mesmo sentido).

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `schematic-flooded-overview-dark.png` e `schematic-flooded-overview-step-evap.png`: setas bold nítidas em todo o circuito inundado (incluindo bomba e retorno bifásico) e destaque do passo `6→7`.
- `schematic-two_stage_subcooler-overview-dark.png`: setas corretas em todas as linhas, incluindo `p_eco_tap` (esquerda) e `p_cond_eco_main` (baixo).
- `ph-flooded.png`, `ph-flooded-dark.png` e `ts-flooded.png`: setas visíveis em todos os processos, zero sobreposição entre rótulos `4` e `7`, ótimo contraste claro/escuro.
- `ph-single-arrows.png` e `ph-transcritical-arrows.png`: setas nítidas, losango `2s`, e `Pcrit (31.0 °C / 73.8 bar)` limpo sem sobreposição de `s=1.61`.
- `ph-cascade-bt.png`, `ph-cascade-at.png`, `ph-economizer-6v.png` e `ph-two-stage-flash.png`: circuitos independentes, nós `6v`/`1e` e losangos `2sL`/`2sH` legíveis sem colisão.
- `psychro-process-arrows-light.png` / `psychro-process-arrows-dark.png`: setas ao longo de `1→2→ADP` e nenhuma seta nas isolinhas de propriedade.
- `hx-profile-counterflow-light.png` / `hx-profile-counterflow-dark.png`: setas opostas indicando contracorrente real em ambos os temas.
- `about-dialog-fallback.png` e `layout-mobile-drawer-390x844.png`: versão `Isobar 2.2.0-rc.7` exibida corretamente com fallback `localStorage` e drawer mobile sem overflow.

---

## 2. Histórico — Isobar `2.2.0-rc.6` — Integridade da Saturação, Avaliação Transcrítica, Estado `1e` no P-h e Confiabilidade dos Módulos Auxiliares (2026-12-26)

### Resumo de Comandos Executados
| Verificação | Comando | Classificação / Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Executado e aprovado** (0 erros) |
| ESLint | `npm run lint` | **Executado e aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Executado e aprovado** (94/94 testes em 16 suítes, incluindo novas suítes `refrigerants.test.ts` e `piping.test.ts` e expansão de `evaluation.test.ts`, `psychrometrics.test.ts`, `heatExchangers.test.ts`, `coldRoomLoad.test.ts` e `cyclesPhysics.test.ts`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Executado e aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Executado e aprovado** |
| Build Web PWA | `npm run build:web` | **Executado e aprovado** (Workbox precache de 190 entradas / 15134.87 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Executado e aprovado** (10/10 testes em Chromium headless — detectou e validou correção real na proteção de pressão mínima de saturação em `generateIsentropePh`/`generateIsothermPh`/`generateIsobarTs` para CO₂ transcrítico e estado `1e` nos circuitos BT/AT) |
| Compilação C endurecida (`isobar-server.c`, `isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Executado e aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` + `--appimage-extract` | **Executado e aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9116152 bytes, runtime=944632 bytes, SHA-256 `ba07a061c6c6dc06ad8f8629ef9eb45e6ec2d28808726ed76b92f2261c76badf`, `--appimage-extract` OK) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Executado e aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Executado e aprovado**: hashes registrados em `.appimage-out/Isobar-2.2.0-rc.6-SHA256SUMS.txt` (sem referência circular neste documento) |
| Validação de `.desktop` | `desktop-file-validate` | **Não executado** (ferramenta ausente no container Linux de build) |
| Inspeção Git local | `git status` / `git ls-files` | **Não executado** (diretório `.git/` ausente no container) |

### Correções Principais Consolidadas na `2.2.0-rc.6`
- **Domínio de saturação (`src/thermo/refrigerants.ts`)**: consultas supercríticas (`T >= Tc`, `P >= Pc`), abaixo da faixa mínima de saturação ou não finitas agora lançam `RangeError` explícito (via `validateSaturationTemp`, `getMinSaturationPressureBar` e `validateSaturationPressure`), eliminando clamps silenciosos e protegendo curvas auxiliares P-h/T-s contra pressões acolchoadas abaixo do domínio.
- **Módulos transcríticos R744, válvulas, retorno de óleo e carga (`src/thermo/evaluation.ts`, `src/thermo/piping.ts`)**:
  - `evaluateSystemOperation()` trata R744 transcrítico via `(P, T)` reais (`isTranscritical: true`), capturando erros de domínio de saturação em `missingOrInvalidReasons` sem travar e retornando `idealCarnotCop: null`, `carnotRatioPct: null`, `actualSubcoolK: null`.
  - `sizeExpansionValve()` remove pisos artificiais `Math.max`, rejeita `ΔP <= 0`, e declara R744 transcrítico sem parâmetros de gas cooler como não suportado sem fabricar `Kv` (aceitando `(pGasCoolerBar, tGasCoolerOutC)` com propriedades `(P, T)` reais e aviso preliminar de HPV).
  - `checkRiserOilReturn()` e `sizeRefrigerationPipe()` removem pisos artificiais e promessas absolutas de garantia de óleo, expondo `valid`, `errors`, `warnings`, `hypotheses`, `limitations`, e rejeitando R744 supercrítico.
  - `estimateRefrigerantCharge()` valida entradas sem clamps silenciosos, suporta `maxStorageTempC` opcional, rejeita densidade saturada supercrítica e enquadra o fator de 80% como referência preliminar (não regra universal).
  - `convertEngineeringUnits()` lança `RangeError` para não finitos, categorias desconhecidas ou unidades inválidas.
- **Carnot transcrítico e estado `1e` explícito (`src/thermo/cycles.ts`, `ThermoChart.tsx`, `CycleModule.tsx`, `CompareModule.tsx`)**: ciclos transcríticos retornam `carnotCopCooling: null` e `carnotEfficiencyPct: null` (`N/A — regime transcrítico` na UI); estado `1e` (saída do evaporador/separador) explicitamente separado de `1` (entrada do compressor) quando há aquecimento ou perda de carga na linha de sucção em `single`, `transcritical`, `two_stage`, `two_stage_subcooler`, `flooded`, `ihx` (`1a→1e→1`) e `cascade` (BT/AT).
- **Psicrometria, trocadores, câmara e referências (`psychrometrics.ts`, `coolpropEngine.ts`, `heatExchangers.ts`, `coldRoomLoad.ts`, `references.ts`)**: preservação de `W` solicitado na supersaturação (`isSupersaturated`, `wSatGKg`, `condensateGKg`), `W = 0` exato, `mixing` conservando vapor na bissecção com `sensibleHeatRatio: null`, resíduo não-tautológico `|m_cond · h_f(T_cond)|` na serpentina úmida, rejeição de trocador quando fluido secundário é inválido (`props.valid === false`), validação de temperaturas de produto/auxiliares/transiente na câmara frigorífica e inclusão de Stoecker & Jabardo (2018) Cap. 10 nas referências.

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `about-dialog-fallback.png`: diálogo Sobre exibindo `Isobar 2.2.0-rc.6`, `CoolProp 8.0.1dev Offline` e `localStorage (fallback secundário)`.
- `ph-two-stage-flash.png`: estados `1–8` e `1e` nítidos com caminhos auxiliares separados e sem colisão de rótulos.
- `ph-economizer-6v.png`: estados `6`, `6v`, `1e` e `1` legíveis e curva de mistura `6v→3` distinta.
- `ph-flooded.png`: estados `1–7` e `1e` com recirculação e separação visíveis.
- `ph-cascade-bt.png` / `ph-cascade-at.png`: separação independente BT (`1eL/1L–4L`) e AT (`1eH/1H–4H`) com rótulos limpos.
- `schematic-transcritical-detailed-light.png`: esquemático R744 transcrítico completo (Gas Cooler, BPV, Evaporador, Compressor).

---

## 2. Histórico — Isobar `2.2.0-rc.5` — Balanços Independentes, Caminhos Auxiliares P-h, Referência Stoecker & Jabardo e Confiabilidade dos Modelos (2026-12-26)

### Resumo de Comandos Executados
| Verificação | Comando | Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Aprovado** (0 erros) |
| ESLint | `npm run lint` | **Aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Aprovado** (76/76 testes em 14 suítes, incluindo nova suíte `psychrometrics.test.ts` e expansão de `cyclesPhysics.test.ts`, `heatExchangers.test.ts`, `evaluation.test.ts`, `secondaryFluids.test.ts`, `systemAnalysis.test.ts`, `coldRoomLoad.test.ts`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Aprovado** |
| Build Web PWA | `npm run build:web` | **Aprovado** (Workbox precache de 190 entradas / 15106.98 KiB) |
| Testes E2E Playwright | `npm run test:e2e` (+ re-execução dirigida pós-ajuste visual) | **Aprovado** (10/10 testes em Chromium headless — incluindo caminhos auxiliares P-h, nó explícito `6v`, recirculação inundada, cascata BT/AT separados e correção de colisão de rótulos `2sL/2L`, `2sH/2H` e `2/3`) |
| Compilação C endurecida (`isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` | **Aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9107960 bytes, runtime=944632 bytes, SHA-256 `5af98c731203c289743f31a645554a662e58d33966d843dc244bbb762e8d158f`, `--appimage-extract` OK) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | Registrada em `.appimage-out/Isobar-2.2.0-rc.5-SHA256SUMS.txt` (sem referência circular de hash neste arquivo) |

### Resíduos Reais de Volumes de Controle (CoolProp WASM Offline, tolerância `0.25%`)
| Arquitetura / Caso | `valid` | Resíduos principais medidos |
|---|---|---|
| `two_stage` Flash Tank (R717, `-32/38 °C`, 100 kW) | `true` | `flashTankEnergyErrorPct = 0.00%`, `flashPhaseMassErrorPct = 0.0388%`, `energyBalanceErrorPct = 1.83e-12%` |
| `two_stage_subcooler` Economizer (R717, `-32/38 °C`, 100 kW, nó `6v` presente) | `true` | `economizerEnergyErrorPct = 0.00%`, `mixingEnthalpyErrorPct = 3.84e-13%`, `energyBalanceErrorPct = 2.23e-12%` |
| `flooded` Evaporador Inundado (R717, `-20/35 °C`, n=3.0, 100 kW) | `true` | `separatorPhaseMassErrorPct = 0.0654%`, `separatorEnergyErrorPct = 3.96e-10%`, `evaporatorEnergyErrorPct = 2.84e-14%`, `pumpEnergyErrorPct = 5.67e-7%`, `energyBalanceErrorPct = 4.11e-14%` |
| `cascade` Cascata BT/AT (R744/R717, `-42/35 °C`, 90 kW) | `true` | `cascadeHxEnergyErrorPct = 0.00%`, `energyBalanceErrorPct = 0.00%`, `pressureRatio = null`, `specificWorkKJkg = null` |

### Correções Principais Consolidadas na `2.2.0-rc.5`
- **Cascata BT/AT**: esquemático mantém 8 nós (`1L–4L`, `1H–4H`), diagramas/tabelas separam circuitos BT e AT (4 estados físicos + `2sL`/`2sH` de referência isentrópica rotulados explicitamente como `4 estados (+ 2sL/2sH ref.)`), `cascadeHxEnergyErrorPct` e abordagem `ΔT` em `cascadeValid`, `pressureRatio: null` e `specificWorkKJkg: null` globais.
- **Dois estágios (flash tank)**: estado `6` bifásico explícito, `flashTankEnergyErrorPct` e `flashPhaseMassErrorPct` em `valid`, caminhos auxiliares P-h separados (`1→2`, `2→3`, `3→4→5`, `5→6`, `6→3`, `6→7`, `7→8`, `8→1`).
- **Economizer (`two_stage_subcooler`)**: estado explícito `6v` adicionado em `solveCycle()`, topologia SVG (`p_eco_inj`), tabela e diagrama P-h; `economizerEnergyErrorPct` e `mixingEnthalpyErrorPct` em `valid`; caminhos auxiliares incluindo mistura adiabática `2+6v→3`.
- **Evaporador inundado (`flooded`)**: verificações independentes de massa de fase com `x4`/`x7` reais e entalpias de bomba/evaporador/separador em `valid`; caminhos auxiliares separados.
- **Psicrometria**: ar seco `W=0`/`RH=0`, pressão atmosférica alinhada até `5000 m`, aquecimento sensível acima de `70 °C` sem corte silencioso (`allowExtrapolateT`), balanço real de entalpia da água na umidificação adiabática com `sensibleHeatRatio: null` (`N/A`).
- **Trocadores, avaliação, sazonal, secundários e câmara**: remoção de clamps silenciosos em efetividade e medições de campo; caminho transcrítico PT para R744 com diagnóstico explícito; rejeição de `solveCycle()` inválido e remoção de `Math.max(0.8, COP)` na análise sazonal; exposição de `effectiveConcentrationPct`/`effectiveTemperatureC` com `valid: false` fora de domínio em fluidos secundários; unificação de `operatingHoursPerDay` mín. `4 h/dia`, rejeição de `floorUValueWM2K` inválido e suporte opcional a `targetProductTempC` explícito na câmara frigorífica/transiente.
- **Referências**: adição de **Stoecker & Jabardo (2018), *Refrigeração industrial*, 3ª ed., Blucher, ISBN 9788521212645** (Caps. 2, 3, 7, 9, 11; URL verificada `https://www.blucher.com.br/refrigeracao-industrial_9788521212645`), sem cópia de figuras/tabelas ou equações inventadas.
- **Refinamento visual P-h (`ThermoChart.tsx`)**: correção de colisão de rótulos `2sL/2L`, `2sH/2H`, `2/3` e `1` detectada na inspeção visual real, com deslocamento direcional e halo sutil de fundo.

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `ph-two-stage-flash.png`: caminhos auxiliares distintos (`5→6`, `6→7`, `7→8`, `6→3`, `2→3`), setas e estados `1–8` nítidos.
- `ph-economizer-6v.png`: nós `6` e `6v` explícitos, mistura `6v→3` e rótulo `3` deslocado sem colisão com `2`.
- `ph-flooded.png`: elevação de bomba `5→6`, recirculação `5→4→7`, separação `7→1` e todos os rótulos `1–7` legíveis.
- `ph-cascade-bt.png`: circuito BT isolado com `1L`, `2sL`, `2L`, `3L`, `4L` sem sobreposição.
- `ph-cascade-at.png`: circuito AT isolado com `1H`, `2sH`, `2H`, `3H`, `4H` sem sobreposição.
- `about-dialog-fallback.png`: diálogo Sobre exibindo `Isobar 2.2.0-rc.5`, `CoolProp 8.0.1dev Offline` e `localStorage (fallback secundário)`.

### Itens Pendentes de Validação Manual
- Validação de `isobar.desktop` via `desktop-file-validate` (ferramenta ausente no container Linux de build).
- Verificação de arquivos rastreados/ignorados no Git via `git status --short`, `git status --short --ignored` e `git ls-files` (diretório `.git/` ausente no container local).
- Instalação/execução real do AppImage via **Gear Lever** / **WebKitGTK** em distribuição Linux desktop.
- Instalação offline real do PWA em navegador desktop/mobile servido via HTTPS.
- Teste real de leitura do QR Code Pix em aplicativo bancário.
- Execução remota dos workflows `.github/workflows/ci.yml`, `preview-appimage.yml` e `release.yml` em `ubuntu-22.04` no GitHub Actions (após autorização para sincronizar o repositório).

---

## 2. Histórico — Isobar `2.2.0-rc.4` — Auditoria Científica, Consistência dos Modelos, Validações Estritas e Transparência (2026-12-26)

### Resumo de Comandos Executados
| Verificação | Comando | Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Aprovado** (0 erros) |
| ESLint | `npm run lint` | **Aprovado** (0 erros, 0 avisos — 4 avisos `no-useless-assignment` corrigidos durante esta rodada) |
| Testes unitários / integração | `npm test` | **Aprovado** (65/65 testes em 13 suítes, incluindo 5 novas suítes científicas: `heatExchangers.test.ts`, `evaluation.test.ts`, `coldRoomLoad.test.ts`, `secondaryFluids.test.ts`, `systemAnalysis.test.ts`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Aprovado** |
| Build Web PWA | `npm run build:web` | **Aprovado** (Workbox precache de 190 entradas / 15082.69 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Aprovado** (9/9 testes em Chromium headless — corrigido erro real encontrado na rodada 1 ao alternar de R134a para arquitetura Transcrítica, que exibia `NaN °C`, `r_p BT/AT` e banner falso de motor aproximado) |
| Compilação C endurecida (`isobar-webview.c`) | `appimage/build-appimage.sh` (`-Wall -Wextra -Werror`) | **Aprovado** (0 avisos) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` | **Aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9099768 bytes, runtime=944632 bytes, SHA-256 `057bd5aa805450397d4282c4e61b263979dbc7d302cba89a33961da16e80d80d`, `--appimage-extract` OK, `X-AppImage-Version=2.2.0-rc.4`) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | Registrada em `.appimage-out/Isobar-2.2.0-rc.4-SHA256SUMS.txt` (sem referência circular de hash neste arquivo) |

### Correções Principais Consolidadas na `2.2.0-rc.4`
- **Refrigerantes e GWP**: fonte única `GWP_METHODOLOGY_SOURCE = 'IPCC AR4 (100 anos)'`, nota metodológica visível em UI e PDF, reconciliação do texto de `R1234yf` (AR4: 4; AR5/AR6: < 1).
- **Fluidos secundários**: correlações polinomiais explicitadas na UI como modelo aproximado (não Helmholtz EOS), entradas validadas via `RangeError` e métricas hidráulicas anuláveis (`null`) sem pisos silenciosos.
- **Psicrometria**: fallback renomeado para `'arden_buck_ideal_gas'`, mistura supersaturada com equilíbrio úmido e condensação estimada, resíduo energético reportado na UI e sem corte silencioso acima de 70 °C.
- **Trocadores de calor**: fator de incrustação (`foulingResistanceM2KW`) configurável com padrões TEMA/ASHRAE, inversão exata por bissecção de Incropera & DeWitt eq. 11.32 em fluxo cruzado não misturado e invalidação explícita (`null`) em pinch/direção/congelamento.
- **Avaliação operacional**: remoção da ponderação arbitrária `0.65/0.35`, separação explícita de `η_is,P` e `η_is,h`, alertas para divergência `> 12 p.p.` e eficiências `> 100%`, e rotulagem de economia preliminar (`±35%–50%`).
- **Câmara frigorífica e transiente**: validação de domínio sem fallback silencioso, `U_piso` distinto de `U_par/teto` e verificação automática de convergência numérica (`Δt` vs `Δt/2`).
- **Ciclos frigoríficos**: `classifyCycleRegime()` centralizado com `SUBCRITICAL_MARGIN_K = 1.5`, resíduos de massa/energia nas 7 arquiteturas, métricas BT/AT separadas na cascata (`pressureRatio` e `specificWorkKJkg` globais `null`), tratamento explícito de troca para R744 na interface ao selecionar Transcrítico, e `isApproximate: false` / KPIs `—` em entradas inválidas.
- **Topologia SVG e Workflows**: parser `parseSvgPolyline` restrito a `M`/`L`/`m`/`l`, validação explícita de `pipeId` em `validateTopology()`, permissões mínimas por job em `release.yml` (`contents: read` global, `contents: write` em `release-linux`, `pages: write` / `id-token: write` em `deploy-pages`) e `preview-appimage.yml`.

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `about-dialog-fallback.png`: diálogo Sobre exibindo `Isobar 2.2.0-rc.4`, motor `CoolProp 8.0.1dev Offline` e `localStorage (fallback secundário)`.
- `schematic-transcritical-detailed-light.png`: ciclo CO₂ transcrítico com todos os 4 estados reais (`0°/2649`, `117°/9500`, `40°/9500`, `-10°/2649`) e potências corretas (`Q̇gc 42.8 kW`, `Ẇ 17.0 kW`, `Q̇o 25.0 kW`).
- `schematic-cascade-overview-light.png`: circuitos BT/AT completamente isolados (`1L..4L` e `1H..4H`) na Visão geral.
- `schematic-flooded-overview-light.png`: malha de recirculação `1..7` integralmente fechada na Visão geral.

### Itens Pendentes de Validação Manual
- Validação de `isobar.desktop` via `desktop-file-validate` (ferramenta ausente no container Linux de build).
- Verificação de arquivos rastreados/ignorados no Git via `git status --short`, `git status --short --ignored` e `git ls-files` (diretório `.git/` ausente no container local).
- Instalação/execução real do AppImage via **Gear Lever** / **WebKitGTK** em distribuição Linux desktop.
- Instalação offline real do PWA em navegador desktop/mobile servido via HTTPS.
- Teste real de leitura do QR Code Pix em aplicativo bancário.
- Execução remota dos workflows `.github/workflows/ci.yml`, `preview-appimage.yml` e `release.yml` em `ubuntu-22.04` no GitHub Actions (após autorização para sincronizar o repositório).

---

## 2. Histórico — Isobar `2.2.0-rc.3` — Completude dos Circuitos na Visão Geral, Ubuntu 22.04 e Scanner GLIBC Completo (2026-12-25)

### Resumo de Comandos Executados
| Verificação | Comando | Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Aprovado** (0 erros) |
| ESLint | `npm run lint` | **Aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Aprovado** (47/47 testes, incluindo `validateOverviewCompleteness` nas 7 arquiteturas, verificação de `overviewRequired`/`detailOnly` e `thermalLinks`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Aprovado** |
| Build Web PWA | `npm run build:web` | **Aprovado** (Workbox precache de 191 entradas / 15047.23 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Aprovado** (9/9 testes em Chromium headless, com asserções em Visão geral neutra para Flooded, Two-Stage, Economizer, IHX e Cascade em claro/escuro) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` | **Aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, 9087480 bytes, runtime=944632 bytes, `--appimage-extract` validado com 42 licenças) |
| Scanner ELF/GLIBC ampliado | `appimage/build-appimage.sh` | **Aprovado**: `appimage/runtime-x86_64` (OK — estático/PIE sem símbolos dinâmicos GLIBC), `AppDir/usr/bin/isobar-server` (OK — máx. `GLIBC_2.34`), `AppDir/usr/bin/isobar-webview` (OK — máx. `GLIBC_2.34`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Aprovado** (160 arquivos, 0 violações de exclusão, SHA-256 idêntico entre execuções; checksums em `.appimage-out/Isobar-2.2.0-rc.3-SHA256SUMS.txt`) |

### Correções Estruturais na Visão Geral Neutra (sem etapa selecionada)
- **Evaporador Inundado (`flooded`)**: restaurados `p_evap_sep` e nós `5, 6, 7` como `overviewVisible: true, overviewRequired: true` (recirculação `5 → Bomba → 6 → Evap. Inund. → 7 → Separador` integralmente fechada).
- **Dois Estágios (`two_stage`)**: restaurados `p_clt_ic`, `p_ic_vlp` e nós `2, 6, 7` como `overviewVisible: true, overviewRequired: true`.
- **Dois Estágios com Economizer (`two_stage_subcooler`)**: restaurados `valve_bleed`, `p_eco_tap`, `p_eco_bleed_in`, `p_eco_inj` e nós `6, 7` como `overviewVisible: true, overviewRequired: true`.
- **Acoplamentos térmicos (`thermalLinks`)**: agora renderizados **acima** do fundo dos trocadores (`ihx`, `two_stage_subcooler`, `cascade`) com chevrons laterais em ambos os modos (Visão geral e Detalhada), evitando colisão com os rótulos e comprovando troca térmica sem mistura.
- **Marcadores mantidos como `detailOnly`**: apenas `1a`/`3b` (`ihx`) e `2` (`two_stage_subcooler`), sem desconectar qualquer equipamento ou tubulação.

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- Visão geral neutra (claro) das **7 arquiteturas**: `schematic-single-overview-light.png`, `schematic-ihx-overview-light.png`, `schematic-two_stage-overview-light.png`, `schematic-two_stage_subcooler-overview-light.png`, `schematic-cascade-overview-light.png`, `schematic-flooded-overview-light.png`, `schematic-transcritical-overview-light.png`.
- Visão geral neutra (escuro): `schematic-flooded-overview-dark.png`, `schematic-two_stage-overview-dark.png`, `schematic-two_stage_subcooler-overview-dark.png`.
- Visão detalhada (claro): `schematic-ihx-detailed-light.png`, `schematic-two_stage-detailed-light.png`, `schematic-two_stage_subcooler-detailed-light.png`, `schematic-cascade-detailed-light.png`, `schematic-flooded-detailed-light.png`.
- Fallback `localStorage` e versão: `about-dialog-fallback.png` exibindo `Isobar 2.2.0-rc.3`, `localStorage (fallback secundário)` e `Salvos (1)`.

### Itens Pendentes de Validação Manual
- Validação de `isobar.desktop` via `desktop-file-validate` (ferramenta ausente no container Linux de build).
- Verificação de arquivos rastreados/ignorados no Git via `git status --short`, `git status --short --ignored` e `git ls-files` (diretório `.git/` ausente no container local).
- Instalação/execução real do AppImage via **Gear Lever** / **WebKitGTK** em distribuição Linux desktop.
- Instalação offline real do PWA em navegador desktop/mobile servido via HTTPS.
- Teste real de leitura do QR Code Pix em aplicativo bancário.
- Execução remota dos workflows `.github/workflows/ci.yml`, `preview-appimage.yml` e `release.yml` em `ubuntu-22.04` no GitHub Actions (após autorização para sincronizar o repositório).

---

## 2. Histórico — Isobar `2.2.0-rc.2` — Integridade dos Esquemáticos, Concavidade do Ícone, Hover, Rolagem Independente e Endurecimento CI/GLIBC (2026-12-25)

### Resumo de Comandos Executados
| Verificação | Comando | Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Aprovado** (0 erros) |
| ESLint | `npm run lint` | **Aprovado** (0 erros, 0 avisos) |
| Testes unitários / integração | `npm test` | **Aprovado** (45/45 testes, incluindo 5 novos testes em `src/components/schematic/topology.test.ts` com validação real via CoolProp `solveCycle()`) |
| Auditoria de segurança (árvore completa) | `npm audit --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Auditoria de segurança (produção) | `npm audit --omit=dev --audit-level=high` | **Aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Aprovado** |
| Build Web PWA | `npm run build:web` | **Aprovado** (Workbox precache de 191 entradas / 15045.48 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Aprovado** (9/9 testes em Chromium headless) |
| Ícone termodinâmico P–h (fonte única) | `npm run icons` + `node scripts/build-icon-board.mjs` | **Aprovado** (`compressionCtrl: [390, 257]`, concavidade verificada contra curva isentrópica real CoolProp HEOS R134a + comparativo Antes × Depois) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` | **Aprovado** (ELF64 x86_64, `AI\x02`, `hsqs`, gate estrito `GLIBC <= 2.34` aprovado para `isobar-server` e `isobar-webview`, `--appimage-extract` validado) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Aprovado** (161 arquivos, SHA-256 idêntico entre execuções; checksums em `.appimage-out/Isobar-2.2.0-rc.2-SHA256SUMS.txt`) |

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `icon-review-board.png`: comparativo lado a lado `2.2.0-rc.1` (ctrl +16/+14) × `2.2.0-rc.2` (ctrl −16/−14) mais todos os tamanhos (`512`, `256`, `128`, `64`, `32`, `16`, `Maskable`, `Symbolic`) em fundo claro e escuro.
- `schematic-single-detailed-light.png`, `schematic-ihx-detailed-light.png`, `schematic-two_stage-detailed-light.png`, `schematic-two_stage_subcooler-detailed-light.png`, `schematic-cascade-detailed-light.png`, `schematic-flooded-detailed-light.png`, `schematic-transcritical-detailed-light.png`: todas as 7 arquiteturas com portas exatamente conectadas, estado `1` do Inundado sobre `p_sep_comp` e todos os 8 nós da Cascata (`1L..4L` e `1H..4H`) visíveis sem ocultação silenciosa.
- `schematic-flooded-overview-step-evap.png`: comprovação de que `6→7 Evap.` na `Visão geral` exibe e destaca `p_evap_sep` e nó `7`.
- `adwselect-hover-dark.png`, `controls-strip-light.png`, `controls-strip-dark.png`, `btn-pin-active-hover-dark.png`, `btn-saved-open-hover-light.png`: contraste claro de hover, estado ativo roxo (`Fixar Referência`) e estado aberto azul (`Salvos`) sem disparar ações ao passar o cursor; correção do `z-index` da barra lateral no desktop (`lg:z-auto`) para que cliques externos fechem popovers corretamente e do `z-40` do botão `Salvos` acima do próprio backdrop.
- `layout-independent-scroll-1440x900.png` e `layout-mobile-drawer-390x844.png`: rolagem independente entre barra lateral e painel principal no desktop e gaveta mobile funcional com rolagem interna.
- `about-dialog-fallback.png`: diálogo Sobre exibindo `Isobar 2.2.0-rc.2`, `localStorage (fallback secundário)` sem caminhos `~/.config/isobar`, e `Salvos (1)` preservado após recarregamento.
- `pdf-cycles-p01.png`, `pdf-cycles-p02.png`, `pdf-cycles-p03.png`, `pdf-psychro-p01.png`: páginas renderizadas via Ghostscript (`DejaVuSans` embutida) após correção das larguras proporcionais / quebra em 2 linhas na tabela (`Bifásico (x = 31.7%)` completo) e eliminação do título órfão da seção 3.

### Itens Pendentes de Validação Manual
- Validação de `isobar.desktop` via `desktop-file-validate` (ferramenta ausente no container Linux de build).
- Verificação de arquivos rastreados no Git via `git status` / `git ls-files` (diretório `.git/` ausente no container local).
- Instalação/execução real do AppImage via **Gear Lever** / **WebKitGTK** em distribuição Linux desktop (ex.: Bazzite/Fedora/Ubuntu).
- Instalação offline real do PWA em navegador desktop/mobile servido via HTTPS.
- Teste real de leitura do QR Code Pix em aplicativo bancário.
- Execução remota dos workflows `.github/workflows/ci.yml`, `preview-appimage.yml` e `release.yml` no GitHub Actions (após autorização para sincronizar o repositório).

---

## 2. Histórico — Isobar `2.2.0-rc.1` (2026-12-24)

### Resumo de Comandos Executados (rc.1)
| Verificação | Comando | Resultado real |
|---|---|---|
| TypeScript | `npm run typecheck` | **Aprovado** (0 erros) |
| ESLint | `npm run lint` | **Aprovado** (0 erros, 0 avisos — apenas anotações explícitas para `coolpropTick` documentadas) |
| Testes unitários / integração | `npm test` | **Aprovado** (40/40 testes, incluindo `webAdapter.test.ts` e `pdfRichText.test.ts`) |
| Auditoria de segurança (produção) | `npm audit --omit=dev` | **Aprovado** (0 vulnerabilidades) |
| Build Desktop offline | `npm run build:desktop` | **Aprovado** |
| Build Web PWA | `npm run build:web` | **Aprovado** (Workbox precache de 191 entradas / 15035.57 KiB) |
| Testes E2E Playwright | `npm run test:e2e` | **Aprovado** (7/7 testes em Chromium headless) |
| Re-teste E2E (ajustes finos de âncoras IHX/Economizer) | `npx playwright test -g "All 7 architectures"` | **Aprovado** (1/1) |
| Ícone termodinâmico P–h (fonte única) | `npm run icons` + `scripts/build-icon-board.mjs` | **Aprovado** (asserções geométricas + prancha visual inspecionada) |
| Empacotamento AppImage Type 2 | `npm run package:appimage` | **Aprovado** (`9.083.384 bytes`, GLIBC máx. `2.34`, `--appimage-extract` OK, `X-AppImage-Version=2.2.0-rc.1`) |
| Reprodutibilidade do `source.zip` | `npm run package:source` (2×) | **Aprovado** (160 arquivos, `6230.6 KiB`, SHA-256 idêntico entre execuções) |

### Checksum do AppImage gerado
- `Isobar-2.2.0-rc.1-x86_64.AppImage`: `1c07d50bb4b68fdef967c6009bda356f6cdd78fd3d1d698d6d78797d343fb00f`
- O checksum atualizado do `Isobar-2.2.0-rc.1-source.zip` encontra-se em `.appimage-out/Isobar-2.2.0-rc.1-SHA256SUMS.txt` (não incluído aqui para evitar referência circular de hash).

### Evidências Visuais Inspecionadas (`.playwright-cli/evidence/`)
- `icon-review-board.png`: ícone P–h em `512`, `256`, `128`, `64`, `32`, `16`, `Maskable` e `Symbolic` sobre fundos claro e escuro.
- `adwselect-hover-light.png` e `adwselect-hover-dark.png`: separação visual clara entre opção selecionada e opção em hover sem alterar o valor selecionado.
- `schematic-ihx-detailed-dark.png`, `schematic-two_stage-detailed-light.png`, `schematic-two_stage_subcooler-detailed-light.png`, `schematic-cascade-detailed-light.png`, `schematic-flooded-detailed-light.png`: todas as arquiteturas sem sobreposição de rótulos e com diferença estrutural real entre `Visão geral` e `Visão detalhada`.
- `schematic-single-flow-step.png`: destaque de processo (`1→2 Comp.`) em `Seguir o fluxo` com ΔT, ΔP e Δh sincronizado com `ThermoChart` e tabela.
- `about-dialog.png` e `about-dialog-fallback.png`: exibição fiel de XDG no modo desktop e `localStorage (fallback secundário)` sem caminhos Linux quando IndexedDB/API estão indisponíveis.
- `pdf-page-1.png`, `pdf-page-2.png`, `pdf-page-3.png`: renderização via Ghostscript do PDF gerado (`DejaVuSans` embutida) confirmando subscritos/sobrescritos reais na linha de base.

### Itens Pendentes de Validação Manual
- Validação de `isobar.desktop` via `desktop-file-validate` (ferramenta ausente no container Linux de build).
- Instalação/execução real do AppImage via **Gear Lever** / **WebKitGTK** em distribuição Linux desktop (ex.: Bazzite/Fedora/Ubuntu).
- Instalação offline real do PWA em navegador desktop/mobile servido via HTTPS.
- Teste real de leitura do QR Code Pix em aplicativo bancário.
- Execução do workflow `.github/workflows/ci.yml` no GitHub Actions (após autorização para sincronizar o repositório).

---

## 2. Histórico — Isobar `2.1.2-rc.2` (2026-12-07 / 2026-12-24)

Mantido apenas para rastreabilidade histórica. Consulte `CHANGELOG.md` para o registro completo das versões anteriores.
