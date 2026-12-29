# Diretrizes de Contribuição — Isobar

Obrigado pelo interesse em contribuir com o **Isobar**, suíte livre de engenharia de refrigeração e termodinâmica aplicada sob **Licença MIT**.

---

## 1. Pré-requisitos do Ambiente

- **Node.js:** `^22.12.0 || >=24.0.0` (conforme `engines.node` em `package.json`; CI executa em `24.x` e `26.x`)
- **npm:** instalação limpa via `npm ci` (compatível com o `package-lock.json` versionado)
- **Linux `x86_64` + `gcc` + `libc6-dev` + `binutils` (`objdump`)** — necessários apenas para compilar e validar os binários C e o AppImage Type 2
- **`appimagetool` ou `squashfs-tools` (`mksquashfs`)** *(ou `python3` com `appimage/make_squashfs.py`)* — para empacotamento AppImage Type 2

---

## 2. Instalação Reproduzível

```bash
npm ci
```

Para iniciar o servidor de desenvolvimento local em `http://127.0.0.1:3000`:

```bash
npm run dev
```

---

## 3. Fluxo de Trabalho e Integridade Científica

1. Crie uma branch descritiva a partir da branch de trabalho atual (ex.: `feat/...`, `fix/...`, `docs/...`).
2. **Integridade dos cálculos científicos:**
   - Não altere equações termodinâmicas, balanços de massa/energia, referenciais de estado ou resultados numéricos de CoolProp sem justificativa bibliográfica documentada e cobertura por testes automatizados nas suítes correspondentes em `src/thermo/*.test.ts`.
   - Mantenha a transparência sobre aproximações, limites de validade e entradas fora do domínio (sem *clamps* silenciosos ou valores fictícios).
   - Preserve a notação científica com subscritos/sobrescritos corretos e renderização KaTeX offline válida.
   - Não introduza dependências pagas, telemetria ou serviços obrigatoriamente online.
3. **Validação antes de enviar alterações:**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build:desktop
   npm run build:web
   npm run package:source
   ```
   - Para alterações em interface ou fluxos interativos, execute também `npm run test:e2e` (requer Chromium do Playwright via `npx playwright install --with-deps chromium` na primeira execução).
   - Para alterações em código C (`appimage/*.c`) ou empacotamento Linux, execute também:
     ```bash
     npm run package:appimage
     ```
     *(ou `bash appimage/build-appimage.sh`, que também valida o baseline `GLIBC <= 2.34`).*
4. Envie commits objetivos em português ou inglês, descrevendo claramente o que foi testado e eventuais limitações do ambiente.

---

## 4. Licença das Contribuições e Avisos de Terceiros

Ao enviar código, documentação ou recursos para este repositório, você concorda que suas contribuições sejam licenciadas sob a **Licença MIT** descrita em [`LICENSE`](./LICENSE).

Ao adicionar, atualizar ou remover dependências:

1. Atualize `package-lock.json` com `npm install` (de preferência mantendo compatibilidade com `npm` 11 para o CI) e confirme `npm ci`.
2. Registre nome, versão, licença, autores/origem e papel do componente em [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
3. Adicione o texto integral da licença correspondente em [`licenses/`](./licenses/) (garantindo sua inclusão automática no AppImage em `usr/share/doc/isobar/licenses/`).
4. Verifique se [`LICENSES.md`](./LICENSES.md) permanece coerente.
