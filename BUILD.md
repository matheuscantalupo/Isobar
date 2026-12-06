# Guia de Compilação e Empacotamento — Isobar 2.1.2-rc.1

Este documento descreve como compilar o **Isobar 2.1.2-rc.1** a partir do código-fonte (`Isobar-2.1.2-rc.1-source.zip`), executar a suíte de testes e gerar o pacote distribuível `Isobar-2.1.2-rc.1-x86_64.AppImage`.

---

## 1. Ambiente e Ferramentas Exigidas (Build)

- **Sistema operacional alvo:** Linux `x86_64`
- **Node.js:** `>= 20.19.0` (linha `20.x`) ou `>= 22.12.0` (linha `22.x`+), conforme exigência do `vite@8.4.1` (`^20.19.0 || >=22.12.0`)
- **Compilador C:** `gcc` (compatível com C11/POSIX e `-pthread`)
- **Biblioteca C padrão:** `glibc` + cabeçalhos de desenvolvimento (`libc6-dev`)
- **Empacotamento AppImage Type 2 (obrigatório um dos seguintes):**
  - `appimagetool` + `appimage/runtime-x86_64`, **ou**
  - `mksquashfs` (`squashfs-tools`) + `appimage/runtime-x86_64`, **ou**
  - `python3` (somente em tempo de build) + `appimage/make_squashfs.py` + `appimage/runtime-x86_64`

> **Nota importante:** O fallback antigo `runtime.c` + `tar.gz` foi **removido**. Se nenhuma ferramenta SquashFS estiver disponível, o script falhará explicitamente indicando as dependências ausentes. Em tempo de execução no usuário final, Node.js e Python **não** são necessários.

---

## 2. Instalação Reproduzível das Dependências JS

```bash
npm ci
```

A incompatibilidade anterior entre `vite@8.4.1` e `esbuild` foi corrigida (`esbuild@^0.28.0`), e os pacotes não utilizados (`@google/genai`, `dotenv`) foram removidos. Não é necessário utilizar `--legacy-peer-deps`.

*(Alternativamente, para quem utiliza Bun: `bun install --frozen-lockfile` utilizando o `bun.lock` sincronizado.)*

---

## 3. Verificação de Tipagem, Segurança e Suíte de Testes

```bash
# 1. Verificação estática TypeScript (frontend + servidor + testes)
npm run lint

# 2. Suíte automatizada completa (termodinâmica, Pix BR Code, servidor C, segurança Express)
npm test

# 3. Auditoria de vulnerabilidades conhecidas
npm audit
```

O comando `npm test` executa:
- `src/thermo/thermo.test.ts` — CoolProp WASM, ciclos de 1 e 2 estágios, cascata, líquido bombeado, transcrítico `CO₂`, fluidos secundários, psicrometria, trocadores, tubulações, carga térmica e persistência XDG.
- `src/utils/pixBrCode.test.ts` — EMVCo/BCB BR Code, `CRC16-CCITT`, decodificação real do QR Code PNG com `jsQR` + `pngjs` e validação KaTeX offline.
- `tests/isobarServer.test.ts` — compilação isolada de `appimage/isobar-server.c`, inicialização com `PATH=""`, vínculo estrito em `127.0.0.1`, travessia de diretório, symlinks, XDG v1/v2 e `SIGTERM`.
- `tests/expressSecurity.test.ts` — validação de endereço padrão `127.0.0.1`, bloqueio DNS rebinding (`Host`), proteção `Origin`/`Sec-Fetch-Site` e `Content-Type`, proteção de `POST /api/appimage/build` e `?rebuild=1` por token administrativo/modo produção e confinamento de download.

---

## 4. Build do Bundle Web Offline (`dist/`)

```bash
npm run build
```

Gera `dist/` contendo HTML, CSS, JS, fontes `IBM Plex Sans`, `JetBrains Mono` e `KaTeX` (`.woff2`), além de `wasm/coolprop.wasm` e `wasm/coolprop.js`.

---

## 5. Compilação dos Binários Nativos e Geração do AppImage Type 2

```bash
bash appimage/build-appimage.sh
```

Etapas executadas pelo script:
1. Executa `npm run build` para atualizar `dist/`.
2. Monta `.appimage-out/AppDir/` com `AppRun`, `isobar.desktop`, `isobar.png`, `.DirIcon`, `isobar.appdata.xml`, documentação completa (`LICENSE`, `LICENSES.md`, `THIRD_PARTY_NOTICES.md`, `licenses/`, `README.md`, `BUILD.md`, `CHANGELOG.md`, `SECURITY.md`, `CONTRIBUTING.md`, `TEST_REPORT.md`) e `dist/`.
3. Compila `appimage/isobar-server.c` (`gcc -O2 -s -Wall -Wextra -Werror -pthread`) e `appimage/isobar-webview.c` (`gcc -O2 -s -Wall -ldl`).
4. Valida `.desktop` (quando `desktop-file-validate` está disponível) e gera `.appimage-out/Isobar-2.1.2-rc.1-x86_64.AppImage` estritamente no formato Type 2.
5. Verifica automaticamente o cabeçalho ELF64 x86_64, a assinatura `AI\x02` no byte 8 e o superbloco SquashFS (`hsqs`) após o runtime.

---

## 6. Pacote Fonte Reproduzível e Checksums

```bash
npm run package:source
```

Gera `.appimage-out/Isobar-2.1.2-rc.1-source.zip` com timestamps DOS determinísticos e ordenação alfabética (duas execuções consecutivas produzem exatamente o mesmo hash SHA-256). Para gerar o manifesto consolidado de integridade:

```bash
(cd .appimage-out && sha256sum Isobar-2.1.2-rc.1-x86_64.AppImage Isobar-2.1.2-rc.1-source.zip > Isobar-2.1.2-rc.1-SHA256SUMS.txt)
```

---

## 7. Variáveis de Ambiente do Servidor de Desenvolvimento (`server.ts`)

Consulte [`.env.example`](./.env.example). Por padrão o servidor vincula-se somente a `127.0.0.1`. Para acionar endpoints administrativos de build em desenvolvimento (`POST /api/appimage/build` ou `?rebuild=1`), defina `ISOBAR_ADMIN_TOKEN` e envie-o no header `Authorization: Bearer <token>` ou `X-Isobar-Admin-Token: <token>`.
