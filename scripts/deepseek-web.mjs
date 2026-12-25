import { chromium } from 'playwright';

const prompt = process.argv.slice(2).join(' ').trim();
if (!prompt) {
  console.error('Uso: node C:\\ai-server\\scripts\\deepseek-web.mjs "<prompt>"');
  process.exit(1);
}

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
try {
  const contexts = browser.contexts();
  const ctx = contexts[0];
  if (!ctx) throw new Error('Nenhum contexto aberto no Chromium (127.0.0.1:9222).');

  let page = ctx.pages().find(p => p.url().includes('chat.deepseek.com'));
  if (!page) {
    page = await ctx.newPage();
    await page.goto('https://chat.deepseek.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
  }
  await page.bringToFront();

  // Wait briefly for chat input textarea; if missing, user needs to log in manually
  const input = page.locator('textarea').first();
  try {
    await input.waitFor({ state: 'visible', timeout: 8000 });
  } catch {
    console.error('NEEDS_LOGIN: Faça login manualmente em https://chat.deepseek.com na janela do Chromium.');
    process.exit(2);
  }

  const msgSelector = '.ds-markdown, [class*="markdown"], [data-role="assistant"]';
  const beforeCount = await page.locator(msgSelector).count();

  await input.click();
  await input.fill(prompt);
  await page.keyboard.press('Enter');

  // Wait for new assistant response to appear and finish streaming (stable for 2.5s)
  const deadline = Date.now() + 120000;
  let lastText = '';
  let stableMs = 0;

  while (Date.now() < deadline) {
    await page.waitForTimeout(700);
    const count = await page.locator(msgSelector).count();
    if (count > beforeCount) {
      const txt = ((await page.locator(msgSelector).last().innerText().catch(() => '')) || '').trim();
      if (txt && txt === lastText) {
        stableMs += 700;
        if (stableMs >= 2500) {
          console.log(txt);
          process.exit(0);
        }
      } else {
        lastText = txt;
        stableMs = 0;
      }
    }
  }

  if (lastText) {
    console.log(lastText);
    process.exit(0);
  }
  throw new Error('Timeout aguardando resposta do DeepSeek Web.');
} finally {
  await browser.close();
}
