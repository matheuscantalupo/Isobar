# Isobar 2.1.2-rc.1 — Suíte de Engenharia de Refrigeração & Termodinâmica (Release Candidate)

Aplicativo técnico e acadêmico para análise de sistemas de refrigeração industrial e comercial, distribuído como **AppImage Type 2 oficial para Linux x86_64** (compatível com **Gear Lever**) com interface alinhada ao **GNOME / Libadwaita** e operação **100% offline**.

> **Nota de versão:** `2.1.2-rc.1` é um **Release Candidate** focado em consolidação técnica, conformidade completa de licenças (`licenses/`), resolução do conflito `vite`/`esbuild`, segurança do servidor de desenvolvimento e empacotamento estrito Type 2 antes da tag final `2.1.2`.

---

## Novidades da Versão 2.1.2-rc.1

1. **Dependências Limpas e Build Padronizado:**
   - Removidas dependências não utilizadas (`@google/genai` e `dotenv`) e ajustado `esbuild` (`^0.28.0`) para compatibilidade direta com `vite@8.4.1`, permitindo **`npm ci` limpo sem `--legacy-peer-deps`**.
   - Identidade unificada como `isobar` (`2.1.2-rc.1`), requisito de Node.js documentado (`^20.19.0 || >=22.12.0`), `.env.example` saneado sem segredos e `.gitignore` ampliado.

2. **Conformidade Completa de Licenciamento (`licenses/` + `THIRD_PARTY_NOTICES.md`):**
   - Diretório [`licenses/`](./licenses/) com textos integrais de todas as bibliotecas diretas, dependências transitivas empacotadas no `dist/` (`MIT`, `ISC`, `MIT AND Zlib`, `0BSD`), fontes tipográficas (`SIL OFL 1.1`), ferramentas de build/teste (`Apache-2.0`, `MPL-2.0`) e runtime AppImage Type 2.
   - Inventário atualizado com versões exatas em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md), também incluído no AppImage em `usr/share/doc/isobar/licenses/`.

3. **Segurança do Servidor de Desenvolvimento (`server.ts`):**
   - Vínculo padrão em `127.0.0.1` (`ISOBAR_ALLOW_REMOTE=1` exigido para exposição externa), validação estrita de cabeçalho `Host` (anti DNS rebinding), verificação de `Origin`/`Sec-Fetch-Site` e `Content-Type` (anti CSRF/CORS aberto), token administrativo (`ISOBAR_ADMIN_TOKEN`) para rotas de build/rebuild desativadas em produção e confinamento de caminho para artefatos.

4. **Empacotamento Estrito AppImage Type 2:**
   - Eliminado definitivamente o fallback `runtime.c` + `tar.gz`. O script `appimage/build-appimage.sh` exige e gera exclusivamente **AppImage Type 2 (`ELF x86_64` + `AI\x02` + `SquashFS`)**, com verificação automática pós-build e falha explícita caso as ferramentas SquashFS estejam ausentes.

5. **Qualidade, CI e Documentação:**
   - Pipeline GitHub Actions em [`.github/workflows/ci.yml`](./.github/workflows/ci.yml), políticas em [`SECURITY.md`](./SECURITY.md) e [`CONTRIBUTING.md`](./CONTRIBUTING.md), pacote fonte determinístico `Isobar-2.1.2-rc.1-source.zip` e manifesto `Isobar-2.1.2-rc.1-SHA256SUMS.txt`.

---

## Recursos Principais Preservados

- **Motor CoolProp Offline (`coolprop.wasm` — 8.0.1dev):** HEOS para fluidos puros, equilíbrio líquido-vapor (**VLE**) para misturas zeotrópicas, região transcrítica de `CO₂` e ar úmido (`HAPropsSI`).
- **Módulos Integrados:** Ciclos Frigoríficos (1 estágio, 2 estágios com intercooler, cascata `CO₂/NH₃`, líquido bombeado e transcrítico), Comparador de Cenários, Diagramas `log(P)-h` / `T-s` & Tabelas, Fluidos Secundários, Psicrometria, Tubulações & Retorno de Óleo, Trocadores de Calor, Válvulas/Carga/Unidades, Carga Térmica, Simulação Transiente, Compressores & Análise Sazonal e Avaliação em Campo.
- **Persistência XDG Nativa (`appimage/isobar-server.c`):** Armazenamento atômico em `~/.config/isobar/` e `~/.local/share/isobar/`, independente de porta, compilado em C ligado apenas à `libc.so.6`.
- **Tipografia Científica Offline:** Equações em KaTeX com fontes locais empacotadas em `dist/` e subscritos/sobrescritos consistentes na UI e nos relatórios PDF.
- **Contribuição Voluntária Offline (Pix):** Janela **Apoie o Isobar** no menu principal e em **Sobre o Isobar**, com QR Code EMVCo/BCB gerado localmente e botão **Copiar código Pix**.

---

## Instalação e Execução no Linux (Gear Lever ou Terminal)

### Opção Recomendada — Gear Lever (Fedora, Bazzite, Silverblue, Ubuntu, Arch)
1. Baixe `Isobar-2.1.2-rc.1-x86_64.AppImage` e `Isobar-2.1.2-rc.1-SHA256SUMS.txt`.
2. Verifique a integridade opcionalmente no terminal:
   ```bash
   sha256sum -c Isobar-2.1.2-rc.1-SHA256SUMS.txt --ignore-missing
   ```
3. Abra o aplicativo **Gear Lever**, arraste `Isobar-2.1.2-rc.1-x86_64.AppImage` para a janela e clique em **Move to app menu** / **Unlock**.
4. Inicie o **Isobar** pelo menu de aplicativos do GNOME/KDE.

### Execução Direta pelo Terminal
```bash
chmod +x Isobar-2.1.2-rc.1-x86_64.AppImage
./Isobar-2.1.2-rc.1-x86_64.AppImage
```

> Caso o sistema não possua **FUSE2** (`libfuse2`), utilize `--appimage-extract-and-run` ou configure via Gear Lever:
> ```bash
> ./Isobar-2.1.2-rc.1-x86_64.AppImage --appimage-extract-and-run
> ```

### Requisitos de Execução Linux
- **Arquitetura:** Linux `x86_64` com `glibc >= 2.34` (testado com `glibc 2.36`).
- **Janela gráfica:** `GTK 4 + WebKitGTK 6.0` (`libwebkitgtk-6.0-4`) ou `GTK 3 + WebKit2GTK` (`libwebkit2gtk-4.1-0`), ou navegador local instalado (Chromium, Chrome, Brave, Edge, Vivaldi, Firefox ou QtWebEngine).
- **Zero dependência de Node.js ou Python** no servidor local em tempo de execução.

---

## Limitações Conhecidas deste Release Candidate

- A integração visual real com WebKitGTK/Gear Lever no desktop (ex.: Bazzite) e a leitura real do QR Code Pix em aplicativo bancário conectado ao DICT dependem de validação manual pelo usuário.
- Veja o detalhamento completo em [`TEST_REPORT.md`](./TEST_REPORT.md).

---

## Compilação, Testes e Empacotamento

Consulte [`BUILD.md`](./BUILD.md) para o guia completo. Resumo rápido:

```bash
npm ci
npm run lint
npm test
bash appimage/build-appimage.sh
npm run package:source
```
