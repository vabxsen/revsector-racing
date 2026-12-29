export type QualityName = 'low' | 'medium' | 'high';
export interface Quality {
  /** Ceiling on device pixels per CSS pixel. */
  maxPixelRatio: number;
  /** Lowest dynamic scale allowed relative to that ceiling. */
  minScale: number;
  msaa: number;
  bloom: boolean;
  anisotropy: number;
  /** Metres of furniture and scenery drawn ahead. */
  furniture: number;
  scenery: number;
  lampSpecular: boolean;
  pointLights: number;
  nearCars: number;
  midCars: number;
}
export const QUALITY: Record<QualityName, Quality> = {
  low: { maxPixelRatio: 0.8, minScale: 0.6, msaa: 0, bloom: false, anisotropy: 4, furniture: 700, scenery: 1800, lampSpecular: false, pointLights: 2, nearCars: 40, midCars: 200 },
  medium: { maxPixelRatio: 1, minScale: 0.65, msaa: 2, bloom: true, anisotropy: 8, furniture: 1000, scenery: 2800, lampSpecular: true, pointLights: 4, nearCars: 50, midCars: 240 },
  high: { maxPixelRatio: 1.5, minScale: 0.6, msaa: 4, bloom: true, anisotropy: 16, furniture: 1200, scenery: 3800, lampSpecular: true, pointLights: 4, nearCars: 62, midCars: 300 },
};

export type ShadowLevel = 'off' | 'low' | 'medium' | 'high';
/** Shadows of the sun and moon: sizes of the sharp map around the player and of the long one, and half the length that one covers, m. */
export const SHADOWS: Record<Exclude<ShadowLevel, 'off'>, { near: number; far: number; reach: number }> = {
  low: { near: 1024, far: 1024, reach: 60 },
  medium: { near: 2048, far: 2048, reach: 105 },
  high: { near: 2048, far: 4096, reach: 170 },
};

/** Route layout shared by geometry, shaders and audio. Distances in metres. */
export const TUNNEL = { start: 9250, end: 10350, height: 6.4, halfWidth: 10.4 } as const;
export const LAMP = { spacing: 40, height: 10.2, offset: 7.6 } as const;
export const STRIP = { spacing: 10, height: 5.9, offset: 4.2 } as const;
/** Where each district begins, in driving order. */
export const DISTRICTS = { viaduct: 0, freight: 3800, approach: 7400, towers: 11400, span: 19400 } as const;
/** The other carriageway: how far its centre sits to the left of ours, across the median. */
export const OPPOSITE = 21.2;

export type TimeOfDay = 'sunset' | 'night' | 'day';
/** What changes with the time of day. `index` selects the sky in the shaders. */
export const TIMES: Record<TimeOfDay, { index: number; exposure: number; lamps: number; glow: number; beam: number; key: [number, number, number]; keyPower: number; keyHeight: number; environment: number; bloom: number }> = {
  sunset: { index: 0, exposure: 1.12, lamps: 1, glow: 1, beam: 1, key: [1, 0.66, 0.42], keyPower: 4, keyHeight: 9, environment: 1.05, bloom: 0.34 },
  night: { index: 1, exposure: 1.15, lamps: 1.35, glow: 1.25, beam: 1.5, key: [0.5, 0.62, 1], keyPower: 0.22, keyHeight: 26, environment: 0.95, bloom: 0.46 },
  day: { index: 2, exposure: 0.76, lamps: 0, glow: 0.1, beam: 0, key: [1, 0.93, 0.82], keyPower: 7, keyHeight: 17, environment: 0.72, bloom: 0.12 },
};
export const LOOK = {
  fog: 0.00042,
  bloom: { strength: 0.32, radius: 0.55, threshold: 1.15 },
  tunnelEnvironment: 0.55,
  headlight: 60000,
} as const;
