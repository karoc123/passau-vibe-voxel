import type { CraftType, VehicleId } from '../sim/contract/ids';
import { el } from '../util';

// (every vehicle a tile of its own, chosen with the click that gets the player in: a choice kept to cycle through was
// a state the player could not see)

const GROUPS = ['Road', 'Water', 'Air'] as const;
type Group = (typeof GROUPS)[number];

/** a vehicle as the garage shows it: its name (a mode may change it: Exit …), and, by its id, its line of character;
 * paint: its own colour, as a stripe */
export interface Tile { group: Group; name: string; id?: VehicleId | CraftType; paint?: string }
export interface TileButton { readonly el: HTMLButtonElement; readonly name: HTMLElement }
/** a tile that gets into a vehicle or out of it: run on click, the menu closed first */
export type Offer = (tile: Tile, run: () => void) => TileButton;

// (here, not with the vehicles' data: the menu's words, which the world and the looks have no use for)
const LINES: Record<VehicleId | CraftType, string> = {
  car: 'the everyday one', city: 'small, nippy', coupe: 'fast, low, grippy', classic: 'rear drive, slides',
  police: 'blue lights, siren', electric: 'the fastest on the road', fireEngine: 'big, blue lights', tractor: 'slow, big wheels',
  ape: 'tiny, slow', van: 'heavy, slow, soft', camper: 'a house on wheels', pickup: 'a load bed behind', offroad: 'off-road',
  bus: 'long and heavy', moto: 'quick, leans into turns', bicycle: 'pedalled, footways and park paths', quad: 'forest and field tracks, steep climbs', armouredCar: 'a turret MG, shrugs off bullets',
  boat: 'a speedboat', jetski: 'quick, nimble', fireBoat: 'a water cannon for fires', zille: 'slow and steady, room for nine', kayak: 'paddled, slow: close under the banks, carried over weirs',
  floatplane: 'a light plane', gyroplane: 'slow, open rotor', glider: 'no engine: winched up, climbs in rising air', jet: 'very fast', fighter: 'armed, a machine gun',
  bomberPlane: 'four seats: one flies, one drops bombs, two ride',
  drone: 'acro, quick to crash', hovercraft: 'over land and water', helicopter: 'hovers anywhere', fireHelicopter: 'a water bucket for fires', gunship: 'armed, hovers',
  airship: 'slow and high', paraglider: 'glides down', jetpack: 'worn: hops onto roofs, recharges on your feet',
  wingsuit: 'worn: jump off a height, fly fast and low over the roofs, open the paraglider in the air',
  skateboard: 'push, ollie, grind kerbs and rails',
  aaGun: 'stands where put, fires at the sky',
};

/** the garage in box; close: the menu's */
export function makeGarage(box: HTMLElement, close: () => void): Offer {
  box.classList.add('garage');
  const groups = {} as Record<Group, HTMLElement>;
  for (const g of GROUPS) groups[g] = el('div', 'garage-tiles', '', el('div', 'garage-group', `<h3 class="menu-head">${g}</h3>`, box));
  return (tile, run) => {
    const b = el('button', 'menu-entry tile', '', groups[tile.group]);
    b.type = 'button';
    if (tile.paint) el('span', 'tile-paint', '', b).style.background = tile.paint;
    const name = el('span', 'tile-name', '', b);
    name.textContent = tile.name;
    if (tile.id) el('span', 'tile-line', '', b).textContent = LINES[tile.id];
    b.addEventListener('click', () => { close(); run(); });
    return { el: b, name };
  };
}
