# Roadmap â€” Melhorias Futuras Propostas

> **ORDEM VIGENTE â€” PRIORIDADE ZERO (2026-12-17):** modelos Ollama CPU do MINI-PC (`ollama` / localhost:11434) devem ser desativados temporariamente por solicitaÃ§Ã£o do proprietÃ¡rio, antes de qualquer outra execuÃ§Ã£o. NÃ£o inferir, carregar, baixar, testar, benchmarkar, gerar embeddings, usar como fallback ou reativar automaticamente atÃ© nova autorizaÃ§Ã£o explÃ­cita. Preservar arquivos e histÃ³rico. A matriz de modelos deve marcar SUSPENSO/ADIADO, sem resultados inventados. OpenClaw e serviÃ§os da central permanecem ativos; AVELL, LIAN-LI e FreeLM autorizados podem continuar. Adiar somente a parte das missÃµes 001/002/002B/002C/012 e GitHub que exige CPU local, sem cancelar o backlog nem declarar offline integral aprovado. O fluxo operacional, rollback e critÃ©rios de aceite constam em [Prioridade Zero do handoff](docs/ANTIGRAVITY_EXECUTION_HANDOFF.md#prioridade-zero--suspensÃ£o-temporÃ¡ria-dos-modelos-cpu-do-mini-pc-ordem-expressa-do-proprietÃ¡rio-em-2026-12-17). Estado: requisito, nÃ£o execuÃ§Ã£o verificada.

> **AtualizaÃ§Ã£o canÃ´nica â€” 2026-12-17:** [Arquitetura de orquestraÃ§Ã£o por missÃ£o](docs/OPENCLAW_MULTI_AGENT_ARCHITECTURE.md) define papÃ©is, autorizaÃ§Ã£o por missÃ£o, distribuiÃ§Ã£o e critÃ©rios de aceitaÃ§Ã£o. Os blocos anteriores abaixo permanecem como histÃ³rico e backlog; evidÃªncias mais recentes prevalecem sobre descriÃ§Ãµes antigas. Esta revisÃ£o nÃ£o altera runtime nem encerra missÃµes operacionais.

## Ãndice integrado de execuÃ§Ã£o â€” revisÃ£o 2026-12-17

**DireÃ§Ã£o aprovada como requisito:** MINI-PC Ã© a central permanente e ponto de contato do proprietÃ¡rio. PrÃ©-Orquestrador recebe e esclarece; Orquestrador principal confere entendimento, planeja e recomenda modelos, solicita autorizaÃ§Ã£o humana por missÃ£o e sÃ³ entÃ£o delega; supervisor valida trabalho e aprendizado. AVELL e LIAN-LI sÃ£o capacidade opcional sob demanda. OpenClaw LIAN-LI permanece independente e pode desenvolver/homologar, sem ser dependÃªncia da central. Hermes Ã© especialista subordinado de aprendizado. Esta direÃ§Ã£o atualiza a intenÃ§Ã£o histÃ³rica de tornar LIAN-LI diretor central; nenhuma troca de runtime foi realizada.

Estados: **R** requisito; **D** decisÃ£o arquitetural; **P** proposta; **V** verificado historicamente no escopo dos relatÃ³rios; **L** pendÃªncia/limitaÃ§Ã£o. Um PASS pontual nÃ£o encerra a missÃ£o abrangente.

| MissÃ£o | DependÃªncia / fase histÃ³rica | Estado e prÃ³ximo gate |
|---|---|---|
| 000 â€” estabilidade e permissÃµes | IA-01/02 | V parcial: 36 regras MINI-PC e limites verificados; regressÃ£o e recuperaÃ§Ã£o independente. |
| 001 â€” autodiagnÃ³stico e inferÃªncia local/offline | IA-02 | V parcial: benchmark e turnos locais; offline sem internet + reinÃ­cio e inventÃ¡rio atual pendentes. |
| 002 â€” contexto e memÃ³ria | IA-02/07 | V parcial: correÃ§Ãµes 000/002 e 002B; expansÃ£o progressiva, memÃ³ria semÃ¢ntica, compactaÃ§Ã£o e persistÃªncia ainda nÃ£o homologadas. |
| 002B â€” overflow local | IA-02 | V cinco testes no relatÃ³rio; nÃ£o comprova todos os modelos/contextos. Reconciliar Nemotron Mini 4K antes de usar. |
| 002C â€” Model Control Center | IA-02/03/05 | R/P: mostrar quatro limites de contexto, personalizar por sessÃ£o, esforÃ§o suportado, validar alocaÃ§Ã£o/consumo. |
| 003 â€” metas e fila persistentes | IA-03 | R/D: subdivisÃµes Aâ€“E abaixo; preservar `/goal` e controle de fila originais. |
| 003A â€” PrÃ©-Orquestrador | 001/002B | R/D: recepÃ§Ã£o permanente, resposta em portuguÃªs, contexto leve, entender intenÃ§Ã£o sem executar missÃ£o. |
| 003B â€” Orquestrador principal | 003A | R/D: validar escopo e plano, selecionar modelos/alternativas e critÃ©rios. |
| 003C â€” autorizaÃ§Ã£o por missÃ£o | 003B | R/D: gate tÃ©cnico, aprovaÃ§Ã£o por versÃ£o, reaprovaÃ§Ã£o em mudanÃ§a material, supervisor inicial; teste negativo obrigatÃ³rio. |
| 003D â€” /goal e fila | 003C | R/P: persistÃªncia server-side, fila, pausa/retomada/cancelamento, idempotÃªncia/reboot. |
| 003E â€” inteligÃªncia de skills | 003C/002 | R/P: curadoria, revisÃ£o, load seletivo, testes, sem reinstalar 52 skills globalmente. |
| 004 â€” LIAN-LI sob demanda | IA-04 | V parcial: tÃºnel reverso/inventÃ¡rio de dois modelos; timeout tags e gatilho/recursos pendentes. |
| 005 â€” Command Center multi-sessÃ£o | IA-05/003D | R: 50/50, filas e eventos, histÃ³rico independente e mobile. |
| 006 â€” workers e supervisor | IA-03/003C/003D | R/D: especializaÃ§Ã£o, dependÃªncias, seguranÃ§a, limites e validaÃ§Ã£o independente. |
| 007 â€” Generative UI | IA-06 | R: grÃ¡ficos nas respostas, fallback, seguranÃ§a e acessibilidade. |
| 008 â€” mobile/PWA | IA-05/06 | R/P: design responsivo desde 005. |
| 009 â€” agentes externos | IA-03/08 | P: OpenCode jÃ¡ teve delegaÃ§Ã£o especÃ­fica, Codex/Antigravity por adaptadores oficiais a auditar. |
| 010 â€” roteamento inteligente | IA-04/03 | R/P: disponibilidade, custo, contexto, recursos, qualidade e consentimento por missÃ£o. |
| 011 â€” memÃ³ria durÃ¡vel e aprendizado auditado | IA-07 | V Hermes oneshot por FreeLM e delegaÃ§Ã£o; P integraÃ§Ã£o memÃ³ria, skill lifecycle, supervisor, recuperaÃ§Ã£o/reboot; limite local e auditoria de seguranÃ§a do wrapper pendentes. |
| IA-08/09, X01â€“X09 | frentes histÃ³ricas | Preservadas integralmente abaixo, nÃ£o renumeradas nem canceladas. |

**Ordem recomendada (nÃ£o autorizaÃ§Ã£o de implementaÃ§Ã£o):** retomar leitura/diagnÃ³stico 000â€“002; provar fluxo curto 003Aâ†’003Bâ†’003C com uma tarefa reversÃ­vel supervisionada; persistir 003D e validar com 005/006; tratar 004 e 010 apÃ³s auditoria de recursos/tÃºneis, sem bloquear fluxo CPU; integrar 003E/011 de forma seletiva; 007/008 desde a UI inicial; 009 um adaptador por vez; IA-09 homologaÃ§Ã£o integrada. NÃ£o expandir horizontalmente antes de validar o corte vertical. XIAOMI e HD externo mantÃªm seus prÃ³prios estados/adiamentos.

> **Nota:** Os itens abaixo sÃ£o propostas de evoluÃ§Ã£o futura e **nÃ£o** estÃ£o implantados no estado atual homologado.

## Curto Prazo (Maior Capacidade, VazÃ£o e Privacidade)

1. **Adicionar 2 a 4 chaves gratuitas oficiais no `C:\ai-server\secrets\.env`:**
   - `GEMINI_API_KEY` (Google AI Studio â€” alta cota gratuita, suporte a `tools` e janela longa).
   - `GROQ_API_KEY` (Groq â€” baixa latÃªncia, 30 req/min / 1.000 req/dia por modelo).
   - `OPENROUTER_API_KEY` (OpenRouter `:free` â€” modelos gratuitos adicionais com `freeOnly` ativo).
   - `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (10.000 Neurons/dia gratuitos).
   - *BenefÃ­cio imediato:* o `freelm-server.mjs` jÃ¡ carrega automaticamente via `providersFromEnv({ keyless: false })` assim que as chaves forem preenchidas e a tarefa `MiniPC-AI-FreeLM` for reiniciada.

## MÃ©dio Prazo (Rede, HTTPS e Observabilidade)

2. **TLS / HTTPS na LAN via Tailscale Serve ou proxy reverso local (Caddy):**
   - Proteger credenciais Basic Auth na rede Wi-Fi com HTTPS.
3. **Painel de mÃ©tricas simples de roteamento:**
   - Consolidar contadores de `EVENT:success`, `EVENT:error`, `EVENT:wait` e `ewma_latency_ms` por provedor.

## Longo Prazo (UX AvanÃ§ada)

4. **Avaliar OpenChamber (`openchamber/openchamber`):**
   - Somente caso seja necessÃ¡rio multi-run paralelo com UI dedicada de worktrees/diff (exigiria Node `>= 24.14`).


---

# IA-FIRST â€” Roadmap integrado de execuÃ§Ã£o (2026-12-16)

## MissÃ£o e responsabilidade

OpenClaw LIAN-LI assume progressivamente o papel de engenheiro sÃªnior e diretor de agentes; proprietÃ¡rio define objetivos e homologa UX. MINI-PC Ã© a central permanente; Antigravity fica como recuperaÃ§Ã£o e auditoria independente. Esta missÃ£o real Ã© a homologaÃ§Ã£o da transferÃªncia de responsabilidade. NÃ£o declarar sucesso por documentaÃ§Ã£o ou simulaÃ§Ã£o. Consultar README, AGENTS e docs antes de agir. Preservar integralmente regras de seguranÃ§a existentes; este roadmap nÃ£o amplia permissÃµes nem substitui aprovaÃ§Ãµes. NÃ£o tocar VPS TopWanted, FiveM, MariaDB, runners ou backups existentes. NÃ£o usar rotas pagas nem contornar cotas. NÃ£o enviar segredos ou cÃ³digo privado a provedores sem polÃ­tica adequada. NÃ£o iniciar frente de HD externo/backups agora.

## Baseline e evidÃªncias

- [x] MINI-PC: OpenCode + FreeLM, PowerShell, GitHub caiovioli, sessÃµes paralelas e failover, conforme README; recuperaÃ§Ã£o de sessÃ£o explicitamente retomada, nÃ£o assumir retomada automÃ¡tica.
- [x] **LIAN-LI (PermissÃµes e Autonomia â€” Homologado em 2026-12-16):** PolÃ­tica nativa `allowlist` + `argPattern` + `askFallback=deny` + `tools.elevated=false` aplicada em `agents["*"]` (24 regras), ACLs corrigidas via `openclaw security audit --fix`, wrappers `admin-minipc.ps1`, `gh-iafirst.ps1` e `dev-ps.ps1` criados e validados (20 operaÃ§Ãµes autorizadas sem prompt + 6 operaÃ§Ãµes proibidas bloqueadas; sessÃµes e 7 contas `gh` preservadas). Ver [docs/PERMISSIONS.md](docs/PERMISSIONS.md).
- [x] **LIAN-LI (Auditoria Corretiva, Git Creds, Contexto, `TERMINAL-60` e OpenCode AssÃ­ncrono â€” Homologado em 2026-12-16):** Corrigidas credenciais Git locais do `repo-minipc` (`git-cred-caiovioli.ps1` + `gh-iafirst.ps1`), `OLLAMA_CONTEXT_LENGTH=32768`, `contextTokens=24576`/`maxTokens=4096`, `IDENTITY.md`/`SOUL.md`/`AGENTS.md` canÃ´nicos e `opencode-async.ps1` (`opencode/mimo-v2.6-flash-free` com `< NUL`). Homologado E2E na sessÃ£o `homolog-e2e-real` (leitura de `ROADMAP.md`, branch `homolog/openclaw-audit-20261216`, alteraÃ§Ã£o reversÃ­vel, `PERM_TEST_OK`, commit `057b838`, delegaÃ§Ã£o assÃ­ncrona `oc-20261216-200632-52b07b` com conversa contÃ­nua simultÃ¢nea e retorno a `main`). Ver [docs/KNOWN_ERRORS.md](docs/KNOWN_ERRORS.md).
- [x] **MINI-PC (Ollama CPU + Benchmark PT-BR + OpenClaw â€” Homologado parcialmente em 2026-12-17):** Ollama `v0.40.22` CPU-only instalado em `C:\ai-server\ollama\`, provedor `ollama` com 7 modelos locais adicionado e validado no `openclaw.json` (`openclaw config validate` + `openclaw models list --all --provider ollama`). 4 modelos medidos em `ctx=2048` (`qwen2.5:1.5b` recomendado: `15,56 t/s`, `PT-BR 85/100`, `Tools 100/100`); 3 pulls falharam por DNS transitÃ³rio (`llama3.2:1b`, `qwen2.5:3b`, `qwen3.5:2b`). Ver [docs/BENCHMARKS_MINIPC.md](docs/BENCHMARKS_MINIPC.md).
- [x] **MINI-PC (OperaÃ§Ã£o Independente, Autostart, Energia e PreparaÃ§Ã£o Tailscale Serve â€” Homologado em 2026-12-16):** Auditoria completa confirmou zero dependÃªncias operacionais do LIAN-LI (referÃªncia obsoleta em `workspaces\ia-first\AGENTS.md` removida). Registrada tarefa `MiniPC-AI-Ollama` (`AtStartup`, `S4U`, `RestartCount=3`), `disk-timeout-ac=0` somado a `standby=0`/`hibernate=0`, `HealthCheck.ps1` expandido para os 5 serviÃ§os, `tailscale set --unattended` (`ForceDaemon=True`) e `openclaw.json` atualizado com `https://<TAILSCALE_HOST>.ts.net` em `allowedOrigins` e `trustedProxies` (`openclaw config validate` OK, pareamento e 28 regras de `allowlist` preservados). Validado E2E no MINI-PC: `Ollama` (`qwen2.5:1.5b` -> `OLLAMA_STANDALONE_OK`), `gh` (`caiovioli`) e tarefa real `openclaw agent` (`homolog-standalone-20261216`). Pendente apenas habilitaÃ§Ã£o de Serve/HTTPS Certificates no Tailscale Admin Console pelo proprietÃ¡rio para concluir o bind HTTPS privado (`443` e `8443`).
- [ ] **LIAN-LI (Benchmark 11 modelos + ExpansÃ£o de Contexto â€” Em andamento):** Ollama migrado para `Z:\AI\ia-first\ollama-models` (junction em `C:\Users\VIOLI\.ollama\models`), executor `benchmarks/lian-li/` criado e `4/11` modelos medidos em `ctx=4096` (`qwen3.5:4b` `56,82 t/s` `100% GPU` `coding=100` `tools=100`). Pendentes 7 modelos restantes em `4096` e expansÃ£o `2048..32768`. Ver [docs/BENCHMARKS_LIANLI.md](docs/BENCHMARKS_LIANLI.md).
- [ ] LIAN-LI: reconfirmar relatÃ³rio Antigravity de OpenClaw, Ollama Qwen3.5 4B, RTX 2060, 14,53 tokens/s aquecido, TTFT 2,14s, contexto 32768 com KV q8_0; cold start atÃ© 84s sob pressÃ£o de RAM. Revalidar versÃµes, delegaÃ§Ã£o OpenCode, GitHub e persistÃªncia; nÃ£o tratar relatÃ³rio externo como teste prÃ³prio.
- [ ] Confirmar hostnames atuais, endereÃ§os MINI-PC <MINIPC_LAN_IP> e LIAN-LI <LIANLI_LAN_IP>, inventÃ¡rio, portas e recursos livres. Nomes desejados MINI-PC e LIAN-LI; renomear somente apÃ³s auditoria de dependÃªncias e aprovaÃ§Ã£o de reboot. Avaliar reserva DHCP.

## Fases ordenadas (todas pendentes salvo baseline)

### IA-01 â€” AssunÃ§Ã£o e acesso remoto
- [ ] LIAN-LI lÃª repositÃ³rio, verifica shell, SSH autenticado com host key validada, GitHub leitura/escrita em branch de teste conforme AGENTS, delegaÃ§Ã£o OpenCode. NÃ£o copiar credenciais administrativas indiscriminadamente. Verificar permissÃµes reais e pedir aprovaÃ§Ã£o apenas quando necessÃ¡ria.
- [ ] Executar alteraÃ§Ã£o reversÃ­vel em workspace MINI-PC e comprovar leitura remota, rollback e evidÃªncias GitHub. Estabelecer recuperaÃ§Ã£o independente do OpenClaw ativo, sem modificar a prÃ³pria instalaÃ§Ã£o sem rollback.
- [ ] Registrar baseline, plano curto e bloqueios; usar branches/worktrees isolados, commits pequenos, PRs e aprovaÃ§Ã£o conforme polÃ­tica. NÃ£o executar dois escritores no mesmo arquivo.

### IA-02 â€” OpenClaw permanente e inferÃªncia local
- [ ] Instalar/homologar OpenClaw no MINI-PC preservando OpenCode/FreeLM. Reutilizar runtimes quando compatÃ­veis, separar dados, portas e segredos. Configurar autostart e health check com recuperaÃ§Ã£o limitada.
- [ ] Instalar/homologar Ollama CPU local com modelo leve adequado a ferramentas e portuguÃªs. Medir 0.8B/2B/4B ou candidatos equivalentes somente conforme disponibilidade e recursos; escolher por qualidade, TTFT, tokens/s, RAM e contexto. Evitar carregar modelos simultÃ¢neos sem necessidade. Reduzir schemas/contexto por mecanismos nativos; 4096 nÃ£o Ã© pressuposto vÃ¡lido.
- [ ] Provar conversa local com LIAN-LI desligado e internet indisponÃ­vel, sem depender de provedores externos. Integrar FreeLM para rotas online gratuitas e fallback respeitando cotas e privacidade. Chaves oficiais opcionais dependem do proprietÃ¡rio.

### IA-03 â€” OrquestraÃ§Ã£o assÃ­ncrona e autonomia
- [ ] OpenClaw como interlocutor Ãºnico, delegando OpenCode e agentes especializados. Provar trÃªs tarefas independentes em segundo plano enquanto proprietÃ¡rio conversa, altera/cancela uma tarefa sem interromper as demais, recebe conclusÃ£o e recupera estado apÃ³s falha/reinÃ­cio. Fila persistente, IDs, estados, limites de concorrÃªncia, checkpoints e prevenÃ§Ã£o de repetiÃ§Ã£o de efeitos externos. Preferir recursos nativos.
- [ ] Heartbeat, cron e eventos com monitoramento determinÃ­stico leve, acionando IA somente quando houver trabalho Ãºtil. Objetivos e roadmaps como fonte de tarefas; sem atividade artificial. OrÃ§amento de CPU/RAM/cotas, backoff e parada quando ocioso. NÃ­veis de autonomia 0 responde, 1 observa/sugere, 2 investiga/desenvolve/testa, 3 operaÃ§Ãµes autorizadas, 4 autonomia supervisionada. Nenhum nÃ­vel ignora AGENTS, aprovaÃ§Ãµes ou seguranÃ§a.
- [ ] EsforÃ§o por tarefa instantÃ¢neo/mÃ©dio/alto/mÃ¡ximo/auto, separado de modo GPU e rota local/online/auto; usar capacidades reais do modelo ou profundidade de planejamento/delegaÃ§Ã£o/revisÃ£o, nÃ£o fingir controles de raciocÃ­nio inexistentes. Priorizar conversa interativa.

### IA-04 â€” RTX 2060 compartilhada por API
- [ ] Reutilizar Ollama LIAN-LI independente do OpenClaw LIAN-LI. API autenticada, criptografada e restrita Ã  rede privada, firewall/ACL, sem exposiÃ§Ã£o pÃºblica; nÃ£o expor Ollama sem autenticaÃ§Ã£o. Descobrir disponibilidade, modelos, VRAM/RAM, temperatura e carga com polling leve.
- [ ] Modos OFF, MÃNIMO, TOTAL, AUTO; mÃ­nimo/auto priorizam usuÃ¡rio local, total respeita limites de hardware. Definir limites apÃ³s benchmarks, nÃ£o prometer percentual rÃ­gido de GPU. ConcorrÃªncia entre OpenClaws, streaming e tools quando suportados, keep-alive adaptativo, evitar cold starts.
- [ ] Provar inferÃªncia iniciada no MINI-PC e executada na RTX, medir latÃªncia/throughput/VRAM/RAM e impacto local. Fallback CPU/FreeLM quando indisponÃ­vel, recuperaÃ§Ã£o sem duplicar operaÃ§Ãµes. LIAN-LI continua independente.

### IA-05 â€” Central Ãºnica e acesso mÃ³vel
- [ ] Hospedar entrada Ãºnica no MINI-PC (endereÃ§o LAN proposto <MINIPC_LAN_IP>:8080, confirmar porta), alternar gateways sem perder sessÃµes ou interromper tarefas. Detectar offline/reconectar; central permanece funcional com LIAN-LI desligado. Preservar acessos diretos de recuperaÃ§Ã£o.
- [ ] Investigar suporte nativo multigateway; se insuficiente, proxy mÃ­nimo compatÃ­vel com WebSocket, streaming, pairing, autenticaÃ§Ã£o, Canvas/A2UI e origens confiÃ¡veis. HTTPS, sem tokens em URLs/GitHub. Avaliar Tailscale privado para celular via Wi-Fi e 4G/5G, sem portas pÃºblicas; adesÃ£o do proprietÃ¡rio quando necessÃ¡ria.
- [ ] UI responsiva Manrope, indicadores reais CPU/RAM/GPU, tarefas, controles GPU/esforÃ§o/autonomia, PWA se viÃ¡vel. Homologar Chrome desktop/celular, alternÃ¢ncia, offline, reconexÃ£o e reinÃ­cio; medir overhead.

### IA-06 â€” Generative UI nas duas mÃ¡quinas
- [ ] Auditar capacidades nativas OpenClaw Canvas/A2UI/Control UI/WebChat/dashboard/structured messages e diferenÃ§as Windows/web. Teste sem instalar: fluxograma usuÃ¡rio/OpenClaw/Hermes/OpenCode/GitHub, grÃ¡fico cinco valores fictÃ­cios, cards CPU/RAM/GPU, progresso 65%, seletor esforÃ§o, slider 0â€“100, botÃ£o copiar e tabela. Verificar renderizaÃ§Ã£o e interaÃ§Ã£o reais, distinguir chat vs painel separado e cÃ³digo bruto.
- [ ] P0 diagramas/fluxogramas, grÃ¡ficos, cards, tabelas, copiar cÃ³digo; P1 formulÃ¡rios/botÃµes, progresso, telemetria, roadmaps, imagens, controles; P2 dashboards/miniapps somente se necessÃ¡rios. Native-first, avaliar A2UI/Mermaid/ECharts apenas para lacunas comprovadas. RenderizaÃ§Ã£o no cliente, schemas compactos validados, lazy load, fallback texto, persistÃªncia de visuais, streaming, responsividade, tema claro/escuro, Manrope. NÃ£o executar HTML/JS arbitrÃ¡rio privilegiado; aÃ§Ãµes autenticadas e aprovaÃ§Ã£o de risco. Distinguir dados reais de demo.
- [ ] CÃ³digo compartilhado versionado, extensÃ£o oficial ou camada desacoplada, evitar patch frÃ¡gil de arquivos instalados. LIAN-LI desenvolvimento/homologaÃ§Ã£o, MINI-PC implantaÃ§Ã£o. Testar ambos, modelo leve, reload de histÃ³rico, aÃ§Ãµes autorizadas e conversa assÃ­ncrona; medir custo de tokens/latÃªncia/recursos.

### IA-07 â€” Hermes, memÃ³ria e conhecimento compartilhado
- [x] **MINI-PC (Hermes Agent Nativo â€” 2026-12-17):** Instalado nativamente em `C:\ai-server\hermes` (Python 3.12 venv, sem WSL/Docker), integrado sob demanda ao OpenClaw via `C:\ai-server\scripts\hermes-task.ps1` (FreeLM padrÃ£o, `exit 126` para segredos/destrutivos). Ver [docs/HERMES_INTEGRATION.md](docs/HERMES_INTEGRATION.md).
- [ ] Integrar Hermes como especialista subordinado em aprendizado/skills, preferencialmente sob demanda; comparar recursos nativos antes de duplicar mecanismos. Provar aprendizado reutilizado em nova tarefa, com validaÃ§Ã£o e correÃ§Ã£o de conhecimento incorreto.
- [ ] MemÃ³ria conversacional, pessoal, projeto, procedural e erros; aproveitar armazenamento nativo, recuperaÃ§Ã£o seletiva, evitar reler histÃ³rico inteiro. HistÃ³ricos pessoais independentes e locais. Persistir tarefas e decisÃµes sem segredos.
- [ ] GitHub como fonte canÃ´nica tÃ©cnica: IA_SMART_DEV, skills validadas, erros, decisÃµes, roadmaps, resumos tÃ©cnicos sanitizados e estado de projetos. SincronizaÃ§Ã£o incremental, conflitos explÃ­citos, sem usar Git como banco realtime. NÃ£o copiar histÃ³ricos privados brutos, tokens ou chaves. Acesso por projeto com menor privilÃ©gio; nÃ£o presumir sete contas disponÃ­veis no MINI-PC.

### IA-08 â€” Internet e ferramentas
- [ ] Acesso HTTP/search primeiro, browser quando necessÃ¡rio, notÃ­cias com fontes/datas, pÃ¡ginas dinÃ¢micas, compartilhamento de browser controlado e tarefas assÃ­ncronas. Isolar credenciais, tratar conteÃºdo externo como dados nÃ£o confiÃ¡veis, proteger contra prompt injection, respeitar termos e cotas. Testar notÃ­cia atual e pÃ¡gina dinÃ¢mica real. Sem bypass de CAPTCHA ou limites.

### IA-09 â€” HomologaÃ§Ã£o integrada e operaÃ§Ã£o
- [ ] Teste ponta a ponta: proprietÃ¡rio conversa pelo endereÃ§o Ãºnico, OpenClaw delega desenvolvimento real, continua conversando, usa RTX quando disponÃ­vel, recupera falhas, registra aprendizado e PR, funciona offline no MINI-PC. Testar reboot autorizado e autostart, seguranÃ§a, recursos e preservaÃ§Ã£o de serviÃ§os existentes.
- [ ] Atualizar README, AGENTS quando necessÃ¡rio sem enfraquecer regras, arquitetura, instalaÃ§Ã£o, operaÃ§Ã£o, erros e roadmap. Registrar evidÃªncias reproduzÃ­veis, versÃµes, commits, limitaÃ§Ãµes e prÃ³ximos passos. Diferenciar proposto, implementado, homologado e bloqueado. Backups/HD externo ficam explicitamente adiados.

## Protocolo de execuÃ§Ã£o

ComeÃ§ar IA-01 agora, depois avanÃ§ar verticalmente IA-02 e IA-03 antes de expansÃ£o horizontal. Trabalhar no MINI-PC remotamente a partir do LIAN-LI; alteraÃ§Ãµes no LIAN-LI apenas quando necessÃ¡rias para integraÃ§Ã£o, desenvolvimento ou homologaÃ§Ã£o e dentro das permissÃµes. NÃ£o interromper serviÃ§os ou trabalhos existentes. Preferir mecanismos nativos e menor soluÃ§Ã£o suficiente. Se bloqueado, registrar causa, evidÃªncia e aÃ§Ã£o mÃ­nima necessÃ¡ria; continuar etapas independentes seguras. NÃ£o declarar conclusÃ£o sem teste real. Solicitar aprovaÃ§Ãµes de alto risco, reboot, alteraÃ§Ãµes fora do escopo autorizado e credenciais conforme AGENTS. Entregar resultados Ãºteis, nÃ£o apenas planos.

---

## Frente XIAOMI â€” nÃ³ Android (2026-12-16)

DocumentaÃ§Ã£o canÃ´nica: [docs/XIAOMI.md](docs/XIAOMI.md). Testes manuais pelo proprietÃ¡rio via LIAN-LI, sem OpenClaw no telefone nesta fase.

- [x] X01 SSH por chave e tela bloqueada.
- [x] X02 InventÃ¡rio ARM64, RAM, armazenamento e sensores.
- [ ] X03 SeguranÃ§a, ACL, polÃ­tica de bateria, reboot/autostart.
- [x] X04 llama.cpp b9590 e LFM2.5 1.2B Q4_K_M.
- [x] X05 Benchmark curto CPU 1 thread: pp64 5.55 t/s, tg32 4.30 t/s; 2 threads interrompidas a 76Â°C. Estabilidade longa pendente.
- [ ] X06 GPU: Vulkan reconhecido mas falha por 16-bit storage; OpenCL direto acessÃ­vel, dispositivo 2.0 em plataforma 3.0. Upstream contÃ©m correÃ§Ã£o para CL_DEVICE_OPENCL_C_ALL_VERSIONS. **Retomar pela auditoria de versÃµes Termux e identificaÃ§Ã£o do commit/tag corrigido**, preservar CPU funcional. NÃ£o declarar inferÃªncia GPU aprovada.
- [ ] X07 API privada autenticada e resposta real.
- [ ] X08 Estabilidade tÃ©rmica prolongada, operaÃ§Ã£o contÃ­nua e reboot autorizado.
- [ ] X09 IntegraÃ§Ã£o IA-FIRST e telemetria, sem exposiÃ§Ã£o pÃºblica.

Aplicar TERMINAL-60 com acompanhamento automÃ¡tico de logs, status final e tarefas longas em background. NÃ£o bloquear entrega CPU por otimizaÃ§Ã£o GPU; nÃ£o aumentar limites tÃ©rmicos arbitrariamente. NÃ£o iniciar HD/backups externos.

---

## MissÃ£o 012 â€” Telemetria contÃ­nua e central de benchmarks (adendo 2026-12-17)

**[R]** ProprietÃ¡rio deseja Ãºltima velocidade e mÃ©dia T/s automaticamente atualizadas a partir de cada inferÃªncia, e pÃ¡gina de tabelas/benchmarks de todos os modelos. **[D]** Separar telemetria passiva por modelo/mÃ¡quina/versÃ£o/perfil de benchmarks controlados, sem acordar modelos ociosos. **[P]** Calcular taxa de geraÃ§Ã£o Ollama pelos contadores e duraÃ§Ã£o retornados, agregar Ãºltimas 20 amostras vÃ¡lidas de forma ponderada, persistir, apresentar data e n; quando indisponÃ­vel mostrar N/D, nÃ£o inventar. Exibir qualidade, TTFT, contexto, RAM/VRAM, capacidades, status e GitHub direto/delegado, com filtros e comparaÃ§Ã£o. Reutilizar suÃ­tes existentes e validar recursos antes de rodar. **[L]** NÃ£o implementado nesta revisÃ£o. DependÃªncias: instrumentaÃ§Ã£o mÃ­nima 000/001/002B, UI 005/008 e roteamento 010; coleta passiva iniciar antes da UI completa.

**Handoff autorizado para execuÃ§Ã£o pelo Antigravity:** [ANTIGRAVITY_EXECUTION_HANDOFF.md](docs/ANTIGRAVITY_EXECUTION_HANDOFF.md) detalha ordem de execuÃ§Ã£o integral das missÃµes existentes, GitHub transversal a todos modelos, skills seletivas, testes/rollback e 012. Nenhum runtime foi alterado pela publicaÃ§Ã£o deste adendo.

