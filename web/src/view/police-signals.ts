import * as THREE from 'three';
import type { Vec3 } from '../core/vec';
import type { CarState } from '../sim/contract/agents';
import type { RoadPose } from '../sim/contract/pose';
import { POLICE_LAMPS } from '../sim/vehicles';

interface Source { id: number; pose: RoadPose }

/** The illuminated part of the light bar follows the car as drawn, including a locally predicted car. */
export class PoliceLights {
  readonly group = new THREE.Group();
  readonly sources: Source[] = [];
  private readonly lamps = new Map<number, THREE.Mesh>();
  private readonly glass = new THREE.BoxGeometry(POLICE_LAMPS.width + 0.012, POLICE_LAMPS.height + 0.012, POLICE_LAMPS.depth + 0.012);
  private readonly blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3499ff).multiplyScalar(3) });
  private readonly rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly offset = new THREE.Vector3();

  update(cars: readonly CarState[], drawn: (id: number) => RoadPose | undefined, tick: number) {
    this.sources.length = 0;
    for (const car of cars) {
      if (!car.siren || car.vt !== 'police') continue;
      const pose = drawn(car.id);
      if (pose) this.sources.push({ id: car.id, pose });
    }
    if (!this.sources.length && !this.lamps.size) return;
    const seen = new Set<number>();
    for (const { id, pose } of this.sources) {
      seen.add(id);
      let lamp = this.lamps.get(id);
      if (!lamp) {
        lamp = new THREE.Mesh(this.glass, this.blue);
        lamp.name = 'police-beacon';
        this.lamps.set(id, lamp);
        this.group.add(lamp);
      }
      const side = Math.floor(tick / 5) % 2 ? 1 : -1;
      lamp.rotation.copy(this.rotation.set(-pose.pitch, pose.h, pose.roll));
      this.offset.set(side * POLICE_LAMPS.side, POLICE_LAMPS.y + POLICE_LAMPS.height / 2, POLICE_LAMPS.z).applyQuaternion(lamp.quaternion);
      lamp.position.set(pose.x, pose.y, pose.z).add(this.offset);
    }
    for (const [id, lamp] of this.lamps) {
      if (seen.has(id)) continue;
      this.group.remove(lamp);
      this.lamps.delete(id);
    }
  }
}

interface Voice { osc: OscillatorNode; gain: GainNode; pitch: number }
const HEAR_M = 120;

export class PoliceSirenAudio {
  private context: AudioContext | null = null;
  private resuming: AudioContext | null = null;
  private lastTick = -Infinity;
  private clockMovedAt = 0;
  private readonly voices = new Map<number, Voice>();

  unlock() {
    if (typeof AudioContext !== 'function') return;
    try {
      const ctx = this.context ??= new AudioContext();
      if (ctx.state === 'running' || this.resuming === ctx) return;
      this.resuming = ctx;
      void ctx.resume().catch(() => {}).finally(() => { if (this.resuming === ctx) this.resuming = null; });
    } catch { /* the browser can refuse audio */ }
  }

  update(sources: readonly Source[], listener: Vec3, tick: number) {
    const ctx = this.context;
    if (ctx?.state !== 'running' || (!sources.length && !this.voices.size)) return;
    if (tick !== this.lastTick) { this.lastTick = tick; this.clockMovedAt = ctx.currentTime; }
    // A disconnected page can keep drawing its last snapshot. Do not leave a single note playing on it.
    if (ctx.currentTime - this.clockMovedAt > 0.6) { this.quiet(); return; }
    const heard = new Set<number>(), pitch = Math.floor(tick / 17) % 2 ? 590 : 430;
    for (const { id, pose } of sources) {
      const d = Math.hypot(pose.x - listener.x, pose.y - listener.y, pose.z - listener.z);
      if (d >= HEAR_M) continue;
      heard.add(id);
      let voice = this.voices.get(id);
      if (!voice) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = pitch;
        gain.gain.value = 0;
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        voice = { osc, gain, pitch };
        this.voices.set(id, voice);
      }
      if (voice.pitch !== pitch) {
        voice.osc.frequency.setTargetAtTime(pitch, ctx.currentTime, 0.012);
        voice.pitch = pitch;
      }
      voice.gain.gain.setTargetAtTime(0.13 * (1 - d / HEAR_M) ** 2, ctx.currentTime, 0.04);
    }
    for (const [id, voice] of this.voices) if (!heard.has(id)) this.stop(id, voice, ctx.currentTime);
  }

  quiet() {
    const ctx = this.context;
    if (ctx) for (const [id, voice] of this.voices) this.stop(id, voice, ctx.currentTime);
  }

  close() {
    this.quiet();
    const ctx = this.context;
    this.context = this.resuming = null;
    this.lastTick = -Infinity;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }

  private stop(id: number, { osc, gain }: Voice, now: number) {
    this.voices.delete(id);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.014);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.stop(now + 0.065);
  }
}
