# Relatório de Testes e Verificação — Isobar 2.1.2-rc.2 (com Histórico)

Este relatório distingue objetivamente o que foi **executado e aprovado de forma automatizada** no **Release Candidate `2.1.2-rc.2`** daquilo que **não pôde ser executado no container** ou permanece **pendente de validação manual** pelo usuário. O registro histórico da versão anterior (`2.1.2-rc.1`) é preservado ao final.

---

## 1. Isobar `2.1.2-rc.2` (2026-12-07)

### 1.1 Verificações Estáticas, Dependências, Auditoria e Build
| Verificação | Comando / Ferramenta | Resultado |
| --- | --- | --- |
| Instalação limpa sem flags de contorno | `npm ci` (sem `--legacy-peer-deps`) | **Aprovado (`added 201 packages, audited 208 packages`, código 0)** |
| Árvore de dependências | `npm ls --depth=0` | **Aprovado (28 dependências de topo válidas, 0 ausentes/inválidas)** |
| Regeneração de `bun.lock` | `bun install --lockfile-only` (`Bun 1.4.5`) + `bun install --frozen-lockfile --dry-run` | **Aprovado (`name: "isobar"`, 288 pacotes resolvidos sem `react-example`)** |
| Auditoria de vulnerabilidades | `npm audit --omit=dev` e `npm audit` | **Aprovado (`0 vulnerabilities` em produção e dev)** |
| Conferência de licenças (`licenses/` vs `THIRD_PARTY_NOTICES.md`) | Script Node + `node_modules/*/package.json` | **Aprovado (`41` arquivos em `licenses/`, 36 versões/licenças conferidas, 0 ausentes)** |
| Tipagem estática TypeScript | `npm run lint` (`tsc --noEmit`) | **Aprovado (0 erros)** |
| Build offline de produção Vite | `npm run build` | **Aprovado (`dist/` gerado com fontes locais e `coolprop.wasm`)** |

### 1.2 Suíte Automatizada Completa (`npm test` — 24/24 aprovados)
- **`src/thermo/thermo.test.ts` (16 testes):**
  - CoolProp `8.0.1dev` WASM offline + matriz completa de 22 fluidos, paridade NIST (`R134a`, `R717`, `R744`, `R290`), misturas zeotrópicas VLE (`R407C`, `R448A`, `R449A`), inversões `P-T`/`P-h`/`P-s`, domo de saturação, ciclos 1/2 estágios, cascata e `CO₂` transcrítico, tubulações, psicrometria (`HAPropsSI`), fluidos secundários, trocadores LMTD/`ε`-NTU, carga térmica, simulação transiente, envelope de compressores, análise sazonal, avaliação em campo, unidades (`SI bar`/`kPa`, `IP`, `ASHRAE`/`IIR`) e persistência XDG isolada: **Aprovado (16/16)**.
- **`src/utils/pixBrCode.test.ts` (5 testes):**
  - EMVCo/BCB BR Code estático sem tag `54`, validação e rejeição por `CRC16-CCITT`, decodificação real do QR Code PNG via `jsQR` + `pngjs`, ausência de `_` em **Fundamentos & Referências**, renderização 100% válida em KaTeX offline e `formatSciPlainText`: **Aprovado (5/5)**.
- **`tests/isobarServer.test.ts` (1 suíte completa):**
  - Compilação isolada de `appimage/isobar-server.c` (`-Wall -Wextra -Werror`), inicialização com `PATH=""` (zero dependência de Node.js/Python), vínculo em `127.0.0.1`, porta efêmera (`0`) e erro claro em porta ocupada, MIME types, bloqueio contra travessia de diretório e symlinks, roundtrip XDG (`v1 -> v2`, `localStorage`, UTF-8, erro `413` e `500` controlado) e encerramento limpo com `SIGTERM`: **Aprovado**.
- **`tests/expressSecurity.test.ts` (2 testes integrados):**
  - `resolveBindHost()` retornando `127.0.0.1` por padrão, bloqueio de DNS rebinding (`Host: evil.attacker.example:3000` -> `403`), bloqueio de CSRF (`Origin` externa ou porta distinta -> `403`, `Sec-Fetch-Site: cross-site` em mutações e `/api/persistence/*` -> `403` com liberação controlada de `GET` em `/api/appimage/download`, `/api/source/download`, `/api/checksums/download`), exigência de `Content-Type: application/json` (`415`), CORS restrito à mesma origem (sem `*`), proteção por token administrativo em `POST /api/appimage/build` e `?rebuild=1` (`401`), e bloqueio total de rotas de build em `NODE_ENV=production` (`403`): **Aprovado (2/2)**.

### 1.3 Empacotamento Estrito Type 2, Pacote Fonte Reproduzível e Interface
- **`bash appimage/build-appimage.sh`:**
  - Compilação nativa de `isobar-server` e `isobar-webview` em C (`ELF 64-bit x86_64`), inclusão de `licenses/` completos (`41` arquivos) em `usr/share/doc/isobar/licenses/`, geração exclusiva Type 2 (sem fallback `tar.gz`), validação ELF64 x86_64 + magic `AI\x02` + superbloco SquashFS `hsqs` e extração via `--appimage-extract`: **Executado na geração dos artefatos rc.2**.
- **`npm run package:source` (2 execuções consecutivas) + `sha256sum -c Isobar-2.1.2-rc.2-SHA256SUMS.txt`:**
  - Verificação de determinismo byte a byte de `Isobar-2.1.2-rc.2-source.zip` e conferência de checksums: **Executado na geração dos artefatos rc.2**.
- **Verificação em navegador real (`playwright-cli` / Chromium Headless `1440×900`):**
  - Carregamento em `http://localhost:3000`, validação de `Isobar 2.1.2-rc.2` em **Sobre o Isobar** com links de download diretos na mesma origem e ausência de erros no console: **Executado após compilação**.

### 1.4 Limitações de Ambiente e Testes Pendentes (`2.1.2-rc.2`)
1. **Sincronização direta com GitHub a partir do container (Não executada no sandbox):**
   - O sandbox isolado não contém diretório `.git`, CLI `gh`, credenciais Git/SSH/PAT nem ferramenta de envio direto ao GitHub; portanto, o envio para `https://github.com/matheuscantalupo/Isobar` (branch `release/2.1.2-rc.2`) deve ser realizado pela integração GitHub do Google AI Studio ou localmente a partir do pacote fonte, preservando a Release rascunho `v2.1.1`.
2. **Abertura gráfica do `.AppImage` em sessão desktop Wayland/X11 e instalação no Gear Lever (Pendente de teste manual):**
   - O container de build é headless (sem compositor Wayland/X11 nem aplicativo Gear Lever instalado). A validação em desktop real (ex.: **Bazzite** com Gear Lever e `libwebkitgtk-6.0-4` / `libwebkit2gtk-4.1-0` ou navegador local) permanece pendente de execução pelo mantenedor.
3. **Leitura do QR Code Pix em aplicativo bancário conectado ao DICT (Pendente de teste manual):**
   - Embora o BR Code EMVCo/BCB e o CRC16 tenham sido validados por software e decodificação `jsQR`, a leitura real em aplicativo bancário conectado ao DICT deve ser confirmada manualmente antes da remoção do sufixo `-rc`.

---

## 2. Histórico — Isobar `2.1.2-rc.1` (2026-12-06)

- **Dependências & Auditoria:** `npm ci --ignore-scripts` sem `--legacy-peer-deps`, `npm audit` com 0 vulnerabilidades, `npm run lint` (`0` erros), `npm run build` aprovado.
- **Testes automatizados (`npm test`):** `24/24` aprovados (`thermo.test.ts` `16/16`, `pixBrCode.test.ts` `5/5`, `isobarServer.test.ts` aprovado, `expressSecurity.test.ts` `2/2`).
- **Artefatos e Navegador:** `Isobar-2.1.2-rc.1-x86_64.AppImage` (`8.096.248` bytes, Type 2 SquashFS validado) e `Isobar-2.1.2-rc.1-source.zip` (`5.305.204` bytes, reproduzível byte a byte) verificados com `sha256sum -c`; UI verificada no Chromium Headless `1440×900` com `0` erros no console.
