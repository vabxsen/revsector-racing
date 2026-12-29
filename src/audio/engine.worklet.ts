import { ENGINES } from '../config/audio';
import type { EngineName } from '../config/audio';
import { EngineCore } from './engine';

declare const sampleRate: number;
declare function registerProcessor(name: string, type: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(options?: { processorOptions?: { engine?: EngineName } }); }

/** Runs the engine on the audio thread, where a slow picture cannot make it stutter. */
class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors(): { name: string; defaultValue: number; automationRate: 'k-rate' }[] { return ([['rpm', 900], ['load', 0], ['crackle', 0], ['cut', 0], ['inside', 0]] as const).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' })); }
  private readonly core: EngineCore;
  constructor(options: { processorOptions?: { engine?: EngineName } }) {
    super(options); this.core = new EngineCore(sampleRate, ENGINES[options.processorOptions?.engine ?? 'six']);
    this.port.onmessage = (e: MessageEvent<{ engine?: EngineName; shift?: number }>) => { if (e.data.engine) this.core.change(ENGINES[e.data.engine]); if (e.data.shift) this.core.shift(e.data.shift); };
  }
  process(_in: Float32Array[][], out: Float32Array[][], p: Record<'rpm' | 'load' | 'crackle' | 'cut' | 'inside', Float32Array>): boolean {
    const [l, r] = out[0]!; if (l) this.core.process(l, r ?? l, { rpm: p.rpm[0]!, load: p.load[0]!, crackle: p.crackle[0]!, cut: p.cut[0]!, inside: p.inside[0]! }); return true;
  }
}
registerProcessor('engine', EngineProcessor);
