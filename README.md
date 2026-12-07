# Isobar 2.1.2-rc.2 — Suíte de Engenharia de Refrigeração & Termodinâmica (Release Candidate)

Aplicativo técnico e acadêmico para análise de sistemas de refrigeração industrial e comercial, distribuído como **AppImage Type 2 oficial para Linux x86_64** (compatível com **Gear Lever**) com interface alinhada ao **GNOME / Libadwaita** e operação **100% offline**.

> **Nota de versão:** `2.1.2-rc.2` é um **Release Candidate** de consolidação técnica (identidade em `metadata.json`, regeneração limpa de `bun.lock` com workspace `isobar`, validação integral de `npm ci`, revisão de licenças e downloads diretos no servidor de desenvolvimento) antes da tag estável `2.1.2`.

---

## Novidades da Versão 2.1.2-rc.2 (Consolidado sobre 2.1.2-rc.1)

1. **Identidade, Metadados e Lockfiles Padronizados:**
   - Corrigido `metadata.json` para identificar o projeto como **Isobar** (`2.1.2-rc.2` / `org.isobar.Isobar`), removendo referências obsoletas a `CoolTools` e preservando `majorCapabilities` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`) apenas por exigência estrutural da plataforma Google AI Studio (sem chamadas externas ou de IA em execução).
   - Regenerado `bun.lock` com `bun install --lockfile-only` (`Bun 1.4.5`), substituindo a identificação residual `react-example` pelo workspace `isobar`, e alinhado com `package.json` (`2.1.2-rc.2`) e `package-lock.json`.

2. **Validação Limpa de Dependências e Auditoria:**
   - `npm ci` executado do zero **sem `--legacy-peer-deps`**, com `esbuild@^0.28.0` compatível com `vite@8.4.1`, `npm ls` íntegro e `npm audit` com **0 vulnerabilidades**.

3. **Conformidade Completa de Licenciamento (`licenses/` + `THIRD_PARTY_NOTICES.md`):**
   - Mantida a Licença MIT (`LICENSE`) no código próprio e os `41` arquivos integrais em [`licenses/`](./licenses/) (incluindo dependências diretas, transitivas empacotadas em `dist/`, fontes `SIL OFL 1.1`, ferramentas de build/teste e runtime AppImage Type 2), conferidos contra as versões efetivamente instaladas e incluídos no AppImage em `usr/share/doc/isobar/licenses/`.

4. **Segurança e Downloads Diretos (`server.ts` + `isobar-server.c`):**
   - Servidor nativo C de produção (`appimage/isobar-server.c`) preservado com vínculo exclusivo em `127.0.0.1`, persistência XDG atômica e bloqueio contra travessia de diretório, sem dependência de Node.js ou Python em execução.
   - Servidor Express de desenvolvimento (`server.ts`) mantendo vínculo padrão `127.0.0.1`, validação de `Host`/`Origin`/CSRF, token administrativo para builds e liberação controlada de `GET` em `/api/appimage/download`, `/api/source/download` e `/api/checksums/download`, além de botões diretos na mesma origem em **Sobre o Isobar**.

5. **Empacotamento Estrito AppImage Type 2, CI e Documentação:**
   - Geração exclusiva de AppImage Type 2 (`ELF x86_64` + `AI\x02` + `SquashFS`), pacote fonte determinístico `Isobar-2.1.2-rc.2-source.zip` e manifesto `Isobar-2.1.2-rc.2-SHA256SUMS.txt`.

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
1. Baixe `Isobar-2.1.2-rc.2-x86_64.AppImage` e `Isobar-2.1.2-rc.2-SHA256SUMS.txt`.
2. Verifique a integridade opcionalmente no terminal:
   ```bash
   sha256sum -c Isobar-2.1.2-rc.2-SHA256SUMS.txt --ignore-missing
   ```
3. Abra o aplicativo **Gear Lever**, arraste `Isobar-2.1.2-rc.2-x86_64.AppImage` para a janela e clique em **Move to app menu** / **Unlock**.
4. Inicie o **Isobar** pelo menu de aplicativos do GNOME/KDE.

### Execução Direta pelo Terminal
```bash
chmod +x Isobar-2.1.2-rc.2-x86_64.AppImage
./Isobar-2.1.2-rc.2-x86_64.AppImage
```

> Caso o sistema não possua **FUSE2** (`libfuse2`), utilize `--appimage-extract-and-run` ou configure via Gear Lever:
> ```bash
> ./Isobar-2.1.2-rc.2-x86_64.AppImage --appimage-extract-and-run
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
