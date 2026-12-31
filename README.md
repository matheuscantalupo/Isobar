# Isobar

**Suíte livre de engenharia de refrigeração e termodinâmica aplicada**

[![Versão](https://img.shields.io/badge/vers%C3%A3o-2.2.0--rc.9%20%28RC%29-2d6cdf)](#acesse-o-isobar)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-34a853)](./LICENSE)
[![Plataformas](https://img.shields.io/badge/plataformas-Linux%20AppImage%20%7C%20Web%20PWA-555)](#acesse-o-isobar)
[![Offline-first](https://img.shields.io/badge/arquitetura-offline--first-0f766e)](#recursos)

O **Isobar** é um aplicativo técnico e acadêmico de código aberto desenvolvido para engenheiros, projetistas, técnicos, professores e estudantes de refrigeração e climatização (HVAC/R). Reúne cálculo termofísico de alta precisão (**CoolProp `8.0.1dev` WebAssembly**), análise de ciclos frigoríficos, diagramas interativos, esquemáticos topológicos, psicrometria, trocadores de calor, tubulações, carga térmica e geração de relatórios técnicos em PDF — com arquitetura **offline-first**, persistência local, sem telemetria e sem serviços pagos.

---

## Acesse o Isobar

O **Isobar `2.2.0-rc.9`** *(Release Candidate)* está disponível em duas modalidades de distribuição:

### Isobar Web / PWA

- **Endereço público:** [`https://isobar.matheus-cantalupo.workers.dev/`](https://isobar.matheus-cantalupo.workers.dev/)
- **[Acessar Isobar Web](https://isobar.matheus-cantalupo.workers.dev/)**

Versão Web instalável, com interface responsiva e funcionamento offline após o carregamento inicial dos recursos necessários.

Pode ser utilizada diretamente no navegador ou instalada como aplicativo (PWA) em navegadores compatíveis, com persistência local de cenários e preferências (IndexedDB, com fallback para `localStorage`).

### Isobar Desktop para Linux

- **Formato:** Linux **AppImage Type 2** (`x86_64`, compatível com `glibc >= 2.34`)
- **Página de Releases:** [`https://github.com/matheuscantalupo/Isobar/releases`](https://github.com/matheuscantalupo/Isobar/releases)

Os pacotes de distribuição para desktop Linux são disponibilizados na página de Releases do repositório. Também é possível compilar o AppImage localmente seguindo [`BUILD.md`](./BUILD.md).

### Versão e modalidades de distribuição

| Modalidade | Versão | Perfil |
| --- | --- | --- |
| **Linux AppImage Type 2 (`x86_64`)** | `2.2.0-rc.9` *(Release Candidate)* | Execução local em desktop Linux com todos os recursos necessários incorporados ao pacote e persistência em diretórios XDG. |
| **Web PWA (navegador)** | `2.2.0-rc.9` *(Release Candidate)* | Disponível em [`isobar.matheus-cantalupo.workers.dev`](https://isobar.matheus-cantalupo.workers.dev/) via Cloudflare Workers Builds com Static Assets (caminho-base `/`), além de manter suporte ao build com caminho-base `/Isobar/`. |

- **Repositório:** [`matheuscantalupo/Isobar`](https://github.com/matheuscantalupo/Isobar)
- **Licença do projeto:** [MIT](./LICENSE) — bibliotecas e recursos de terceiros mantêm suas licenças originais em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) e [`licenses/`](./licenses/)

---

## Capturas de tela

Capturas reais da interface do Isobar `2.2.0-rc.9` em execução (1440 × 900, tema claro, dados calculados localmente pelo CoolProp em WebAssembly).

### Visão geral e ciclo frigorífico

![Visão geral do Isobar exibindo o módulo Ciclos Frigoríficos, navegação lateral, KPIs e esquemático](docs/screenshots/01-visao-geral.png)
*Visão geral da interface principal com navegação por módulos, indicadores de desempenho (COP, potência, vazão e descarga), controles de regime e esquemático interativo.*

![Ciclo frigorífico de dois estágios com economizer configurado em R717](docs/screenshots/02-ciclo-frigorifico.png)
*Ciclo de dois estágios com subresfriador/economizer em R717 (NH₃), destacando estados intermediários (`6`, `6v`), potências individuais dos compressores e setas direcionais do escoamento.*

### Diagramas termodinâmicos e psicrometria

![Diagrama log(P)-h de ciclo de um estágio em R134a com curvas de propriedade e marcador isentrópico 2s](docs/screenshots/03-diagramas-termodinamicos.png)
*Diagrama `log(P)–h` interativo com isotermas, isentrópicas, linhas de título, setas de direção dos processos e marcador em losango da compressão isentrópica ideal (`2s`).*

![Módulo de psicrometria exibindo serpentina de resfriamento e desumidificação na carta ASHRAE](docs/screenshots/04-psicrometria.png)
*Carta psicrométrica ASHRAE com simulação de serpentina (resfriamento e desumidificação), ponto de orvalho do aparato (ADP), condensado drenado e verificação do resíduo energético.*

### Trocadores de calor e relatórios técnicos

![Módulo de trocadores de calor com perfil térmico contracorrente e fluido zeotrópico R449A](docs/screenshots/05-trocadores-de-calor.png)
*Dimensionamento por LMTD e ε-NTU com fluido zeotrópico (R449A), fator de incrustação configurável, indicação de glide térmico e diagrama de orientação contracorrente.*

![Janela de exportação de relatório técnico em PDF com seções configuráveis](docs/screenshots/06-relatorios-tecnicos.png)
*Exportação offline de relatórios técnicos em PDF (com fontes DejaVu Sans Unicode), permitindo personalizar título, identificação de projeto, notas técnicas e seções incluídas.*

---

## Recursos

O Isobar organiza suas ferramentas em **12 módulos** agrupados em três áreas:

- **Propriedades termofísicas e CoolProp offline:** motor `CoolProp 8.0.1dev` em WebAssembly com suporte a 22 fluidos refrigerantes (HEOS e misturas zeotrópicas VLE), validação explícita de domínio de saturação, unidades SI/IP, base manométrica/absoluta e referenciais entálpicos (`IIR`/`ASHRAE`).
- **Ciclos frigoríficos e arquiteturas de sistemas:** 7 arquiteturas modeladas — 1 estágio simples, 1 estágio com trocador interno (IHX), 2 estágios com *flash tank*, 2 estágios com economizer/subresfriador, cascata BT/AT, evaporador inundado (bomba) e CO₂ transcrítico (*gas cooler*) — além de comparação e *retrofit* de fluidos e balanços de massa e energia independentes.
- **Diagramas termodinâmicos `log(P)–h` e `T–s`:** explorador interativo com zoom/pan, isotermas, isentrópicas, curvas de título, estados reais e referências isentrópicas ideais em losango, setas direcionais sem colisões e tabelas de saturação e estado único.
- **Esquemáticos topológicos interativos:** modos **Visão geral** e **Visão detalhada**, rastreador **Seguir o fluxo**, seleção e *hover* independentes sincronizados entre esquemático, diagrama e tabela, potências individuais por equipamento e destaque de estados.
- **Psicrometria e processos do ar:** carta ASHRAE baseada em CoolProp `HAPropsSI`, cálculo de estado do ar úmido, mistura de fluxos, serpentina (ADP/BF), aquecimento sensível e umidificação adiabática com reporte de condensado e resíduo energético.
- **Trocadores de calor:** dimensionamento de evaporadores, condensadores e trocadores a placas pelos métodos LMTD e ε-NTU, com fator de incrustação, detecção de *pinch*, tratamento de *glide* zeotrópico e perfil térmico normalizado em fluxo contracorrente ou cruzado.
- **Tubulações, fluidos secundários e análise térmica:** seleção de bitolas (Darcy-Weisbach/Haaland), verificação preliminar de arraste de óleo em *risers*, propriedades aproximadas de água/glicóis/salmouras, dimensionamento `Kv`/`Cv` de válvulas de expansão, estimativa de carga de fluido, conversor de unidades HVAC/R, carga térmica de câmaras, simulação transiente (*pull-down*), envelopes de compressores com análise energética sazonal e avaliação operacional em campo.
- **Relatórios técnicos e portabilidade de dados:** exportação offline de PDFs estruturados com suporte Unicode completo (`DejaVuSans`), exportação tabular em CSV (RFC 4180 CRLF) e exportação/importação JSON de cenários salvos.
- **Persistência local e funcionamento offline-first:**
  - **Linux AppImage:** execução local, com todos os recursos necessários (CoolProp WebAssembly, fontes, ícones e interface) incorporados ao pacote e gravação atômica pelo servidor nativo em C nos diretórios XDG (`~/.config/isobar/` e `~/.local/share/isobar/`).
  - **Web PWA:** recursos disponíveis offline após o carregamento inicial e armazenamento dos arquivos necessários pelo Service Worker (Workbox), com persistência local de dados e preferências em **IndexedDB** (migração e fallback para `localStorage`). Eventuais recursos que dependam de serviços externos (como links para repositórios ou páginas externas) requerem conexão.
- **Interface e experiência de uso:** design alinhado ao GNOME / Libadwaita com barra lateral recolhível, temas claro e escuro, navegação completa por teclado em seletores e controles deslizantes, notação científica offline (KaTeX), painel de referências bibliográficas e janela voluntária **Apoie o Isobar** (Pix gerado localmente).

---

## Instalação

### Linux AppImage Type 2 (`x86_64`)

O AppImage `2.2.0-rc.9` (Release Candidate) é gerado em ambiente `ubuntu-22.04` com compatibilidade verificada para `glibc >= 2.34`.

Os pacotes de pré-lançamento e versões futuras ficam centralizados em [Releases do Isobar no GitHub](https://github.com/matheuscantalupo/Isobar/releases). Também é possível compilar o AppImage localmente seguindo [`BUILD.md`](./BUILD.md).

#### Opção recomendada: Gear Lever
1. Baixe `Isobar-2.2.0-rc.9-x86_64.AppImage` e `Isobar-2.2.0-rc.9-SHA256SUMS.txt` em [Releases](https://github.com/matheuscantalupo/Isobar/releases) (ou utilize os artefatos gerados localmente em `.appimage-out/`).
2. (Opcional) Verifique a integridade:
   ```bash
   sha256sum -c Isobar-2.2.0-rc.9-SHA256SUMS.txt --ignore-missing
   ```
3. Abra o **Gear Lever**, arraste `Isobar-2.2.0-rc.9-x86_64.AppImage` para a janela e clique em **Move to app menu** / **Unlock**.
4. Inicie o **Isobar** pelo menu de aplicativos.

#### Execução direta pelo terminal
```bash
chmod +x Isobar-2.2.0-rc.9-x86_64.AppImage
./Isobar-2.2.0-rc.9-x86_64.AppImage
```

Se o sistema não possuir **FUSE2** (`libfuse2`), utilize:
```bash
./Isobar-2.2.0-rc.9-x86_64.AppImage --appimage-extract-and-run
```

#### Requisitos no Linux
- **Arquitetura:** `x86_64` com `glibc >= 2.34`
- **Interface gráfica:** `GTK 4 + WebKitGTK 6.0` (`libwebkitgtk-6.0-4`) ou `GTK 3 + WebKit2GTK` (`libwebkit2gtk-4.1-0`), ou navegador local instalado (Chromium, Chrome, Brave, Edge, Vivaldi, Firefox ou QtWebEngine)
- **Zero dependência de Node.js ou Python** em tempo de execução

### Web PWA (navegador)

Para usar imediatamente no navegador ou instalar como PWA em navegadores compatíveis, acesse:

**[Acessar Isobar Web](https://isobar.matheus-cantalupo.workers.dev/)** (`https://isobar.matheus-cantalupo.workers.dev/`)

Para compilar o bundle estático localmente em `dist-web/` (com manifesto web, ícones, fontes, `coolprop.wasm` e Service Worker **Workbox**), utilize o caminho-base adequado ao destino:

```bash
# Raiz / (Cloudflare Workers Builds com Static Assets via wrangler.jsonc)
bun run build:web:cloudflare

# Subcaminho /Isobar/ (compatibilidade com GitHub Pages)
bun run build:web
```

Após o primeiro carregamento em HTTPS, os recursos necessários ficam em cache para uso offline. Os cenários e preferências são persistidos localmente no navegador (**IndexedDB**, com fallback para `localStorage`).

---

## Utilização

1. **Escolha um módulo** na barra lateral (agrupados em *Termodinâmica*, *Componentes & Rede* e *Operação & Energia*) ou use os atalhos de teclado:
   - `Ctrl`/`Alt` + `1`–`9`, `0`, `-` — alterna entre os módulos
   - `Alt` + `C` — abre o **Comparador de Cenários**
   - `F9` — recolhe ou exibe a barra lateral no desktop
   - `Ctrl` + `P` — abre a janela **Exportar Relatório Técnico em PDF**
   - `?` ou `Ctrl` + `/` — exibe a lista de atalhos
2. **Ajuste unidades e referenciais** pelo botão no canto superior direito (`SI · IIR · bar(a)`).
3. **Explore os diagramas:** passe o cursor sobre estados ou curvas para leitura instantânea; clique em um ponto para fixar a seleção entre esquemático, gráfico e tabela; arraste no gráfico para ampliar (duplo clique restaura).
4. **Salve, compare e exporte:** fixe um cenário de referência, armazene cenários localmente em **Salvos**, compare alternativas no **Comparador de Cenários**, baixe tabelas em **CSV** ou gere um relatório completo em **PDF**.
5. **Consulte as bases científicas** no botão **Referências** no cabeçalho.

---

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [`BUILD.md`](./BUILD.md) | Requisitos de build, compilação `desktop`/`web`, geração do AppImage Type 2 e workflows CI |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Pré-requisitos, fluxo de contribuição, preservação científica e atualização de licenças |
| [`CHANGELOG.md`](./CHANGELOG.md) | Histórico detalhado de alterações até `2.2.0-rc.9` |
| [`TEST_REPORT.md`](./TEST_REPORT.md) | Relatório de verificações automatizadas, cobertura e itens pendentes de validação manual |
| [`SECURITY.md`](./SECURITY.md) | Arquitetura de segurança local e instruções para relato de vulnerabilidades |
| [`LICENSES.md`](./LICENSES.md) | Resumo do licenciamento do Isobar e dos componentes distribuídos |
| [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) | Inventário de bibliotecas, fontes, versões e licenças de terceiros |

---

## Compilação

Para o passo a passo completo, consulte [`BUILD.md`](./BUILD.md). Resumo dos comandos principais (Node.js `^22.12.0 || >=24.0.0`):

```bash
npm ci
npm run typecheck
npm run lint
npm run build:desktop        # bundle offline desktop (dist-desktop/)
bun run build:web            # bundle Web PWA (dist-web/, base /Isobar/)
bun run build:web:cloudflare # bundle Web PWA (dist-web/, base /)
npm run package:appimage     # AppImage Type 2 em .appimage-out/
npm run package:source       # pacote fonte reproduzível (.zip)
```

---

## Testes

As suítes automatizadas cobrem propriedades termofísicas (CoolProp), balanços de ciclos, psicrometria, trocadores de calor, tubulações, carga térmica, avaliação em campo, topologia SVG, setas direcionais, PDFs Unicode, Pix offline, fallback de persistência e segurança do servidor. Os testes de ponta a ponta utilizam Playwright em Chromium headless.

```bash
npm test          # testes unitários e de integração (17 suítes)
npm run test:e2e  # testes E2E Playwright (sobe o servidor automaticamente se necessário)
```

Resultados e limitações conhecidas — incluindo verificações que dependem de validação manual em desktop Linux real, HTTPS móvel e leitura bancária de Pix — estão documentados em [`TEST_REPORT.md`](./TEST_REPORT.md).

---

## Licenciamento

O código-fonte próprio do **Isobar** é software livre distribuído sob a **Licença MIT**, permitindo uso, modificação, cópia e redistribuição, inclusive para fins comerciais e acadêmicos, mantido o aviso de direitos autorais. Consulte [`LICENSE`](./LICENSE).

Bibliotecas, motores científicos (como **CoolProp**), fontes tipográficas (**IBM Plex Sans**, **JetBrains Mono**, **KaTeX** e **DejaVu Sans**), o runtime AppImage Type 2 e demais componentes de terceiros permanecem regidos por suas respectivas licenças originais, com textos integrais em [`licenses/`](./licenses/) (`42` arquivos) e inventário em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) e [`LICENSES.md`](./LICENSES.md).

---

## Contribuição

Contribuições são bem-vindas! Leia [`CONTRIBUTING.md`](./CONTRIBUTING.md) antes de abrir um *pull request*. Em resumo:

- Respeite a base científica dos cálculos e adicione testes para qualquer alteração física ou numérica.
- Mantenha a operação offline, sem telemetria e sem dependências pagas.
- Atualize os avisos em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) e [`licenses/`](./licenses/) ao adicionar novas dependências.

O aplicativo também inclui, de forma opcional e totalmente offline, a janela **Apoie o Isobar** (QR Code Pix estático gerado localmente) para quem desejar apoiar o desenvolvimento do projeto.
