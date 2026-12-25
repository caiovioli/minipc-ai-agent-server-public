import { chromium } from 'playwright';

const results = [];
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'], timeout: 15000 });
console.log('STEP 1: Chromium launched');

try {
  const page = await browser.newPage();

  // Test 1: Live OpenClaw HTTPS UI navigation
  await page.goto('https://<TAILSCALE_HOST>.ts.net/', { waitUntil: 'domcontentloaded', timeout: 15000 });
  const title = await page.title();
  if (!title.includes('OpenClaw')) {
    throw new Error(`Unexpected OpenClaw UI title: ${title}`);
  }
  results.push(`PASS | HTTPS navigation (https://<TAILSCALE_HOST>.ts.net/) -> title="${title}"`);

  // Test 2: Interactive DOM & Calculator E2E test (8 * 6 = 48)
  await page.goto('file:///C:/ai-server/workspaces/ia-first/calculadora/web/index.html', { waitUntil: 'load', timeout: 10000 });
  await page.getByRole('button', { name: '8', exact: true }).click();
  await page.getByRole('button', { name: 'Ã—', exact: true }).click();
  await page.getByRole('button', { name: '6', exact: true }).click();
  await page.getByRole('button', { name: '=', exact: true }).click();
  const display = (await page.locator('#atual').textContent())?.trim();
  if (display !== '48') {
    throw new Error(`Calculator E2E failed: expected "48", got "${display}"`);
  }
  results.push(`PASS | Interactive DOM & Calculator E2E (8 x 6 =) -> #atual="${display}"`);

  // Test 3: Screenshot capability check (in-memory buffer)
  const buf = await page.screenshot({ type: 'png' });
  if (!buf || buf.length < 1000) {
    throw new Error('Screenshot buffer too small');
  }
  results.push(`PASS | Screenshot rendering -> ${buf.length} bytes PNG`);

  console.log(results.join('\n'));
} finally {
  await browser.close();
}

