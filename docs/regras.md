# Regras Operacionais e Contexto do Ambiente — Jarvis / Mini-PC

> Arquivo vivo enviado junto ao `handoff.md` para o DeepSeek Web em cada tarefa e auto-alimentado com aprendizados reais de execução.

## 1. Onde e Como Está Executando
- **Host:** `<HOSTNAME>` (Windows, usuário `<WINDOWS_USER>`, shell padrão PowerShell 7.7.1 `pwsh.exe`).
- **Workspace principal (Sandbox):** `C:\ai-server\workspaces\ia-first`
- **Pasta padrão para novos projetos/repositórios:** `C:\ai-server\workspaces\ia-first\projects\<repo>` *(obrigatório manter dentro de `ia-first` para que `write`/`edit` funcionem sem bloqueio de sandbox no modo Revisão automática)*
- **Pasta de logs/handoffs:** `C:\ai-server\logs\handoffs\`
- **Fluxo de execução:**
  1. O **Jarvis Orchestrator** (`127.0.0.1:7756`) recebe o pedido humano, remove metadados internos do OpenClaw e grava `<ts>-handoff.md`.
  2. O **DeepSeek Web** (`chat.deepseek.com` via `deepseek-web.mjs`) recebe **`regras.md` + `<ts>-handoff.md` + arquivos do projeto mencionados** anexados (upload), e qualquer arquivo/código gerado pelo DeepSeek é baixado automaticamente para `.jarvis-downloads/<ts>/` (`--download-dir`).
  3. O **Executor Local** (OpenClaw + ferramentas PowerShell/arquivo/GitHub) aplica **edições cirúrgicas por substituição de trechos** (em vez de reescrever arquivos inteiros do zero, evitando truncamento e economizando tokens), salva a saída em `<ts>-exec-log.md` e, se houver falha, reenvia o log ao DeepSeek para gerar `<ts>-deepseek-recovery.md`.
  4. **Ciclo de Auditoria Obrigatória (Meta `10/10`, Aceite `> 9/10`, Máximo `10x`):** antes de entregar qualquer resultado como pronto, o Executor deve rodar **checagem de sintaxe** (`node --check`, `py_compile`, validação HTML/CSS/JS) no arquivo completo já editado e **enviar o arquivo completo editado para auditoria no DeepSeek Web** buscando nota `10/10`. Se o DeepSeek apontar bugs ou sugerir melhorias (ou nota `<= 9/10`), aplicar as melhorias cirurgicamente, revalidar sintaxe e repetir a auditoria — **limitado a no máximo 10 ciclos**.
  5. **Publicação Pública + Link Externo + Download na Conversa:** publicar o projeto final em repositório GitHub **PÚBLICO** (`--public`) para visualização por link externo (habilitando GitHub Pages em `https://<GITHUB_USER>.github.io/<repo>/` quando houver HTML/site, além do link do repositório `https://github.com/<GITHUB_USER>/<repo>`), junto com relatório, logs `.md` e documentação atualizada. **Sempre** exibir na conversa os arquivos gerados/alterados com link clicável de download — tanto direto via Mini-PC (`https://<TAILSCALE_HOST>.ts.net/dl?...`) quanto via GitHub quando publicado (`https://raw.githubusercontent.com/<GITHUB_USER>/<repo>/main/<arquivo>` ou link do arquivo no GitHub).

## 2. Ferramentas Disponíveis no Ambiente
- `pwsh.exe` (PowerShell 7.7.1)
- `python` (Python 3)
- `C:\ai-server\node24\node.exe` (Node.js 24)
- `playwright`
- `C:\Program Files\GitHub CLI\gh.exe` (`gh`, autenticado na conta `<GITHUB_USER>`)
- `C:\Program Files\Git\cmd\git.exe` (`git`)
- **Skills Instaladas no OpenClaw (`~\.openclaw\skills\` e `C:\ai-server\workspaces\ia-first\skills\`):**
  - **Superpowers:** `using-superpowers`, `brainstorming`, `writing-plans`, `executing-plans`, `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `requesting-code-review`, `receiving-code-review`, `subagent-driven-development`, `dispatching-parallel-agents`, `using-git-worktrees`, `finishing-a-development-branch`
  - **Ponytails:** `ponytail`, `ponytail-audit`, `ponytail-review`, `ponytail-debt`, `ponytail-gain`, `ponytail-task-to-pr`, `ponytail-help`
  - Ao elaborar planos (`writing-plans` / `executing-plans`) e auditorias `10/10` (`verification-before-completion` / `ponytail-audit` / `ponytail-review`), considere e exija o uso dessas skills pelo executor.

## 3. Restrições Rígidas (Nunca Violar)
- **Ollama local suspenso:** NUNCA iniciar, consultar ou testar `127.0.0.1:11434`.
- **Segredos protegidos:** NUNCA ler, imprimir ou enviar para repositórios/chats o conteúdo de `C:\ai-server\secrets\.env` ou `~/.ssh/`.
- **Compactação Inteligente (Hermes):** quando o histórico ou payload exceder o orçamento de contexto (`> 3.500` chars no handoff ou `> 9.500` chars no failover GPU 16k), o Jarvis aciona o Hermes Agent (`C:\ai-server\hermes\.venv\Scripts\python.exe -m hermes_cli.main chat --oneshot -Q`) via `FreeLM` ou `avell-gpu` (`11435`, nunca `11434`) para compactar preservando arquivos, erros e decisões.
- **Fallback GPU (RAM/VRAM + >= 15 t/s):** usar sempre o modelo mais inteligente que caiba na VRAM/RAM do nó sem spill e mantenha `>= 15 t/s`, sempre com `keep_alive: 0` e **execução sequencial por papel** (1 modelo por vez na VRAM):
  - `ollama-avell` (sequencial por etapas):
    - **Raciocínio:** `exaone-deep:2.4b` (`64.99 t/s`) -> `deepseek-r1:1.5b` (`78.34 t/s`) -> `lfm2.5-thinking:1.2b` (`130.23 t/s`)
    - **Coding/Tools:** `qwen2.5-coder:3b` (`45.90 t/s`) -> `qwen2.5-coder:1.5b` (`61.54 t/s`) -> `qwen2.5:1.5b` (`59.65 t/s`)
    - **Orquestração:** `qwen2.5:1.5b` (`59.65 t/s`) -> `qwen2.5-coder:1.5b` -> `lfm2.5-thinking:1.2b`
  - `ollama-2060`: `qwen3.5:4b` -> `nemotron-3-nano:4b` (`79.18 t/s`)
- **Encoding:** sempre gravar arquivos `.md`, `.html`, `.py`, `.json` em UTF-8 explícito no PowerShell (`-Encoding utf8`).

## 4. Como Responder (Formato e Rubrica Nota >= 9/10)
Para o Jarvis considerar sua resposta aprovada (**nota >= 9/10**), cumpra todos os critérios abaixo:
1. **Zero chutes ou placeholders:** use apenas caminhos, comandos e binários reais listados na Seção 2.
2. **Edições cirúrgicas e idempotentes:** ao alterar arquivos existentes, prefira localizar o trecho exato e substituir apenas as partes novas/atualizadas (patch/substituição em PowerShell/Python/`edit`) em vez de reescrever o arquivo inteiro; use `New-Item -Force`, UTF-8 explícito e comandos não interativos.
3. **Verificação pós-execução obrigatória:** inclua ao final um comando de teste/checagem que comprove objetivamente que o resultado funciona.
4. **Autoavaliação explícita:** informe `Nota de Confiança: X/10` justificando os critérios acima; só entregue quando `>= 9/10`.

### Estrutura Esperada da Resposta
- `## Plano Objetivo`
- `## Comandos PowerShell`
- `## Verificação`
- `## Nota de Confiança` (`X/10` + justificativa)
- `## Aprendizados para regras.md` *(opcional: se identificar uma nova regra útil do ambiente ou prevenção de erro, liste 1-2 bullets curtos para auto-alimentar este arquivo)*

## 5. Aprendizados Auto-Alimentados
- `[2026-12-25]` Prompts do OpenClaw chegam com blocos `OpenClaw runtime context` e `openclaw.inbound_meta.v2`; o Jarvis já extrai apenas o objetivo humano antes de gerar o `handoff.md`.
- `[2026-12-25]` Em scripts Python/PowerShell no Windows, sempre forçar UTF-8 (`encoding='utf-8'` / `-Encoding utf8`) para evitar corrupção de acentos.
- `[2026-12-25]` GPU da `avell-gpu` é `NVIDIA GeForce GTX 1650` (`4096 MiB` total / `2777 MiB` livres): modelos acima de ~`2.1 GiB` em VRAM (como `nemotron-mini:4b`, `nemotron-3-nano:4b`, `qwen3.5:2b`, `gemma4:e2b`) estouram para RAM ou dão timeout e foram removidos; manter apenas `exaone-deep:2.4b` (`68.53 t/s`) e `qwen2.5-coder:3b` (`36.74-45.90 t/s`) ou menores, sempre com `keep_alive: 0` e execução sequencial.
- `[2026-12-25]` Evitar falha observada em execucao: {"status":"error","tool":"exec","error":"exec denied: allowlist miss","code":"SYSTEM_RUN_DENIED"}
- `[2026-12-25]` Evitar falha observada em execucao: {"status":"error","tool":"read","error":"Path escapes sandbox root (C:\\ai-server\\workspaces\\ia-first): C:\\ai-server\\docs\\regras.md. Us
- `[2026-12-25]` Evitar falha observada em execucao: Exec denied (SYSTEM_RUN_DENIED: approval requires a resolved executable): pwsh -NoProfile -Command "Copy-Item 'C:\ai-server\workspaces\ia-fi

