# Relatório de Testes e Verificação — Isobar 2.1.1

Este relatório distingue objetivamente o que foi **executado e aprovado de forma automatizada** na versão **2.1.1** daquilo que permanece **pendente de validação manual** pelo usuário em ambiente desktop e bancário real.

---

## 1. Testes Automatizados Executados e Aprovados

### 1.1 Verificação Estática e Compilação
| Verificação | Comando / Ferramenta | Resultado |
| --- | --- | --- |
| Tipagem TypeScript (`tsc --noEmit`) | `npm run lint` | **Aprovado (0 erros)** |
| Compilação do servidor nativo em C | `gcc -O2 -s -Wall -Wextra -Werror -pthread appimage/isobar-server.c` | **Aprovado (0 warnings, binário ~47 KiB ligado apenas a `libc.so.6`)** |
| Build de produção offline Vite | `npm run build` | **Aprovado (`dist/` gerado com fontes locais e `coolprop.wasm`)** |

### 1.2 Suíte Termodinâmica & Engenharia (`src/thermo/thermo.test.ts` — 16 testes)
- Inicialização offline do **CoolProp 8.0.1dev WASM** e matriz de compatibilidade dos 22 fluidos: **Aprovado**.
- Paridade NIST (`R134a`, `R717`, `R744`, `R290`) para saturação, entalpia, entropia e propriedades de transporte: **Aprovado**.
- Misturas zeotrópicas VLE (`R407C`, `R448A`, `R449A`) com ponto de bolha/orvalho dependentes da pressão: **Aprovado**.
- Pressão de saturação `R22` (<1% vs referência), roundtrips `P-T`/`P-h`/`P-s`, geração do domo de saturação: **Aprovado**.
- Ciclos 1 estágio (`R134a`), 2 estágios (`R717`), transcrítico (`R744`) e cascata respeitando a Primeira Lei: **Aprovado**.
- Dimensionamento de tubulações e retorno de óleo, psicrometria (`HAPropsSI`), fluidos secundários com limites explícitos, trocadores LMTD/`ε`-NTU (`Cr` em glide zeotrópico), carga térmica, simulação transiente, envelope de compressores, análise sazonal, avaliação em campo, unidades (`SI bar`/`kPa`, `IP`, `ASHRAE`/`IIR`) e exportação CSV: **Aprovado**.
- Persistência XDG isolada e migração v1 + `localStorage`: **Aprovado**.

### 1.3 Pix Offline & Tipografia Científica (`src/utils/pixBrCode.test.ts` — 5 testes)
- Geração do payload **EMVCo/BCB BR Code** estático (sem tag `54` de valor fixo) com `CRC16-CCITT` válido: **Aprovado**.
- Rejeição de payload adulterado via verificação `CRC16`: **Aprovado**.
- Decodificação real byte a byte da imagem PNG do QR Code via `jsQR` + `pngjs` comparada ao texto **Pix Copia e Cola**: **Aprovado**.
- Verificação da documentação científica (**Fundamentos & Referências**): ausência de `_` literal para subscritos, renderização 100% válida em **KaTeX offline** e limpeza via `formatSciPlainText` para PDF: **Aprovado**.

### 1.4 Servidor HTTP/XDG Nativo em C (`tests/isobarServer.test.ts` — 1 suíte completa)
- Compilação isolada de `appimage/isobar-server.c` com `-Wall -Wextra -Werror` e execução com `PATH=""` (ausência total de `node`, `python3` e utilitários de shell): **Aprovado**.
- Vínculo exclusivo em `127.0.0.1` com porta efêmera (`0`), execução concorrente de duas instâncias e rejeição explícita quando uma porta informada já está ocupada: **Aprovado**.
- Entrega de arquivos estáticos de `dist/` com MIME correto (`application/wasm`, `font/woff2`, `text/html`): **Aprovado**.
- Bloqueio contra travessia de diretório e escape por symlink (`/../../../../etc/passwd`, `/%2e%2e/%2e%2e/...`, `/..\..\etc\passwd`, symlink externo) com resposta `403`/`400`: **Aprovado**.
- Bootstrap XDG, gravação atômica de configurações (`~/.config/isobar/settings.v2.json`) e cenários (`~/.local/share/isobar/scenarios.v2.json`) com UTF-8 e `config` aninhado, persistência após `SIGTERM` + reinicialização em nova porta, deduplicação em `/api/persistence/migrate-localstorage`, migração `v1 -> v2`, tolerância a JSON corrompido com `warnings`, rejeição `413` acima de `2 MiB` e resposta JSON HTTP `500` controlada quando diretório XDG não permite escrita: **Aprovado**.

### 1.5 Inspeção de Interface em Navegador Real (`playwright-cli` / Chromium Headless)
- Renderização em viewport `1440×900` em `http://localhost:3000`: título `Isobar 2.1.1`, `scrollWidth <= innerWidth` (`true`), diálogo **Sobre o Isobar** exibindo `Isobar 2.1.1`, diálogo **Apoie o Isobar** exibindo QR Code Pix e payload completo, e console do navegador com **0 erros e 0 warnings**: **Aprovado**.

---

## 2. Testes Manuais Pendentes (Dependem do Ambiente do Usuário)

1. **Validação Pix em aplicativo bancário real (Pendente de teste manual pelo usuário):**
   - A geração local e a integridade sintática/CRC16/QR do BR Code foram validadas por software; entretanto, a leitura da câmera/Copia e Cola diretamente em um aplicativo bancário conectado ao **DICT (Banco Central)** depende de validação manual pelo usuário antes ou no recebimento da primeira contribuição.
2. **Execução gráfica do `.AppImage` em desktop GNOME/Linux real e integração no Gear Lever (Pendente de teste manual pelo usuário):**
   - A extração Type 2, a presença dos binários nativos e o boot do `isobar-server` são verificados no ambiente de empacotamento sem servidor gráfico Wayland/X11; a abertura visual via `libwebkitgtk-6.0-4` / `libwebkit2gtk-4.1-0` (ou fallback de navegador) e o registro no menu de aplicativos pelo **Gear Lever** dependem de teste na sessão desktop do usuário.
