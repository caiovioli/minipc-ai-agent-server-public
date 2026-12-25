# IA-FIRST — Arquitetura canônica de orquestração por missão

> **ORDEM VIGENTE — PRIORIDADE ZERO (2026-12-17):** modelos Ollama CPU do MINI-PC (`ollama` / localhost:11434) devem ser desativados temporariamente por solicitação do proprietário, antes de qualquer outra execução. Não inferir, carregar, baixar, testar, benchmarkar, gerar embeddings, usar como fallback ou reativar automaticamente até nova autorização explícita. Preservar arquivos e histórico. A matriz de modelos deve marcar SUSPENSO/ADIADO, sem resultados inventados. OpenClaw e serviços da central permanecem ativos; AVELL, LIAN-LI e FreeLM autorizados podem continuar. Adiar somente a parte das missões 001/002/002B/002C/012 e GitHub que exige CPU local, sem cancelar o backlog nem declarar offline integral aprovado. O fluxo operacional, rollback e critérios de aceite constam em [Prioridade Zero do handoff](ANTIGRAVITY_EXECUTION_HANDOFF.md#prioridade-zero--suspensão-temporária-dos-modelos-cpu-do-mini-pc-ordem-expressa-do-proprietário-em-2026-12-17). Estado: requisito, não execução verificada.

**Revisão:** 2026-12-17 | **Escopo desta revisão:** exclusivamente documental.  
**Baseline auditada:** `53025cde6207311992351d2559a3e56adfb21969` (main). Nenhum host, runtime, serviço, configuração, skill, credencial ou tarefa agendada foi alterado/testado nesta revisão.

## 1. Finalidade e convenção de estado

Uma central permanente no MINI-PC recebe o proprietário em português, compreende suas intenções, planeja e distribui trabalho entre agentes e máquinas, somente dentro de autorização humana explícita por missão. O proprietário decide objetivos, modelos propostos e valida entregas; não precisa administrar comandos rotineiros. A central deve sobreviver à ausência de LIAN-LI, AVELL e navegador, sem depender de inferência contínua.

- **[R] Requisito do proprietário:** comportamento desejado, obrigatório para futura aceitação.
- **[D] Decisão arquitetural:** orientação adotada para desenvolvimento, não prova de implantação nem autorização para alterar runtime.
- **[P] Proposta:** alternativa técnica, candidata a teste; parâmetros e tecnologias podem mudar.
- **[V] Verificado historicamente:** evidência específica registrada em fonte versionada/terminal; não significa revalidação ao vivo hoje.
- **[L] Limitação / pendência:** evidência insuficiente, falha observada ou teste ainda necessário.

Este documento define arquitetura-alvo e precedência; [ROADMAP](../ROADMAP.md) é o índice de execução integrado, [Command Center](OPENCLAW_COMMAND_CENTER_ROADMAP_2026-12-17.md) mantém IDs 000–010 e critérios detalhados, [AGENTS](../AGENTS.md) e [SECURITY](SECURITY.md) regem permissões. Relatórios de homologação e benchmarks são históricos, não devem ser apagados nem convertidos em garantias atuais. Em conflito de estado, prevalece evidência mais recente e específica, sem afrouxar política de segurança. Em conflito de permissões, prevalece a regra mais restritiva até decisão explícita do proprietário.

## 2. Fluxo-alvo e responsabilidade

```mermaid
flowchart TD
    U[Proprietário] --> P[Pré-Orquestrador permanente - MINI-PC]
    P --> O[Orquestrador principal - MINI-PC]
    O --> P
    P --> A{Autorizar missão e modelos?}
    A -->|Editar ou rejeitar| P
    A -->|Autorizar| Q[Fila persistente por missão]
    Q --> E[Especialistas sob demanda]
    E --> M[MINI-PC CPU]
    E --> V[AVELL GTX 1650]
    E --> L[LIAN-LI RTX 2060]
    E --> F[FreeLM ou adaptador autorizado]
    E --> S[Supervisor independente]
    S -->|Evidência ou bloqueio| O
    O --> P
    P --> U
    S --> H[Hermes sob demanda: aprendizado proposto]
    H --> K[Memória persistente seletiva]
    K --> P
    K --> O
```

| Papel | Responsabilidade e fronteira | Estado |
|---|---|---|
| Pré-Orquestrador permanente | Único interlocutor padrão em PT-BR; conversa, resume, pergunta apenas lacunas vitais, registra intenção e critérios, consulta memória seletiva e mostra atividade em background. Mantém interface e estado disponíveis sem ocupar GPU/CPU com geração ociosa. Não inicia execução de missão nem muda políticas. | [R/D] |
| Orquestrador principal | Confere entendimento, viabilidade, escopo, riscos, dependências, orçamento, seleção de modelos e plano; devolve proposta revisável ao Pré-Orquestrador. Após aprovação de versão exata, distribui subtarefas, acompanha, integra resultados e solicita nova autorização em mudança material. | [R/D] |
| Especialistas temporários | Pesquisa, planejamento técnico, código, testes, segurança/infra, documentação e análise de dados, criados somente se agregarem valor; isolados por missão, contexto e workspace; retornam artefatos e evidências, não concedem permissões. | [R/D] |
| Supervisor | Valida compliance, autorização, qualidade, critérios de aceitação, consumo, erros e evidências. Pode bloquear, pausar ou sugerir rollback dentro da política; não autoriza a si próprio, não altera escopo. Testes determinísticos primeiro; revisão por outro agente/modelo quando útil e disponível. | [R/D] |
| Hermes | Especialista de memória procedural e aprendizado; propõe fatos/skills reutilizáveis e revisáveis a partir de execuções comprovadas, sob demanda. Não é segundo orquestrador, não mantém fila concorrente, não executa automaticamente sugestões. | [D], integração simples [V] |
| OpenCode, Codex, Antigravity | Adaptadores de execução, não aliases de modelo. OpenCode já teve delegação documentada; Codex/Antigravity precisam auditoria de interfaces oficiais, autenticação, termos, cotas, retomada e cancelamento. Antigravity preserva função de auditoria/recuperação independente. | OpenCode [V] restrito; demais [P/L] |

[R] O Pré-Orquestrador continua conversando durante execução e responde perguntas simples de baixo risco sem abrir missão. [D] Planejamento e observação somente leitura dentro das permissões são possíveis antes da autorização; mudanças em arquivos de trabalho, execução operacional ou envio de dados não autorizados a terceiros não são. A proposta mostra o que será feito antes de iniciar especialistas executores. Uma mensagem vaga ou silêncio nunca equivalem à aprovação. Não confundir autorização de negócio por missão com o pareamento de dispositivo e a allowlist técnica.

## 3. Contrato de missão e aprovação

[P] Reutilizar armazenamento/eventos nativos do OpenClaw se comprovadamente suficientes; caso contrário, camada pequena durável (SQLite transacional local é candidata), não um novo framework de agentes. Um único dono do estado e fila, servidores reiniciáveis, sem Git como banco de filas.

Cada missão possui ID, proprietário/sessão, objetivo original, versão do plano, critérios de aceitação, escopo incluindo exclusões, arquivos/repositórios/hosts, estratégia e modelos por papel, classificação de dados (local/externo), orçamento de custo/tokens/tempo/recursos, permissões necessárias, dependências, riscos e rollback, prioridade e histórico de eventos. Aprovação autenticada vinculada a ID + versão/hash de plano, identidade, instante e validade/limites, auditável sem segredos. Exibir proposta em português, com alternativas, motivo da escolha e fallback autorizado. Rotas gratuitas por padrão; qualquer custo ou provedor não aprovado exige nova decisão.

Estados propostos: RASCUNHO → EM_PLANEJAMENTO → AGUARDANDO_AUTORIZAÇÃO → AUTORIZADA → ENFILEIRADA → EXECUTANDO → EM_VALIDACAO → CONCLUIDA; estados alternativos REJEITADA, BLOQUEADA, PAUSADA, FALHOU, CANCELADA. Mudança material retorna a AGUARDANDO_AUTORIZAÇÃO; aprovação anterior não é herdada. Interface oferece aprovar, editar, rejeitar, pausar, cancelar e retomar. Cancelar não desfaz automaticamente efeitos já feitos; rollback tem seu próprio controle. Expiração/revogação interrompe novos efeitos; reconciliação segura de ações iniciadas.

[D] Uma aprovação cobre tarefas rotineiras previstas no plano e permitidas por AGENTS, sem pedir confirmação repetitiva. Não cobre ações proibidas, escalonamento, acesso a segredos, produção protegida, alterações de segurança, custos inesperados ou transferência externa de dados. Supervisor e executores não podem fabricar autorização, ampliar escopo ou alterar o registro de aprovação. Aplicar gates fora de prompts/modelos, também em retries, workers, adapters e rotas de recuperação.

## 4. Distribuição de máquinas e seleção de modelos

| Nó | Papel pretendido | Baseline histórica e limites |
|---|---|---|
| MINI-PC (DESKTOP-H99S3IU) | Control plane permanente: gateway, Pré-Orquestrador, Orquestrador lógico, fila, supervisor leve, memória, FreeLM e inferência CPU de fallback; Hermes sob demanda | RAM 15,91 GiB; Ollama 0.40.22 loopback 11434; 5 instalados vs 7 cadastrados no R8; Qwen2.5 1.5B testado no gateway; 15,56 t/s em benchmark ctx 2048. Nunca depender de GPU remota para conversar. Limite de download desejado 100 Mbps somente aqui, efetividade pendente. |
| AVELL (AVELL-CAIO) | Worker GPU opcional: inferência leve e concorrência quando disponível | i5-10300H, 32 GB RAM, GTX 1650 4 GB; Ollama 0.40.23 local 11434; túnel privado 11435 no MINI-PC; 16 tags cadastradas no R8. Qwen2.5 1.5B 100% GPU, 3,22 t/s no teste inicial; gateway dois turnos + ferramenta verificados depois. Não presumir velocidade alta nem VRAM suficiente para todos. |
| LIAN-LI (DESKTOP-GHRDRAG) | Worker RTX e desenvolvimento/homologação, uso local prioritário; offline não paralisa central | RTX 2060 6 GB, RAM 15,73 GiB (5,17 livres em uma amostra); túnel reverso 11436, dois modelos verificados no inventário inicial; benchmark histórico Qwen3.5 4B 56,82 t/s ctx4096, mas outros contextos e condições variam. /api/version respondeu e /api/tags expirou em teste posterior. Inferência pelo gateway e gatilho leve pendentes. |
| Nuvem via FreeLM | Alternativa de planejamento/raciocínio quando dados, cotas e autorização permitem | 4 aliases, principal histórico freelm/tools; roteamento gratuito, não assumir janela real 131072 ou disponibilidade ilimitada. Não enviar código privado ou informações pessoais a keyless desautorizado. |

[D] Localização da inferência não é localização da execução de ferramentas: AVELL respondeu a `exec hostname` com host MINI-PC. Cada tarefa declara separadamente host de modelo e host/workspace de execução. Não expor Ollama à internet; usar túneis loopback e políticas existentes, confirmar host key, origem, health, reconexão. O nó Xiaomi permanece frente separada X01–X09 sem integração automática nesta fase.

[R] Mostrar no seletor prefixos [NUVEM], [MINI-PC - CPU], [AVELL - GPU], [LIAN-LI - RTX 2060], contexto nativo/configurado/alocado/homologado, tags úteis, disponibilidade e esforço realmente suportado. [P] Preferência inicial: Qwen2.5 1.5B no MINI-PC para recepção leve, Qwen3.5 4B na RTX para trabalhos de código quando disponível, FreeLM para tarefas autorizadas e mais complexas; são candidatos, não modelos fixados por função. Gemma sem tools apenas conversa; FunctionGemma especializado, não generalista. Modelos > VRAM, offload e latência ruim devem ser sinalizados antes de seleção. Não baixar modelos adicionais nem habilitar automaticamente neste trabalho documental.

Seleção: primeiro eliminar indisponíveis/incompatíveis com tools, multimodalidade, contexto, privacidade, custo e recursos; então ranquear por qualidade e sucesso medidos, TTFT/tokens/s, RAM/VRAM, fila, temperatura, cotas e impacto no proprietário. Mostrar motivo, parâmetros e alternativas. Sem fallback silencioso fora da lista aprovada; falta de rota segura = BLOQUEADA. Não misturar esforço de raciocínio com contexto ou modo GPU. Observar nativo vs configuração vs alocação real: janela utilizável inclui system prompt, schemas, histórico, reserva de saída e compactação. Nemotron-mini:4b tem nativo reportado 4096; não aceitar default universal de 16384. Testar progressivamente 8K→262K apenas se suportado e sustentável; interromper pressão de memória, latência ou instabilidade. Perfis off/low/medium/high só quando transporte suporta; esforço composto de planejamento/revisão pode ser separado e rotulado.

## 5. Permanência sem desperdício e execução assíncrona

[R] UI sempre disponível quando MINI-PC estiver operacional; não significa IA gerando continuamente. [D] Serviço de controle reativo/event-driven, heartbeat determinístico de baixo custo, nenhum runner carregado sem necessidade, prioridade de conversa sobre background. Não duplicar agendadores/filas (OpenClaw coordena), evitar polling rápido e loops de compaction/allowlist. TERMINAL-60 conforme AGENTS: devolver controle após espera bloqueante de 60s, longos legítimos em background. Limitar paralelismo por recursos reais; inicialmente um modelo carregado por nó como proposta de segurança, ajustar após medição.

[P] Worker leases, heartbeat, deadlines, checkpoints, idempotency key por efeito, retry/backoff limitado, isolamento por missão/worktree, locks para recursos compartilhados, deduplicação e validação de resultado antes de concluir. Se reiniciar ou perder nó, reconciliar estado/efeitos antes de repetir, reatribuir somente a destino autorizado. Filas por sessão com prioridade, uma execução ativa por sessão, limites globais; tarefa dependente aguarda predecessor, independente continua. Não deixar navegador ser dono de fila.

[R] LIAN-LI deve ter RAM ociosa mínima; gatilho sob demanda a desenvolver e testar (004), manter uso manual, iniciar inferência só por requisição real, metadados não devem acordar backend; descarregar após inatividade, encerrar somente processos próprios. Metas de RAM e tempo são propostas do roadmap 004, não resultados.

## 6. Memória persistente e aprendizado Hermes

[D] Separar (a) conversas privadas por sessão/usuário, (b) preferências/decisões aprovadas, (c) estado mutável de missão/autorizações/checkpoints, (d) conhecimento técnico/procedural por projeto, (e) resultados e erros auditáveis. OpenClaw é fonte de sessões/filas, GitHub é fonte canônica de documentação técnica sanitizada e versionada, Hermes é produtor de propostas de conhecimento. Não duplicar estado em três bancos. Recuperação seletiva (FTS nativo primeiro; embeddings locais somente se custo/qualidade justificarem), orçamento de contexto por papel, tags/proveniência/versão/confiança, deduplicação, retenção e poda. Preservar decisões críticas antes de compactação e validar recuperação após reinício. Não gravar credenciais, prompts privados brutos ou segredos em GitHub; backups de dados sensíveis locais com ACL e retenção.

[V] Hermes instalado e delegado via FreeLM, resposta PT-BR e teste de bloqueio de prompt registrados em [relatório](HERMES_INTEGRATION.md). [L] Hermes + Ollama pequeno excedeu contexto; não declarar inferência local Hermes nem memória interoperável homologadas. A inspeção de `scripts/hermes-task.ps1` mostra `--yolo`, passagem de chave em argumento CLI e filtro textual de prompt/WorkDir: não constituem sandbox robusto. Antes de ampliar delegação, auditar versões/interfaces, remover exposição de segredos em argumentos quando houver suporte seguro, aplicar permissões reais de filesystem/processo/rede e validação de workspace; não confiar no filtro para autorizar ações. Nenhuma alteração foi feita nesta revisão.

[P] Hermes recebe somente extratos sanitizados de missões encerradas e autorizadas; propõe memória/skill com evidência, escopo, pré-condições, teste de regressão e versão. Supervisor valida, aprovação/política específica determina promoção. Corretivos substituem ou desativam hipóteses erradas com trilha. Provar recuperação entre sessões e reboot, não apenas escrita de MEMORY.md.

## 7. Skills e experiência de uso

[R] Instalar futuramente skills de qualidade para orientar trabalho; reputação/popularidade não é confiança. [P] Curadoria inicial para investigar, sem instalar nesta fase: obra/superpowers (planejamento, TDD, debugging, revisão), anthropics/skills e openai/skills (formatos/trabalho), github/awesome-copilot (instruções seletivas), vercel-labs/agent-skills (frontend), e coleção OpenClaw compatível. Verificar repositórios, licença, commit fixado, SKILL.md, scripts/dependências, rede/segredos e compatibilidade real antes de promover. Skills internas IA-SMART-DEV, evidence-first, safe deployment, context optimizer e supervisor são candidatas derivadas de AGENTS e erros comprovados. Não instalar pacote inteiro por estrelas, nem executar instalador remoto sem revisão. `skills.allowBundled=[]` foi correção global de overflow; não repovoar prompt global. Carregar somente skill pequena e relevante por papel/ação; medir custo em tokens e qualidade versus baseline; testes negativos de prompt injection e isolamento.

[R] Command Center: dois chats independentes 50/50 com divisor ajustável; sidebar de conversas; visão de filas, worker pai/filhos, modelos/máquinas, estados, tentativas, latência, logs sanitizados, cancelamento, prioridades e notificações; conversa continua durante execução e após fechar navegador. `/goal` persistente com aprovações por missão, enfileirar mensagens sem interromper turno atual, retomar após reinício. Mobile responsivo Manrope, abas/painéis recolhíveis e PWA se viável. Visuais dinâmicos **dentro da resposta** (gráficos, fluxos, tabelas, progresso comprovado), schemas declarativos seguros, fallback Markdown; sem painel fixo como substituto, sem JS arbitrário ou percentuais inventados. SSE/WS conforme suporte real; autenticação e pairing mantidos.

## 8. Registro de auditoria documental e critérios de homologação

| Evidência em main | Resultado e restrição |
|---|---|
| [Missão 000/002](MISSION_000_002_EXEC_AND_COMPACTION.md) | [V] allowlist MINI-PC 28→36, isolamento e preservação de serviço nos testes registrados; FreeLM 131072/8192 é configuração, não capacidade provada. [L] regressão periódica. |
| [Permissões](PERMISSIONS.md) e AGENTS | [V] LIAN-LI evoluiu 24→38 regras, MINI-PC anterior 28→36; números dependem de host/data. Não usar lista histórica como autorização nova. |
| [Missão 002B](MISSION_002B_LOCAL_CONTEXT_OVERFLOW.md) | [V] pré-voo 14388 estimados vs 6144; redução de skills/tools/bootstrap e contextos configurados; cinco testes gateway. [L] nemotron-mini 4K é exceção a auditar, não generalizar 16K; contexto real, sessões longas e todos os modelos pendentes. |
| [Catálogo R8/002C](OPENCLAW_AVELL_CATALOG_R8_AND_CONTEXT.md) | [V] 29 entradas configuradas (4 nuvem + 7 MINI-PC + 16 AVELL + 2 LIAN-LI) e validação nativa; R8 sucede projeção 18→29. [L] dois modelos MINI-PC ausentes no inventário, UI, RTX remoto e matriz completa não homologados. |
| [HTTPS](OPENCLAW-HTTPS-7753.md) | [V] migração LAN 7753 e Funnel público com TLS e autenticação descritos; pairing obrigatório. Documentos anteriores de Serve privado/18789 são históricos. [L] confirmar aprovação/condição atual e regressão do acesso público sem interferência; não ampliar exposição. |
| [Hermes](HERMES_INTEGRATION.md) | [V] instalação/oneshot FreeLM e delegação documentadas; substitui registro anterior de instalação em andamento. [L] contexto Ollama, proteção do wrapper e aprendizado durável. |
| [Benchmarks MINI-PC](BENCHMARKS_MINIPC.md), [LIAN-LI](BENCHMARKS_LIANLI.md), [Xiaomi](XIAOMI.md) | [V] amostras delimitadas por modelo, máquina e contexto; [L] AVELL reteste, inventário/caminho LIAN-LI Z: vs perfil, proteção térmica Xiaomi, matriz de contexto e estabilidade. |
| README, ARCHITECTURE, ROADMAP, INSTALLATION, SECURITY, PROVIDERS, KNOWN_ERRORS, AGENTS | Auditoria identificou estados de acesso remoto contraditórios, contagens e limites históricos, permissões específicas, recomendações FreeLM e erros/soluções. Preservar histórico; usar atualização datada. |

Gates para futuras missões (todos pendentes salvo evidência pontual acima):
1. Baseline somente leitura; identidade, inventário de modelos, contextos efetivos, health, capacidade nativa, autenticação, privacidade, regressão 000/002B; fechar 001/002 apenas com evidência offline real e memória/compactação/reboot. Não declarar missão inteira concluída por um teste.
2. Corte vertical 003A/B/C: diálogo PT-BR, intenção ambígua esclarecida, plano revisável, escolha justificada de modelos, nenhuma execução sem aprovação; rejeição, aprovação revogada, versão adulterada e fallback não aprovado bloqueados por mecanismo técnico. Aprovação válida inicia uma tarefa real reversível e retorna evidência.
3. 003D/005/006: fila/dados persistentes, duas sessões simultâneas, três tarefas independentes, dependência, conversa ativa, cancelamento seletivo, navegador fechado, reinício, worker perdido, sem efeito duplicado; notificar estado real e atrasos.
4. Supervisor reprova resultado incorreto ou sem evidência, não altera autorização; validação independente e rollback testado; 003E/011 memória e skill recuperadas em nova sessão, após reinício e sem inflar contexto; testes de segurança negativos.
5. 004/010: medir inferência nas três máquinas, cold/warm, tokens/s, qualidade PT-BR/tools, VRAM/RAM/temperatura/ctx e impacto local; LIAN-LI OFF/ocioso e recuperação; fallback offline dentro do plano. 007/008: gráfico real no chat, mobile, interação e fallback. 009: um adaptador oficial de cada vez.
6. Registrar versão, commit, configuração sanitizada, casos/resultado, timestamps, métricas e limitações no GitHub; não declarar runtime homologado a partir desta documentação.

**Não executar agora:** alteração de OpenClaw, instalação de skills/Hermes/Go, modificação de túnel, senha, firewall, permissões, atualização automática ou reboot. Nenhum commit desta revisão deve tocar executáveis, scripts, configs ou workflows. Git revert do commit documental recupera a revisão anterior sem tocar o runtime.

---

## 9. Extensão de requisitos: telemetria 012 e acesso GitHub por modelo (2026-12-17)

[R] Cada modelo visível deve conseguir trabalhar com GitHub através de ferramenta autorizada ou delegação auditável quando não suporta tools; credencial exclusivamente no executor, nunca no modelo. Testes por ID/host e política de dados. [R] Último T/s, média recente e carimbo de última execução no seletor, página de benchmarks completa. [D] Captura passiva após inferência, sem acordar nós; valores por modelo/host/perfil, separar benchmark reproduzível de uso real. A seleção 010 usa velocidade junto de qualidade, contexto, segurança e custo, nunca apenas ranking de T/s. [P] Agregação ponderada últimas 20 execuções válidas comparáveis. [L] Não implementado. Critérios completos, curadoria de skills e execução integral no [handoff Antigravity](ANTIGRAVITY_EXECUTION_HANDOFF.md).
