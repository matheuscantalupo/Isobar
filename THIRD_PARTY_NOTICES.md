# Avisos e Licenças de Terceiros — Isobar 2.2.0-rc.9

Este documento registra todas as bibliotecas diretas e transitivas empacotadas, motores científicos, fontes tipográficas e ferramentas de build/teste utilizadas pelo **Isobar 2.2.0-rc.9**. Cada componente permanece regido exclusivamente por sua própria licença original, cujo texto integral acompanha o código-fonte em [`licenses/`](./licenses/) e o AppImage em `usr/share/doc/isobar/licenses/`.

---

## 1. Motor Termodinâmico e Científico (Empacotado Offline)

| Componente | Versão | Licença | Origem / Autores | Texto Integral | Papel no Isobar |
| --- | --- | --- | --- | --- | --- |
| **CoolProp** (`public/wasm/coolprop.wasm` / `.js`) | `8.0.1dev` (WASM) | **MIT** | Ian H. Bell, Jorrit Wronski, Sylvain Quoilin, Vincent Lemort (`https://coolprop.org/`) | [`licenses/MIT-CoolProp.txt`](./licenses/MIT-CoolProp.txt) | Equações de estado multiparamétricas HEOS, VLE e ar úmido (`HAPropsSI`) offline |
| `coolprop-node` | `1.1.0` | **MIT** | Craig Zych | [`licenses/MIT-CoolProp-node.txt`](./licenses/MIT-CoolProp-node.txt) | Wrapper de execução Node para testes científicos (`src/thermo/thermo.test.ts`) |

---

## 2. Bibliotecas Frontend, Relatórios e Dependências Transitivas Empacotadas (`dist/`)

| Pacote | Versão instalada | Licença | Autores / Origem | Texto Integral | Uso |
| --- | --- | --- | --- | --- | --- |
| `react` | `19.3.1` | **MIT** | Meta Platforms, Inc. e colaboradores | [`licenses/MIT-React.txt`](./licenses/MIT-React.txt) | Interface reativa |
| `react-dom` | `19.3.1` | **MIT** | Meta Platforms, Inc. e colaboradores | [`licenses/MIT-ReactDOM.txt`](./licenses/MIT-ReactDOM.txt) | Renderização DOM |
| `scheduler` *(transitivo React)* | `0.28.0` | **MIT** | Meta Platforms, Inc. e colaboradores | [`licenses/MIT-Scheduler.txt`](./licenses/MIT-Scheduler.txt) | Escalonamento cooperativo do React |
| `katex` | `0.19.4` | **MIT** | Khan Academy e colaboradores | [`licenses/MIT-KaTeX.txt`](./licenses/MIT-KaTeX.txt) | Renderização matemática científica offline |
| `jspdf` | `4.2.1` | **MIT** | James Hall / yWorks GmbH / Parallax | [`licenses/MIT-jsPDF.txt`](./licenses/MIT-jsPDF.txt) | Geração offline de relatórios técnicos PDF |
| `@babel/runtime` *(transitivo jsPDF)* | `7.29.17` | **MIT** | Sebastian McKenzie e colaboradores Babel | [`licenses/MIT-BabelRuntime.txt`](./licenses/MIT-BabelRuntime.txt) | Helpers auxiliares empacotados no jsPDF |
| `fflate` *(transitivo jsPDF)* | `0.8.3` | **MIT** | Arjun Barrett | [`licenses/MIT-fflate.txt`](./licenses/MIT-fflate.txt) | Compressão DEFLATE em relatórios PDF |
| `fast-png` *(transitivo jsPDF)* | `6.4.0` | **MIT** | Michaël Zasso | [`licenses/MIT-fast-png.txt`](./licenses/MIT-fast-png.txt) | Codificação/decodificação PNG para gráficos em PDF |
| `iobuffer` *(transitivo fast-png)* | `5.4.0` | **MIT** | Michaël Zasso | [`licenses/MIT-iobuffer.txt`](./licenses/MIT-iobuffer.txt) | Manipulação de buffers binários |
| `pako` *(transitivo fast-png/jsPDF)* | `2.2.0` | **MIT AND Zlib** | Vitaly Puzrin, Andrei Tuputcyn; Jean-loup Gailly, Mark Adler | [`licenses/MIT-and-Zlib-pako.txt`](./licenses/MIT-and-Zlib-pako.txt) | Port zlib em JavaScript para streams PNG/PDF |
| `dompurify` *(opcional empacotado jsPDF)* | `3.5.1` | **MPL-2.0 OR Apache-2.0** | Mario Heiderich / Cure53 | [`licenses/Apache-2.0-or-MPL-2.0-DOMPurify.txt`](./licenses/Apache-2.0-or-MPL-2.0-DOMPurify.txt) e [`licenses/MPL-2.0-DOMPurify.txt`](./licenses/MPL-2.0-DOMPurify.txt) | Sanitização HTML auxiliar do jsPDF (`purify.es`) |
| `html2canvas` *(opcional empacotado jsPDF)* | `1.4.1` | **MIT** | Niklas von Hertzen | [`licenses/MIT-html2canvas.txt`](./licenses/MIT-html2canvas.txt) | Rasterização DOM opcional no jsPDF |
| `canvg` *(opcional jsPDF)* | `3.0.11` | **MIT** | Gabe Lerner e colaboradores | [`licenses/MIT-canvg.txt`](./licenses/MIT-canvg.txt) | Suporte opcional SVG do jsPDF |
| `qrcode` | `1.5.4` | **MIT** | Ryan Day (`soldair`) | [`licenses/MIT-qrcode.txt`](./licenses/MIT-qrcode.txt) | Geração offline do QR Code Pix (EMVCo/BCB) |
| `dijkstrajs` *(transitivo qrcode)* | `1.0.3` | **MIT** | Project Dijkstra / colaboradores | [`licenses/MIT-dijkstrajs.txt`](./licenses/MIT-dijkstrajs.txt) | Segmentação ótima para codificação QR |
| `lucide-react` | `0.546.0` | **ISC** | Cole Bemis (Feather) / Eric Fennis e colaboradores Lucide | [`licenses/ISC-LucideReact.txt`](./licenses/ISC-LucideReact.txt) | Iconografia vetorial da interface |
| `motion` | `12.43.0` | **MIT** | Motion B.V. (Matt Perry) | [`licenses/MIT-Motion.txt`](./licenses/MIT-Motion.txt) | Transições respeitando `prefers-reduced-motion` |
| `framer-motion` *(transitivo motion)* | `12.43.0` | **MIT** | Framer B.V. | [`licenses/MIT-FramerMotion.txt`](./licenses/MIT-FramerMotion.txt) | Núcleo de animação |
| `motion-dom` *(transitivo motion)* | `12.43.0` | **MIT** | Motion B.V. | [`licenses/MIT-MotionDom.txt`](./licenses/MIT-MotionDom.txt) | Camada DOM do Motion |
| `motion-utils` *(transitivo motion)* | `12.39.0` | **MIT** | Motion B.V. | [`licenses/MIT-MotionUtils.txt`](./licenses/MIT-MotionUtils.txt) | Utilitários do Motion |
| `tslib` *(transitivo motion)* | `2.9.1` | **0BSD** | Microsoft Corporation | [`licenses/0BSD-tslib.txt`](./licenses/0BSD-tslib.txt) | Helpers TypeScript em runtime |

---

## 3. Tipografia Empacotada Offline (`dist/assets/`)

| Família / Pacote | Versão | Licença | Detentores de Direitos | Texto Integral |
| --- | --- | --- | --- | --- |
| `@fontsource/ibm-plex-sans` | `5.3.0` | **SIL OFL 1.1** | IBM Corp. (empacotamento Fontsource) | [`licenses/OFL-1.1-IBM-Plex-Sans.txt`](./licenses/OFL-1.1-IBM-Plex-Sans.txt) |
| `@fontsource/jetbrains-mono` | `5.3.0` | **SIL OFL 1.1** | The JetBrains Mono Project Authors | [`licenses/OFL-1.1-JetBrains-Mono.txt`](./licenses/OFL-1.1-JetBrains-Mono.txt) |
| Fontes do **KaTeX** (`katex/dist/fonts/*`) | `0.19.4` | **MIT** | Khan Academy / AMS / TeX | [`licenses/MIT-KaTeX.txt`](./licenses/MIT-KaTeX.txt) |
| **DejaVu Sans** (`public/fonts/DejaVuSans.ttf`, `DejaVuSans-Bold.ttf`) | sistema | **Bitstream Vera / DejaVu (Domínio Público + MIT-like)** | Bitstream Inc. / DejaVu Fonts Project | [`licenses/DejaVu-Fonts-LICENSE.txt`](./licenses/DejaVu-Fonts-LICENSE.txt) |

Nenhuma fonte é carregada por CDN em tempo de execução; todos os arquivos `.woff2` e `.ttf` (para suporte Unicode completo em PDFs offline via `jsPDF`) são distribuídos localmente dentro do bundle offline e precacheados pelo Service Worker na versão Web PWA.

---

## 4. Ferramentas de Desenvolvimento, Build, Servidor Dev e Testes

| Pacote | Versão instalada | Licença | Autores / Origem | Texto Integral | Escopo |
| --- | --- | --- | --- | --- | --- |
| `vite` | `8.4.6` | **MIT** | Evan You e colaboradores | [`licenses/MIT-Vite.txt`](./licenses/MIT-Vite.txt) | Empacotador de build (`dist/`, `dist-desktop/`, `dist-web/`) e texto de dependências embutidas do Vite |
| `@vitejs/plugin-react` | `6.4.0` | **MIT** | Evan You e colaboradores | [`licenses/MIT-VitePluginReact.txt`](./licenses/MIT-VitePluginReact.txt) | Plugin React para Vite |
| `vite-plugin-pwa` | `2.0.0` | **MIT** | Anthony Fu e colaboradores | — | Geração do Web App Manifest e Service Worker Workbox (alvo `web` PWA) |
| `wrangler` | `4.177.0` | **MIT OR Apache-2.0** | Cloudflare, Inc. (`https://github.com/cloudflare/workers-sdk`) | — | CLI de validação e empacotamento para Cloudflare Workers Builds com Static Assets (devDependency; não embutida nos bundles finais) |
| `tailwindcss` | `4.3.5` | **MIT** | Tailwind Labs, Inc. | [`licenses/MIT-TailwindCSS.txt`](./licenses/MIT-TailwindCSS.txt) | Framework CSS utilitário (build-time) |
| `@tailwindcss/vite` | `4.3.5` | **MIT** | Tailwind Labs, Inc. | [`licenses/MIT-TailwindCSSVite.txt`](./licenses/MIT-TailwindCSSVite.txt) | Integração Tailwind + Vite |
| `lightningcss` *(transitivo Tailwind)* | `1.33.0` | **MPL-2.0** | Devon Govett / Parcel Contributors | [`licenses/MPL-2.0-LightningCSS.txt`](./licenses/MPL-2.0-LightningCSS.txt) | Compilador/minificador CSS usado exclusivamente em tempo de build |
| `autoprefixer` | `10.7.1` | **MIT** | Andrey Sitnik e colaboradores | [`licenses/MIT-Autoprefixer.txt`](./licenses/MIT-Autoprefixer.txt) | Pós-processamento CSS |
| `esbuild` | `0.28.2` | **MIT** | Evan Wallace | [`licenses/MIT-esbuild.txt`](./licenses/MIT-esbuild.txt) | Transpilação rápida (compatível com `vite@8.4.6`) |
| `typescript` | `5.8.3` | **Apache-2.0** | Microsoft Corporation | [`licenses/Apache-2.0-TypeScript.txt`](./licenses/Apache-2.0-TypeScript.txt) e [`licenses/NOTICE-TypeScript.txt`](./licenses/NOTICE-TypeScript.txt) | Verificação estrita de tipos (`npm run typecheck` / `tsc --noEmit`) e compatibilidade `typescript-eslint` |
| `eslint` / `@eslint/js` / `typescript-eslint` / `eslint-plugin-react-hooks` / `globals` | `10.17.0` / `10.0.1` / `8.77.0` / `7.1.1` / `17.15.1` | **MIT** | ESLint Team / typescript-eslint / Meta | — | Análise estática (`npm run lint`) |
| `tsx` | `4.23.16` | **MIT** | Hiroki Osame | [`licenses/MIT-tsx.txt`](./licenses/MIT-tsx.txt) | Execução TypeScript em dev/testes |
| `express` | `4.22.3` | **MIT** | TJ Holowaychuk / OpenJS | [`licenses/MIT-Express.txt`](./licenses/MIT-Express.txt) | Servidor HTTP de desenvolvimento (`server.ts`) |
| `jsqr` | `1.4.0` | **Apache-2.0** | Cosmo Wolfe | [`licenses/Apache-2.0-jsQR.txt`](./licenses/Apache-2.0-jsQR.txt) | Decodificação QR em testes automatizados Pix |
| `pngjs` | `7.0.0` | **MIT** | Luke Page / Kuba Niegowski | [`licenses/MIT-pngjs.txt`](./licenses/MIT-pngjs.txt) | Leitura PNG em testes automatizados Pix e geração determinística de ícones (`scripts/generate-icons.mjs`) |
| `@types/*` (`express`, `katex`, `node`, `pngjs`, `qrcode`, `react`, `react-dom`) | ver `package-lock.json` | **MIT** | DefinitelyTyped | — | Definições de tipos TypeScript (build/typecheck) |

---

## 5. Empacotamento AppImage e Bibliotecas Dinâmicas do Sistema Linux

| Componente | Licença | Texto / Referência | Observação |
| --- | --- | --- | --- |
| **AppImage Type 2 Runtime** (`appimage/runtime-x86_64`) | **MIT** | [`licenses/MIT-AppImage-Runtime.txt`](./licenses/MIT-AppImage-Runtime.txt) | Runtime oficial AppImage Type 2 para montagem SquashFS e execução do `AppRun`. |
| **AppStream Metadata** (`isobar.appdata.xml`) | **CC0-1.0** (`<metadata_license>`) | Definida no cabeçalho XML | Metadado descritivo conforme especificação freedesktop AppStream. |
| **glibc (`libc.so.6`)** | **LGPL-2.1-or-later** | Biblioteca do sistema hospedeiro | Ligada dinamicamente aos binários nativos `isobar-server` e `isobar-webview` (símbolos até `GLIBC_2.34`). |
| **GTK 4 / GTK 3 & WebKitGTK (`libwebkitgtk-6.0` / `libwebkit2gtk-4.1`)** | **LGPL-2.1 / BSD** | Bibliotecas do sistema hospedeiro | Carregadas dinamicamente via `dlopen()` em tempo de execução pelo `isobar-webview` quando disponíveis (ou substituídas pelo navegador local instalado). |

---

## 6. Resumo das Obrigações de Redistribuição

- Para componentes **MIT**, **ISC**, **Zlib** e **0BSD**: os avisos de copyright e textos integrais das permissões acompanham este repositório em [`licenses/`](./licenses/) (`42` arquivos) e são incluídos no AppImage em `usr/share/doc/isobar/licenses/`.
- Para componentes **Apache-2.0** (`typescript`, `jsqr`) e **MPL-2.0 OR Apache-2.0** (`dompurify`, redistribuído sob termos preservados em ambos os arquivos): os textos completos acompanham em [`licenses/`](./licenses/) e em `usr/share/doc/isobar/licenses/` dentro do AppImage.
- Para **`lightningcss` (`MPL-2.0`)**: usada exclusivamente em tempo de build para compilar o CSS estático sem redistribuição binária no AppImage; seu texto integral consta em [`licenses/MPL-2.0-LightningCSS.txt`](./licenses/MPL-2.0-LightningCSS.txt).
- Para fontes sob **SIL OFL 1.1** (`IBM Plex Sans`, `JetBrains Mono`) e **DejaVu Sans** (`DejaVu-Fonts-LICENSE.txt`): distribuição permitida sem custo, inclusive embutida no bundle offline, preservando nomes reservados e os textos integrais em [`licenses/`](./licenses/).
