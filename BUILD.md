# Guia de Compilação e Empacotamento — Isobar 2.2.0-rc.9

Este documento descreve como compilar o **Isobar 2.2.0-rc.8** para **Linux AppImage Type 2** (`dist-desktop/`) e **Web PWA** (`dist-web/`), executar a suíte de testes e gerar os pacotes reproduzíveis.

---

## 1. Ambiente e Ferramentas Exigidas (Build)

- **Sistema operacional alvo (AppImage):** Linux `x86_64`
- **Node.js:** `^22.12.0 || >=24.0.0` (testado no CI com `26.x` e `24.x`)
- **Compilador C:** `gcc` (C11/POSIX e `-pthread`) + `glibc` / `libc6-dev`
- **Empacotamento AppImage Type 2 (obrigatório um dos seguintes):**
  - `appimagetool` + `appimage/runtime-x86_64`, **ou**
  - `mksquashfs` (`squashfs-tools`) + `appimage/runtime-x86_64`, **ou**
  - `python3` (somente em tempo de build) + `appimage/make_squashfs.py` + `appimage/runtime-x86_64`

> Em tempo de execução no usuário final, Node.js e Python **não** são necessários.

---

## 2. Instalação Reproduzível das Dependências JS

```bash
npm ci
```

*(Alternativamente, com Bun: `bun install --frozen-lockfile` utilizando o `bun.lock` sincronizado.)*

---

## 3. Verificação de Tipagem, Lint, Auditoria e Testes

```bash
# 1. Verificação estrita de tipos TypeScript (strict: true)
npm run typecheck

# 2. Análise estática ESLint (flat config)
npm run lint

# 3. Suíte automatizada completa (inclui topologia, física, Pix, PDF, fallback e segurança)
npm test

# 4. Auditoria completa e auditoria de produção
npm audit --audit-level=high
npm audit --omit=dev --audit-level=high
```

O comando `npm test` executa:
- `src/thermo/thermo.test.ts` — CoolProp WASM, ciclos, fluidos secundários, psicrometria, trocadores, tubulações, carga térmica e persistência XDG.
- `src/thermo/cyclesPhysics.test.ts` — todas as 7 arquiteturas, `equipmentPowers`, curvas reais `isentropicPaths` (`s = cte`), separação de potências do ciclo inundado, `frictionFactorHaaland` laminar `64/Re` + `RangeError`, validação unificada de psicrometria, CSV RFC 4180 CRLF e validação/deduplicação de importação de cenários.
- `src/components/schematic/topology.test.ts` — portas de equipamentos, continuidade geométrica `≤ 1` unidade SVG, IDs únicos, alinhamento 1:1 com `solveCycle()` (CoolProp), isolamento do cascata e completude física dos circuitos em Visão geral neutra (`validateOverviewCompleteness`).
- `src/utils/pixBrCode.test.ts` — EMVCo/BCB BR Code, `CRC16-CCITT`, decodificação real do QR Code PNG via `jsQR` + `pngjs` e validação KaTeX offline.
- `src/platform/webAdapter.test.ts` — fallback real para `localStorage` e tratamento de falha de gravação/cota.
- `src/reports/pdfRichText.test.ts` — composição de subscritos/sobrescritos e símbolos científicos nos PDFs.
- `tests/isobarServer.test.ts` — compilação isolada de `appimage/isobar-server.c`, `PATH=""`, `127.0.0.1`, travessia de diretório, symlinks, XDG v1/v2 e `SIGTERM`.
- `tests/expressSecurity.test.ts` — `127.0.0.1` padrão, bloqueio DNS rebinding (`Host`), proteção `Origin`/`Sec-Fetch-Site`/`Content-Type`, token administrativo e confinamento de downloads.

---

## 4. Ícones Determinísticos (Opcional — já versionados)

```bash
npm run icons
```

Executa `scripts/generate-icons.mjs` (rasterizador SDF supersampled com `pngjs`, sem dependências nativas como `rsvg-convert`/`PIL`) a partir dos SVGs mestres em `public/`, atualizando os PNGs de PWA (`public/apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`) e hicolor do AppImage (`16`–`512`).

---

## 5. Build Dual: Desktop Offline (`dist-desktop/`) e Web PWA (`dist-web/`)

```bash
# Bundle desktop offline (base '/', outDir 'dist-desktop', PWA desabilitado)
npm run build:desktop

# Bundle Web PWA para GitHub Pages (base '/Isobar/', outDir 'dist-web', Workbox sw.js + manifest)
npm run build:web
```

Ambos incluem `IBM Plex Sans`, `JetBrains Mono`, fontes do `KaTeX`, `DejaVuSans.ttf`/`DejaVuSans-Bold.ttf` (Unicode completo em PDFs offline) e `wasm/coolprop.wasm` (`8.9 MB`; limite de precache Workbox configurado em `12 MiB`).

---

## 6. Compilação dos Binários Nativos e AppImage Type 2

```bash
npm run package:appimage
```

O script `appimage/build-appimage.sh`:
1. Reutiliza `dist-desktop/` pré-compilado (ou executa `npm run build:desktop` se ausente).
2. Monta `.appimage-out/AppDir/` com `AppRun`, `isobar.desktop` (`X-AppImage-Version` sincronizado com `package.json`), ícones, `isobar.appdata.xml`, documentação, `licenses/` (`42` arquivos) e bundle offline.
3. Compila `isobar-server.c` e `isobar-webview.c` e varre por cabeçalho `\x7fELF` **todos** os arquivos do `AppDir` mais o `appimage/runtime-x86_64` externo via `objdump -T` (e `objdump -f` para estáticos), falhando se qualquer símbolo exceder `GLIBC_2.34`.
4. Gera `.appimage-out/Isobar-2.2.0-rc.8-x86_64.AppImage` estritamente no formato Type 2 e valida ELF64 x86_64 + `AI\x02` + superbloco SquashFS `hsqs`.

---

## 7. Pacote Fonte Reproduzível e Checksums

```bash
npm run package:source
```

Gera `.appimage-out/Isobar-2.2.0-rc.8-source.zip` de forma determinística (versão lida de `package.json`, excluindo `dist-desktop`, `dist-web`, `dev-dist`, `coverage`, `playwright-report`, `test-results`). Para gerar o manifesto consolidado:

```bash
(cd .appimage-out && sha256sum Isobar-2.2.0-rc.8-x86_64.AppImage Isobar-2.2.0-rc.8-source.zip > Isobar-2.2.0-rc.8-SHA256SUMS.txt)
```

---

## 8. Workflows GitHub Actions

Todos os workflows de build/AppImage estão padronizados em `ubuntu-22.04` (com nota de migração antes da descontinuação do runner pelo GitHub Actions):

- **`.github/workflows/ci.yml`** — verificação contínua sem upload de artifacts (Node `26.x` e `24.x`).
- **`.github/workflows/preview-appimage.yml`** — disparo manual (`workflow_dispatch`) em `ubuntu-22.04` publicando pré-release rascunho `preview-<sha>` (`GLIBC <= 2.34`).
- **`.github/workflows/release.yml`** — disparo em tags `v*` compatíveis com `package.json`; publica GitHub Pages somente se `vars.ENABLE_PAGES == 'true'`.

---

## 9. Variáveis de Ambiente (`server.ts`)

Consulte [`.env.example`](./.env.example). Por padrão o servidor vincula-se somente a `127.0.0.1`. Para acionar builds administrativos em desenvolvimento, defina `ISOBAR_ADMIN_TOKEN`.
