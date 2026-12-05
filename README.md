# Isobar 2.1.1 — Suíte de Engenharia de Refrigeração & Termodinâmica

Aplicativo técnico e acadêmico para análise de sistemas de refrigeração industrial e comercial, distribuído como **AppImage Type 2 para Linux x86_64** (compatível com **Gear Lever**) com interface alinhada ao **GNOME / Libadwaita** e operação **100% offline**.

---

## Novidades da Versão 2.1.1

1. **Execução sem dependência de Node.js ou Python no servidor local:**
   - Novo servidor HTTP e de persistência XDG compilado nativamente em C (`appimage/isobar-server.c` -> `usr/bin/isobar-server`), ligado exclusivamente em `127.0.0.1` e dependente apenas da `libc` padrão do sistema Linux.
   - Proteção explícita contra travessia de diretório (`..`, symlinks fora de `dist/`), isolamento por mutex em gravações XDG atômicas (`~/.config/isobar/` e `~/.local/share/isobar/`), limite de payload de 2 MiB e encerramento limpo sem processos órfãos.

2. **Licenciamento Padronizado (MIT) e Avisos de Terceiros:**
   - Licença principal unificada como **MIT License** em [`LICENSE`](./LICENSE), [`LICENSES.md`](./LICENSES.md) e [`isobar.appdata.xml`](./appimage/AppDir/usr/share/metainfo/isobar.appdata.xml).
   - Inventário auditado de dependências, versões, licenças e fontes em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

3. **Pacote de Código-Fonte Reproduzível (`Isobar-2.1.1-source.zip`):**
   - Inclui código-fonte frontend/backend/C, lockfile (`package-lock.json` e `bun.lock`), testes automatizados, [`BUILD.md`](./BUILD.md), [`CHANGELOG.md`](./CHANGELOG.md) e [`TEST_REPORT.md`](./TEST_REPORT.md).

---

## Recursos Principais Preservados

- **Motor CoolProp Offline (`coolprop.wasm` — 8.0.1dev):** HEOS para fluidos puros, equilíbrio líquido-vapor (**VLE**) para misturas zeotrópicas, região transcrítica de `CO₂` e ar úmido (`HAPropsSI`).
- **Módulos Integrados:** Ciclos Frigoríficos (1 estágio, 2 estágios com intercooler, cascata `CO₂/NH₃`, inundado por bomba e transcrítico), Comparador de Cenários, Diagramas `log(P)-h` / `T-s` & Tabelas, Fluidos Secundários, Psicrometria, Tubulações & Retorno de Óleo, Trocadores de Calor, Válvulas/Carga/Unidades, Carga Térmica, Simulação Transiente, Compressores & Análise Sazonal e Avaliação em Campo.
- **Tipografia Científica Offline:** Equações em KaTeX com fontes locais empacotadas em `dist/` e subscritos/sobrescritos tipográficos consistentes na UI e nos relatórios PDF.
- **Contribuição Voluntária Offline (Pix):** Janela **Apoie o Isobar** no menu principal e em **Sobre o Isobar**, com QR Code EMVCo/BCB gerado localmente e botão **Copiar código Pix**.

---

## Execução no Linux (AppImage / Gear Lever)

```bash
chmod +x Isobar-2.1.1-x86_64.AppImage
./Isobar-2.1.1-x86_64.AppImage
```

### Requisitos do Sistema Linux para Execução do AppImage

- **Arquitetura:** Linux `x86_64` com `glibc >= 2.34` (testado com `glibc 2.36` / Debian 12+ e equivalentes Ubuntu 22.04+, Fedora 38+, Arch Linux).
- **FUSE2** (para montagem AppImage Type 2 diretamente, ou extração via `--appimage-extract`).
- **Janela gráfica (WebView ou navegador local):**
  - Preferencial (modo janela nativa GNOME sem barras de navegador): `GTK 4 + WebKitGTK 6.0` (`libwebkitgtk-6.0-4`) ou `GTK 3 + WebKit2GTK` (`libwebkit2gtk-4.1-0`).
  - Fallbacks automáticos se WebKitGTK não estiver instalado: Chromium, Google Chrome, Brave, Edge, Vivaldi, Firefox (Native/Snap/Flatpak), QtWebEngine opcional ou `xdg-open`.
- **Não é necessário ter `node`, `npm` ou `python3` instalados** para iniciar o servidor interno ou executar a aplicação em ambiente com WebKitGTK, Chromium ou Firefox.

Documentação e licenças também acompanham o AppImage em `usr/share/doc/isobar/`.

---

## Compilação, Testes e Empacotamento a partir do Código-Fonte

Consulte o guia passo a passo em [`BUILD.md`](./BUILD.md). Resumo rápido:

```bash
npm ci --legacy-peer-deps
npm run lint
npm test
bash appimage/build-appimage.sh
npm run package:source
```
