# Diretrizes de Contribuição — Isobar

Obrigado pelo interesse em contribuir com o **Isobar**, suíte livre de engenharia de refrigeração e termodinâmica aplicada sob Licença MIT.

## Pré-requisitos do Ambiente

- **Linux x86_64** (recomendado para testes completos dos binários C e AppImage Type 2)
- **Node.js `>= 20.19.0` (linha 20.x) ou `>= 22.12.0` (linha 22.x+)** — exigido pelo `vite@8.4.1`
- **npm** (use `npm ci` limpo, sem `--legacy-peer-deps`)
- **gcc** + cabeçalhos POSIX/glibc (`libc6-dev`)
- **`appimagetool`** ou **`squashfs-tools` (`mksquashfs`)** para empacotamento AppImage Type 2 completo

## Fluxo de Trabalho

1. Crie uma branch descritiva a partir da branch de trabalho atual (ex.: `feat/...`, `fix/...`, `docs/...`).
2. Instale dependências de forma reproduzível:
   ```bash
   npm ci
   ```
3. **Preservação científica obrigatória:**
   - Não altere equações termodinâmicas, referências de estado ou resultados numéricos de CoolProp sem base bibliográfica documentada e novos testes automatizados em `src/thermo/thermo.test.ts`.
   - Mantenha a tipografia científica com subscritos/sobrescritos corretos e renderização KaTeX offline válida.
   - Não introduza dependências pagas, telemetria ou serviços obrigatoriamente online.
4. Execute toda a validação antes de enviar alterações:
   ```bash
   npm run lint
   npm test
   npm run build
   npm run package:source
   ```
5. Se alterar código C ou empacotamento Linux, execute também:
   ```bash
   bash appimage/build-appimage.sh
   ```
6. Envie commits objetivos em português ou inglês e descreva claramente os testes executados e eventuais limitações de ambiente.

## Licença das Contribuições

Ao enviar código ou documentação para este repositório, você concorda que suas contribuições sejam licenciadas sob a mesma **Licença MIT** descrita em [`LICENSE`](./LICENSE). Caso inclua novas dependências, atualize [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) e adicione o texto integral da licença em [`licenses/`](./licenses/).
