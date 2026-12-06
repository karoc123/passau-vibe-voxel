import { trace, type Weapon } from '../weapon';

// The vehicles' guns, decided here and nowhere else (a vehicle's seat names one by its id). A gun bolted to a vehicle
// is worth climbing in for (owner 2026-12-06): each hit lands harder than the carried MG's 10, the AA gun's hardest,
// and they never run dry but run hot: about 5 s of held fire brings one to full (it cools while firing too), where it
// stops for 2 s until it has cooled to 60 %. Fewer shots a second than the carried MG, so the damage a second
// rises by half or so, not by the hit's factor; an NPC's bursts (a lookout's, an enemy plane's pass) stay under full.
// Their range is the MG's: the enemies' sight is checked against it and a tracer further out is a dot.
const RANGE = 250;

/** the heavy machine gun: the armoured car's turret, the speedboat's gun, the gunship's door guns, the fighter's nose */
export const heavyMg: Weapon = {
  id: 'hmg', name: 'Heavy machine gun', rate: 8, range: RANGE, damage: { kind: 'bullet', points: 20 },
  heat: { shot: 0.05, cool: 0.2, resume: 0.6 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};

/** the anti-aircraft gun's: slower and the hardest hit of any gun */
export const autocannon: Weapon = {
  id: 'autocannon', name: 'Anti-aircraft gun', rate: 5, range: RANGE, damage: { kind: 'bullet', points: 35 },
  heat: { shot: 0.08, cool: 0.2, resume: 0.6 },
  fire: (world, from, dir) => trace(world, from, dir, RANGE),
};
