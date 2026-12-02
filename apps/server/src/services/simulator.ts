// Simulatorul GPS – rulează pe server, independent de browser, la nesfârșit.
//
// Folosește DOAR datele din admin: linii, trasee active (inclusiv devieri), orare, autobuze.
// Fiecare autobuz pornește din capătul liniei la orele din orar, merge pe geometria reală,
// cu viteza = viteza de referință × factorul de trafic (live TomTom sau profil orar),
// stă în stații, face pauză la capăt și întoarce pe retur. Pozițiile sunt trimise prin
// HTTP la POST /api/gps/ingest, exact ca un GPS real, cu token-ul fiecărui autobuz.
import type { Direction, SimStatusDto } from '@stfbus/shared';
import { pointAlong, projectOnLine } from '@stfbus/shared';
import { prisma, getSetting, setSetting } from '../db';
import { config } from '../config';
import { clock } from '../clock';
import { bus } from '../events';
import { network, type RuntimeVariant } from './network';
import { departuresAround, plannedOffsetS, plannedTripS, refSpeedMps } from './schedule';
import { traffic } from './traffic';
import { tracker } from './tracker';

type SimState = 'running' | 'paused' | 'stopped';
type Phase = 'waiting' | 'running' | 'dwell' | 'layover';

interface SimBus {
  vehicleId: number;
  fleetNumber: string;
  lineId: number;
  deviceId: string;
  token: string;
  phase: Phase;
  /** sensul pe care urmează să plece / pe care merge */
  direction: Direction;
  variantId: number | null;
  along: number;
  nextStopIdx: number;
  untilMs: number;
  depMs: number | null;
  /** variație proprie a cursei (șofer, încărcare) */
  noise: number;
  lat: number;
  lng: number;
  bearing: number;
  speedMps: number;
  lastSentReal: number;
}

const TICK_MS = 1000;
let state: SimState = 'stopped';
let startedAt: string | null = null;
let timer: NodeJS.Timeout | null = null;
let fleetTimer: NodeJS.Timeout | null = null;
let buses = new Map<number, SimBus>();
/** plecările deja preluate: `${lineId}:${dir}:${ms}` */
let taken = new Set<string>();
let ticking = false;

const opposite = (d: Direction): Direction => (d === 'OUTBOUND' ? 'INBOUND' : 'OUTBOUND');
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function placeAt(b: SimBus, v: RuntimeVariant, along: number) {
  const p = pointAlong(v.geometry, along, v.cum);
  b.lat = p.point[1];
  b.lng = p.point[0];
  b.bearing = p.bearing;
  b.along = along;
  b.variantId = v.id;
  b.nextStopIdx = v.stopPoints.findIndex((s) => s.distanceM > along + 1);
  if (b.nextStopIdx < 0) b.nextStopIdx = v.stopPoints.length;
}

/** Variantă de rezervă pentru linii cu un singur sens: cursa se reia din același capăt */
async function variantFor(lineId: number, dir: Direction) {
  return (await network.active(lineId, dir)) ?? (await network.active(lineId, opposite(dir)));
}

/** Următoarea plecare liberă din capătul sensului dat */
async function claimDeparture(b: SimBus, now: number): Promise<number | null> {
  const deps = await departuresAround(b.lineId, b.direction, now);
  for (const d of deps) {
    if (d < now - 2 * 60e3) continue;
    const key = `${b.lineId}:${b.direction}:${d}`;
    if (taken.has(key)) continue;
    taken.add(key);
    return d;
  }
  return null;
}

async function loadFleet() {
  const vehicles = await prisma.vehicle.findMany({ where: { status: 'ACTIVE', lineId: { not: null } } });
  const next = new Map<number, SimBus>();
  for (const v of vehicles) {
    const prev = buses.get(v.id);
    if (prev && prev.lineId === v.lineId) {
      next.set(v.id, { ...prev, token: v.gpsToken, deviceId: v.gpsDeviceId, fleetNumber: v.fleetNumber });
      continue;
    }
    next.set(v.id, {
      vehicleId: v.id,
      fleetNumber: v.fleetNumber,
      lineId: v.lineId!,
      deviceId: v.gpsDeviceId,
      token: v.gpsToken,
      phase: 'waiting',
      direction: 'OUTBOUND',
      variantId: null,
      along: 0,
      nextStopIdx: 0,
      untilMs: 0,
      depMs: null,
      noise: 1,
      lat: 0,
      lng: 0,
      bearing: 0,
      speedMps: 0,
      lastSentReal: 0,
    });
  }
  buses = next;
}

/**
 * Pornire „caldă”: autobuzele libere preiau cursele care, după orar, ar fi trebuit
 * să fie deja pe traseu acum – ca demo-ul să arate imediat autobuze în mișcare.
 * Restul așteaptă la capătul de plecare (stația de bază a liniei).
 */
async function warmStart(now: number) {
  const byLine = new Map<number, SimBus[]>();
  for (const b of buses.values()) byLine.set(b.lineId, [...(byLine.get(b.lineId) ?? []), b]);
  for (const [lineId, list] of byLine) {
    const free = [...list];
    const inProgress: { dir: Direction; dep: number; v: RuntimeVariant; along: number }[] = [];
    for (const dir of ['OUTBOUND', 'INBOUND'] as Direction[]) {
      const v = await network.active(lineId, dir);
      if (!v) continue;
      const dur = plannedTripS(v) * 1000;
      for (const dep of await departuresAround(lineId, dir, now)) {
        if (dep <= now && dep > now - dur) {
          // poziția planificată acum, pe baza timpului scurs de la plecare
          const elapsedS = (now - dep) / 1000;
          let lo = 0, hi = v.lengthM;
          for (let i = 0; i < 25; i++) {
            const mid = (lo + hi) / 2;
            if (plannedOffsetS(v, mid) < elapsedS) lo = mid;
            else hi = mid;
          }
          inProgress.push({ dir, dep, v, along: lo });
        }
      }
    }
    // cele mai recente plecări primele, câte autobuze avem
    inProgress.sort((a, b) => b.dep - a.dep);
    for (const trip of inProgress) {
      const b = free.shift();
      if (!b) break;
      taken.add(`${lineId}:${trip.dir}:${trip.dep}`);
      b.direction = trip.dir;
      b.depMs = trip.dep;
      b.phase = 'running';
      b.noise = rand(0.93, 1.07);
      placeAt(b, trip.v, trip.along);
    }
    for (const b of free) await parkAtTerminal(b, 'OUTBOUND');
  }
}

async function parkAtTerminal(b: SimBus, dir: Direction) {
  b.direction = dir;
  b.phase = 'waiting';
  b.depMs = null;
  b.speedMps = 0;
  const v = await variantFor(b.lineId, dir);
  if (v) placeAt(b, v, 0);
  else b.variantId = null;
}

async function step(b: SimBus, now: number, dtS: number) {
  switch (b.phase) {
    case 'waiting': {
      const v = await variantFor(b.lineId, b.direction);
      if (!v) return;
      if (b.variantId !== v.id) placeAt(b, v, 0);
      if (b.depMs == null) b.depMs = await claimDeparture(b, now);
      if (b.depMs != null && now >= b.depMs) {
        b.phase = 'running';
        b.noise = rand(0.93, 1.07);
      }
      b.speedMps = 0;
      return;
    }
    case 'dwell':
    case 'layover': {
      b.speedMps = 0;
      if (now < b.untilMs) return;
      if (b.phase === 'dwell') {
        b.phase = 'running';
        return;
      }
      // după pauza de la capăt: întoarce pe celălalt sens
      const nextDir = (await network.active(b.lineId, opposite(b.direction))) ? opposite(b.direction) : b.direction;
      await parkAtTerminal(b, nextDir);
      return;
    }
    case 'running': {
      const snap = await network.get();
      let v = b.variantId != null ? snap.active.find((x) => x.id === b.variantId) : undefined;
      if (!v) {
        // varianta s-a schimbat (ex. deviere aplicată): continuăm pe varianta în vigoare, din punctul cel mai apropiat
        const nv = await variantFor(b.lineId, b.direction);
        if (!nv) return;
        const p = projectOnLine(nv.geometry, [b.lng, b.lat], nv.cum);
        placeAt(b, nv, p.along);
        v = nv;
      }
      const tf = traffic.factor(v.id, b.along, new Date(now)).factor;
      const target = refSpeedMps() * tf * b.noise * rand(0.97, 1.03);
      // accelerare/frânare simplă (max ~1.2 m/s²)
      b.speedMps += Math.max(-2, Math.min(1.2, target - b.speedMps)) * Math.min(1, dtS);
      if (b.speedMps < 1) b.speedMps = Math.min(target, 1 + dtS);
      let remaining = b.speedMps * dtS;
      while (remaining > 0) {
        const nextStop = v.stopPoints[b.nextStopIdx];
        const limit = nextStop ? nextStop.distanceM : v.lengthM;
        const can = limit - b.along;
        if (remaining < can) {
          b.along += remaining;
          remaining = 0;
          break;
        }
        b.along = limit;
        remaining = 0;
        if (!nextStop || b.nextStopIdx >= v.stopPoints.length - 1) {
          // capăt de linie
          b.phase = 'layover';
          b.untilMs = now + config.layoverMinutes * 60e3 * rand(0.8, 1.3);
          b.speedMps = 0;
        } else {
          b.nextStopIdx++;
          if (nextStop.distanceM > 5) {
            b.phase = 'dwell';
            b.untilMs = now + config.dwellSeconds * 1000 * rand(0.6, 1.6);
            b.speedMps = 0;
          }
        }
      }
      const p = pointAlong(v.geometry, b.along, v.cum);
      b.lat = p.point[1];
      b.lng = p.point[0];
      b.bearing = p.bearing;
      return;
    }
  }
}

async function send(b: SimBus, now: number) {
  if (!b.variantId) return;
  const moving = b.speedMps > 0.5;
  // în mers: o poziție pe secundă; oprit: la fiecare 5 s (ca un GPS real)
  if (!moving && Date.now() - b.lastSentReal < 5000) return;
  b.lastSentReal = Date.now();
  try {
    const res = await fetch(`http://127.0.0.1:${config.port}/api/gps/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${b.token}` },
      body: JSON.stringify({
        deviceId: b.deviceId,
        lat: +b.lat.toFixed(6),
        lng: +b.lng.toFixed(6),
        speedKmh: +(b.speedMps * 3.6).toFixed(1),
        bearing: Math.round(b.bearing),
        timestamp: new Date(now).toISOString(),
        source: 'simulator',
      }),
    });
    if (!res.ok && res.status !== 202) console.warn(`[simulator] ingest ${b.fleetNumber}: HTTP ${res.status}`);
  } catch {
    /* serverul încă pornește */
  }
}

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const now = clock.nowMs();
    const dtS = (TICK_MS / 1000) * clock.speed;
    await Promise.all(
      [...buses.values()].map(async (b) => {
        if (state === 'running') await step(b, now, dtS);
        else b.speedMps = 0;
        await send(b, now);
      }),
    );
  } catch (e) {
    console.error('[simulator]', e);
  } finally {
    ticking = false;
  }
}

function emitStatus() {
  bus.emit('system:changed', 'sim');
}

export const simulator = {
  async init() {
    const saved = await getSetting<{ state: SimState; speed: number }>('sim', { state: 'running', speed: 1 });
    clock.setSpeed(saved.state === 'running' ? saved.speed : 1);
    if (saved.state !== 'stopped') await this.start(saved.state === 'paused');
    bus.on('vehicles:changed', () => {
      if (state !== 'stopped') loadFleet().then(() => this.placeNew());
    });
  },
  /** autobuzele nou adăugate în timpul rulării așteaptă la capăt */
  async placeNew() {
    for (const b of buses.values()) if (!b.variantId) await parkAtTerminal(b, 'OUTBOUND');
  },
  async start(paused = false) {
    if (state === 'stopped') {
      taken = new Set();
      buses = new Map();
      await loadFleet();
      await warmStart(clock.nowMs());
      startedAt = new Date().toISOString();
    }
    state = paused ? 'paused' : 'running';
    if (!timer) {
      timer = setInterval(tick, TICK_MS);
      // flota se reîncarcă periodic (autobuze adăugate din alt proces, ex. seed)
      fleetTimer ??= setInterval(() => state !== 'stopped' && loadFleet().then(() => this.placeNew()), 30_000);
      fleetTimer.unref();
    }
    await setSetting('sim', { state, speed: clock.speed });
    emitStatus();
  },
  async pause() {
    if (state === 'stopped') return;
    state = 'paused';
    await setSetting('sim', { state, speed: clock.speed });
    emitStatus();
  },
  async stop() {
    state = 'stopped';
    if (timer) clearInterval(timer);
    timer = null;
    buses = new Map();
    taken = new Set();
    startedAt = null;
    clock.reset();
    tracker.removeWhere((t) => t.source === 'simulator');
    await setSetting('sim', { state, speed: 1 });
    emitStatus();
  },
  /** totul înapoi la capete, ceasul înapoi la ora reală */
  async reset() {
    const wasRunning = state === 'running';
    const speed = clock.speed;
    await this.stop();
    clock.setSpeed(speed);
    await this.start(!wasRunning);
  },
  async setSpeed(speed: number) {
    clock.setSpeed([1, 5, 10, 30].includes(speed) ? speed : 1);
    await setSetting('sim', { state, speed: clock.speed });
    emitStatus();
  },
  status(): SimStatusDto {
    const list = [...buses.values()];
    return {
      state,
      speed: clock.speed,
      vehicles: list.length,
      activeTrips: list.filter((b) => b.phase === 'running' || b.phase === 'dwell').length,
      clock: clock.now().toISOString(),
      startedAt,
    };
  },
  vehicles() {
    return [...buses.values()].map((b) => ({ vehicleId: b.vehicleId, fleetNumber: b.fleetNumber, phase: b.phase, direction: b.direction, depMs: b.depMs }));
  },
};
