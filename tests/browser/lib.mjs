// Shared launch helper: installed Chrome or Edge, real GPU, no download needed.
import { chromium } from '@playwright/test';
export const launch = (channel = 'chrome', headless = true) => chromium.launch({ channel, headless, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
export async function open(browser, url, viewport = { width: 1920, height: 1080 }) {
  const page = await browser.newPage({ viewport }); const log = [];
  page.on('console', (m) => log.push(`${m.type()}: ${m.text()}`)); page.on('pageerror', (e) => log.push('pageerror: ' + e.message)); page.on('requestfailed', (r) => log.push('failed: ' + r.url()));
  await page.goto(url); await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 45000 });
  return { page, log };
}
/** A career some hours in, for screens that would be empty otherwise. */
export const someCareer = () => { const now = Date.now(), cars = ['m4', 'carrera4s', 'turbo930'], d = new Date(), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, pick = (l, i) => l[i % l.length];
  const list = Array.from({ length: 24 }, (_, i) => ({ at: now - i * 5400000, mode: pick(['cutup', 'cutup', 'sprint', 'free'], i), car: pick(cars, i), tune: i % 3 ? 'street' : 'stock', density: pick(['normal', 'dense', 'light'], i), assist: i % 7 ? 'standard' : 'raw', time: pick(['sunset', 'night', 'day'], i), end: pick(['crash', 'slow', 'finished', 'ended'], i), score: 42000 - i * 1310, passes: 90 - i, chain: 40 - i, secs: 118 + i * 3, metres: 7200 - i * 90, top: 82 - i * 0.5, contacts: 0 }));
  return { xp: 11150, title: 'Unbroken', total: { passes: 1240, close: 320, hair: 41, thread: 78, metres: 186000, fast: 900, sprints: 9, clean: 3, night: 31000, raw: 12, score: 900000, runs: 61, secs: 5400, chain: 64, runScore: 42000, top: 82 }, steps: { close: 1, hair: 1, thread: 2, chain: 3, run: 1, miles: 1, fast: 1, clean: 1, night: 1 }, day: { date: key, tally: { passes: 22, metres: 5000, close: 9, chain: 9, score: 6000 }, done: [key + '/1'] }, history: list, tops: list }; };
/** The open page. The one before it stays on the screen for a moment while it fades out. */
export const PAGE = '.page:not(.leaving)', HUB = '.hub:not(.held):not(.leaving)';
/** What the main menu offers, and what lies one page behind it. */
const TOP = ['Cut Up', 'Breakwater Sprint', 'Cruise', 'Garage', 'Career', 'Map', 'Settings', 'Change Car', 'Race Setup'];
const BEHIND = { Customise: 'Garage', 'Look Around': 'Garage', Challenges: 'Career', Rewards: 'Career', 'Top 10': 'Career', 'Run History': 'Career', Graphics: 'Settings', Audio: 'Settings', Controls: 'Settings', Camera: 'Settings', Display: 'Settings', Credits: 'Settings' };
/** Moves along the list with the arrow keys until a name is chosen. */
export async function turnTo(page, name) {
  for (let i = 0; i < 9; i++) { const now = await page.evaluate((q) => { const b = document.querySelector(`${q} .arc [aria-current]`); b.focus({ preventScroll: true }); return b.dataset.id; }, PAGE); if (now === name) return; await page.keyboard.press('ArrowDown'); }
  throw new Error(`"${name}" is not in the list`);
}
/** Presses a button or a tab by name, on the open page or on the way there from the main menu. */
export async function push(page, name) {
  for (let i = 0; i < 160; i++) {
    const at = await page.evaluate(([name, q]) => {
      const root = document.querySelector('[role=alertdialog]') ?? document.querySelector(q); if (!root) return ''; const b = [...root.querySelectorAll('button')].find((b) => b.checkVisibility() && (b.getAttribute('aria-label') ?? b.textContent.trim()) === name);
      return b ? (b.getAttribute('role') ?? 'button') : root.matches('[role=alertdialog]') ? '' : root.matches('.hub:not(.held)') ? 'hub' : 'page';
    }, [name, PAGE]);
    if (at === 'button' || at === 'tab') return page.getByRole(at, { name, exact: true }).click();
    if (at === 'hub' && BEHIND[name]) { await push(page, BEHIND[name]); continue; }
    if (at === 'page' && (TOP.includes(name) || BEHIND[name])) await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
  }
  throw new Error(`no button "${name}"`);
}
/** Goes to the main menu ("Drive") or to one of the pages behind it. */
export async function menu(page, name) {
  for (let i = 0; i < 60; i++) { const at = await page.evaluate((q) => { const n = document.querySelector(q); return !n ? '' : n.matches('.hub:not(.held)') ? 'Drive' : n.querySelector('h1')?.textContent ?? 'page'; }, PAGE); if (at === name) return; if (at === 'Drive') { await push(page, name); await page.locator(`${PAGE}:not(.hub)`).waitFor(); return; } if (at) await page.keyboard.press('Escape'); await page.waitForTimeout(90); }
  throw new Error(`no way to "${name}"`);
}
/** Waits until the light has reached the chosen name, counted in frames so that a busy computer does not matter. */
export const still = (page) => page.evaluate(async () => { const frame = () => new Promise(requestAnimationFrame), c = document.querySelector('.arc-lamp'), now = () => c.toDataURL('image/webp', 0.2).length + ':' + document.querySelector('.arc [aria-current]').dataset.id; for (let i = 0; i < 8; i++) await frame(); for (let was = ''; was !== now(); ) { was = now(); for (let i = 0; i < 6; i++) await frame(); } });
/** Colour of the rev scale at some places along it, 0 at the start and 1 at the end: red and green, 0 to 255. */
export const scale = (page, ...at) => page.evaluate((at) => { const c = document.createElement('canvas'); c.width = 640; c.height = 300; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(document.querySelector('.tacho'), 0, 0, 640, 300); return at.map((v) => { const a = ((-41 + 56.5 * v) * Math.PI) / 180, d = g.getImageData(Math.round(446 + Math.sin(a) * 556) - 1, Math.round(640 - Math.cos(a) * 556) - 1, 3, 3).data; return [d[16], d[17]]; }); }, at);
