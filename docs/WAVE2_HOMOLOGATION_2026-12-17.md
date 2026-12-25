# Wave 2 Homologation Report — IA-FIRST (`2026-12-17`)

1. **Missão 011 (Skills Curadas):** 3 skills compactas instaladas em `C:\ai-server\workspaces\ia-first\skills\` (`obra/superpowers@522986d`, `anthropics/skills@c82f95b` auditados em staging). Regressão em `ollama-avell/qwen2.5:1.5b` passou (`SKILLS_REG_EXIT=0`, zero overflow).
2. **Missão 012 §5.3 (Benchmark Sequencial AVELL GTX 1650):**
   - `qwen2.5:1.5b`: `gen_tps=98.51`, `pp_tps=189.12`, `ttft_ms=2407`, `vram_mb=1115`, `load_ms=2012`, `total_ms=2620` (descarregado após uso).
   - `qwen2.5-coder:3b`: `gen_tps=59.91`, `pp_tps=117.87`, `ttft_ms=2681`, `vram_mb=2063`, `load_ms=2236`, `total_ms=3072` (descarregado após uso).
3. **Missões 005/007/008/012 §5.2 (Command Center & Modelos/Benchmarks):**
   - `scripts/command-center-server.mjs` ativo em `http://127.0.0.1:7754/` (`CC_HTML=200`, `MODELS=22`, `TELEMETRY=5`, `MISSIONS=2`, `RAM_MB=54.96`, zero segredos expostos, split 50/50 ajustável, tema claro/escuro, responsivo mobile, gráficos SVG declarativos).
4. **Missões 004 & 009:** `tools/lianli-ondemand/main.go` criado (Go stdlib); auditoria de adaptadores em [ADAPTERS_AUDIT_009.md](ADAPTERS_AUDIT_009.md).
