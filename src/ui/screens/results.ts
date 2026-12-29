import { goal, levelOf } from '../../config/career';
import type { Gain } from '../../career';
import { SCORING } from '../../config/scoring';
import { button, hints } from '../controls';
import { clock, el, inUnits, km, points, unitName } from '../dom';
import type { Screens } from './index';
import { bar, chip } from './career';
import { carPlate, modeOf } from './shared';
import type { Page, ResultData } from './types';

/** What the session earned: experience, challenges met and new rewards. */
function earned(g: Gain, from: number, mph: boolean): HTMLElement {
  const a = levelOf(from), z = levelOf(from + g.xp), up = z.level > a.level, u = mph ? 'mph' : 'kmh';
  return el('aside', { class: 'earned', 'aria-label': 'Earned' }, el('header', { class: 'head-plate' }, el('h2', {}, `+${points(g.xp)} XP`), el('span', {}, up ? `Level ${z.level} reached` : `Level ${z.level}`)), el('div', { class: 'earned-body' }, bar(z.into / z.need), el('small', {}, `${points(z.into)} of ${points(z.need)} XP to level ${z.level + 1}`),
    ...(g.place ? [el('p', { class: 'strong' }, g.place === 1 ? 'Your best run ever in this mode' : `Number ${g.place} in your top 10`)] : []),
    ...(g.done.length ? [el('ul', {}, ...g.done.slice(0, 4).map((d) => el('li', {}, el('span', {}, d.step ? `${d.name}, ${d.step}` : goal(d.goal).text(d.n, u)), el('b', {}, `+${points(d.xp)}`)))), ...(g.done.length > 4 ? [el('small', {}, `and ${g.done.length - 4} more`)] : [])] : []),
    ...(g.rewards.length ? [el('div', { class: 'new-items' }, ...g.rewards.slice(0, 3).map((x) => el('div', {}, chip(x), el('span', {}, el('strong', {}, x.name), el('small', {}, `New: ${x.what.toLowerCase()}`)))))] : [])));
}

export function resultsScreen(ui: Screens, { result: r, bests: b, setup, gain, from }: ResultData): Page {
  const { host } = ui, u = host.store.settings.units, was = b.previous, sprint = r.mode === 'sprint', share = Math.min(1, r.distance / SCORING.sprint), top = `${inUnits(r.topSpeed * 3.6, u)} ${unitName(u)}`;
  let head: string = modeOf(setup).name, big: string, unit = '', verdict: string, record = false; const rows: [string, string][] = [];
  if (sprint && !r.finished) { head = 'Sprint not finished'; big = `${Math.floor(share * 100)}%`; verdict = `You drove ${km(r.distance)} of ${km(SCORING.sprint)}. No time was recorded.`; }
  else if (sprint) {
    const gap = was.time === undefined ? 0 : r.time - was.time; big = clock(r.time); record = b.time; verdict = b.time ? (was.time === undefined ? 'First time set' : `New best, ${(-gap).toFixed(2)} s faster`) : gap < 0.005 ? `Level with your best, ${clock(was.time!)}` : `${gap.toFixed(2)} s behind your best`;
    if (r.penalty) rows.push(['Recovery penalty', `+${r.penalty} s`]); rows.push(['Points', points(r.score)]);
  } else { big = points(r.score); unit = 'PTS'; record = b.score; verdict = !r.passes ? 'No clean passes this time' : b.score ? (was.score ? `New best. The old one was ${points(was.score)}` : 'First score set') : `Your best is ${points(was.score ?? 0)}`; if (r.mode === 'cutup') rows.push(['Runs', String(r.runs + (r.score || !r.runs ? 1 : 0))]); }
  rows.push(['Clean passes', String(r.passes)], ['Most in a row', String(r.bestChain)], ['Top speed', top]); if (r.mode !== 'cutup') rows.push(['Contacts', String(r.impacts)]);
  return { back: () => host.menu(), node: el('main', { class: `page end${record ? ' record' : ''}` }, carPlate(host.store, setup.car, setup.tune), el('div', { class: 'verdict-block' }, el('h1', {}, head), el('div', { class: 'big' }, el('div', {}, big, unit ? el('span', {}, unit) : '')), el('p', { class: 'verdict' }, verdict)), el('dl', { class: 'strip' }, ...rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    gain.xp > 0 ? earned(gain, from, u === 'mph') : '',
    el('footer', {}, button(sprint ? 'Retry' : 'Drive again', () => host.start(), { kind: 'go', first: true, icon: 'drive' }), button('Change setup', () => ui.openSetup()), ...(gain.rewards.length ? [button('See rewards', () => { ui.careerTab = 'rewards'; host.menu('career'); }, { icon: 'gift' })] : []), button('Main menu', () => host.menu()), hints(['Enter', 'A', 'Select']))) };
}
