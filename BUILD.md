# Guia de Compilação e Empacotamento — Isobar 2.2.0-rc.9

Este documento descreve como compilar o **Isobar 2.2.0-rc.9** para **Linux AppImage Type 2** (`dist-desktop/`) e **Web PWA** (`dist-web/`), executar a suíte de testes e gerar os pacotes reproduzíveis.

> Os nomes de versão e comandos abaixo correspondem ao `package.json` atual (`2.2.0-rc.9`, Release Candidate). Referências históricas a versões anteriores permanecem preservadas em [`CHANGELOG.md`](./CHANGELOG.md) e [`TEST_REPORT.md`](./TEST_REPORT.md).

---

## 1. Ambiente e Ferramentas Exigidas (Build)

- **Sistema operacional alvo (AppImage):** Linux `x86_64`
- **Node.js:** `^22.12.0 || >=24.0.0` (conforme `engines.node` em `package.json`; testado no CI em `26.x` e `24.x`)
- **Compilador C:** `gcc` (C11/POSIX e `-pthread`) + `glibc` / `libc6-dev`
- **Ferramenta ELF:** `objdump` (`binutils`) — exigida por `appimage/build-appimage.sh` para validar `GLIBC <= 2.34`
- **Empacotamento AppImage Type 2 (um dos seguintes):**
  - `appimagetool` + `appimage/runtime-x86_64`, **ou**
  - `mksquashfs` (`squashfs-tools`) + `appimage/runtime-x86_64`, **ou**
  - `python3` (somente em tempo de build) + `appimage/make_squashfs.py` + `appimage/runtime-x86_64`

> Em tempo de execução no computador do usuário final, Node.js e Python **não** são necessários no AppImage.

---

## 2. Instalação Reproduzível das Dependências JS

```bash
npm ci
```

*(O `package-lock.json` inclui os `optionalDependencies` multiplataforma para compatibilidade com `npm` 10 e 11.)*

### Overrides restritos de segurança (`package.json`)

Para eliminar vulnerabilidades transitivas sem downgrade incompatível de `wrangler` (mantido em `4.x`) ou `vite-plugin-pwa` (mantido em `2.x`), `package.json` declara dois `overrides` estritamente escopados:

- **`miniflare.ws: "^8.23.4"`** — substitui `ws@8.23.1` fixado por `miniflare@5.20261217.1` (vulnerabilidades **altas** `GHSA-rx28-c24h-x234`, `GHSA-w7p6-25gg-jppr`, `GHSA-8862-65x6-997w` e `GHSA-25qv-j4h4-x525`). **Quando remover:** quando uma nova versão de `wrangler`/`miniflare` passar a declarar `ws >= 8.23.4` diretamente.
- **`workbox-build.glob: "^15.0.14"`** — atualiza `glob` (único uso em `workbox-build@7.4.1`: `globSync` em `build/lib/get-file-details.js`) da linha `11.1.0` para `15.0.20`, corrigindo as vulnerabilidades **moderadas/baixa** de `glob` (`GHSA-3g3m-2fjr-6pw4`, `GHSA-ph72-6gx5-m2gq`, `GHSA-w4g8-mp59-hhc3`) e trazendo `minimatch@11.0.31` (corrigindo `GHSA-g3hv-75wg-m249` e `GHSA-c859-jr93-m5j4`). **Quando remover:** quando `vite-plugin-pwa`/`workbox-build` passar a declarar `glob >= 15.0.14` (e `minimatch >= 11.0.8`).

---

## 3. Verificação de Tipagem, Lint, Auditoria e Testes

```bash
# 1. Verificação estrita de tipos TypeScript (tsc --noEmit)
npm run typecheck

# 2. Análise estática ESLint (flat config)
npm run lint

# 3. Suíte automatizada completa (17 arquivos de teste)
npm test

# 4. Auditoria de segurança (árvore completa e somente produção)
npm audit --audit-level=high
npm audit --omit=dev --audit-level=high

# 5. Testes ponta a ponta em Chromium headless (opcional no desenvolvimento local)
npm run test:e2e
```

O comando `npm test` executa as **17 suítes** declaradas em `package.json`:
- **Termodinâmica e propriedades:** `src/thermo/thermo.test.ts`, `src/thermo/refrigerants.test.ts`, `src/thermo/cyclesPhysics.test.ts`, `src/thermo/psychrometrics.test.ts`, `src/thermo/heatExchangers.test.ts`, `src/thermo/piping.test.ts`, `src/thermo/evaluation.test.ts`, `src/thermo/coldRoomLoad.test.ts`, `src/thermo/secondaryFluids.test.ts`, `src/thermo/systemAnalysis.test.ts`.
- **Diagramas e esquemáticos:** `src/components/schematic/topology.test.ts`, `src/components/diagram/flowArrows.test.ts`.
- **Utilitários, plataforma e relatórios:** `src/utils/pixBrCode.test.ts`, `src/platform/webAdapter.test.ts`, `src/reports/pdfRichText.test.ts`.
- **Servidores e segurança:** `tests/isobarServer.test.ts`, `tests/expressSecurity.test.ts`.

O comando `npm run test:e2e` usa o `playwright.config.ts`, que inicia automaticamente `NODE_ENV=development DISABLE_HMR=true npm start` em `http://127.0.0.1:3000` (ou reaproveita um servidor já ativo). Para executar o Chromium no Playwright pela primeira vez em uma máquina limpa: `npx playwright install --with-deps chromium`.

---

## 4. Ícones Determinísticos (Opcional — já versionados)

```bash
npm run icons
```

Executa `scripts/generate-icons.mjs` (rasterizador determinístico com `pngjs`, sem dependências nativas externas) a partir dos SVGs mestres em `public/`, atualizando os PNGs de PWA (`public/apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`) e hicolor do AppImage.

---

## 5. Build Dual: Desktop Offline (`dist-desktop/`) e Web PWA (`dist-web/`)

Os alvos compartilham o mesmo código-fonte e se diferenciam pelas variáveis `APP_TARGET` e `APP_BASE_PATH` lidas por `vite.config.ts`:

```bash
# Bundle desktop offline (base '/', outDir 'dist-desktop/', PWA desabilitado)
npm run build:desktop

# Bundle Web PWA para GitHub Pages / subcaminho tradicional (base '/Isobar/', outDir 'dist-web/')
bun run build:web

# Bundle Web PWA para Cloudflare Workers Builds / raiz de domínio (base '/', outDir 'dist-web/')
bun run build:web:cloudflare
```

| Script | `APP_TARGET` | `APP_BASE_PATH` | Diretório de saída | `base` efetivo | Manifesto e Service Worker | Destino |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run build` | indefinido | — | `dist/` | `/` | Habilitados | Build padrão / preview local |
| `npm run build:desktop` | `desktop` | — | `dist-desktop/` | `/` | Desabilitados | Conteúdo offline embutido no AppImage Type 2 |
| `bun run build:web` *(ou `npm run build:web`)* | `web` | padrão (`/Isobar/`) | `dist-web/` | `/Isobar/` | Habilitados (Workbox) | GitHub Pages (subcaminho `/Isobar/`) |
| `bun run build:web:cloudflare` | `web` | `/` | `dist-web/` | `/` | Habilitados (Workbox) | Cloudflare Workers Builds com Static Assets (raiz `/`) |

Todos os builds empacotam localmente `IBM Plex Sans`, `JetBrains Mono`, fontes `KaTeX`, `DejaVuSans.ttf` / `DejaVuSans-Bold.ttf` (suporte Unicode offline nos PDFs) e `wasm/coolprop.wasm`. Na modalidade `web`, o limite de precache do Workbox é `12 MiB` para incluir o módulo WebAssembly.

### Destino Web 1 — GitHub Pages

- **Comando:** `bun run build:web` *(também disponível como `npm run build:web`)*
- **Diretório de saída:** `dist-web/`
- **Caminho-base:** `/Isobar/`

Esse alvo preserva a compatibilidade com o caminho de publicação tradicional do repositório no GitHub (`/Isobar/`), gerando manifesto, ícones, fontes e `navigateFallback` prefixados com `/Isobar/`.

### Destino Web 2 — Cloudflare Workers Builds (Static Assets)

- **Endereço público de produção:** [`https://isobar.matheus-cantalupo.workers.dev/`](https://isobar.matheus-cantalupo.workers.dev/)
- **Comando de compilação:** `bun run build:web:cloudflare`
- **Diretório de saída:** `dist-web/`
- **Caminho-base:** `/`
- **Comando de implantação:** `npx wrangler deploy`
- **Comando de pré-visualização:** `npx wrangler preview`
- **Arquivo de configuração:** [`wrangler.jsonc`](./wrangler.jsonc)

A configuração utiliza **Cloudflare Workers Builds com Static Assets** apontando para `./dist-web` (sem Worker de backend, sem API e sem `main`), com roteamento SPA (`not_found_handling: "single-page-application"`).

A integração da Cloudflare Workers Builds é independente do **GitHub Actions** (descrito na seção 8): novas atualizações enviadas à branch `main` podem disparar automaticamente a compilação e a implantação de produção, conforme a configuração definida no painel da Cloudflare.

Para validar localmente o artefato estático sem publicar remotamente:

```bash
bun run build:web:cloudflare
npx wrangler deploy --dry-run
```

---

## 6. Compilação dos Binários Nativos e AppImage Type 2

```bash
npm run package:appimage
```

O script `appimage/build-appimage.sh`:
1. Reutiliza `dist-desktop/` pré-compilado (ou executa `npm run build:desktop` se ausente; use `REBUILD_DESKTOP=1` para forçar recompilação).
2. Monta `.appimage-out/AppDir/` com `AppRun`, `isobar.desktop` (`X-AppImage-Version` sincronizado com `package.json`), ícones, `isobar.appdata.xml`, documentação, `licenses/` (`42` arquivos) e o bundle offline (removendo eventuais anexos de `assets/aistudio`).
3. Compila `appimage/isobar-server.c` e `appimage/isobar-webview.c` com `-Wall -Wextra -Werror` e varre por cabeçalho `\x7fELF` todos os arquivos ELF em `AppDir` além de `appimage/runtime-x86_64` via `objdump -T` (e `objdump -f` para estáticos), interrompendo o build caso qualquer símbolo exceda `GLIBC_2.34`.
4. Gera `.appimage-out/Isobar-2.2.0-rc.9-x86_64.AppImage` no formato AppImage Type 2 (`appimagetool`, `mksquashfs` ou fallback `appimage/make_squashfs.py`) e valida cabeçalho ELF64 `x86_64`, assinatura `AI\x02` e superbloco SquashFS `hsqs`.

---

## 7. Pacote Fonte Reproduzível e Checksums

```bash
npm run package:source
```

Gera `.appimage-out/Isobar-2.2.0-rc.9-source.zip` de forma determinística (versão lida de `package.json`, timestamp fixo e exclusão de `node_modules`, `dist`, `dist-desktop`, `dist-web`, `dev-dist`, `coverage`, `.appimage-out`, `.playwright-cli`, `playwright-report`, `test-results` e arquivos temporários).

Para gerar e validar o manifesto de checksums:

```bash
(cd .appimage-out && sha256sum Isobar-2.2.0-rc.9-x86_64.AppImage Isobar-2.2.0-rc.9-source.zip > Isobar-2.2.0-rc.9-SHA256SUMS.txt)
(cd .appimage-out && sha256sum -c Isobar-2.2.0-rc.9-SHA256SUMS.txt)
```

---

## 8. Workflows GitHub Actions

Todos os workflows que compilam o AppImage são fixados em `ubuntu-22.04` para manter paridade `GLIBC <= 2.34`:

- **`.github/workflows/ci.yml`** — acionado em `push` (`main`, `release/**`) e `pull_request`, matriz Node.js `26.x` e `24.x`: executa `npm ci`, `npm audit` (completo e `--omit=dev`), `typecheck`, `lint`, `npm test`, `build:desktop`, `build:web`, reprodutibilidade dupla de `package:source`, e (no Node `26.x`) `test:e2e` com Playwright Chromium + empacotamento e extração de verificação do AppImage Type 2 (sem `upload-artifact`).
- **`.github/workflows/preview-appimage.yml`** — acionado manualmente (`workflow_dispatch`, Node `26.x`): executa a validação completa (incluindo `test:e2e`), gera AppImage, `source.zip` e `SHA256SUMS.txt`, e cria uma prévia em rascunho (`--draft --prerelease`) com tag `preview-<sha>`, com opção `prune_old_previews` para remover prévias anteriores. Não publica uma Release oficial.
- **`.github/workflows/release.yml`** — acionado por tags `v*` compatíveis com `package.json` (Node `26.x`): valida a tag, executa testes e empacotamento, cria a Release oficial em rascunho (`--draft`) com os três artefatos para conferência do mantenedor e publica o Web PWA no GitHub Pages **somente** quando a variável de repositório `ENABLE_PAGES` está habilitada (`vars.ENABLE_PAGES == 'true'`).

---

## 9. Scripts de Apoio e Variáveis de Ambiente (`server.ts`)

- `npm run dev` / `npm start` — inicia o servidor de desenvolvimento Express + Vite (`tsx server.ts`), vinculado por padrão a `127.0.0.1:3000`.
- `npm run preview` — pré-visualização local via Vite (`vite preview`).
- `npm run clean` — remove diretórios gerados (`dist`, `dist-desktop`, `dist-web`, `dev-dist`, `server.js`, `.appimage-out`).
- Variáveis de ambiente documentadas em [`.env.example`](./.env.example). Para acionar endpoints administrativos de build em desenvolvimento, defina `ISOBAR_ADMIN_TOKEN`.
