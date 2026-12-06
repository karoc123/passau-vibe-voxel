// The one list of the weapon packages' drawings (sim/weapons/index.ts lists their sims): one line each.
import { axeView } from './axe/axe-view';
import { batView } from './bat/bat-view';
import { bombView } from './bomb/bomb-view';
import { chargeView } from './charge/charge-view';
import { crossbowView } from './crossbow/crossbow-view';
import { crowbarView } from './crowbar/crowbar-view';
import { fistsView } from './fists/fists-view';
import { flareView } from './flare/flare-view';
import { fuelView } from './fuel/fuel-view';
import { grenadeView } from './grenade/grenade-view';
import { katanaView } from './katana/katana-view';
import { launcherView } from './launcher/launcher-view';
import { mgView } from './mg/mg-view';
import { autocannonView, heavyMgView } from './mounted/mounted-view';
import { pumpgunView } from './pumpgun/pumpgun-view';
import { revolverView } from './revolver/revolver-view';
import { sniperView } from './sniper/sniper-view';
import { waterView } from './water/water-view';
import { assaultView } from './assault/assault-view';
import { bowView } from './bow/bow-view';
import { doublebarrelView } from './doublebarrel/doublebarrel-view';
import { knifeView } from './knife/knife-view';
import { pistolView } from './pistol/pistol-view';
import { semiautoView } from './semiauto/semiauto-view';
import { sledgehammerView } from './sledgehammer/sledgehammer-view';
import type { WeaponView } from './weapon-view';

export const WEAPON_VIEWS: readonly (() => WeaponView)[] = [mgView, assaultView, launcherView, revolverView, pumpgunView, doublebarrelView, crossbowView, bowView, semiautoView, sniperView, pistolView, katanaView, knifeView, crowbarView, batView, axeView, sledgehammerView, fistsView, flareView, grenadeView, chargeView, fuelView, waterView, bombView, heavyMgView, autocannonView];
