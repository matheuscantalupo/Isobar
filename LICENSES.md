# Licenciamento — Isobar 2.2.0-rc.9

O código-fonte próprio do **Isobar** (frontend React/TypeScript, modelos de engenharia sobre CoolProp, servidor local nativo em C `appimage/isobar-server.c`, lançador nativo GTK/WebKitGTK `appimage/isobar-webview.c`, scripts de empacotamento, testes e documentação) é distribuído sob a **Licença MIT** ([`LICENSE`](./LICENSE)).

Essa escolha é declarada de forma uniforme em:
- [`LICENSE`](./LICENSE) e [`licenses/MIT-Isobar.txt`](./licenses/MIT-Isobar.txt) (`MIT License`)
- [`appimage/AppDir/usr/share/metainfo/isobar.appdata.xml`](./appimage/AppDir/usr/share/metainfo/isobar.appdata.xml) (`<project_license>MIT</project_license>`)
- [`README.md`](./README.md) e [`BUILD.md`](./BUILD.md)

Componentes, bibliotecas, dependências transitivas empacotadas, fontes tipográficas e binários de terceiros mantêm exclusivamente suas respectivas licenças originais. O inventário completo e os caminhos para os textos integrais em [`licenses/`](./licenses/) estão documentados em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md), sendo também copiados para `usr/share/doc/isobar/licenses/` dentro do AppImage distribuível.
