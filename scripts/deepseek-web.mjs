import { chromium } from 'playwright';

const args = process.argv.slice(2);
const forceNewChat = args.includes('--new');
const prompt = args.filter(a => a !== '--new').join(' ').trim();
if (!prompt) {
  console.error('Uso: node C:\\ai-server\\scripts\\deepseek-web.mjs [--new] "<prompt>"');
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
  let beforeCount = await page.locator(msgSelector).count();

  // Auto-start a fresh conversation if requested or if current chat already has >= 12 blocks (avoids context/turn limits)
  if (forceNewChat || beforeCount >= 12) {
    await startNewChat(page);
    beforeCount = await page.locator(msgSelector).count();
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    const input = page.locator('textarea').first();
    try {
      await input.waitFor({ state: 'visible', timeout: 8000 });
    } catch {
      console.error('NEEDS_LOGIN: Faça login manualmente em https://chat.deepseek.com na janela do Chromium.');
      process.exit(2);
    }

    await input.click();
    await input.fill(prompt);
    await page.keyboard.press('Enter');

    const deadline = Date.now() + 120000;
    let lastText = '';
    let stableMs = 0;
    let hitLimit = false;

    while (Date.now() < deadline) {
      await page.waitForTimeout(700);
      const bodyText = await page.locator('body').innerText().catch(() => '');
      if (/conversation.*(long|limit)|reach(ed)?.*limit|new chat|too many messages/i.test(bodyText.slice(-600)) && attempt === 1) {
        hitLimit = true;
        break;
      }
      const count = await page.locator(msgSelector).count();
      if (count > beforeCount) {
        const allTexts = await page.locator(msgSelector).allInnerTexts().catch(() => []);
        const txt = allTexts.slice(beforeCount).join('\n').trim();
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

    if (hitLimit) {
      await startNewChat(page);
      beforeCount = await page.locator(msgSelector).count();
      continue;
    }
    if (lastText) {
      console.log(lastText);
      process.exit(0);
    }
  }
  throw new Error('Timeout ou limite atingido aguardando resposta do DeepSeek Web.');
} finally {
  await browser.close();
}
