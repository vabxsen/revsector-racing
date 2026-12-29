import credits from '../../generated/credits.json';
import { CARS, CAR_IDS } from '../../config/cars';
import type { CarId } from '../../config/cars';
import { button, hints } from '../controls';
import { el } from '../dom';
import type { Screens } from './index';
import type { Page } from './types';

interface Credit { private?: string; name: string; title?: string; author?: string; source?: string; listedLicense: string; licenseUrl?: string; edits: string; }
export function creditsScreen(ui: Screens): Page {
    const list = credits as Credit[], models = CAR_IDS.map((id) => ({ spec: CARS[id], credit: list.find((c) => c.name === CARS[id].model) })), used = new Set(models.map((m) => m.credit)), link = (href: string, text: string): HTMLElement => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
    const terms: Record<string, string> = { 'CC-BY-4.0': 'Creative Commons Attribution 4.0', 'CC-BY-SA-4.0': 'Creative Commons Attribution-ShareAlike 4.0', ...(__ALL_CARS__ ? { 'CC-BY-NC-4.0': 'Creative Commons Attribution-NonCommercial 4.0', 'CC-BY-NC-SA-4.0': 'Creative Commons Attribution-NonCommercial-ShareAlike 4.0' } : {}) };
    const changed = (id: CarId, c: Credit): string => id === 'm4' ? 'converted and separated for wheel and caliper animation, compressed, and given new paint, glass and lamp materials and a fictional number plate' : `rescaled, simplified, wheels separated, compressed, and given new paint, glass and lamp materials and a fictional number plate. A lighter version drives in traffic${c.listedLicense.includes('-SA') ? '. The changed model files stay under the same licence' : ''}`;
    const sources = new Map<string, Credit[]>(); for (const c of list) if (!used.has(c)) { const k = c.source ?? c.name; sources.set(k, [...(sources.get(k) ?? []), c]); }
    const missing = ui.host.missing();
    return { back: () => ui.closeSub(), node: el('main', { class: 'page notes veil' }, el('header', { class: 'bar-head' }, el('h1', {}, 'Credits')), el('footer', {}, button('Back', () => ui.closeSub(), { first: true, icon: 'back' }), hints(['Esc', 'B', 'Back'])), el('div', { class: 'sheet', tabindex: '0', role: 'region', 'aria-label': 'Credits text' },
      el('h3', {}, 'Car models'), ...models.flatMap(({ spec, credit }) => (credit ? [el('p', {}, el('strong', {}, credit.title ?? spec.name), ' by ', (credit.author ?? '').replace(/,? ?\(?https?:\S+/, ''), '. ', link(credit.source ?? '', 'Source'), '. Licensed under ', link(credit.licenseUrl ?? '', terms[credit.listedLicense] ?? credit.listedLicense), `. Changed for this game: ${changed(spec.id, credit)}.`)] : [])),
      __ALL_CARS__ ? el('p', { class: 'private' }, el('strong', {}, 'Keep this copy to yourself. '), `It contains models that may not be shared or used commercially: ${models.filter((m) => m.credit?.private).map((m) => m.spec.name).join(', ')}. The shareable version leaves them out.`) : '',
      el('p', {}, `BMW and M are trademarks of BMW AG. Porsche, 911 and Carrera are trademarks of Dr. Ing. h.c. F. Porsche AG.${__ALL_CARS__ ? ' Lamborghini and Countach are trademarks of Automobili Lamborghini S.p.A. Alfa Romeo and 33 Stradale are trademarks of the Stellantis group.' : ''} This game is not affiliated with or endorsed by these companies.`),
      el('h3', {}, 'Textures and sky light'), el('ul', {}, ...[...sources].map(([src, cs]) => el('li', {}, src.startsWith('http') ? link(src, cs[0]!.title ?? src) : src, `${cs[0]!.author ? ` by ${cs[0]!.author}` : ''}${src.includes('polyhaven.com') ? ', Poly Haven' : ''}, ${cs[0]!.listedLicense}`))),
      el('h3', {}, 'Made for this game'), el('p', {}, 'Route, the other traffic vehicles, buildings, signs, interface and all sound. The engine is synthesized, not recorded.'),
      el('h3', {}, 'Lettering'), el('p', {}, 'Archivo by The Archivo Project Authors and Inter by The Inter Project Authors, both under the SIL Open Font License 1.1.'),
      el('h3', {}, 'Software'), el('p', {}, 'Three.js (MIT), Rapier (Apache 2.0), meshoptimizer (MIT). Full notices are in the licences folder.'),
      missing.length ? el('p', {}, `Built-in stand-ins are in use for: ${missing.join(', ')}.`) : '')) };
  }
