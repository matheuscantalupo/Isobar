# Histórico de Alterações — Isobar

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
