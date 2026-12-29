import type { CarId } from './cars';

export type Finish = 'metallic' | 'gloss' | 'satin' | 'matte' | 'chrome' | 'pearl' | 'candy';
export type WheelStyle = 'stock' | 'five' | 'split' | 'mesh' | 'turbine' | 'aero' | 'vee' | 'blade' | 'deep' | 'fine';
export type Tint = 'clear' | 'stock' | 'dark' | 'limo';
export type PlateStyle = 'white' | 'yellow' | 'black' | 'lime' | 'night' | 'sunset' | 'check';
/** How one car looks. It never changes how it drives. Colours are #rrggbb, or 'stock' for the car's own. */
export interface Look { paint: string; /** A paint that changes colour with the angle. It takes the place of `paint`. */ shift: string; finish: Finish; wheel: WheelStyle; rim: string; caliper: string; tint: Tint; /** Empty for the car's own number. */ plate: string; plateStyle: PlateStyle; }
export const STOCK: Look = { paint: 'stock', shift: 'none', finish: 'metallic', wheel: 'stock', rim: 'stock', caliper: 'stock', tint: 'stock', plate: '', plateStyle: 'white' };
export const PLATE_MAX = 8;

export const PAINTS: readonly (readonly [string, string])[] = [
  ['#f2f3f0', 'Alpine white'], ['#c3c7cb', 'Silver'], ['#7d848b', 'Nardo grey'], ['#3a4046', 'Graphite'], ['#0b0c0e', 'Jet black'], ['#14263f', 'Midnight blue'],
  ['#0b4fd0', 'Racing blue'], ['#12a5e8', 'Sky blue'], ['#0fb5a6', 'Teal'], ['#0c5a36', 'Racing green'], ['#35c21a', 'Signal green'], ['#c8f31d', 'Lime'],
  ['#ffd21a', 'Yellow'], ['#ff9a0a', 'Amber'], ['#ff5a12', 'Orange'], ['#dd1620', 'Red'], ['#7a0f1c', 'Burgundy'], ['#f3127f', 'Hot pink'],
  ['#8a2be2', 'Purple'], ['#3c1a63', 'Deep violet'], ['#8d6a45', 'Bronze'], ['#d9c49a', 'Champagne'], ['#4b5a3c', 'Olive'],
];
export const RIMS: readonly (readonly [string, string])[] = [['#d3d6da', 'Silver'], ['#5b6168', 'Gunmetal'], ['#101113', 'Black'], ['#f0f1ee', 'White'], ['#8a5a2b', 'Bronze'], ['#d6a531', 'Gold'], ['#c81420', 'Red'], ['#1450c8', 'Blue'], ['#f3127f', 'Pink'], ['#c8f31d', 'Lime'], ['#b9705c', 'Rose gold'], ['#12d6e8', 'Cyan'], ['#6b22c9', 'Violet'], ['#ff6a10', 'Orange']];
export const CALIPERS: readonly (readonly [string, string])[] = [['#d0141c', 'Red'], ['#ffc814', 'Yellow'], ['#1559d6', 'Blue'], ['#14a03c', 'Green'], ['#ff6a10', 'Orange'], ['#f3127f', 'Pink'], ['#e8eaec', 'White'], ['#17181a', 'Black'], ['#8a2be2', 'Purple'], ['#d6a531', 'Gold']];
/** Colour-shift paints: name, the colour seen head on and the one towards the edges. */
export const SHIFTS: readonly (readonly [string, string, string, string])[] = [['tide', 'Tide', '#067a94', '#6a2bff'], ['ember', 'Ember', '#b01218', '#ffb020'], ['mint', 'Mint', '#0a9a78', '#eaff5a'], ['orchid', 'Orchid', '#6a1fd0', '#ff4fa0'], ['beetle', 'Beetle', '#0a4a30', '#d6a31e'], ['midnight', 'Midnight', '#0a1038', '#2f8bff'], ['copper', 'Copper', '#7a3010', '#ff9d7a'], ['chameleon', 'Chameleon', '#17a63a', '#a01ff0']];
export const FINISHES: readonly (readonly [Finish, string])[] = [['metallic', 'Metallic'], ['gloss', 'Gloss'], ['satin', 'Satin'], ['matte', 'Matte'], ['chrome', 'Chrome'], ['pearl', 'Pearl'], ['candy', 'Candy']];
export const WHEELS: readonly (readonly [WheelStyle, string])[] = [['stock', 'Original'], ['five', 'Five spoke'], ['split', 'Split ten'], ['mesh', 'Mesh'], ['turbine', 'Turbine'], ['aero', 'Aero disc'], ['vee', 'Vee spoke'], ['blade', 'Blade'], ['deep', 'Deep dish'], ['fine', 'Fine sixteen']];
export const TINTS: readonly (readonly [Tint, string])[] = [['clear', 'Clear'], ['stock', 'Original'], ['dark', 'Dark'], ['limo', 'Limo']];
export const PLATE_STYLES: readonly (readonly [PlateStyle, string])[] = [['white', 'White'], ['yellow', 'Yellow'], ['black', 'Black'], ['lime', 'Lime'], ['night', 'Night'], ['sunset', 'Sunset'], ['check', 'Chequered']];
/** Items that come with a level. Everything else is free from the start. */
export const EARNED = { shift: SHIFTS.map(([id]) => id), finish: ['pearl', 'candy'], wheel: ['vee', 'blade', 'deep', 'fine'], rim: ['#b9705c', '#12d6e8', '#6b22c9', '#ff6a10'], caliper: ['#8a2be2', '#d6a531'], plateStyle: ['lime', 'night', 'sunset', 'check'] } as const;

/** Capital letters, digits, spaces and dashes, eight at most. */
export const cleanPlate = (t: string): string => t.toUpperCase().replace(/[^A-Z0-9 -]/g, '').replace(/ {2,}/g, ' ').slice(0, PLATE_MAX);
export const randomPlate = (r = Math.random): string => { const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', c = (): string => L[Math.floor(r() * L.length)]!; return `${c()}${c()}${c()} ${String(Math.floor(r() * 9000) + 1000)}`; };
const HEX = /^#[0-9a-f]{6}$/, colour = (v: unknown): string => (typeof v === 'string' && HEX.test(v) ? v : 'stock'), one = <T extends string>(v: unknown, list: readonly (readonly [T, string])[], or: T): T => (list.some(([k]) => k === v) ? (v as T) : or);
/** Turns anything read from storage into a usable look. */
export function validLook(v: unknown): Look { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return { paint: colour(o.paint), shift: SHIFTS.some(([k]) => k === o.shift) ? (o.shift as string) : 'none', finish: one(o.finish, FINISHES, 'metallic'), wheel: one(o.wheel, WHEELS, 'stock'), rim: colour(o.rim), caliper: colour(o.caliper), tint: one(o.tint, TINTS, 'stock'), plate: typeof o.plate === 'string' ? cleanPlate(o.plate).trim() : '', plateStyle: one(o.plateStyle, PLATE_STYLES, 'white') }; }
export const sameLook = (a: Look, b: Look): boolean => (Object.keys(STOCK) as (keyof Look)[]).every((k) => a[k] === b[k]);
export const isStock = (l: Look): boolean => sameLook(l, STOCK);
export type Looks = Partial<Record<CarId, Look>>;

/** Hue 0 to 360, saturation and brightness 0 to 100. */
export function toHsv(hex: string): [number, number, number] { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, m = Math.max(r, g, b), d = m - Math.min(r, g, b); const h = !d ? 0 : m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [Math.round(h * 60) % 360, Math.round(m ? (d / m) * 100 : 0), Math.round(m * 100)]; }
export function fromHsv(h: number, s: number, v: number): string { const f = (n: number): string => { const k = (n + h / 60) % 6, c = (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))); return Math.round(c * 255).toString(16).padStart(2, '0'); }; return `#${f(5)}${f(3)}${f(1)}`; }
