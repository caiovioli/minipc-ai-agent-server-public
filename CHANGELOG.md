# CHANGELOG
**Última atualização:** 2026-12-25
**Escopo:** Histórico consolidado de mudanças relevantes no projeto Mini-PC AI Agent Server.

---

## [2026-12-25] — Expansão IA-FIRST & Auditoria Operacional
- Implementado ciclo completo **Handoff → DeepSeek → Exec Log → Loop de Recuperação** com arquivos .md permanentes e timestamp em C:\ai-server\logs\handoffs\ (<ts>-handoff.md, <ts>-deepseek-plan.md, <ts>-exec-log.md, <ts>-deepseek-recovery.md) e extração limpa do pedido humano removendo metadados do OpenClaw.
- Adicionada regra permanente em SOUL.md e AGENTS.md: toda entrega relevante deve registrar relatório em .md no repositório GitHub respectivo (criando um novo repositório privado caso não exista para o assunto).
- Corrigido strictInlineEval=false + subagents.model=freelm/fast + bypass do revisor interno no Jarvis para eliminar timeouts de 30s na Revisão Automática; corrigido encoding do nome de exibição do jarvis/auto e adicionadas regras em memory/lessons.md contra python -c multi-linha e builtins copy/dir.
- Adicionado suporte a upload de arquivos .md (--file), clique automático em **Tentar novamente** / **Retry** / **Regenerar** e recuperação inteligente via leitura do DOM no Playwright em scripts/deepseek-web.mjs.
- Interceptação automática e obrigatória do **DeepSeek Web** (deepseek-web.mjs com auto-reset --new / recuperação de limite de conversa) integrada no jarvis/auto (jarvis-orchestrator.mjs), com aviso obrigatório ao usuário em caso de falha do DeepSeek.
- Configurado Chromium persistente (127.0.0.1:9222, perfil C:\ai-server\state\deepseek-browser-profile) com scripts/Start-DeepSeekBrowser.ps1 e automação scripts/deepseek-web.mjs (Playwright CDP) + plugin rowser habilitado no OpenClaw para consultar https://chat.deepseek.com.
- Tornado o **Quality Gate >= 9/10** uma exigência obrigatória em SOUL.md (ia-first e jarvis) e no núcleo de jarvis-orchestrator.mjs (inclusive no fluxo hasTools), removendo a skill opcional quality-gate-9-10.
- Implementado **Quality Gate >= 9/10** (eviewAndRefineQuality no jarvis-orchestrator.mjs + skill quality-gate-9-10) com revisão por IA supervisora, refinamento automático e validação web antes da execução/entrega.
- Adicionado failover automático de 	ool_calls no jarvis-orchestrator.mjs: quando o FreeLM retornar 503/429/timeout, o Jarvis encaminha automaticamente para workers GPU online (vell-gpu/ollama-2060) com suporte nativo a 	ool_calls; reduzido maxWait de 55s para 12s em reelm-server.mjs.
- Auditoria completa e otimizações aplicadas (docs/AUDIT_AND_OPTIMIZATIONS.md): probe automático de saúde dos workers a cada 30s (probeWorkers) + ordenação por last_tps + telemetria hasTools no jarvis-orchestrator.mjs; endurecimento de openclaw.json (strictInlineEval=true, lockoutMs=300000, limpeza de plugin nthropic); RemoteSigned no PowerShell e limpeza de C:\ai-server\tmp\.
- Criado modelo **jarvis/live (JARVIS-LIVE)** a custo R$ 0 para conversa por voz curta/humana (scripts/Jarvis-LiveVoice.ps1 + /v1/chat/completions modo live em jarvis-orchestrator.mjs) e instaladas 22 skills (obra/superpowers + DietrichGebert/ponytail) em ~/.openclaw/skills/ e nos workspaces ia-first e jarvis.
- Instalado Playwright 1.66.1 + Chromium 1260 em C:\ai-server\scripts com suíte de verificação E2E (scripts/test-playwright.mjs).
- Atualizado OpenClaw para 2026.12.21 (65b513a), removida rota /top (7755), adicionados scripts de auto-atualização (OpenClaw-SelfUpdate.ps1), instalação remota de modelos (Remote-PullModel.ps1, bloqueando Mini-PC local), reconexão automática (Ensure-Reconnection.ps1, Start-AvellTunnel.ps1, MiniPC-AI-Watchdog) e skill skills/self-evolution/SKILL.md.
- Configurado messages.queue.mode = "followup" no OpenClaw (enfileiramento sequencial automático de prompts após conclusão da resposta atual, mantendo llowCollaborativeSteering: true) e adicionada entrada powershell.exe (ny args) à allowlist de exec para comandos gh/git.
- Criados os repositórios `caiovioli/minipc-ai-agent-server-private` e `caiovioli/minipc-ai-agent-server-public` com `IA_FIRST.md` e snapshots sanitizados (`config/openclaw.sanitized.json` / `config/openclaw.example.json`).
- Adicionados endpoints OpenAI-compatible (`/v1/models`, `/v1/chat/completions`) ao `jarvis-orchestrator.mjs` (`7756`) e registrado `jarvis/auto` como modelo selecionável e padrão no OpenClaw (`openclaw.json`), preservando 100% dos recursos originais do OpenClaw na rota principal `/`.
- Criadas as tarefas agendadas `MiniPC-AI-Jarvis` e `MiniPC-AI-TopCommandCenter` (`AtStartup`, `pwsh.exe` `7.7.1`, `S4U`, `Highest` via `scripts/Enable-JarvisAutostart.ps1`), atualizado `agent:main:main` para `jarvis/auto` via `sessions.patch` e configurados os atalhos `Win + X` para abrir o Windows Terminal (`wt.exe`) com PowerShell 7.7.1.
- Expandida documentação técnica em `docs/`: `JARVIS.md`, `COMMAND_CENTER.md`, `AGENTS.md`, `MODELS.md`, `TASKS.md`, `NETWORK.md`, `SECURITY_AUDIT.md`, `BACKUPS.md`, `LOGS.md` e `RUNBOOK.md`.
- Documentado estado em execução: OpenClaw `2026.12.13` na porta `7753` (TLS), Tailscale Funnel (`/`, `/cc`, `/top`), cron nativo `Memory Dreaming Promotion`, e Ollama local `11434` suspenso.

## [2026-12-17] — Jarvis, `/top`, HTTPS 7753 e Benchmarks Multi-Nó
- `15ee95c`: Jarvis com `keep_alive=0` sob demanda, streaming SSE, remoção de timeout total rígido e grounding web em tempo real (`web-browse.mjs`).
- `f54f4f3`: Adicionado orquestrador autônomo multi-nó (`jarvis-orchestrator.mjs`, `jarvis-cli.mjs`) e Jarvis definido como padrão no `/top`.
- `e0aabab`: Reconstrução do `/top` Command Center e verificação de 27 LLMs não-minipc em `redor.app`.
- `57b807e`: Benchmark do Xiaomi Redmi Note 12 4G e resultados de 300s no `/top`.
- Migração do OpenClaw Gateway para HTTPS na porta `7753` com Tailscale Funnel (`OPENCLAW-HTTPS-7753.md`) e suspensão do Ollama local no MINI-PC.

## [2026-12-16] — Implantação Inicial e Homologação
- Implantação base no `<HOSTNAME>`: OpenCode `v2.5.1` (`4096`), FreeLM `v0.7.2` (`4000`, `freelm-server.mjs`), OpenClaw `2026.12.13`, Tailscale Unattended e tarefas `MiniPC-AI-*`.
- Adotado protocolo permanente `TERMINAL-60` (teto rígido de `300s`) e política `R$ 0` em `C:\ProgramData\opencode\opencode.json`.

## 2026-12-25 (Atualização Jarvis + DeepSeek + Avell GTX 1650)
- **Handoff & Regras Vivas (docs/regras.md)**: envio conjunto de egras.md + <ts>-handoff.md ao DeepSeek Web com rubrica explícita (>= 9/10), auto-alimentação de aprendizados e preservação de raciocínio parcial ([DEEPSEEK_PARCIAL_RACIOCINIO]).
- **DeepSeek Web (scripts/deepseek-web.mjs)**: ativação automática de Pensamento Profundo + Pesquisa inteligente, detecção/retry de Failed to load message, captura do bloco final após término da geração e --new automático por nova tarefa humana.
- **Auditoria Pré-Entrega & GitHub Público**: exigência obrigatória de auditoria no DeepSeek buscando 10/10 (aceite apenas > 9/10) e publicação em repositório GitHub público com link externo.
- **Failover GPU Avell (NVIDIA GeForce GTX 1650, 4096 MiB / 2777 MiB livres)**:
  - Repasse completo do plano DeepSeek (extraMsgs + .jarvis-latest-plan.md no workspace) ao failover GPU.
  - Especialização sequencial por papel com keep_alive: 0: Raciocínio (exaone-deep:2.4b @ 68.53 t/s) -> Coding/Tools (qwen2.5-coder:3b @ 36.74-45.90 t/s) -> Orquestração (qwen2.5:1.5b @ 59.65 t/s).
  - Removidos modelos que estouraram VRAM/RAM ou deram timeout (
emotron-mini:4b, 
emotron-3-nano:4b, qwen3.5:2b, llama3.2:3b, gemma4:e2b).

## 2026-12-25 (Consolidado Final: Hermes, Skills no Handoff, Upload/Download, /dl e Auditoria 10x)
- **Hermes ContextCompressor (scripts/hermes-compact.py, scripts/hermes-task.ps1)**: compactação inteligente de contexto via módulo gent.context_compressor.ContextCompressor (FreeLM fast -> fallback vell-gpu 11435, nunca 11434), acionada automaticamente em handoffs longos (> 3.500 chars) e antes de failover GPU 16k (> 9.500 chars).
- **Handoff Contextualizado + Skills (scripts/jarvis-orchestrator.mjs)**: lê todo o histórico da conversa do OpenClaw + catálogo local de skills Superpowers e Ponytails (SKILL.md) antes de consultar o DeepSeek Web, sintetizando objetivo consolidado, progresso e skills aplicáveis.
- **Upload & Download com DeepSeek (scripts/deepseek-web.mjs)**: upload automático de arquivos reais do workspace mencionados na conversa (--file) e download automático dos arquivos/blocos gerados pelo DeepSeek (--download-dir para .jarvis-downloads/<ts>-<slug>/).
- **Download Direto na Conversa + GitHub (/dl via Tailscale Funnel)**: endpoint HMAC-SHA256 em http://127.0.0.1:7756/dl exposto em https://<TAILSCALE_HOST>.ts.net/dl, com instrução obrigatória de exibir links [Baixar <nome>] (Mini-PC e GitHub aw/lob) na conversa.
- **Edições Cirúrgicas + Ciclo de Auditoria 10x (docs/regras.md)**: prioridade para substituições localizadas em vez de reescrever arquivos inteiros, validação prévia de sintaxe, envio do arquivo completo editado para auditoria 10/10 no DeepSeek (aceite > 9/10, máximo 10 ciclos) e publicação em repositório GitHub público.
- **Nomenclatura Contextualizada por Conversa**: todos os .md de handoff, plano, exec-log, recuperação, auditoria e pasta de download incluem <timestamp>-<slug-da-conversa>.
