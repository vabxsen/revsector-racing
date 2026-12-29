export type BindName = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'lookBack' | 'camera' | 'recover' | 'mute';
/** Up to two keys per action, as KeyboardEvent.code. */
export type Bindings = Record<BindName, string[]>;
export const DEFAULT_KEYS: Bindings = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'], lookBack: ['KeyV'], camera: ['KeyC'], recover: ['KeyR'], mute: ['KeyM'],
};
export const BIND_NAMES: readonly (readonly [BindName, string])[] = [
  ['throttle', 'Accelerate'], ['brake', 'Brake and reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['handbrake', 'Handbrake'], ['lookBack', 'Look back'], ['camera', 'Change camera'], ['recover', 'Recover to the road'], ['mute', 'Mute'],
];
/** Keys the game or the browser needs for itself. */
const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'Tab', 'F1', 'F3', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ContextMenu', '']);
export const allowed = (code: string): boolean => !RESERVED.has(code);

/** Saved keys, or null when they are damaged, clash or leave an action without a key. */
export function validKeys(saved: Record<string, unknown>): Bindings | null {
  const out = {} as Bindings, seen = new Set<string>();
  for (const [name] of BIND_NAMES) { const v = saved[name]; if (!Array.isArray(v) || !v.length || v.length > 2) return null; for (const c of v) { if (typeof c !== 'string' || !allowed(c) || seen.has(c)) return null; seen.add(c); } out[name] = [...v] as string[]; }
  return out;
}
/** Gives a key to an action. If another action used it, that one takes the replaced key. Returns the action that changed too. */
export function rebind(keys: Bindings, name: BindName, slot: number, code: string): BindName | null {
  const old = keys[name][slot]; if (old === code) return null;
  const same = keys[name].indexOf(code); if (same >= 0) { if (old) keys[name][same] = old; keys[name][slot] = code; keys[name] = [...new Set(keys[name])]; return null; }
  const other = BIND_NAMES.map(([n]) => n).find((n) => keys[n].includes(code)) ?? null;
  if (other) { const i = keys[other].indexOf(code), first = old ?? (keys[other].length > 1 ? undefined : keys[name][0]); if (first === undefined) keys[other].splice(i, 1); else { keys[other][i] = first; if (first === keys[name][0] && !old) { keys[name] = [code]; return other; } } }
  if (slot < keys[name].length) keys[name][slot] = code; else keys[name].push(code);
  return other;
}
const NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Backspace: 'Backspace', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`' };
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
