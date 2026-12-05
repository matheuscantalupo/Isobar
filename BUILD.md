# Guia de Compilação e Empacotamento — Isobar 2.1.1

Este documento descreve como compilar o **Isobar 2.1.1** a partir do código-fonte (`Isobar-2.1.1-source.zip`), executar a suíte de testes e gerar o pacote distribuível `Isobar-2.1.1-x86_64.AppImage`.

---

## 1. Ambiente e Ferramentas Exigidas (Build)

- **Sistema operacional alvo:** Linux `x86_64`
- **Node.js:** `v20+` ou `v22+` (testado com `Node.js` + `npm` usando `package-lock.json`)
- **Compilador C:** `gcc` (`GCC 12.2.0` testado, compatível com C11/POSIX e `pthread`)
- **Biblioteca C padrão:** `glibc` (`2.36` no ambiente de referência; cabeçalhos `libc6-dev` para compilação)
- **Empacotamento AppImage (um dos seguintes):**
  - `appimagetool` + `appimage/runtime-x86_64`, **ou**
  - `mksquashfs` + `appimage/runtime-x86_64`, **ou**
  - `python3` (somente em tempo de build) + `appimage/make_squashfs.py` + `appimage/runtime-x86_64`

> **Importante:** Python e Node.js **não** são dependências de execução do servidor HTTP do AppImage final (`usr/bin/isobar-server` é um binário nativo em C ligado apenas à `libc.so.6`).

---

## 2. Instalação Reproduzível das Dependências JS

```bash
npm ci --legacy-peer-deps
```

**Por que `--legacy-peer-deps`?**
O `vite@8.4.1` declara `peerOptional esbuild@"^0.27.0 || ^0.28.0"`, enquanto o manifesto do projeto fixa `esbuild@"^0.25.0"` (`0.25.12` no `package-lock.json`). A flag `--legacy-peer-deps` preserva exatamente as versões gravadas no `package-lock.json` sem alterações automáticas na árvore.

*(Alternativamente, para quem utiliza Bun, o arquivo `bun.lock` também acompanha o pacote fonte: `bun install --frozen-lockfile`.)*

---

## 3. Verificação de Tipagem e Suíte de Testes

```bash
# 1. Verificação estática TypeScript (frontend + servidor + testes)
npm run lint

# 2. Suíte automatizada completa (termodinâmica, Pix BR Code, servidor C e XDG)
npm test
```

O comando `npm test` executa:
- `src/thermo/thermo.test.ts` — testes CoolProp WASM, ciclos de 1 e 2 estágios, cascata, líquido bombeado, transcrítico `CO₂`, fluidos secundários, psicrometria, trocadores, tubulações, carga térmica e persistência XDG.
- `src/utils/pixBrCode.test.ts` — verificação de payload EMVCo/BCB, CRC16-CCITT, decodificação real do QR Code PNG com `jsQR` e renderização KaTeX offline.
- `tests/isobarServer.test.ts` — compilação isolada de `appimage/isobar-server.c`, inicialização com `PATH=""` (sem `node` ou `python3`), vínculo exclusivo em `127.0.0.1`, tratamento de porta ocupada, bloqueio de travessia de diretório (`../`, `%2e%2e`, `\`), roundtrip XDG (`bootstrap`, `PUT settings`, `PUT scenarios`, `migrate-localstorage`), erro HTTP 500 controlado em diretório sem permissão e desligamento limpo em `SIGTERM`.

---

## 4. Build do Bundle Web Offline (`dist/`)

```bash
npm run build
```

Gera `dist/` contendo HTML, CSS, JS, fontes `IBM Plex Sans`, `JetBrains Mono` e `KaTeX` (`.woff2`), além de `wasm/coolprop.wasm` e `wasm/coolprop.js`.

---

## 5. Compilação dos Binários Nativos e Geração do AppImage

```bash
bash appimage/build-appimage.sh
```

Etapas executadas pelo script:
1. Executa `npm run build` para atualizar `dist/`.
2. Monta `.appimage-out/AppDir/` com `AppRun`, `isobar.desktop`, `isobar.png`, `.DirIcon`, metadados AppStream (`isobar.appdata.xml`), documentação (`LICENSE`, `LICENSES.md`, `THIRD_PARTY_NOTICES.md`, `README.md`, `BUILD.md`, `CHANGELOG.md`, `TEST_REPORT.md`) e `dist/`.
3. Compila `appimage/isobar-server.c` com `gcc -O2 -s -Wall -Wextra -Werror -pthread` para `usr/bin/isobar-server`.
4. Compila `appimage/isobar-webview.c` com `gcc -O2 -s -Wall -ldl` para `usr/bin/isobar-webview`.
5. Valida `.desktop` (quando `desktop-file-validate` está disponível) e gera `.appimage-out/Isobar-2.1.1-x86_64.AppImage`.

---

## 6. Geração do Pacote de Código-Fonte (`Isobar-2.1.1-source.zip`)

```bash
npm run package:source
```

Gera `.appimage-out/Isobar-2.1.1-source.zip` sem incluir `node_modules`, `dist`, `.appimage-out`, backups ou arquivos temporários.

---

## 7. Notas Honestas sobre Reprodutibilidade

- **Código-fonte e dependências JS:** reproduzidos de forma determinística via `package-lock.json` (`Isobar-2.1.1-source.zip` utiliza timestamps DOS fixos e ordenação alfabética de entradas).
- **Binário AppImage final:** os bundles TypeScript/Vite e o `package-source` têm conteúdo estável entre builds no mesmo ambiente, porém a igualdade **bit a bit** do arquivo `.AppImage` entre máquinas/compiladores distintos **não é garantida** porque `gcc` grava Build-ID/metadados ELF dependentes da toolchain e o gerador SquashFS pode variar timestamps/parâmetros conforme `mksquashfs` vs `make_squashfs.py`. Sempre valide pela soma `sha256sum` publicada junto ao artefato gerado.
