# Avisos e Licenças de Terceiros — Isobar 2.1.1

Este documento registra todas as bibliotecas, motores científicos, fontes tipográficas e componentes de infraestrutura de terceiros utilizados na compilação, nos testes ou na distribuição do **Isobar 2.1.1**. Cada componente permanece regido exclusivamente por sua própria licença original.

---

## 1. Motor Termodinâmico e Científico (Empacotado Offline)

| Componente | Versão | Licença | Origem / Autores | Papel no Isobar |
| --- | --- | --- | --- | --- |
| **CoolProp** (`coolprop-node` / `coolprop.wasm`) | `1.1.0` (CoolProp `8.0.1dev` WASM) | **MIT** | Ian H. Bell, Jorrit Wronski, Sylvain Quoilin, Vincent Lemort; wrapper Node por Craig Zych (`https://coolprop.org/`) | Equações de estado multiparamétricas HEOS, equilíbrio VLE e ar úmido (`HAPropsSI`) offline |

---

## 2. Bibliotecas Frontend e Relatórios (Empacotadas no `dist/`)

| Pacote | Versão instalada | Licença | Autores / Origem | Uso |
| --- | --- | --- | --- | --- |
| `react` | `19.3.1` | **MIT** | Meta Platforms, Inc. e colaboradores | Interface reativa |
| `react-dom` | `19.3.1` | **MIT** | Meta Platforms, Inc. e colaboradores | Renderização DOM |
| `katex` | `0.19.1` | **MIT** | Khan Academy e colaboradores | Renderização matemática offline |
| `jspdf` | `4.2.1` | **MIT** | James Hall / Parallax e colaboradores | Geração offline de relatórios PDF |
| `qrcode` | `1.5.4` | **MIT** | Ryan Day (`soldair`) | Geração offline de QR Code Pix (EMVCo/BCB) |
| `lucide-react` | `0.546.0` | **ISC** | Eric Fennis e colaboradores Lucide | Iconografia vetorial |
| `motion` | `12.43.0` | **MIT** | Matt Perry / Motion | Transições respeitando `prefers-reduced-motion` |

---

## 3. Tipografia Empacotada Offline (`dist/assets/`)

| Família / Pacote | Versão | Licença | Detentores de Direitos |
| --- | --- | --- | --- |
| `@fontsource/ibm-plex-sans` | `5.3.0` | **SIL OFL 1.1** | IBM Corp. (empacotamento Fontsource) |
| `@fontsource/jetbrains-mono` | `5.3.0` | **SIL OFL 1.1** | The JetBrains Mono Project Authors |
| Fontes do **KaTeX** (`katex/dist/fonts/*`) | `0.19.1` | **MIT** (distribuição KaTeX; glifos derivados Computer Modern / AMS) | Khan Academy / AMS / TeX |

Nenhuma fonte é carregada por CDN em tempo de execução; todos os arquivos `.woff2` são distribuídos localmente dentro do bundle offline.

---

## 4. Infraestrutura de Desenvolvimento, Build, Servidor Dev e Testes

| Pacote | Versão instalada | Licença | Autores / Origem | Escopo |
| --- | --- | --- | --- | --- |
| `vite` | `8.4.1` | **MIT** | Evan You e colaboradores | Empacotador de build (`dist/`) |
| `@vitejs/plugin-react` | `6.3.1` | **MIT** | Evan You e colaboradores | Plugin React para Vite |
| `tailwindcss` / `@tailwindcss/vite` | `4.3.5` | **MIT** | Tailwind Labs | Estilização CSS utilitária |
| `autoprefixer` | `10.7.1` | **MIT** | Andrey Sitnik e colaboradores | Pós-processamento CSS |
| `esbuild` | `0.25.12` | **MIT** | Evan Wallace | Transpilação rápida (build) |
| `typescript` | `7.0.2` | **Apache-2.0** | Microsoft Corporation | Verificação de tipos (`tsc --noEmit`) |
| `tsx` | `4.23.15` | **MIT** | Hiroki Osame | Execução TypeScript em dev/testes |
| `express` | `4.22.3` | **MIT** | TJ Holowaychuk / OpenJS | Servidor HTTP de desenvolvimento (`server.ts`) |
| `dotenv` | `17.4.2` | **BSD-2-Clause** | Scott Motte / dotenv | Utilitário de variáveis de ambiente (dev) |
| `jsqr` | `1.4.0` | **Apache-2.0** | Cosmo Wolfe | Decodificação QR em testes automatizados Pix |
| `pngjs` | `7.0.0` | **MIT** | Luke Page / Kuba Niegowski | Leitura PNG em testes automatizados Pix |
| `@google/genai` | `2.32.0` | **Apache-2.0** | Google LLC | Presente no manifesto do ambiente (`package.json`); **não é importado nem empacotado** pelo Isobar |
| `@types/express` | `4.17.25` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/katex` | `0.16.8` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/node` | `22.20.7` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/pngjs` | `6.0.5` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/qrcode` | `1.5.6` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/react` | `19.3.3` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |
| `@types/react-dom` | `19.3.0` | **MIT** | DefinitelyTyped | Definições TypeScript (dev) |

---

## 5. Empacotamento AppImage e Bibliotecas Dinâmicas do Sistema Linux

| Componente | Licença | Observação |
| --- | --- | --- |
| **AppImageKit Type 2 Runtime** (`appimage/runtime-x86_64`) | **MIT** | Binário pré-compilado oficial do projeto AppImage para montagem SquashFS + execução do `AppRun`. |
| **AppStream Metadata** (`isobar.appdata.xml`) | **CC0-1.0** (`<metadata_license>`) | Metadado descritivo conforme especificação freedesktop AppStream. |
| **glibc (`libc.so.6`)** | **LGPL-2.1-or-later** | Ligada dinamicamente pelo sistema operacional hospedeiro aos binários nativos `isobar-server` e `isobar-webview`. |
| **GTK 4 / GTK 3 & WebKitGTK (`libwebkitgtk-6.0` / `libwebkit2gtk-4.1`)** | **LGPL-2.1 / BSD** | Carregadas dinamicamente via `dlopen()` em tempo de execução pelo `isobar-webview` quando disponíveis no sistema do usuário (ou substituídas pelo navegador local instalado). |

---

## 6. Resumo das Obrigações de Redistribuição

- Para componentes **MIT**, **ISC** e **BSD-2-Clause**: preservar os avisos de copyright e o texto integral das permissões no código-fonte e na documentação empacotada (`usr/share/doc/isobar/`).
- Para componentes **Apache-2.0** (`typescript`, `jsqr`, `@google/genai`): preservar atribuições e arquivo de licença no pacote de fontes (`node_modules` não é redistribuído no AppImage nem no `source.zip`; referências mantidas aqui e nos respectivos repositórios upstream).
- Para fontes sob **SIL OFL 1.1** (`IBM Plex Sans`, `JetBrains Mono`): distribuição permitida sem custo, inclusive embutida no bundle offline, desde que os nomes reservados das fontes não sejam alterados e a licença OFL 1.1 permaneça acompanhada nos créditos.
