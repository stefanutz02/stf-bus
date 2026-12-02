// Ceasul sistemului. La viteza 1× e ora reală; când simulatorul rulează accelerat (5×, 10×),
// tot sistemul (orare, ETA, ecrane) folosește același ceas accelerat, ca demo-ul să fie coerent.
import type { ClockDto } from '@stfbus/shared';

let anchorReal = Date.now();
let anchorSim = anchorReal;
let speed = 1;

export const clock = {
  now(): Date {
    return new Date(this.nowMs());
  },
  nowMs(): number {
    return anchorSim + (Date.now() - anchorReal) * speed;
  },
  get speed() {
    return speed;
  },
  setSpeed(next: number) {
    const cur = this.nowMs();
    anchorReal = Date.now();
    anchorSim = cur;
    speed = Math.max(1, next);
  },
  /** revine la ora reală, viteza 1× */
  reset() {
    anchorReal = Date.now();
    anchorSim = anchorReal;
    speed = 1;
  },
  dto(): ClockDto {
    return { now: this.now().toISOString(), speed, simulated: speed !== 1 || Math.abs(this.nowMs() - Date.now()) > 2000 };
  },
};
