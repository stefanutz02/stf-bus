// Conexiunea WebSocket comună (Socket.IO), cu reconectare automată.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClockDto, NetworkDto, SimStatusDto, StopArrivalsDto, TrafficStatusDto, VehicleLiveDto } from '@stfbus/shared';
import { api } from './api';

let socket: Socket | null = null;
let vehicles: VehicleLiveDto[] = [];
let vehiclesAt = 0;
let clock: ClockDto & { receivedAt: number } = { now: new Date().toISOString(), speed: 1, simulated: false, receivedAt: Date.now() };
let system: { sim: SimStatusDto; traffic: TrafficStatusDto } | null = null;
let connected = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function getSocket(): Socket {
  if (socket) return socket;
  socket = io({ path: '/socket.io', transports: ['websocket', 'polling'], reconnectionDelayMax: 5000 });
  socket.on('connect', () => {
    connected = true;
    emit();
  });
  socket.on('disconnect', () => {
    connected = false;
    emit();
  });
  socket.on('vehicles', (v: VehicleLiveDto[]) => {
    vehicles = v;
    vehiclesAt = Date.now();
    emit();
  });
  socket.on('clock', (c: ClockDto) => {
    clock = { ...c, receivedAt: Date.now() };
    emit();
  });
  socket.on('system', (s: typeof system) => {
    system = s;
    emit();
  });
  socket.on('network', () => window.dispatchEvent(new Event('stfbus:network')));
  return socket;
}

function subscribe(l: () => void) {
  getSocket();
  listeners.add(l);
  return () => listeners.delete(l);
}

export const useVehicles = () => useSyncExternalStore(subscribe, () => vehicles);
export const useVehiclesAt = () => useSyncExternalStore(subscribe, () => vehiclesAt);
export const useConnected = () => useSyncExternalStore(subscribe, () => connected);
export const useSystem = () => useSyncExternalStore(subscribe, () => system);
const useClockDto = () => useSyncExternalStore(subscribe, () => clock);

/** Ora sistemului (accelerată când simulatorul rulează la 5×/10×), actualizată la fiecare secundă */
export function useNow(intervalMs = 1000): { now: number; speed: number; simulated: boolean } {
  const c = useClockDto();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  const now = Date.parse(c.now) + (Date.now() - c.receivedAt) * c.speed;
  return { now, speed: c.speed, simulated: c.simulated };
}

/** Sosirile live pentru o stație (abonare pe WebSocket + încărcare inițială prin HTTP) */
export function useStopArrivals(stopId: number | null, auth: 'none' | 'kiosk' = 'none') {
  const [data, setData] = useState<StopArrivalsDto | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number>(0);
  useEffect(() => {
    if (stopId == null) return;
    const s = getSocket();
    let alive = true;
    const onArr = (a: StopArrivalsDto) => {
      if (a.stopId === stopId && alive) {
        setData(a);
        setUpdatedAt(Date.now());
      }
    };
    const join = () => s.emit('subscribe:stop', stopId);
    s.on('arrivals', onArr);
    s.on('connect', join);
    join();
    api.get<StopArrivalsDto>(`/api/stops/${stopId}/arrivals`, auth).then(onArr).catch(() => {});
    return () => {
      alive = false;
      s.off('arrivals', onArr);
      s.off('connect', join);
      s.emit('unsubscribe:stop', stopId);
    };
  }, [stopId, auth]);
  return { data, updatedAt };
}

/** Rețeaua publică (linii, stații, trasee active) – se reîncarcă la schimbări */
export function useNetwork() {
  const [net, setNet] = useState<NetworkDto | null>(null);
  useEffect(() => {
    const load = () => api.get<NetworkDto>('/api/network', 'none').then(setNet).catch(() => {});
    load();
    window.addEventListener('stfbus:network', load);
    return () => window.removeEventListener('stfbus:network', load);
  }, []);
  return net;
}
