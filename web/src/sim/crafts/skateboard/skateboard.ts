import { frozen } from '../../../core/frozen';
import { SKATE_HEIGHT, type SkateLaw } from '../../craft/craft-motion';
import { SpecialCore } from '../../craft/special-core';
import { HIPS_UP } from '../../figure';
import { at, seats } from '../../seat-spec';
import { tough } from '../../toughness';
import { craft } from '../craft';

// the deck's top over the wheels' contact (the rider's soles)
const DECK = 0.1;

const LAW: SkateLaw = frozen({
  // pushed to 9 m/s (about 32 km/h) on the flat, faster only downhill, to 16 at most; rolls about 150 m from full push
  push: 5, pushTop: 9, brake: 6, back: 1.5, roll: 0.25, drag: 0.004, top: 16,
  // turns on the spot at a standstill, a wide carve at speed; in the air a spin (a half turn in its 0.8 s)
  carve: 2.6, carveResponse: 10, spin: 5,
  // an ollie: 1.2 m up and 0.78 s in the air at the walker's gravity (sim/walker.ts): onto a voxel's step, a low wall
  // and a handrail
  ollie: 6.2, gravity: 16,
  // a grind carries the speed a long way, a slide across the rail stops sooner
  grind: 0.4, slide: 1.8,
});

export const skateboard = craft({
  type: 'skateboard',
  family: 'special',
  tuning: { law: LAW, tank: null },
  core: (t) => new SpecialCore('skateboard', t.law, t.tank),
  // worn as the jetpack is: a crash is its rider's whole (through 1); its safe speed is its top push's and more, so a
  // landed ollie, a dropped kerb and a bump at a push's speed harm no one, a wall at full downhill speed does
  health: tough(100, 1, 1, 1, 1, 11),
  // its rider standing on it, light (what meets it pushes it aside, as a walker is)
  solid: { light: [{ hx: 0.25, hz: 0.45, y0: -SKATE_HEIGHT, top: 0.75 }] },
  // its rider stands on the deck across it, the left foot ahead (legs straight, the hips as on foot over the soles)
  seats: seats('pilot', { ...at(0, HIPS_UP + DECK - SKATE_HEIGHT, 0, 0), turn: Math.PI / 2 }),
  air: false,
  worn: 'board',
});
