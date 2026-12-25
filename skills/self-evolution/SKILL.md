---
name: self-evolution
description: Permite ao OpenClaw/Jarvis criar novas skills e funções, executar auto-atualização segura com backup/rollback, instalar modelos Ollama em máquinas remotas (AVELL/LIAN-LI) e garantir reconexão automática.
---

# Self-Evolution, Remote Model Install & Auto-Reconnection

## 1. Adicionar Novas Funções / Skills ao Próprio OpenClaw
- Para criar uma nova capacidade reutilizável, crie uma pasta em `C:\ai-server\workspaces\ia-first\skills\<nome-da-skill>\SKILL.md` (ou em `C:\ai-server\workspaces\jarvis\skills\`) com frontmatter YAML (`name`, `description`) e instruções objetivas.
- Scripts auxiliares podem ser criados no workspace ou em `C:\ai-server\scripts\` (sempre respeitando `TERMINAL-60` / teto de `300s` e sem nunca tocar em `secrets\.env` ou `127.0.0.1:11434`).

## 2. Auto-Atualização e Validação Segura (`OpenClaw-SelfUpdate.ps1`)
Sempre use o script auditado (que faz backup automático de `openclaw.json`, valida o esquema e faz rollback em caso de erro):

```powershell
# Validar configuração atual com backup preventivo
pwsh -NoProfile -File C:\ai-server\scripts\OpenClaw-SelfUpdate.ps1 -Action validate

# Atualizar OpenClaw para a última versão e reiniciar o Gateway
pwsh -NoProfile -File C:\ai-server\scripts\OpenClaw-SelfUpdate.ps1 -Action update-openclaw -Version latest
```

## 3. Instalar Modelos Remotamente (AVELL / LIAN-LI)
**Regra absoluta:** NUNCA instalar ou consultar modelos no Mini-PC local (`127.0.0.1:11434`). Use apenas `-Node avell` (`11435`) ou `-Node lianli` (`11436`):

```powershell
# Via script auditado (tenta Jarvis /provision e faz fallback para /api/pull no túnel)
pwsh -NoProfile -File C:\ai-server\scripts\Remote-PullModel.ps1 -Node avell -Model qwen2.5-coder:3b
pwsh -NoProfile -File C:\ai-server\scripts\Remote-PullModel.ps1 -Node lianli -Model qwen3.5:4b
```

## 4. Garantir Reconexão dos Serviços e Túneis
Para verificar e reconectar imediatamente qualquer serviço ou túnel que tenha caído (`FreeLM`, `OpenCode`, `OpenClaw`, `Jarvis`, `AVELL-Tunnel`):

```powershell
pwsh -NoProfile -File C:\ai-server\scripts\Ensure-Reconnection.ps1
```
