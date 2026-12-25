# OpenClaw — estado operacional e roadmap IA-FIRST
Data: 2026-12-17. Registro consolidado de decisões do proprietário e evidências de terminal; não equivale a homologação de funcionalidades futuras. Preservar documentos anteriores.

> **ORDEM VIGENTE — PRIORIDADE ZERO (2026-12-17):** modelos Ollama CPU do MINI-PC (`ollama` / localhost:11434) devem ser desativados temporariamente por solicitação do proprietário, antes de qualquer outra execução. Não inferir, carregar, baixar, testar, benchmarkar, gerar embeddings, usar como fallback ou reativar automaticamente até nova autorização explícita. Preservar arquivos e histórico. A matriz de modelos deve marcar SUSPENSO/ADIADO, sem resultados inventados. OpenClaw e serviços da central permanecem ativos; AVELL, LIAN-LI e FreeLM autorizados podem continuar. Adiar somente a parte das missões 001/002/002B/002C/012 e GitHub que exige CPU local, sem cancelar o backlog nem declarar offline integral aprovado. O fluxo operacional, rollback e critérios de aceite constam em [Prioridade Zero do handoff](ANTIGRAVITY_EXECUTION_HANDOFF.md#prioridade-zero--suspensão-temporária-dos-modelos-cpu-do-mini-pc-ordem-expressa-do-proprietário-em-2026-12-17). Estado: requisito, não execução verificada.

> **Revisão canônica posterior (2026-12-17):** [Arquitetura multiagente](OPENCLAW_MULTI_AGENT_ARCHITECTURE.md) e [índice integrado](../ROADMAP.md) complementam este documento. O estado abaixo é o snapshot anterior ao R8/002B; preservar como histórico.

## Adendo de auditoria e evolução

- **[V]** R8: 29 entradas configuradas (4 FreeLM, 7 MINI-PC, 16 AVELL e 2 LIAN-LI), não 18; cinco modelos locais MINI-PC instalados no inventário, duas tags cadastradas ausentes. Ver [R8 e 002C](OPENCLAW_AVELL_CATALOG_R8_AND_CONTEXT.md).
- **[V]** 002B: overflow pré-voo 14.388 vs 6.144 tokens resolvido nos cinco casos registrados, não na matriz inteira. `skills.allowBundled=[]`, perfil local reduzido, bootstrap limitado, contexto declarado 16K; Nemotron Mini tem nativo 4K e precisa reconciliação. Ver [002B](MISSION_002B_LOCAL_CONTEXT_OVERFLOW.md).
- **[V/L]** Hermes instalado, delegado e testado por FreeLM; integração Ollama pequeno limitada por contexto, aprendizagem/memória persistente e segurança ampla pendentes. [Relatório Hermes](HERMES_INTEGRATION.md).
- **[L]** LIAN-LI: versão remota respondeu, tags expiraram no diagnóstico posterior; não declarar túnel morto nem inferência ponta a ponta aprovada. Gatilho sob demanda continua proposta. Atualização OpenClaw .14 apareceu em terminal, versão .13 documentada; auto-update não demonstrado e nenhuma atualização autorizada nesta etapa.
- **[R/D]** Missão 003 ganha 003A Pré-Orquestrador permanente; 003B Orquestrador principal; 003C autorização de plano/modelos por missão e supervisor; 003D `/goal` e fila; 003E curadoria de skills. 006 inclui supervisor independente; 010 controla roteamento com autorização, e 011 cobre memória e Hermes. Preservar 000–010, critérios existentes e 002C; nenhuma instalação ou runtime mudou.
- **[D]** Antes de execução, proprietário vê intenção, objetivos/critério, escopo, riscos, modelos/nós, custo e fallback, e autoriza versão exata. Mudança material exige nova aprovação. Conversa comum continua sem missão; não confundir gate de missão com pairing/allowlist. Especialistas são temporários, supervisor não concede autorização, central sempre acessível não significa inferência ociosa.
- **[R]** A UI deve mostrar os limites nativo/configurado/alocado/homologado, esforços reais, aprovação, fila por sessão e árvore de workers/background. Dois chats 50/50, mobile e gráficos inline permanecem requisitos.
- **[P]** Primeiro fluxo vertical 003A/B/C + uma tarefa real reversível supervisionada, depois fila persistente 003D, 005/006, aprendizado 003E/011 e roteamento; os critérios históricos abaixo continuam como backlog, não execução nesta revisão.

## Estado observado
- Mini-PC: OpenClaw 2026.12.13, Ollama 0.40.22, FreeLM como principal (freelm/tools). Missão 000: correções de allowlist 28→36, wrappers seguros, anti-loop e configuração de contexto 131072/8192 documentadas em MISSION_000_002_EXEC_AND_COMPACTION.md. Limite efetivo do provedor ainda não comprovado. HTTPS/Funnel documentado em OPENCLAW-HTTPS-7753.md; não remover autenticação ou pairing por mecanismos não suportados.
- Mini-PC: limite de download desejado de 100 Mbps exclusivamente nesta máquina devido ao aquecimento do adaptador USB Wi-Fi; modo 802.11a/n observado a 270 Mbps de link, não comprova limite efetivo de download. Não aplicar ao AVELL ou LIAN-LI.
- AVELL: i5-10300H, 32 GB RAM, GTX 1650 4 GB, Ollama 0.40.23, localhost:11434, tarefa Notebook-AI-Ollama. SSH e RDP LAN, chaves independentes do Mini-PC e LIAN-LI. Túnel persistente MiniPC-AI-AVELL-Tunnel expõe somente loopback 11435 no Mini-PC. API e inventário verificados; reboot/reconexão ainda pendentes de teste.
- AVELL: primeiro teste qwen2.5:1.5b 100% GPU, contexto 2048, 3.22 tokens/s; desempenho abaixo da meta. Não confundir tamanho em disco com VRAM. Preferências gráficas Intel configuradas para 12 executáveis; migração efetiva não comprovada. Política experimental RDP revertida.
- AVELL: lote concluído 16/16, 15 novos, 1 preexistente, zero falhas, zero carregados; C: 31.05 GiB livres, D: 230.27 GiB livres. Tags: gemma3:270m, functiongemma:270m, qwen3.5:0.8b, gemma3:1b, llama3.2:1b, lfm2.5-thinking:1.2b, qwen2.5:1.5b, qwen2.5-coder:1.5b, deepseek-r1:1.5b, qwen3.5:2b, gemma4:e2b, exaone-deep:2.4b, llama3.2:3b, qwen2.5-coder:3b, nemotron-3-nano:4b, nemotron-mini:4b. Gemma4:e2b 4.6 GB em disco: provável offload. FunctionGemma especializado em funções.
- LIAN-LI: RTX 2060 6 GB, RAM 15.73 GiB, 5.17 livres no último levantamento; Ollama 0.40.22, modelos nemotron-3-nano:4b e qwen3.5:4b. Caminho observado do executável em LocalAppData/Programs/Ollama, OLLAMA_MODELS em perfil .ollama/models (diverge do caminho histórico em Z:; auditar antes de migrar). Ollama server/app somam 54.39 MiB working set e 137.21 MiB memória privada comprometida, sem modelos carregados. Túnel reverso MainPC-AI-RTX2060-Tunnel validado em loopback 11436 no Mini-PC; sem portas públicas adicionais. Reboot/reconexão pendentes.
- OpenClaw: configuração ativa validada nativamente, 18 entradas (4 nuvem, 7 Mini-PC, 5 AVELL, 2 LIAN-LI), principal preservado. Prefixos [NUVEM], [MINI-PC - CPU], [AVELL - GPU], [LIAN-LI - RTX 2060]. Provedores ollama-avell e ollama-2060 usam 11435/11436. RTX 2060 ambos contextWindow 8192 e reasoning true; Qwen declara vision, mas entrada configurada texto. UI/hot reload e inferência ponta a ponta pendentes. Nem todos os modelos Mini-PC cadastrados tiveram instalação comprovada. 29 entradas é projeção após incluir 11 AVELL restantes, não estado atual.
- Hermes: instalação relatada em andamento; não declarar concluída. Go: instalação no Mini-PC proposta, sem comprovante. Nenhum SDK adicional no LIAN-LI.

## Missões
| ID | Objetivo | Estado |
|---|---|---|
| 000 | Estabilidade, permissões, execução segura | Correções documentadas; regressão contínua |
| 001 | Autodiagnóstico, modelos locais e operação offline | Parcial; homologação completa pendente |
| 002 | Contexto/memória sustentável, benchmark progressivo 8K→262K | Correção de overflow documentada; capacidade real pendente |
| 003 | /goal persistente, fila server-side, pause/resume/clear, recuperação | Requisito; auditar implementação existente |
| 004 | LIAN-LI inferência sob demanda | Túneis/provedor prontos; gatilho pendente |
| 005 | Command Center multi-sessão | Planejado |
| 006 | Delegação de workers e limites de concorrência | Planejado |
| 007 | Generative UI dentro das respostas | Planejado |
| 008 | Mobile responsivo/PWA | Planejado |
| 009 | Codex e Google Antigravity como agentes externos | Planejado; interfaces oficiais a verificar |
| 010 | Roteamento inteligente de agentes/modelos | Planejado |

## Critérios de implementação
003: objetivos independentes do navegador; fila persistente única, uma execução ativa por sessão, retries limitados, idempotência, reconciliação após reinício, cancelamento e evidências. Não duplicar mecanismos nativos.
004: desenvolver e compilar Go Windows x64 no Mini-PC, preferir biblioteca padrão; LIAN-LI recebe apenas binário. Preservar endpoint externo 11436. Proposta de proxy local 11434/backend 11437 ou alternativa que preserve uso manual; decidir após auditoria de portas. Cache tags/show/version, não despertar por metadados; streaming e tools transparentes, uma inferência/modelo, fila limitada, cancelamento, timer 30s após última solicitação ativa, sem polling contínuo. Encerrar somente processos próprios, preservar uso manual, rollback, autostart leve. Metas iniciais: gatilho até 15 MiB, RAM livre prévia 3 GiB, reserva 2 GiB, contexto 4096; validar empiricamente, não prometer. Verificar ACL, concorrência, falhas, cold start, recuperação e liberação RAM/VRAM antes de desativar Ollama App. Sem deploy antes da homologação.
005: duas conversas 50/50 com divisor ajustável, sessões independentes, sidebar de conversas, painel recolhível de filas e atividade background, estados reais, duração, máquina/modelo, logs e notificações, pause/resume/cancel/repriorização. Conversas continuam com navegador fechado. Feedback inline de workers subordinados à conversa ativa; distinguir executando, aguardando, bloqueado, concluído e falhou. SSE/WebSocket, sem polling excessivo, sem percentuais inventados.
006: agente pai delega subtarefas, recebe resultados e integra evidências; árvore de dependências, isolamento de contexto e workspaces, limites por máquina, prioridade do usuário LIAN-LI, retenção limitada de logs. Reutilizar fila 003.
007: requisito explícito: gráficos **nas respostas da IA**, não dashboard fixo. Modelo escolhe quando visual é útil. Componentes declarativos reutilizáveis: barras, linhas, distribuição, diagramas, cards, tabelas filtráveis, timelines, árvores, formulários, calculadoras/sliders, controles e diffs. Dados estruturados validados, renderização no cliente, fallback Markdown para modelos pequenos, sem JS arbitrário, ações privilegiadas exigem autorização, dados ilustrativos rotulados, acessibilidade e limites de payload.
008: responsividade desde 005, Manrope, tema claro/escuro, interface compacta, abas mobile, divisão vertical opcional, teclado virtual, controles touch, navegação inferior e PWA; manter autenticação, não cachear segredos ou conversas sensíveis indiscriminadamente.
009: Codex e Antigravity como agentes de desenvolvimento, não simples aliases de modelo. Auditar CLI/SDK/API oficiais, autenticação, cotas, eventos, cancelamento, retomada e resultados. Sem automação frágil por cliques ou contorno de limites. Adaptadores comuns também para Hermes/OpenCode quando disponíveis; isolamento de workspaces, logs e aprovação de operações sensíveis.
010: seleção manual/automática por capacidade, latência medida, disponibilidade, RAM/VRAM, filas, cotas, custos e histórico de sucesso. Preservar política de rotas gratuitas; integrações pagas somente mediante autorização explícita. Não presumir acesso a assinaturas ou APIs.

## Ordem de execução
1. Auditar repositório e capacidades nativas; reconciliar README e documentação histórica (acesso privado antigo vs Funnel atual, caminho histórico Z: vs perfil atual).
2. Homologar túneis e inferência real OpenClaw; benchmark AVELL sequencial sem downloads simultâneos: mesmo prompt/contexto, warm/cold, eval_count/eval_duration, GPU/CPU, VRAM, temperatura, tools. Meta >=15 t/s, preferível >=25; sem exclusão automática, sem velocidades estimadas no nome.
3. Desenvolver 004 no Mini-PC; comprovar economia e rollback.
4. Validar verticalmente 003+005+006: duas sessões reais, worker delegado, fila, reconexão e eventos.
5. Entregar 007 com poucos componentes úteis e fallback, 008 em paralelo desde o início.
6. Validar um adaptador oficial por vez em 009, depois 010 com métricas reais.

## Padrões operacionais
PowerShell começa com Clear-Host; comandos longos remotos via SCP+SSH, não EncodedCommand ou patches baseados em histórico. Preflight de host, validação de sintaxe, checagem de exit code, rollback e marcadores reais. Configuração JSON via Node quando necessário para preservar arrays. Não publicar senhas, tokens, chaves, configurações secretas ou logs não sanitizados. GitHub para código, documentação e evidências sanitizadas; backups secretos locais protegidos. Distinguir proposta, implementação e homologação. Não ampliar arquitetura antes de provar operação vertical.

---

## Adendo — Missão 012 e execução Antigravity (2026-12-17)

[R] Seletor de modelos com prefixo de origem, último T/s real, média recente, timestamp e amostras; página “Modelos e Benchmarks” com inventário completo, comparativos, gráficos históricos, filtros, contexto nativo/configurado/alocado/homologado, TTFT, desempenho/qualidade, recursos e capacidade GitHub. [D] Atualização passiva a cada execução válida, métricas separadas por host/tag/digest/contexto/modo/backend, sem inferência de monitoramento; benchmarks padronizados em lote autorizado, nunca misturar histórico com uso real. [P] Média ponderada das últimas 20 amostras comparáveis, retenção limitada, UI reativa. [L] Ainda não implementado. Ver [ordem de execução Antigravity](ANTIGRAVITY_EXECUTION_HANDOFF.md), seções 3–5. Acesso GitHub em todos modelos por ferramenta ou delegação autorizada, skills por papel/capacidade após revisão e teste; não reativar globalmente todas skills.
