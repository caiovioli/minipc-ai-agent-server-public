# Missão 002B — Correção Prioritária de Context Overflow nos Modelos Locais

## 1. Causa Raiz Comprovada (Pré-Voo no OpenClaw)

- **Evidência nos logs (`openclaw-2026-12-17.log` às `04:26:51.843`):**
  `[context-pressure-diagnostic] admitted provider attempt for ollama-avell/qwen2.5:1.5b route=compact_only estimatedPromptTokens=14388 promptBudgetBeforeReserve=6144`
- A falha ocorria **antes de qualquer requisição HTTP ao Ollama**, porque:
  1. Os modelos locais (`ollama`, `ollama-avell`, `ollama-2060`) estavam limitados a `contextWindow: 8192` (`promptBudgetBeforeReserve = 6144`).
  2. O prompt inicial padrão do OpenClaw para `"Olá"` somava **`14.388` tokens** (prompt base + `25+` schemas de ferramentas do perfil `coding` + `52` skills embutidas + `~1.200` tokens de arquivos de bootstrap).
- **Capacidade real reportada pelo Ollama (`/api/show`):** `qwen2.5:1.5b` / `gemma3:1b` / `qwen2.5:3b` = `32.768`; `lfm2.5-thinking:1.2b` = `128.000`; `llama3.2:1b` = `131.072`; `qwen3.5:0.8b` / `2b` / `4b` / `nemotron-3-nano:4b` = `262.144`.

## 2. Correção Nativa Aplicada (`openclaw.json`)

- **Snapshot de rollback:** `C:\ai-server\backups\mission002b-20261217-043247\openclaw.json`.
- `skills.allowBundled = []` (remove as 52 skills embutidas não utilizadas do prompt).
- `tools.byProvider` para `ollama`, `ollama-avell` e `ollama-2060`: `allow: ["exec", "read", "write", "edit", "ls", "session_status"]` (preserva o perfil `coding` completo no `freelm` sem remover ferramentas globalmente).
- `agents.defaults.bootstrapMaxChars = 4000`, `agents.defaults.bootstrapTotalMaxChars = 8000`.
- `contextWindow = 16384`, `contextTokens = 16384`, `maxTokens = 2048` nos provedores locais (`<= 50%` da capacidade nativa real `>= 32.768`).
- Validado com `openclaw config validate` (`Config valid`, `VALIDATE_EXIT=0`).

## 3. Homologação Real pelo OpenClaw Gateway

- **AVELL (`ollama-avell/qwen2.5:1.5b`) — 1ª mensagem (`"Olá"`):** `TEST1_EXIT=0` (resposta em PT-BR sem overflow).
- **AVELL (`ollama-avell/qwen2.5:1.5b`) — 2ª mensagem (`"Qual e 2 + 2?"`):** `TEST2_EXIT=0` (`"2 + 2 é igual a 4."`).
- **Mini-PC CPU (`ollama/qwen2.5:1.5b`) — 1ª mensagem (`"Olá"`):** `TEST3_EXIT=0` (resposta em PT-BR).
- **Chamada de ferramenta (`ollama-avell/qwen2.5:1.5b` — `exec hostname`):** `TEST4_EXIT=0` (`DESKTOP-H99S3IU`).
- **FreeLM preservado (`freelm/tools`):** `TEST5_EXIT=0` (`OK_FREELM`).

---

## 4. Desativação Temporária dos Modelos Locais do Mini-PC (2026-12-17)

- Conforme solicitação do proprietário, o provedor local do Mini-PC (`ollama` em `127.0.0.1:11434`) foi removido temporariamente do `openclaw.json` (`C:\ai-server\backups\disable-minipc-ollama-*`) e o processo `ollama.exe` local foi encerrado (`PORT_11434_OPEN=False`), sem executar benchmarks nele.
- Permanecem ativos: `freelm/*` (`4000`), `ollama-avell/*` (`11435`), `ollama-2060/*` (`11436`), OpenClaw (`7753`) e OpenCode (`4096`).
