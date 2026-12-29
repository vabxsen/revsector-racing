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
/** Which names stand on which ring of the main menu. */
const RINGS = { Garage: ['Change Car', 'Customise', 'Tune', 'Look Around'], Career: ['Challenges', 'Rewards', 'Top 10', 'Run History'], Settings: ['Graphics', 'Audio', 'Controls', 'Camera', 'Display', 'Credits'] };
/** Turns the ring with the arrow keys until a name is in the middle. */
export async function turnTo(page, name) {
  for (let i = 0; i < 9; i++) { const now = await page.evaluate(() => { const b = document.querySelector('.ring [aria-current]'); b.focus({ preventScroll: true }); return b.dataset.id; }); if (now === name) return; await page.keyboard.press('ArrowDown'); }
  throw new Error(`"${name}" is not on the ring`);
}
/** Presses a button by name. Names on the ring are turned to the middle first, through another menu when needed. */
export async function push(page, name) {
  for (let i = 0; i < 160; i++) {
    const at = await page.evaluate((name) => {
      const pick = (q) => [...document.querySelectorAll(q)].filter((b) => b.checkVisibility() && (b.getAttribute('aria-label') ?? b.textContent.trim()) === name), ask = document.querySelector('[role=alertdialog]'); if (ask) return pick('[role=alertdialog] button').length ? 'plain' : '';
      if (!document.querySelector('.ring button')) return pick('button').length ? 'plain' : ''; if (pick('.quick button').length) return 'plain'; if (pick('.ring button').length) return 'ring'; if (document.querySelector('.held')) return ''; return document.querySelector('.hub-name').hidden ? 'root' : 'sub';
    }, name);
    if (at === 'plain') return page.getByRole('button', { name, exact: true }).click();
    if (at === 'ring') { await turnTo(page, name); return page.keyboard.press('Enter'); }
    if (at === 'sub') { await page.keyboard.press('Escape'); continue; }
    if (at === 'root') { const group = Object.keys(RINGS).find((g) => RINGS[g].includes(name)); if (group) { await turnTo(page, group); await page.keyboard.press('Enter'); continue; } }
    await page.waitForTimeout(50);
  }
  throw new Error(`no button "${name}"`);
}
/** Goes to one of the four rings. Drive is the first one. */
export async function menu(page, name) {
  await page.locator('.hub .ring button').first().waitFor({ state: 'attached' }); const now = await page.evaluate(() => { const h = document.querySelector('.hub-name'); return h.hidden ? 'Drive' : h.textContent; });
  if (now === name) return; if (now !== 'Drive') await page.keyboard.press('Escape'); if (name !== 'Drive') await push(page, name);
}
/** Waits until the ring has come to rest, counted in frames so that a busy computer does not matter. */
export const still = (page) => page.evaluate(async () => { const frame = () => new Promise(requestAnimationFrame), now = () => [...document.querySelectorAll('.ring button')].map((b) => b.style.transform).join(); for (let i = 0; i < 8; i++) await frame(); for (let was = ''; was !== now(); ) { was = now(); for (let i = 0; i < 4; i++) await frame(); } });
