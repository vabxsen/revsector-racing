import { svg } from './dom';
/** Original icons on a 24 unit grid. Solid shapes, so they read on any tile colour. */
const PATHS = {
  drive: 'M4 4l9 8-9 8zM12 4l9 8-9 8z', back: 'M15 3L5 12l10 9z', check: 'M4 12.5l3-3 3.5 3.5L17.5 5.5l3 3L10.5 19z', warn: 'M12 2.5L23 21.5H1zM10.8 9v6.5h2.4V9zM10.8 17v2.3h2.4V17z',
  clock: 'M9 1h6v2.5H9zM12 5a8.8 8.8 0 1 0 0 17.6A8.8 8.8 0 0 0 12 5zm1.2 9.8h-2.4V8.6h2.4z', sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4 5.4L5.4 4l2.9 2.9-1.4 1.4zM15.7 17.1l1.4-1.4L20 18.6 18.6 20zM18.6 4L20 5.4l-2.9 2.9-1.4-1.4zM6.9 15.7l1.4 1.4L5.4 20 4 18.6z',
  sliders: 'M3 5h9v3H3zM16 5h5v3h-5zM12 3h3v7h-3zM3 16h4v3H3zM11 16h10v3H11zM7 14h3v7H7z', sound: 'M3 9h4l6-5v16l-6-5H3zM16 8l1.8-1.6a8 8 0 0 1 0 11.2L16 16a5.6 5.6 0 0 0 0-8z', wheel: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 0 1 6.7 5H5.300A7 7 0 0 1 12 5zM5 12.500l4.500.500 1 5.800A7 7 0 0 1 5 12.500zm8.500 6.300l1-5.800 4.500-.500a7 7 0 0 1-5.500 6.300z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 9.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', screen: 'M2 4h20v13H2zM5 7v7h14V7zM8 19h8v2.500H8z', eye: 'M12 5C6 5 2.500 10 1.500 12c1 2 4.500 7 10.500 7s9.500-5 10.500-7C21.500 10 18 5 12 5zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', bolt: 'M14 1L4 14h6l-2 9L20 9h-7z', brush: 'M20.500 2L10 11.200l2.800 2.800L22 3.500zM9 12.500c-2.800 0-4.500 1.900-4.500 4.300 0 1.700-1 2.700-2.500 3.200 1.500 1.300 3.400 2 5.300 2 2.700 0 4.700-1.900 4.700-4.500 0-.7-.2-1.400-.5-2z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zM9.500 10h5V7a2.500 2.500 0 0 0-5 0z', cup: 'M6 2h12v2h4v3a5 5 0 0 1-4.700 5A6 6 0 0 1 13.500 15v3H17v3.500H7V18h3.500v-3A6 6 0 0 1 6.700 12 5 5 0 0 1 2 7V4h4zM4.500 6.500V7A2.500 2.500 0 0 0 6 9.300V6.500zM19.500 6.500H18v2.800A2.500 2.500 0 0 0 19.500 7z', list: 'M3 4h4v4H3zM9 4h12v4H9zM3 10h4v4H3zM9 10h12v4H9zM3 16h4v4H3zM9 16h12v4H9z', gift: 'M2 7h8.500v5H2zM13.500 7H22v5h-8.500zM3.500 13.500h7V22h-7zM13.500 13.500h7V22h-7zM12 6C10 1 5 2 6.500 6zM12 6c2-5 7-4 5.500 0z',
  text: 'M4 4h16v4h-6v13h-4V8H4z',
} as const;
export type IconName = keyof typeof PATHS;
export const icon = (name: IconName): SVGElement => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', fill: 'currentColor', 'fill-rule': 'evenodd' }, svg('path', { d: PATHS[name] }));
