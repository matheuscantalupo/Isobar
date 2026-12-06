# Relatório de Testes e Verificação — Isobar 2.1.2-rc.1

Este relatório distingue objetivamente o que foi **executado e aprovado de forma automatizada** no **Release Candidate `2.1.2-rc.1`** daquilo que **não pôde ser executado no container** ou permanece **pendente de validação manual** pelo usuário.

---

## 1. Testes Automatizados Executados e Aprovados

### 1.1 Dependências, Auditoria, Tipagem e Build
| Verificação | Comando / Ferramenta | Resultado |
| --- | --- | --- |
| Instalação limpa sem flags de contorno | `npm ci --ignore-scripts` (após ajuste `esbuild@^0.28.0` para `vite@8.4.1`) | **Aprovado (código 0, sem `--legacy-peer-deps`)** |
| Auditoria de vulnerabilidades | `npm audit --omit=dev` e `npm audit` | **Aprovado (0 vulnerabilidades reportadas)** |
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
  - `resolveBindHost()` retornando `127.0.0.1` por padrão, bloqueio de DNS rebinding (`Host: evil.attacker.example:3000` -> `403`), bloqueio de CSRF (`Origin` externa ou porta distinta -> `403`, `Sec-Fetch-Site: cross-site` -> `403`), exigência de `Content-Type: application/json` (`415`), CORS restrito à mesma origem (sem `*`), proteção por token administrativo em `POST /api/appimage/build` e `?rebuild=1` (`401`), e bloqueio total de rotas de build em `NODE_ENV=production` (`403`): **Aprovado (2/2)**.

### 1.3 Empacotamento Estrito Type 2 e Pacote Fonte Reproduzível
- **`bash appimage/build-appimage.sh`:**
  - Compilação nativa de `isobar-server` e `isobar-webview` em C (`ELF 64-bit x86_64`), inclusão de `licenses/` completos (`41` arquivos) em `usr/share/doc/isobar/licenses/`, geração exclusiva Type 2 (sem fallback `tar.gz`), validação de assinatura ELF64 x86_64, magic `AI\x02` no byte 8 e superbloco SquashFS `hsqs`, além de extração verificada via `--appimage-extract`: **Aprovado**.
- **`npm run package:source` (2 execuções consecutivas):**
  - Duas execuções seguidas geraram exatamente o mesmo hash SHA-256 byte a byte para `Isobar-2.1.2-rc.1-source.zip`: **Aprovado**.

### 1.4 Verificação Visual em Navegador Real (`playwright-cli` / Chromium Headless `1440×900`)
- Página carregada em `http://localhost:3000` com título `Isobar 2.1.2-rc.1 — Engenharia de Refrigeração & Termodinâmica`, `scrollWidth === innerWidth` (`1440`), diálogo **Sobre o Isobar** exibindo `Isobar 2.1.2-rc.1`, diálogo **Apoie o Isobar** exibindo QR Code Pix e chave aleatória `dc81880d-4bc4-43b8-bf05-9c6ddcaaeea1`, e console com **0 erros e 0 warnings**: **Aprovado**.

---

## 2. Limitações de Ambiente e Testes Pendentes

1. **Sincronização direta com GitHub a partir do container (Não executada no sandbox):**
   - O ambiente isolado do container não possui diretório `.git`, CLI `gh`, credenciais Git/SSH/PAT nem ferramenta de envio direto ao GitHub; portanto, os commits e o push para `https://github.com/matheuscantalupo/Isobar` (branch `release/2.1.2-rc.1`) devem ser disparados ou conferidos pela integração GitHub do Google AI Studio ou localmente via pacote fonte.
2. **Abertura gráfica do `.AppImage` em sessão desktop Wayland/X11 e instalação no Gear Lever (Pendente de teste manual):**
   - O container de build é headless (sem compositor Wayland/X11 nem aplicativo Gear Lever instalado). A validação em desktop real (ex.: **Bazzite** com Gear Lever e `libwebkitgtk-6.0-4` / `libwebkit2gtk-4.1-0` ou navegador local) permanece pendente de execução pelo usuário.
3. **Leitura do QR Code Pix em aplicativo bancário conectado ao DICT (Pendente de teste manual):**
   - Embora o BR Code EMVCo/BCB e o CRC16 tenham sido validados por software e decodificação `jsQR`, a confirmação final de recebedor no DICT bancário deve ser verificada pelo mantenedor em um aplicativo bancário real.
