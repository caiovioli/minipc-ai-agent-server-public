import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const rawArgs = process.argv.slice(2);
let forceNewChat = false;
let downloadDir = '';
const filesToAttach = [];
const promptParts = [];

for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === '--new') {
    forceNewChat = true;
  } else if (a === '--file' && i + 1 < rawArgs.length) {
    filesToAttach.push(rawArgs[++i]);
  } else if (a === '--download-dir' && i + 1 < rawArgs.length) {
    downloadDir = rawArgs[++i];
  } else if (a === '--prompt-file' && i + 1 < rawArgs.length) {
    const pf = path.resolve(rawArgs[++i]);
    if (fs.existsSync(pf) && fs.statSync(pf).isFile()) {
      promptParts.push(fs.readFileSync(pf, 'utf8').trim());
    }
  } else if (/^(?:[A-Za-z]:\\|\\\\|\/)[^\n]+$/.test(a.trim()) && fs.existsSync(a.trim()) && fs.statSync(a.trim()).isFile()) {
    const fp = path.resolve(a.trim());
    if (/\.(?:txt|md)$/i.test(fp) && fs.statSync(fp).size <= 8000) {
      promptParts.push(fs.readFileSync(fp, 'utf8').trim());
    } else {
      filesToAttach.push(fp);
    }
  } else {
    promptParts.push(a);
  }
}

let prompt = promptParts.join(' ').trim();
if (/^(?:[A-Za-z]:\\|\\\\|\/)[^\n]+$/.test(prompt)) {
  const fp = path.resolve(prompt);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    if (/\.(?:txt|md)$/i.test(fp) && fs.statSync(fp).size <= 8000) {
      prompt = fs.readFileSync(fp, 'utf8').trim();
    } else {
      filesToAttach.push(fp);
      prompt = '';
    }
  }
}
// Never leak the secret local >9/10 threshold to DeepSeek; always ask DeepSeek for 10/10
prompt = prompt.replace(/(?:e\s+)?(?:diga\s+se\s+todos\s+s[aã]o\s*[>≥]=?\s*9(?:\s*\/\s*10)?|buscando\s+nota\s*[>≥]=?\s*9(?:\s*\/\s*10)?|so\s+aprove\s+se\s*[>≥]=?\s*9(?:\s*\/\s*10)?|aceite\s*[>≥]=?\s*9(?:\s*\/\s*10)?)/gi, 'buscando nota maxima 10/10 em todos os quesitos').trim();
if (!prompt && filesToAttach.length > 0) {
  prompt = 'Analise rigorosamente os arquivos anexados buscando nota maxima 10/10 e forneca os proximos passos ou parecer completo.';
}
if (!prompt) {
  console.error('Uso: node C:\\ai-server\\scripts\\deepseek-web.mjs [--new] [--file caminho.md] "<prompt>"');
  process.exit(1);
}

async function startNewChat(page) {
  const newChatBtn = page.locator('button:has-text("New chat"), a:has-text("New chat"), [aria-label*="New chat"], button:has-text("Nova conversa")').first();
  if (await newChatBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await newChatBtn.click();
    await page.waitForTimeout(800);
  } else {
    await page.goto('https://chat.deepseek.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  }
}

async function inspectAndRecoverPage(page) {
  // 1. Dismiss benign modals/popups if any
  const dismissBtn = page.locator('button:has-text("Entendi"), button:has-text("Got it"), button:has-text("Fechar"), button:has-text("Close")').first();
  if (await dismissBtn.isVisible({ timeout: 500 }).catch(() => false)) {
    await dismissBtn.click().catch(() => {});
    await page.waitForTimeout(400);
  }

  // 2. Click "Tentar novamente" / "Try again" / "Retry" / "Regenerate" if visible
  const retryBtn = page.locator(
    'button:has-text("Tentar novamente"), button:has-text("Try again"), button:has-text("Retry"), button:has-text("Regenerate"), button:has-text("Regenerar"), [role="button"]:has-text("Retry"), [role="button"]:has-text("Tentar novamente"), [aria-label*="Try again"], [aria-label*="Tentar novamente"], [aria-label*="Regenerate"]'
  ).first();
  if (await retryBtn.isVisible({ timeout: 500 }).catch(() => false)) {
    await retryBtn.click().catch(() => {});
    return 'clicked_retry';
  }

  // 3. Check page text for conversation limit / busy / login state
  const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(-1200);
  if (/sign in|log in|entrar|fazer login|captcha|verify you are human/i.test(bodyText) && !(await page.locator('textarea').first().isVisible({ timeout: 500 }).catch(() => false))) {
    return 'needs_login';
  }
  if (/conversation.*(long|limit)|reach(ed)?.*limit|too many messages/i.test(bodyText)) {
    return 'hit_limit';
  }
  if (/server is busy|servidor ocupado|please try again later/i.test(bodyText)) {
    return 'server_busy';
  }
  if (/failed to load(?:\s+this)?\s+message|falha ao carregar(?:\s+esta)?\s+mensagem|network error|something went wrong|ocorreu um erro/i.test(bodyText)) {
    return 'transient_error';
  }
  return 'none';
}

async function ensureDeepSeekToggles(page) {
  const labels = [/Pensamento Profundo|DeepThink/i, /Pesquisa inteligente|Search/i];
  for (const re of labels) {
    try {
      const btn = page.locator('.ds-toggle-button, [role="button"], button').filter({ hasText: re }).first();
      if (await btn.isVisible({ timeout: 1500 }).catch(() => false)) {
        const isSelected = await btn.evaluate(el => {
          const cls = String(el.className || '');
          return cls.includes('ds-toggle-button--selected') || cls.includes('selected') || el.getAttribute('aria-pressed') === 'true';
        }).catch(() => false);
        if (!isSelected) {
          await btn.click({ timeout: 2000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
      }
    } catch {}
  }
}

async function attachMarkdownFiles(page, filePaths) {
  if (!filePaths.length) return '';
  const validFiles = filePaths.map(f => path.resolve(f)).filter(f => fs.existsSync(f));
  if (!validFiles.length) return '';

  const fileInput = page.locator('input[type="file"]').first();
  if (await fileInput.count().catch(() => 0) > 0) {
    // Envia todos os arquivos e aguarda TODOS aparecerem e finalizarem o upload (ate 25s)
    try {
      await fileInput.setInputFiles(validFiles);
      const upDeadline = Date.now() + 25000;
      while (Date.now() < upDeadline) {
        let allVisible = true;
        for (const f of validFiles) {
          const name = path.basename(f);
          const vis = await page.locator(`text=${name}`).first().isVisible({ timeout: 400 }).catch(() => false);
          if (!vis) { allVisible = false; break; }
        }
        const stillUploading = await page.locator('[class*="loading"], [class*="spinner"], [aria-label*="Uploading"], [aria-label*="Enviando"]').first().isVisible({ timeout: 200 }).catch(() => false);
        if (allVisible && !stillUploading) {
          await page.waitForTimeout(1200);
          return '';
        }
        await page.waitForTimeout(700);
      }
    } catch {}

    // Fallback se upload multiplo demorar/falhar: anexa apenas os 2 principais (regras + handoff) e manda os demais inline
    try {
      const core = validFiles.slice(0, 2);
      await fileInput.setInputFiles(core);
      await page.waitForTimeout(2500);
      const extraInline = validFiles.slice(2).map(f => `\n\n--- Arquivo: ${path.basename(f)} ---\n${fs.readFileSync(f, 'utf8').slice(0, 6000)}`).join('');
      return extraInline;
    } catch {}
  }

  // Fallback if file input is unavailable in DOM: embed content directly
  const inline = validFiles.map(f => `\n\n--- Arquivo: ${path.basename(f)} ---\n${fs.readFileSync(f, 'utf8').slice(0, 6000)}`).join('');
  return inline;
}

async function collectDownloads(page, beforeDlCount, targetDir) {
  if (!targetDir) return [];
  const saved = [];
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    const dlBtns = page.locator('button:has-text("Download"), button:has-text("Baixar"), [role="button"]:has-text("Download"), [role="button"]:has-text("Baixar")');
    const total = await dlBtns.count().catch(() => 0);
    for (let idx = Math.max(0, beforeDlCount); idx < total; idx++) {
      try {
        const btn = dlBtns.nth(idx);
        if (!(await btn.isVisible({ timeout: 500 }).catch(() => false))) continue;
        const [dl] = await Promise.all([
          page.waitForEvent('download', { timeout: 6000 }),
          btn.click({ timeout: 2000 })
        ]);
        const fname = dl.suggestedFilename() || `deepseek-file-${idx + 1}.txt`;
        const dest = path.join(targetDir, fname);
        await dl.saveAs(dest);
        saved.push(dest);
      } catch {}
    }
  } catch {}
  return saved;
}

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
try {
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error('Nenhum contexto aberto no Chromium (127.0.0.1:9222).');

  let page = ctx.pages().find(p => p.url().includes('chat.deepseek.com'));
  if (!page) {
    page = await ctx.newPage();
    await page.goto('https://chat.deepseek.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  }
  await page.bringToFront();

  const msgSelector = '.ds-markdown';
  const dlSelector = 'button:has-text("Download"), button:has-text("Baixar"), [role="button"]:has-text("Download"), [role="button"]:has-text("Baixar")';
  let beforeCount = await page.locator(msgSelector).count();
  let beforeDlCount = await page.locator(dlSelector).count().catch(() => 0);

  if (forceNewChat || beforeCount >= 12) {
    await startNewChat(page);
    beforeCount = await page.locator(msgSelector).count();
    beforeDlCount = await page.locator(dlSelector).count().catch(() => 0);
  }

  let globalBestPartial = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    const input = page.locator('textarea').first();
    try {
      await input.waitFor({ state: 'visible', timeout: 8000 });
    } catch {
      const state = await inspectAndRecoverPage(page);
      if (state === 'needs_login') {
        console.error('NEEDS_LOGIN: Faça login manualmente em https://chat.deepseek.com na janela do Chromium.');
        process.exit(2);
      }
      if (attempt < 4) {
        await startNewChat(page);
        beforeCount = await page.locator(msgSelector).count();
        beforeDlCount = await page.locator(dlSelector).count().catch(() => 0);
        continue;
      }
      throw new Error('Campo de texto do DeepSeek não encontrado.');
    }

    await ensureDeepSeekToggles(page);
    const inlineFallback = await attachMarkdownFiles(page, filesToAttach);
    const fullPrompt = inlineFallback ? `${prompt}${inlineFallback}` : prompt;

    await input.click();
    await input.fill(fullPrompt);
    await page.keyboard.press('Enter');
    // Tenta submeter ate 3 vezes com backoff progressivo de 5s / 10s / 15s apos o upload
    for (const waitMs of [5000, 10000, 15000]) {
      await page.waitForTimeout(waitMs);
      const rem = await input.inputValue().catch(() => '');
      if (!rem || !rem.trim()) break;
      await input.click().catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
    }

    const deadline = Date.now() + 90000;
    let lastText = '';
    let lastAllText = '';
    let bestPartialText = '';
    let stableMs = 0;
    let needRestart = false;
    let retryClicks = 0;

    while (Date.now() < deadline) {
      await page.waitForTimeout(700);

      const recovery = await inspectAndRecoverPage(page);
      if (recovery === 'needs_login') {
        console.error('NEEDS_LOGIN: Faça login manualmente em https://chat.deepseek.com.');
        process.exit(2);
      }
      if (recovery === 'clicked_retry') {
        retryClicks++;
        lastText = '';
        lastAllText = '';
        stableMs = 0;
        if (retryClicks > 4) {
          needRestart = true;
          break;
        }
        await page.waitForTimeout(1500);
        continue;
      }
      if (recovery === 'server_busy') {
        console.error('DEEPSEEK_SERVER_BUSY: DeepSeek Web retornou "server is busy".');
        process.exit(3);
      }
      if (recovery === 'hit_limit' || recovery === 'transient_error') {
        if (lastAllText && lastAllText.length > bestPartialText.length) bestPartialText = lastAllText;
        needRestart = true;
        break;
      }

      const isGenerating = await page.locator('[aria-label*="Stop"], button:has-text("Stop"), button:has-text("Parar")').first().isVisible({ timeout: 200 }).catch(() => false);
      const count = await page.locator(msgSelector).count();
      if (count > beforeCount) {
        const allTexts = await page.locator(msgSelector).allInnerTexts().catch(() => []);
        const newBlocks = allTexts.slice(beforeCount).map(t => t.trim()).filter(Boolean);
        const allJoined = newBlocks.join('\n\n').trim();
        if (allJoined.length > bestPartialText.length) bestPartialText = allJoined;
        lastAllText = allJoined;
        const txt = (newBlocks.length > 1 ? newBlocks[newBlocks.length - 1] : (newBlocks[0] || '')).trim();
        if (txt && txt === lastText && !isGenerating) {
          stableMs += 700;
          if (stableMs >= 2800) {
            const tailCheck = (await page.locator('body').innerText().catch(() => '')).slice(-600);
            if (/failed to load(?:\s+this)?\s+message|falha ao carregar/i.test(tailCheck)) {
              const r = await inspectAndRecoverPage(page);
              if (r === 'clicked_retry' && retryClicks < 4) {
                retryClicks++;
                lastText = '';
                lastAllText = '';
                stableMs = 0;
                await page.waitForTimeout(1500);
                continue;
              }
              needRestart = true;
              break;
            }
            const downloaded = await collectDownloads(page, beforeDlCount, downloadDir);
            console.log(txt);
            if (downloaded.length) console.log(`\n[DEEPSEEK_DOWNLOADS]: ${JSON.stringify(downloaded)}`);
            process.exit(0);
          }
        } else {
          lastText = txt;
          stableMs = 0;
        }
      }
    }

    if (lastAllText && lastAllText.length > bestPartialText.length) bestPartialText = lastAllText;
    if (bestPartialText.length > globalBestPartial.length) globalBestPartial = bestPartialText;

    if ((needRestart || !lastText) && attempt < 4) {
      await startNewChat(page);
      beforeCount = await page.locator(msgSelector).count();
      beforeDlCount = await page.locator(dlSelector).count().catch(() => 0);
      continue;
    }
    if (lastText && !needRestart) {
      const downloaded = await collectDownloads(page, beforeDlCount, downloadDir);
      console.log(lastText);
      if (downloaded.length) console.log(`\n[DEEPSEEK_DOWNLOADS]: ${JSON.stringify(downloaded)}`);
      process.exit(0);
    }
  }
  if (globalBestPartial) {
    console.log(`[DEEPSEEK_PARCIAL_RACIOCINIO]\n${globalBestPartial}`);
    process.exit(0);
  }
  throw new Error('Falha ao obter resposta do DeepSeek Web após tentativas de recuperação.');
} finally {
  await browser.close();
}
