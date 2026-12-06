# Política de Segurança — Isobar

## Versão Suportada

| Versão | Suportada |
| --- | --- |
| `2.1.2-rc.1` | Sim |
| `< 2.1.2-rc.1` | Não (atualize para a versão mais recente) |

## Arquitetura e Superfície de Ataque Local

O Isobar foi projetado para execução **100% offline** em estações de trabalho Linux:

1. **Servidor Nativo de Produção (`appimage/isobar-server.c`):**
   - Vincula-se estritamente ao endereço loopback `127.0.0.1` em porta efêmera (`0`).
   - Impede travessia de diretório (`..`, `%2e%2e`, `\`) e escape via symlinks usando `realpath()` antes de servir arquivos de `dist/`.
   - Grava configurações e cenários exclusivamente dentro de `$XDG_CONFIG_HOME/isobar/` e `$XDG_DATA_HOME/isobar/` com mutex, gravação atômica (`mkstemp` + `fsync` + `rename`) e permissões restritas (`0700`/`0600`).
   - Limita corpos de requisição JSON a 2 MiB e encerra sem processos órfãos.

2. **Servidor HTTP de Desenvolvimento (`server.ts`):**
   - Vincula-se por padrão a `127.0.0.1` (uso remoto só é habilitado explicitamente via `HOST` ou `ISOBAR_ALLOW_REMOTE=1`).
   - Valida cabeçalho `Host` contra lista de permissões loopback / `APP_URL` para mitigar ataques de DNS rebinding.
   - Valida `Origin` e `Sec-Fetch-Site` em chamadas `/api/*` e mutações, aplica política CORS restrita à mesma origem e exige `Content-Type: application/json` em rotas de persistência.
   - Restringe `POST /api/appimage/build` e flags `?rebuild=1` ao modo não-produção autenticado por token administrativo local (`ISOBAR_ADMIN_TOKEN` ou token efêmero por execução).
   - Serve artefatos exclusivamente a partir de `.appimage-out/` com nomes fixos e verificação de confinamento de caminho.

3. **Ausência de Telemetria e Chaves Embutidas:**
   - Nenhuma chave de API, segredo comercial, rastreador ou chamada de rede externa é incluída no AppImage ou no código-fonte.

## Como Reportar Vulnerabilidades

Caso identifique alguma vulnerabilidade de segurança (no servidor HTTP em C, no servidor Express de desenvolvimento, no empacotamento AppImage ou em dependências):

1. **Não** abra uma issue pública com detalhes exploráveis.
2. Utilize o canal privado **GitHub Security Advisories** do repositório `https://github.com/matheuscantalupo/Isobar/security/advisories/new` (ou entre em contato diretamente com o mantenedor).
3. Descreva versão afetada, passo a passo mínimo de reprodução e impacto estimado.
