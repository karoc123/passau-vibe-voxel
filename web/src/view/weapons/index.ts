// The one list of the weapon packages' drawings (sim/weapons/index.ts lists their sims): one line each.
import { crossbowView } from './crossbow/crossbow-view';
import { katanaView } from './katana/katana-view';
import { launcherView } from './launcher/launcher-view';
import { mgView } from './mg/mg-view';
import { pumpgunView } from './pumpgun/pumpgun-view';
import { revolverView } from './revolver/revolver-view';
import { waterView } from './water/water-view';
import type { WeaponView } from './weapon-view';

export const WEAPON_VIEWS: readonly (() => WeaponView)[] = [mgView, launcherView, revolverView, katanaView, pumpgunView, crossbowView, waterView];
