# Histórico de Alterações — Isobar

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
