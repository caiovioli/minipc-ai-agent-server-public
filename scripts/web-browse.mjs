import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const CHROME_EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function extractText(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
  const desc = (html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] || '').trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);
  return { title, desc, text };
}

export async function fetchWebContext(rawUrl, { forceBrowser = false } = {}) {
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  if (!forceBrowser) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IA-FIRST-Jarvis/1.0' },
        signal: AbortSignal.timeout(15000)
      });
      if (res.ok) {
        const html = await res.text();
        const parsed = extractText(html);
        if (parsed.text.length >= 300) {
          return `URL: ${url} (via fetch)\nTítulo: ${parsed.title}\nDescrição: ${parsed.desc}\nConteúdo: ${parsed.text}`;
        }
      }
    } catch {}
  }

  const { stdout } = await execFileAsync(CHROME_EXE, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--dump-dom',
    '--virtual-time-budget=8000',
    url
  ], { timeout: 25000, maxBuffer: 5 * 1024 * 1024 });
  const parsed = extractText(stdout || '');
  return `URL: ${url} (via Chrome headless)\nTítulo: ${parsed.title}\nDescrição: ${parsed.desc}\nConteúdo: ${parsed.text}`;
}

if (process.argv[1] && process.argv[1].endsWith('web-browse.mjs')) {
  const args = process.argv.slice(2);
  const url = args.find(a => !a.startsWith('--'));
  const forceBrowser = args.includes('--browser');
  if (!url) {
    console.error('Uso: node web-browse.mjs <url> [--browser]');
    process.exit(1);
  }
  fetchWebContext(url, { forceBrowser })
    .then(txt => console.log(txt))
    .catch(err => { console.error(err.message); process.exit(1); });
}
