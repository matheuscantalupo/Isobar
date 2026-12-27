# Isobar 2.2.0-rc.9 — Suíte de Engenharia de Refrigeração & Termodinâmica

Aplicativo técnico e acadêmico para análise de sistemas de refrigeração industrial e comercial, construído sobre uma arquitetura compartilhada com **dois alvos oficiais de distribuição**:

- **Linux AppImage Type 2 (`x86_64`):** compatível com **Gear Lever**, interface alinhada ao **GNOME / Libadwaita**, servidor nativo C com persistência XDG (`~/.config/isobar/` e `~/.local/share/isobar/`) e operação **100% offline**.
- **Web PWA (GitHub Pages):** aplicativo web progressivo instalável em navegador (`https://matheuscantalupo.github.io/Isobar/` quando autorizado pelo mantenedor), com persistência local em **IndexedDB** (migração automática de `localStorage`), cache offline completo via Workbox (`coolprop.wasm` + fontes + ícone vetorial) e operação **100% no cliente** (zero backend pago, zero telemetria).

> **Nota de versão:** `2.2.0-rc.8` é um **Release Candidate** corretivo sobre o repositório privado `matheuscantalupo/Isobar`. Nenhuma publicação oficial de Release, tag estável ou ativação de GitHub Pages é realizada sem autorização explícita do proprietário.

---

## Principais Recursos e Evoluções

1. **Arquitetura Compartilhada & Adaptadores de Plataforma (`src/platform/`):**
   - `desktopAdapter.ts` — persistência atômica XDG via `/api/persistence/*` e metadados locais do AppImage (`/api/appimage/info`).
   - `webAdapter.ts` — persistência assíncrona em **IndexedDB** (`isobar-web-db` v1) com migração de `localStorage`, tratamento de quota e solicitação opcional de armazenamento persistente (`navigator.storage.persist()`).
   - Alvos separados de compilação: `build:desktop` (`dist-desktop/`, `base: '/'`, PWA desabilitado) e `build:web` (`dist-web/`, `base: '/Isobar/'`, Service Worker + Web App Manifest habilitados).

2. **Núcleo Científico, Esquemáticos P&ID e Relatórios PDF Unicode:**
   - **CoolProp `8.0.1dev` WASM offline:** resolução dinâmica de base URL (`import.meta.env.BASE_URL`) e reset de promise em falha para retry.
   - **Validação física reforçada:** fator de atrito de Haaland com `64/Re` exato no regime laminar e `RangeError` para entradas inválidas, validação unificada de psicrometria, CSV estrito RFC 4180 (`CRLF`), validação/deduplicação na importação JSON de cenários.
   - **Esquemático Funcional & Diagrama `log(P)-h`:** modos **Visão geral / Visão detalhada**, rastreador **Seguir o fluxo**, estilo distinto `Líquido BP (Bomba)` no ciclo inundado, potências individuais por equipamento (com separação entre potência de eixo e hidráulica da bomba) e curvas reais **Isentrópicas (`s = cte`)** no diagrama.
   - **PDFs com Unicode completo (`DejaVuSans`):** fontes `DejaVuSans.ttf` e `DejaVuSans-Bold.ttf` empacotadas em `public/fonts/` (licença em [`licenses/DejaVu-Fonts-LICENSE.txt`](./licenses/DejaVu-Fonts-LICENSE.txt)), preservando acentuação PT-BR, gregas e símbolos científicos offline.

3. **Identidade Visual Vetorial & Refinamentos GNOME:**
   - Ícone vetorial mestre (`public/icon.svg`, `favicon.svg`, `icon-symbolic.svg`, `icon-maskable.svg`) e rasterização determinística sem dependências nativas (`npm run icons` via `pngjs`).
   - `AdwSelect` com navegação por teclado completa (`ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter`, `Escape`) e `AdwSliderRow` com trilha proporcional preenchida (`--slider-pct`).

4. **Automação GitHub Actions (Custo Zero):**
   - [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) — padronizado em `ubuntu-22.04` (matriz Node.js `26.x` e `24.x`): `npm ci`, `npm audit --audit-level=high` (completo) e `npm audit --omit=dev --audit-level=high` (produção), `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `build:desktop`, `build:web`, ZIP fonte determinístico e validação estrita de AppImage Type 2 (`GLIBC <= 2.34` em todo o `AppDir` + `runtime-x86_64`).
   - [`.github/workflows/preview-appimage.yml`](./.github/workflows/preview-appimage.yml) — build manual (`workflow_dispatch`) em `ubuntu-22.04` com rascunho de pré-release `preview-*` (`GLIBC <= 2.34`).
   - [`.github/workflows/release.yml`](./.github/workflows/release.yml) — fluxo para tags `v*` em `ubuntu-22.04` com publicação condicional do GitHub Pages apenas quando `vars.ENABLE_PAGES == 'true'`.

5. **Licenciamento (`licenses/` + `THIRD_PARTY_NOTICES.md`):**
   - Licença principal **MIT** (`LICENSE`) e `42` textos integrais em [`licenses/`](./licenses/) (incluindo `DejaVu-Fonts-LICENSE.txt`), copiados para o AppImage em `usr/share/doc/isobar/licenses/`.

6. **Contribuição Voluntária Offline (Pix):**
   - Janela **Apoie o Isobar** preservada no menu principal e em **Sobre o Isobar**, com QR Code EMVCo/BCB gerado localmente e botão **Copiar código Pix**.

---

## Instalação e Execução no Linux (Gear Lever ou Terminal)

### Opção Recomendada — Gear Lever (Fedora, Bazzite, Silverblue, Ubuntu, Arch)
1. Baixe `Isobar-2.2.0-rc.8-x86_64.AppImage` e `Isobar-2.2.0-rc.8-SHA256SUMS.txt`.
2. Verifique a integridade opcionalmente no terminal:
   ```bash
   sha256sum -c Isobar-2.2.0-rc.8-SHA256SUMS.txt --ignore-missing
   ```
3. Abra o aplicativo **Gear Lever**, arraste `Isobar-2.2.0-rc.8-x86_64.AppImage` para a janela e clique em **Move to app menu** / **Unlock**.
4. Inicie o **Isobar** pelo menu de aplicativos do GNOME/KDE.

### Execução Direta pelo Terminal
```bash
chmod +x Isobar-2.2.0-rc.8-x86_64.AppImage
./Isobar-2.2.0-rc.8-x86_64.AppImage
```

> Caso o sistema não possua **FUSE2** (`libfuse2`), utilize `--appimage-extract-and-run` ou configure via Gear Lever:
> ```bash
> ./Isobar-2.2.0-rc.8-x86_64.AppImage --appimage-extract-and-run
> ```

### Requisitos de Execução Linux
- **Arquitetura:** Linux `x86_64` com `glibc >= 2.34` (símbolo máximo verificado via `objdump -T`).
- **Janela gráfica:** `GTK 4 + WebKitGTK 6.0` (`libwebkitgtk-6.0-4`) ou `GTK 3 + WebKit2GTK` (`libwebkit2gtk-4.1-0`), ou navegador local instalado (Chromium, Chrome, Brave, Edge, Vivaldi, Firefox ou QtWebEngine).
- **Zero dependência de Node.js ou Python** no servidor local em tempo de execução.

---

## Versão Web PWA (Instalação em Navegador)

- Quando publicado em ambiente HTTPS compatível (ex.: GitHub Pages após ativação explícita), o menu principal exibe **Instalar Isobar Web** (em Chromium/Edge/Android) ou guia passo a passo para **iOS Safari**.
- Em modo Web, todos os projetos e preferências ficam no **IndexedDB** local do navegador; o botão **Baixar Isobar para Linux** aponta para a página oficial de Releases do repositório `matheuscantalupo/Isobar` (observação: enquanto o repositório permanecer privado, apenas contas autorizadas acessam os Releases).

---

## Limitações Conhecidas

- A integração visual real com WebKitGTK/Gear Lever no desktop (ex.: Bazzite) e a leitura real do QR Code Pix em aplicativo bancário conectado ao DICT dependem de validação manual pelo mantenedor.
- Veja o detalhamento completo em [`TEST_REPORT.md`](./TEST_REPORT.md).

---

## Compilação, Testes e Empacotamento

Consulte [`BUILD.md`](./BUILD.md) para o guia completo. Resumo rápido:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build:desktop
npm run build:web
npm run package:appimage
npm run package:source
```
