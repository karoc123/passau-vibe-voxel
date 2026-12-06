import { CRAFT_SCALE } from '../../../sim/craft/craft-motion';
import { HelicopterLook, type Livery } from '../helicopter-airframe';
import type { CraftShow } from '../craft-look';
// (its framing scales with its model, as it is drawn)
const S = CRAFT_SCALE.helicopter;
const RESCUE: Livery = { paint: 0xb8262a, belly: 0xebe7de };

export const show: CraftShow<'helicopter'> = {
  look: () => new HelicopterLook('helicopter', RESCUE),
  name: 'Helicopter',
  icon: 'helicopter',
  // (its framing scales with its model, so it fills the view as at 1x)
  chase: { back: 17 * S, up: 6 * S, look: 1.2 * S, drop: 0 },
  help: ['W/S nose down and up (forward, back) · A/D turn · {KeyZ}/{KeyV} sideways · Space climb · Shift descend · let go: it hovers · E get out (high up: under a paraglider)',
    'Left stick: forward, back and turn. Right stick: up/down to climb and descend, sideways to slide.'],
};
