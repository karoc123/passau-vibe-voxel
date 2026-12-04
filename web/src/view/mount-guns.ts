import * as THREE from 'three';
import type { Vec3 } from '../core/vec';
import type { MountAim, Passenger } from '../sim/contract/snapshot';
import type { CraftType, PlayerId, VehicleId } from '../sim/contract/ids';
import type { Mount } from '../sim/seat-spec';
import { mountOf, vehicleSeats } from '../sim/seats';
import { parts, type Part } from './crafts/craft-look';
import { craftShow } from './crafts';
import { TRUCK_GUNS } from './near-trucks';

// A gunner's gun drawn turned where they aim it (the owner, 2026-12-04: the armoured car's turret stood still while its
// shots went round). One mechanism for every vehicle with a gun at a passenger's seat: the vehicle's look draws what
// stays put, the gun's look (GunLook, beside the vehicle's: near-trucks.ts TRUCK_GUNS, a craft package's show.guns)
// what turns and lifts; MountGun turns it by the seat's mount aim (the snapshot's passengers; the page's own at once,
// SimClient.aimMount) and says where its muzzle is drawn, where the muzzle flash shows (weapons-view.ts).

/** the gun at a passenger's seat as drawn: its parts in two frames, both with the barrel level and straight ahead (+z)
 * before it is turned. turn turns about the vehicle's up through pivot (the look's frame, m as drawn) by the mount's
 * middle plus its aim's yaw; lift, at trunnion from the pivot, lifts by the aim's pitch; the muzzle is the barrel's
 * end in lift's frame */
export interface GunLook {
  readonly seat: number;
  readonly pivot: Vec3;
  readonly trunnion: Vec3;
  readonly muzzle: Vec3;
  build(part: Part, turn: THREE.Object3D, lift: THREE.Object3D, rod: Rod): void;
}

/** a round bar of colour hex, radius r, from z0 to z1 along z at (x, y) of parent */
export type Rod = (parent: THREE.Object3D, hex: number, r: number, x: number, y: number, z0: number, z1: number) => THREE.Mesh;

function rods(): Rod {
  const unit = new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2), materials = new Map<number, THREE.MeshStandardMaterial>();
  return (parent, hex, r, x, y, z0, z1) => {
    let material = materials.get(hex);
    if (!material) materials.set(hex, material = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, metalness: 0.3 }));
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, (z0 + z1) / 2);
    mesh.scale.set(r, r, Math.abs(z1 - z0));
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
}

const AHEAD = new THREE.Vector3(0, 0, 1);

/** one gun of a GunLook on a vehicle's mount: placed with the vehicle (root), turned by aim */
export class MountGun {
  readonly root = new THREE.Group();
  private readonly turn = new THREE.Group();
  private readonly lift = new THREE.Group();
  private readonly tip: THREE.Vector3;

  constructor(readonly mount: Mount, readonly look: GunLook, part: Part = parts(), rod: Rod = rods()) {
    this.root.name = `mount-gun-${mount.weapon}`;
    this.turn.position.set(look.pivot.x, look.pivot.y, look.pivot.z);
    this.lift.position.set(look.trunnion.x, look.trunnion.y, look.trunnion.z);
    this.turn.add(this.lift);
    this.root.add(this.turn);
    this.tip = new THREE.Vector3(look.muzzle.x, look.muzzle.y, look.muzzle.z);
    look.build(part, this.turn, this.lift, rod);
    this.aim(0, 0);
  }

  /** turned by yaw (rad, to the vehicle's left of the mount's middle) and lifted by pitch (rad, up): a mount aim */
  aim(yaw: number, pitch: number) {
    this.turn.rotation.y = this.mount.yaw + yaw;
    this.lift.rotation.x = -pitch;
  }

  /** where its muzzle is drawn (at) and the way its barrel points (dir, unit), in the world */
  muzzle(at: THREE.Vector3, dir: THREE.Vector3) {
    this.root.updateWorldMatrix(true, true);
    at.copy(this.tip).applyMatrix4(this.lift.matrixWorld);
    dir.copy(AHEAD).transformDirection(this.lift.matrixWorld);
  }
}

/** the guns that turn on a vehicle of type (a car's, a craft's) */
export type GunLooks = (kind: 'car' | 'craft', type: string) => readonly GunLook[];

/** a vehicle as drawn this frame: its look's origin (pos), its turn (q), its length's stretch (along: a car longer
 * than its type's look) */
export interface DrawnVehicle { kind: 'car' | 'craft'; id: number; type: string; pos: THREE.Vector3Like; q: THREE.Quaternion; along: number }

const key = (kind: string, id: number, seat: number) => `${kind} ${id} ${seat}`;

/** the turning guns of the vehicles drawn: kept per vehicle and seat while it is drawn, reused by look once it is not */
export class MountGuns {
  readonly group = new THREE.Group();
  private readonly drawn = new Map<string, MountGun>();
  private readonly free = new Map<GunLook, MountGun[]>();
  private readonly gunner = new Map<PlayerId, MountGun>();
  private readonly part = parts();
  private readonly rod = rods();

  constructor(private readonly looks: GunLooks = gunLooks) { this.group.name = 'mount-guns'; }

  /** every frame: the guns of vehicles, turned by the aims of passengers (none: straight along the mount's middle) */
  update(vehicles: readonly DrawnVehicle[], passengers: readonly Passenger[]) {
    const aims = new Map<string, { player: PlayerId; aim?: MountAim }>(), seen = new Set<string>();
    for (const [kind, id, player, seat, aim] of passengers) aims.set(key(kind, id, seat), { player, aim });
    this.gunner.clear();
    for (const v of vehicles) {
      for (const look of this.looks(v.kind, v.type)) {
        const k = key(v.kind, v.id, look.seat);
        let g = this.drawn.get(k);
        if (g?.look !== look) {
          if (g) this.letGo(k, g);
          g = this.take(v.kind, v.type, look);
          if (!g) continue;
          this.drawn.set(k, g);
        }
        seen.add(k);
        g.root.position.copy(v.pos);
        g.root.quaternion.copy(v.q);
        g.root.scale.set(1, 1, 1);
        // (a car stretched past its type's look: the pivot moved with it, the gun not stretched)
        g.root.children[0].position.z = g.look.pivot.z * v.along;
        g.root.visible = true;
        const a = aims.get(k);
        g.aim(a?.aim?.[0] ?? 0, a?.aim?.[1] ?? 0);
        if (a) this.gunner.set(a.player, g);
      }
    }
    for (const [k, g] of this.drawn) if (!seen.has(k)) this.letGo(k, g);
  }

  /** where player's gun's muzzle is drawn and the way it points (false: they are at no gun drawn) */
  muzzleOf(player: PlayerId, at: THREE.Vector3, dir: THREE.Vector3) {
    const g = this.gunner.get(player);
    if (!g) return false;
    g.muzzle(at, dir);
    return true;
  }

  private take(kind: 'car' | 'craft', type: string, look: GunLook) {
    const reuse = this.free.get(look)?.pop();
    if (reuse) return reuse;
    const m = mountOf(vehicleSeats(kind, type), { role: 'passenger', index: look.seat });
    if (!m) return undefined;
    const g = new MountGun(m, look, this.part, this.rod);
    this.group.add(g.root);
    return g;
  }

  private letGo(k: string, g: MountGun) {
    g.root.visible = false;
    this.drawn.delete(k);
    let list = this.free.get(g.look);
    if (!list) this.free.set(g.look, list = []);
    list.push(g);
  }
}

/** the guns that turn on each vehicle type: the cars' beside their looks, the crafts' in their packages */
export const gunLooks: GunLooks = (kind, type) =>
  (kind === 'car' ? TRUCK_GUNS[type as VehicleId] : craftShow(type as CraftType).guns) ?? [];
