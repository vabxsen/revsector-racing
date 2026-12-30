import type { Mode } from '../sim/game';
import { DISTRICTS, TUNNEL } from './graphics';
import { LENGTH } from '../../seed/route.mjs';

export type RouteId = 'saltmere';
export interface District { readonly id: string; readonly name: string; readonly from: number; readonly to: number; /** Where the preview car stands. */ readonly view: number; readonly text: string; }
export interface RouteSpec {
  readonly id: RouteId; readonly name: string; readonly length: number;
  readonly blurb: string;
  readonly modes: readonly { readonly id: Mode; readonly name: string; readonly text: string }[];
  readonly districts: readonly District[];
}
/** Only routes that can be driven belong here. A new one also needs its own centreline, scenery and traffic checks. */
export const ROUTES: Record<RouteId, RouteSpec> = {
  saltmere: {
    id: 'saltmere', name: 'Saltmere Expressway', length: LENGTH,
    blurb: 'Two seven-kilometre straights joined by wide, fast corners. Four lanes each way, open water, a tunnel, a city and one very long bridge.',
    modes: [
      { id: 'cutup', name: 'Cut Up', text: 'Weave through traffic. Speed, closeness and passes in a row multiply your points. One real crash and the run is over, then the next one rolls at once.' },
      { id: 'sprint', name: 'Breakwater Sprint', text: 'Eight kilometres against the clock, traffic included. Every recovery to the road adds 5 seconds.' },
      { id: 'free', name: 'Cruise', text: 'The same points with nothing to lose. A crash only breaks your combo.' },
    ],
    districts: [
      { id: 'viaduct', name: 'Saltmere Viaduct', from: DISTRICTS.viaduct, to: DISTRICTS.freight, view: 900, text: 'Dead straight over open water, with the sun ahead.' },
      { id: 'docks', name: 'Ironhythe Docks', from: DISTRICTS.freight, to: DISTRICTS.approach, view: 5100, text: 'Cranes, stacked containers and low flyovers.' },
      { id: 'tunnel', name: 'Cutter Hill', from: DISTRICTS.approach, to: DISTRICTS.towers, view: TUNNEL.start + 330, text: 'Wooded slopes, then 1.1 kilometres under the hill.' },
      { id: 'towers', name: 'Lantern Row', from: DISTRICTS.towers, to: DISTRICTS.span, view: 14600, text: 'Eight kilometres between lit towers. The fastest city street you will ever drive.' },
      { id: 'span', name: 'North Span', from: DISTRICTS.span, to: LENGTH, view: 21300, text: 'Two cable towers and a long run back to the sea.' },
    ],
  },
};
export const ROUTE_IDS = Object.keys(ROUTES) as RouteId[];
/** Where the car stands behind the menus: on the viaduct, facing the sunset. */
export const PARKED = { s: 1000, d: 1.825 } as const;
/** Behind the start screen: in the middle of the road inside the tunnel, where the lamps run to a point. The nearest lane dash hides under the car. */
export const GATE = { s: TUNNEL.start + 328.5, d: 0 } as const;
/** Where the main menu looks at the front wheel: on the bridge, with the low sun on the rim. */
export const WHEEL_SPOT = 20780;
