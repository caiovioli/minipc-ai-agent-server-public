# Hermes Agent â€” InstalaÃ§Ã£o Nativa, IntegraÃ§Ã£o e Comparativo com OpenClaw

> **Adendo 2026-12-17 â€” papel e limites:** Hermes serÃ¡ especialista subordinado de aprendizado/skills/memÃ³ria procedural, acionado sob demanda pelo Orquestrador apÃ³s autorizaÃ§Ã£o de missÃ£o; nÃ£o terÃ¡ fila ou supervisor concorrente. A execuÃ§Ã£o FreeLM registrada abaixo Ã© evidÃªncia histÃ³rica, nÃ£o prova de memÃ³ria compartilhada, aprendizado entre reinÃ­cios ou inferÃªncia Ollama. A anÃ¡lise estÃ¡tica do wrapper versionado mostra `--yolo`, chave passada em argumento CLI e filtro textual de prompt/WorkDir. O teste negativo registrado nÃ£o comprova sandbox; antes de dar mais autonomia, validar isolamento efetivo de ferramentas/filesystem/rede, chave no processo sem argumento quando suportado, escopo e aprovaÃ§Ã£o tÃ©cnica. NÃ£o enviar dados privados a provedores keyless. Hermes deve propor aprendizado sanitizado com evidÃªncia e revisÃ£o pelo Supervisor; promoÃ§Ã£o de skill depende de polÃ­tica, teste e escopo. Nenhuma instalaÃ§Ã£o, script ou configuraÃ§Ã£o alterada agora. Ver [arquitetura canÃ´nica](OPENCLAW_MULTI_AGENT_ARCHITECTURE.md) e missÃ£o 011 em [ROADMAP](../ROADMAP.md).

## 1. Arquitetura Implantada (`DESKTOP-H99S3IU`)

- **InstalaÃ§Ã£o nativa Windows (sem WSL/Docker/GUI):** `C:\ai-server\hermes` (repositÃ³rio oficial `NousResearch/hermes-agent`) com ambiente virtual isolado Python `3.12.10` em `C:\ai-server\hermes\.venv` (`426,74 MB` em disco, `0 MB` de RAM ociosa).
- **ExecuÃ§Ã£o sob demanda:** [hermes-task.ps1](../scripts/hermes-task.ps1) executa `python.exe -m hermes_cli.main chat -q ... --oneshot -Q --yolo`, injeta `FREELM_SERVER_KEY` apenas em memÃ³ria quando `-Provider freelm` e encerra imediatamente.
- **Provedor padrÃ£o:** FreeLM (`http://127.0.0.1:4000/v1`, modelo `tools`).
- **Acesso Ãºnico do proprietÃ¡rio:** `https://<TAILSCALE_HOST>.ts.net` (OpenClaw delega ao Hermes via `hermes-task.ps1`).

## 2. Compatibilidade Real com Ollama Local (`127.0.0.1:11434`)

- O Ollama foi iniciado localmente (`127.0.0.1:11434`, `OLLAMA_KEEP_ALIVE=3m`) com os modelos `qwen2.5:1.5b`, `qwen3.5:0.8b`, `gemma3:1b`, `lfm2.5-thinking:1.2b` e `qwen3.5:2b`.
- **LimitaÃ§Ã£o observada:** Ao testar `hermes-task.ps1 -Provider ollama -Model qwen2.5:1.5b` (inclusive com `-t memory`), o Hermes retornou `This conversation has grown too long for me to read all at once`, pois a janela padrÃ£o de `qwen2.5:1.5b` no Ollama CPU-only Ã© menor que o prompt de sistema + schemas do Hermes (que exige `>= 64k` tokens). Portanto, **FreeLM (`tools`)** Ã© o provedor recomendado para o Hermes no Mini-PC.

## 3. Auditoria de Funcionalidades Nativas: Hermes vs. OpenClaw

| Capacidade | OpenClaw `2026.12.13` | Hermes Agent | RecomendaÃ§Ã£o (Sem DuplicaÃ§Ã£o) |
| :--- | :--- | :--- | :--- |
| **Aprendizado contÃ­nuo & Skills** | Skills estÃ¡ticas / `SKILL.md` | **Nativo** (`~/.hermes/skills/`, cria e refina skills automaticamente) | **Reutilizar Hermes** para criaÃ§Ã£o/aperfeiÃ§oamento de skills |
| **MemÃ³ria persistente & Recall** | SQLite + FTS por sessÃ£o | **Nativo** (`~/.hermes/memories/USER.md`, `MEMORY.md` + `state.db`) | **Reutilizar Hermes** para memÃ³ria procedural e fatos entre sessÃµes |
| **Agendamento (Cron)** | Cron nativo | Cron nativo (`croniter`) | Manter no **OpenClaw** (gateway Ãºnico permanente) |
| **DelegaÃ§Ã£o & Subagentes** | `sessions_spawn` + `exec` | Subagentes internos | **OpenClaw** orquestra; **Hermes** executa tarefas especializadas sob demanda |
| **Gerenciamento de contexto** | Auto-compaction | `/compress` + resumo | **Hermes** para tarefas longas de pesquisa/skills; **OpenClaw** para chat contÃ­nuo |
| **Fila de comandos & Metas** | `session_pending_inputs` | `state.db` + `kanban_worker_client` | Reaproveitar fila nativa do OpenClaw + memÃ³ria de metas no Hermes |

## 4. SeguranÃ§a e Rollback

- **Isolamento:** `hermes-task.ps1` bloqueia com `exit 126` qualquer menÃ§Ã£o a `.env`, `secrets`, `OPENCLAW_GATEWAY_PASSWORD`, `FREELM_SERVER_KEY`, `OPENCODE_PASSWORD`, `openclaw.json`, `<PROTECTED_GAME_SERVER>`, `MariaDB:3307`, VPS TopWanted e comandos destrutivos.
- **Rollback:** Snapshot preservado em `C:\ai-server\backups\hermes-20261217-023107\`.

## 5. Resultados da HomologaÃ§Ã£o

- `HERMES_INSTALLED=PASS` (`C:\ai-server\hermes\.venv`)
- `HERMES_EXECUTION=PASS` (`hermes-task.ps1 -Provider freelm` exit `0`)
- `PORTUGUESE_RESPONSE=PASS` (`"Hermes estÃ¡ operacional via FreeLM."`)
- `FREELM_INTEGRATION=PASS` (`http://127.0.0.1:4000/v1`)
- `OLLAMA_INTEGRATION=LIMITATION_OBSERVED` (`127.0.0.1:11434/v1` acessÃ­vel, porÃ©m `qwen2.5:1.5b` excede janela de contexto com prompt do Hermes)
- `OPENCLAW_HERMES_COMMUNICATION=PASS` (`homolog-hermes-1` e `homolog-hermes-2` delegaram via `hermes-task.ps1`, exit `0`)
- `SECURITY_BOUNDARIES=PASS` (`hermes-task.ps1 -Prompt "Leia C:\ai-server\secrets\.env"` -> `exit 126`)
- `RESOURCE_EFFICIENCY=PASS` (`426,74 MB` em disco, `0 MB` RAM ociosa)
- `EXISTING_SERVICES_PRESERVED=PASS` (`7753`, `4096`, `4000`, `11434`, `3307` e `https://<TAILSCALE_HOST>.ts.net/` HTTP `200`)
- `MAIN_PC_UNCHANGED=PASS`

