/**
 * Revisão Adversarial em 3 Camadas (FiveM / Código / Bugfix)
 * Camada 1: Geração local homogênea (Avell 3x + Mini-PC 2-core 1x) -> Self-Consistency
 * Camada 2: Revisão Adversarial Heterogênea (FreeLM Revisor + Crítico forçado a contestar)
 * Camada 3: Escalonamento para Árbitro (550B / DeepSeek) apenas se houver contestação ou falha
 */

const AVELL_URL = 'http://127.0.0.1:11435';
const MINIPC_URL = 'http://127.0.0.1:11438';
const FREELM_URL = 'http://127.0.0.1:4000';

async function generateLocalCandidate(url, model, prompt, temp, isOllama = true) {
  try {
    if (isOllama) {
      const res = await fetch(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          keep_alive: 0,
          options: { temperature: temp, num_ctx: 2048, num_predict: 512 },
          messages: [
            { role: 'system', content: 'Você é um engenheiro sênior FiveM/Lua/JS/PowerShell. Responda apenas com a correção técnica objetiva.' },
            { role: 'user', content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(22_000)
      });
      if (!res.ok) return null;
      const j = await res.json();
      return String(j?.message?.content || '').trim() || null;
    } else {
      const res = await fetch(`${url}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: temp,
          max_tokens: 512,
          messages: [
            { role: 'system', content: 'Você é um engenheiro sênior FiveM/Lua/JS/PowerShell. Responda apenas com a correção técnica objetiva.' },
            { role: 'user', content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(35_000)
      });
      if (!res.ok) return null;
      const j = await res.json();
      return String(j?.choices?.[0]?.message?.content || '').trim() || null;
    }
  } catch {
    return null;
  }
}

async function callFreeLM(apiKey, model, sysPrompt, userPrompt, timeoutMs = 25_000) {
  try {
    const res = await fetch(`${FREELM_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 900,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userPrompt }
        ]
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) return '';
    const j = await res.json();
    return String(j?.choices?.[0]?.message?.content || '').trim();
  } catch {
    return '';
  }
}

function normalizeForVote(txt) {
  return String(txt || '').toLowerCase().replace(/\s+/g, ' ').replace(/[`*_]/g, '').trim().slice(0, 220);
}

export async function runAdversarialReview({ objective, contextSnippet = '', freelmKey }) {
  const t0 = Date.now();
  const basePrompt = `Problema/Objetivo:\n${objective.slice(0, 900)}\n\nContexto relevante:\n${contextSnippet.slice(0, 1800)}`;

  // Camada 1: Geração paralela homogênea (Avell 3x + Mini-PC 1x)
  const jobs = [
    generateLocalCandidate(AVELL_URL, 'qwen2.5-coder:3b', basePrompt, 0.25, true),
    generateLocalCandidate(AVELL_URL, 'qwen2.5-coder:3b', basePrompt, 0.45, true),
    generateLocalCandidate(AVELL_URL, 'qwen2.5-coder:3b', basePrompt, 0.65, true),
    generateLocalCandidate(MINIPC_URL, 'Qwen2.5-3B-Instruct-Q4_K_M.gguf', basePrompt, 0.25, false)
  ];
  const rawResults = await Promise.all(jobs);
  const candidates = rawResults
    .map((txt, i) => (txt ? { id: i < 3 ? `Avell-#${i + 1}` : 'MiniPC-3B', txt } : null))
    .filter(Boolean);

  if (!candidates.length) {
    return { ok: false, escalated: true, reason: 'nenhum candidato local disponivel', elapsedSec: ((Date.now() - t0) / 1000).toFixed(1) };
  }

  // Checa consenso simples por votação
  const counts = new Map();
  for (const c of candidates) {
    const k = normalizeForVote(c.txt);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const topVote = Math.max(...counts.values());

  const candBlock = candidates.map(c => `### Candidato ${c.id}\n${c.txt.slice(0, 1100)}`).join('\n\n');

  // Camada 2A: Revisor (FreeLM tools / 24B-32B)
  const reviewerSys = 'Você é o Revisor Técnico (Camada 2). Avalie os patches candidatos para FiveM/Lua/JS/PowerShell. Para cada um, verifique: (1) resolve o bug, (2) nativas FiveM válidas (ex: CreateObject vs CreateObjectNoOffset), (3) convenções QBCore/Qbox/ESX, (4) riscos de exploit/segurança. Escolha o melhor candidato (ou aponte que todos falham) com nota 0-10.';
  const reviewTxt = await callFreeLM(freelmKey, 'tools', reviewerSys, `Objetivo:\n${objective.slice(0, 600)}\n\n${candBlock}`, 28_000);

  if (!reviewTxt) {
    return { ok: true, escalated: false, topVote, candidates, summary: candidates[0].txt, elapsedSec: ((Date.now() - t0) / 1000).toFixed(1) };
  }

  // Camada 2B: Crítico Adversarial (FreeLM reasoning / 70B-550B) — forçado a procurar falhas na revisão
  const criticSys = 'Você é o Crítico Adversarial (Camada 2). Sua tarefa é DESAFIAR a revisão abaixo procurando pontos cegos, nativas inválidas, riscos server-side/client-side ou consenso falso. Baseie-se em evidências concretas. Termine obrigatoriamente com uma linha exata: "VEREDICTO: APROVADO" ou "VEREDICTO: CONTESTACAO".';
  const criticTxt = await callFreeLM(freelmKey, 'reasoning', criticSys, `Objetivo:\n${objective.slice(0, 500)}\n\nCandidatos:\n${candBlock.slice(0, 2200)}\n\nRevisão do Revisor:\n${reviewTxt.slice(0, 2000)}`, 32_000);

  const contested = /VEREDICTO\s*:\s*CONTESTACAO/i.test(criticTxt) || !criticTxt;
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);

  return {
    ok: true,
    escalated: contested,
    topVote,
    candidateCount: candidates.length,
    candidates,
    reviewTxt,
    criticTxt,
    elapsedSec
  };
}
