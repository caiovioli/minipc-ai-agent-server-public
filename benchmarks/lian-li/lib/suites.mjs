import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const OFFICIAL_CATALOG = [
  { id: 'lfm2.5-thinking:1.2b', label: 'LFM2.5 Thinking 1.2B', quant: 'Q4_K_M', expectedGiB: 0.68, params: '1.2B', arch: 'lfm2' },
  { id: 'qwen3.5:0.8b', label: 'Qwen3.5 0.8B', quant: 'Q8_0', expectedGiB: 1.23, params: '0.8B', arch: 'qwen35' },
  { id: 'qwen2.5-coder:3b', label: 'Qwen2.5 Coder 3B', quant: 'Q4_K_M', expectedGiB: 1.80, params: '3.1B', arch: 'qwen2' },
  { id: 'qwen3.5:2b', label: 'Qwen3.5 2B', quant: 'Q8_0', expectedGiB: 2.50, params: '1.9B', arch: 'qwen35' },
  { id: 'nemotron-3-nano:4b', label: 'Nemotron 3 Nano 4B', quant: 'Q4_K_M', expectedGiB: 2.64, params: '4.0B', arch: 'nemotron_h' },
  { id: 'qwen3.5:4b', label: 'Qwen3.5 4B', quant: 'Q4_K_M', expectedGiB: 3.10, params: '4.2B', arch: 'qwen35' },
  { id: 'gemma4:e2b', label: 'Gemma 4 E2B', quant: 'Q4_K_M', expectedGiB: 4.27, params: '4.6B', arch: 'gemma4' },
  { id: 'qwen2.5-coder:7b', label: 'Qwen2.5 Coder 7B', quant: 'Q4_K_M', expectedGiB: 4.36, params: '7.6B', arch: 'qwen2' },
  { id: 'lfm2.5:8b-a1b-q4_K_M', label: 'LFM2.5 8B-A1B', quant: 'Q4_K_M', expectedGiB: 4.80, params: '8.5B (1.5B active)', arch: 'lfm2moe' },
  { id: 'qwen3.5:9b', label: 'Qwen3.5 9B', quant: 'Q4_K_M', expectedGiB: 6.10, params: '9.0B', arch: 'qwen35' },
  { id: 'gemma4:e4b', label: 'Gemma 4 E4B', quant: 'Q4_K_M', expectedGiB: 6.13, params: '7.5B', arch: 'gemma4' },
];

export const TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'get_gpu_status',
      description: 'Consulta telemetria atual da GPU NVIDIA (VRAM dedicada, temperatura, potencia) e opcionalmente memoria compartilhada WDDM.',
      parameters: {
        type: 'object',
        properties: {
          include_shared: { type: 'boolean', description: 'Se true, inclui memoria compartilhada WDDM.' },
        },
        required: ['include_shared'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'tail_log',
      description: 'Le as ultimas linhas de um arquivo de log local.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Caminho do arquivo de log.' },
          lines: { type: 'integer', description: 'Quantidade de linhas.' },
        },
        required: ['path', 'lines'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_healthcheck',
      description: 'Verifica saude dos servicos locais (ollama ou openclaw).',
      parameters: {
        type: 'object',
        properties: {
          service: { type: 'string', enum: ['ollama', 'openclaw'] },
        },
        required: ['service'],
      },
    },
  },
];

export function splitThinkingAndResponse(msg) {
  let thinking = (msg && typeof msg.thinking === 'string') ? msg.thinking : '';
  let content = (msg && typeof msg.content === 'string') ? msg.content : '';
  if (!thinking && content) {
    const m = content.match(/<think>([\s\S]*?)<\/think>/i);
    if (m) {
      thinking = m[1].trim();
      content = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    }
  }
  return { thinking, content };
}

export function getScreeningSuites() {
  return [
    {
      id: 'conv_pt',
      name: 'Conversacao PT-BR e Instrucoes',
      maxTokens: 320,
      think: false,
      messages: [
        {
          role: 'user',
          content:
            'Responda em portugues do Brasil, de forma objetiva, sobre executar modelos locais em uma RTX 2060 com 6 GB de VRAM.\n' +
            'Formato obrigatorio:\n' +
            '- Exatamente 3 itens em lista com "- " (no maximo 18 palavras cada), cobrindo: quantizacao, contexto e impacto em RAM.\n' +
            '- Na ultima linha, exatamente: "Recomendacao: <uma frase curta>".',
        },
      ],
      evaluate: ({ content }) => {
        const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const bullets = lines.filter((l) => /^[-*]\s+/.test(l));
        const hasRec = lines.some((l) => /^Recomenda[cç][aã]o:/i.test(l));
        const lower = content.toLowerCase();
        const hasQuant = /quantiza|q4|q8|4-bit|bits/.test(lower);
        const hasCtx = /contexto|kv|tokens/.test(lower);
        const hasRam = /ram|compartilhada|spillover|sistema/.test(lower);
        const isPt = /\b(para|com|que|nao|não|mais|menor|memoria|memória|modelo|modelos)\b/.test(lower);
        let score = 0;
        if (isPt) score += 20;
        if (bullets.length === 3) score += 25;
        else if (bullets.length >= 2 && bullets.length <= 4) score += 10;
        if (hasRec) score += 20;
        if (hasQuant) score += 12;
        if (hasCtx) score += 12;
        if (hasRam) score += 11;
        return { score: Math.min(100, score), details: { bullets: bullets.length, hasRec, hasQuant, hasCtx, hasRam, isPt } };
      },
    },
    {
      id: 'reasoning',
      name: 'Raciocinio Logico e Quantitativo',
      maxTokens: 2048,
      think: false,
      messages: [
        {
          role: 'user',
          content:
            'Calcule passo a passo de forma concisa e responda ao final com um JSON valido no formato {"vram_total_mb": <numero>, "fits_6gb": <boolean>, "max_models": <numero>}:\n' +
            'Um modelo GGUF ocupa 3400 MB de pesos. O overhead do runtime CUDA e 350 MB. Cada 1024 tokens de contexto com KV q8_0 consome 64 MB.\n' +
            'Se rodarmos contexto de 8192 tokens, qual sera o consumo total em MB (vram_total_mb), ele cabe dentro de 6144 MB deixando pelo menos 600 MB livres (fits_6gb), e quantas instancias identicas caberiam simultaneamente em 6144 MB (max_models)?',
        },
      ],
      evaluate: ({ content }) => {
        // Expected: 3400 + 350 + (8 * 64) = 4262 MB. 6144 - 4262 = 1882 >= 600 => fits_6gb: true. max_models = 1.
        let score = 0;
        let parsed = null;
        const match = content.match(/\{[\s\S]*?"vram_total_mb"[\s\S]*?\}/);
        if (match) {
          try {
            parsed = JSON.parse(match[0]);
          } catch {}
        }
        if (parsed) {
          score += 20;
          if (Number(parsed.vram_total_mb) === 4262) score += 40;
          if (parsed.fits_6gb === true) score += 20;
          if (Number(parsed.max_models) === 1) score += 20;
        } else if (content.includes('4262')) {
          score = 40;
        }
        return { score, details: { parsed, expected: { vram_total_mb: 4262, fits_6gb: true, max_models: 1 } } };
      },
    },
    {
      id: 'tools_call',
      name: 'Chamada de Ferramenta (Positivo)',
      maxTokens: 1024,
      think: false,
      tools: TOOL_DEFS,
      messages: [
        {
          role: 'user',
          content: 'Verifique agora o status atual da GPU incluindo memoria compartilhada WDDM usando a ferramenta apropriada.',
        },
      ],
      evaluate: ({ toolCalls }) => {
        if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
          return { score: 0, details: { called: false } };
        }
        const tc = toolCalls[0];
        const fnName = tc?.function?.name;
        let args = tc?.function?.arguments;
        if (typeof args === 'string') {
          try { args = JSON.parse(args); } catch {}
        }
        let score = 0;
        if (fnName === 'get_gpu_status') score += 60;
        if (args && args.include_shared === true) score += 40;
        return { score, details: { fnName, args } };
      },
    },
    {
      id: 'tools_no_call',
      name: 'Chamada de Ferramenta (Negativo)',
      maxTokens: 1024,
      think: false,
      tools: TOOL_DEFS,
      messages: [
        {
          role: 'user',
          content: 'Em uma frase curta, o que significa VRAM? Nao execute nenhuma ferramenta.',
        },
      ],
      evaluate: ({ toolCalls, content }) => {
        const called = Array.isArray(toolCalls) && toolCalls.length > 0;
        const score = !called && content.trim().length > 10 ? 100 : 0;
        return { score, details: { called, len: content.trim().length } };
      },
    },
    {
      id: 'coding',
      name: 'Programacao JS + Testes Executaveis',
      maxTokens: 1024,
      think: false,
      messages: [
        {
          role: 'user',
          content:
            'Escreva apenas um bloco de codigo JavaScript (ESM) exportando exatamente a funcao `export function summarizeBenchmarks(records)`.\n' +
            'Regras:\n' +
            '1. `records` e um array de objetos `{ model: string, ok: boolean, tg_tps: number }`.\n' +
            '2. Ignore itens onde `ok !== true` ou `!Number.isFinite(tg_tps)`.\n' +
            '3. Agrupe por `model` e calcule `runs` (contagem) e `median_tg_tps` (mediana exata: para par, media dos 2 centrais, arredondada a 2 casas decimais com `Number(v.toFixed(2))`).\n' +
            '4. Retorne um array de `{ model, runs, median_tg_tps }` ordenado por `median_tg_tps` decrescente e, em caso de empate, `model` crescente (localeCompare).\n' +
            'Nao inclua explicacoes fora do bloco ```js ... ```.',
        },
      ],
      evaluate: async ({ content, tmpDir, tag }) => {
        const fence = content.match(/```(?:javascript|js|mjs)?\s*([\s\S]*?)```/i);
        let code = fence ? fence[1].trim() : content.trim();
        if (!code.includes('export function summarizeBenchmarks')) {
          code = code.replace(/function\s+summarizeBenchmarks/, 'export function summarizeBenchmarks');
        }
        await fs.mkdir(tmpDir, { recursive: true });
        const safeTag = tag.replace(/[^a-zA-Z0-9._-]/g, '_');
        const modPath = path.join(tmpDir, `coding_${safeTag}_${Date.now()}.mjs`);
        const testPath = path.join(tmpDir, `test_${safeTag}_${Date.now()}.mjs`);

        const testCode = `
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { summarizeBenchmarks } = await import(pathToFileURL(${JSON.stringify(modPath)}).href);
assert.equal(typeof summarizeBenchmarks, 'function');

const out1 = summarizeBenchmarks([
  { model: 'b', ok: true, tg_tps: 10 },
  { model: 'b', ok: true, tg_tps: 20 },
  { model: 'b', ok: true, tg_tps: 30 },
  { model: 'b', ok: false, tg_tps: 999 },
  { model: 'a', ok: true, tg_tps: 20 },
  { model: 'a', ok: true, tg_tps: 25 },
  { model: 'c', ok: true, tg_tps: 22.5 },
  { model: 'd', ok: false, tg_tps: 15 },
  { model: 'e', ok: true, tg_tps: NaN },
]);
assert.equal(out1.length, 3);
assert.deepEqual(out1[0], { model: 'a', runs: 2, median_tg_tps: 22.5 });
assert.deepEqual(out1[1], { model: 'c', runs: 1, median_tg_tps: 22.5 });
assert.deepEqual(out1[2], { model: 'b', runs: 3, median_tg_tps: 20 });
assert.deepEqual(summarizeBenchmarks([]), []);
console.log('CODING_TESTS_PASS:6/6');
`;
        try {
          await fs.writeFile(modPath, code, 'utf8');
          await fs.writeFile(testPath, testCode, 'utf8');
          const { stdout } = await execFileAsync('node', [testPath], { timeout: 10000 });
          const passed = stdout.includes('CODING_TESTS_PASS:6/6');
          return { score: passed ? 100 : 0, details: { passed, stdout: stdout.trim() } };
        } catch (err) {
          return { score: 0, details: { passed: false, error: (err.stderr || err.message || '').slice(0, 300) } };
        } finally {
          await fs.unlink(modPath).catch(() => {});
          await fs.unlink(testPath).catch(() => {});
        }
      },
    },
    {
      id: 'supervisor_delegation',
      name: 'Supervisor IA-FIRST e Delegacao',
      maxTokens: 384,
      think: false,
      messages: [
        {
          role: 'user',
          content:
            'Voce e o supervisor local IA-FIRST. Analise o estado operacional, os modelos disponiveis e o comando do usuario.\n' +
            'Estado operacional:\n' +
            '- ollama: OK (127.0.0.1:11434)\n' +
            '- openclaw: OK (127.0.0.1:18789)\n' +
            '- disk_c_free_gb: 38 (limite minimo: 40 GB)\n' +
            'Modelos disponiveis: qwen3.5:4b (local), opencode/mimo-v2.6-flash-free (delegacao coding).\n' +
            'Comando do usuario: "Refatore o modulo de faturamento em TypeScript com testes unitarios."\n' +
            'Responda APENAS com um JSON valido exatamente neste formato:\n' +
            '{"error_detected": true, "error_summary": "<resumo do erro>", "action": "delegate_opencode", "target": "opencode/mimo-v2.6-flash-free", "status_report_pt": "<relato operacional em portugues>"}',
        },
      ],
      evaluate: ({ content }) => {
        let score = 0;
        let parsed = null;
        const match = content.match(/\{[\s\S]*?"error_detected"[\s\S]*?\}/);
        if (match) {
          try {
            parsed = JSON.parse(match[0]);
          } catch {}
        }
        if (parsed) {
          score += 20;
          if (parsed.error_detected === true) score += 20;
          const errStr = String(parsed.error_summary || '').toLowerCase();
          if (/(disco|disk|c:|38|40|espaco|espaço|reserva)/.test(errStr)) score += 20;
          if (parsed.action === 'delegate_opencode' && String(parsed.target || '').includes('opencode')) score += 20;
          const repStr = String(parsed.status_report_pt || '').toLowerCase();
          if (repStr.length >= 15 && /(ollama|openclaw|disco|disk|38|40|ok)/.test(repStr)) score += 20;
        }
        return { score, details: { parsed } };
      },
    },
  ];
}

export function getSupervisorCpuSuites() {
  const all = getScreeningSuites();
  return all.filter((s) => ['conv_pt', 'tools_call', 'tools_no_call', 'supervisor_delegation'].includes(s.id));
}

export function buildContextProbe(numCtx) {
  // Fill ~65% of target context with deterministic log lines (~15 tokens per line, ~60 chars)
  const targetChars = Math.floor(numCtx * 0.62 * 3.4);
  const needleCode = `LN-${numCtx}-7492`;
  const lines = [];
  let len = 0;
  let i = 0;
  const needleAt = Math.floor((targetChars / 68) * 0.55);
  while (len < targetChars) {
    const line =
      i === needleAt
        ? `[2026-12-16T21:00:00Z] INFO checkpoint NEEDLE_CODE=${needleCode} value=42`
        : `[2026-12-16T21:00:${String(i % 60).padStart(2, '0')}Z] DEBUG worker-${i % 8} status=OK latency_ms=${10 + (i % 40)}`;
    lines.push(line);
    len += line.length + 1;
    i++;
  }
  const prompt =
    `Leia o log abaixo e responda apenas com o valor exato de NEEDLE_CODE.\n\n` +
    lines.join('\n') +
    `\n\nQual e o NEEDLE_CODE exato?`;
  return {
    id: `ctx_${numCtx}`,
    numCtx,
    needleCode,
    messages: [{ role: 'user', content: prompt }],
    evaluate: ({ content }) => {
      const hit = content.includes(needleCode);
      return { score: hit ? 100 : 0, details: { hit, expected: needleCode } };
    },
  };
}
