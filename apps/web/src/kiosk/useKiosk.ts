import { useCallback, useEffect, useRef, useState } from 'react';
import * as SunCalc from 'suncalc';
import type { StopArrivalsDto, StopDto } from '@stfbus/shared';
import { api, ApiError, tokens } from '../lib/api';

export const KIOSK_CACHE = 'stfbus.kiosk.me';
const ARRIVALS_CACHE = 'stfbus.kiosk.arrivals';

export interface KioskMe {
  kiosk: { id: number; name: string };
  stop: StopDto;
  lines: { id: number; code: string; color: string }[];
  publicAppUrl: string | null;
}

/**
 * Identitatea ecranului: citită de pe server, cu copie locală, ca ecranul să pornească
 * pe stația lui și fără internet (după restart sau pierderea conexiunii).
 */
export function useKioskIdentity() {
  const [me, setMe] = useState<KioskMe | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(KIOSK_CACHE) ?? 'null');
    } catch {
      return null;
    }
  });
  const [state, setState] = useState<'ok' | 'unconfigured' | 'revoked' | 'offline'>(tokens.kiosk ? 'ok' : 'unconfigured');

  const load = useCallback(async () => {
    if (!tokens.kiosk) return setState('unconfigured');
    try {
      const r = await api.get<KioskMe>('/api/kiosk/me', 'kiosk');
      setMe(r);
      localStorage.setItem(KIOSK_CACHE, JSON.stringify(r));
      setState('ok');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setState('revoked');
      else setState('offline');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 10 * 60e3);
    return () => clearInterval(t);
  }, [load]);

  // heartbeat la fiecare minut
  useEffect(() => {
    if (!tokens.kiosk) return;
    const beat = () =>
      api.post('/api/kiosk/heartbeat', {}, 'kiosk').then(
        () => setState((s) => (s === 'offline' ? 'ok' : s)),
        (e) => {
          if (e instanceof ApiError && e.status === 401) setState('revoked');
          else setState('offline');
        },
      );
    void beat();
    const t = setInterval(beat, 60e3);
    return () => clearInterval(t);
  }, []);

  return { me, state, reload: load };
}

/** Ultimele sosiri primite, păstrate local pentru afișare fără conexiune */
export function cacheArrivals(a: StopArrivalsDto | null): StopArrivalsDto | null {
  if (a) {
    localStorage.setItem(ARRIVALS_CACHE, JSON.stringify(a));
    return a;
  }
  try {
    return JSON.parse(localStorage.getItem(ARRIVALS_CACHE) ?? 'null');
  } catch {
    return null;
  }
}

/** Mod zi / noapte după răsăritul și apusul soarelui în locația stației */
export function useNightMode(lat: number | undefined, lng: number | undefined, nowMs: number): boolean {
  if (lat == null || lng == null) return false;
  const d = new Date(nowMs);
  const t = SunCalc.getTimes(d, lat, lng);
  if (!t.sunrise || !t.sunset) return false;
  return nowMs < t.sunrise.getTime() || nowMs >= t.sunset.getTime();
}

/** Revine la ecranul principal după `ms` fără atingeri */
export function useIdleReset(ms: number, onIdle: () => void) {
  const cb = useRef(onIdle);
  cb.current = onIdle;
  useEffect(() => {
    let t = setTimeout(() => cb.current(), ms);
    const reset = () => {
      clearTimeout(t);
      t = setTimeout(() => cb.current(), ms);
    };
    const evs = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      clearTimeout(t);
      evs.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [ms]);
}

/**
 * Scalează interfața ca pe un ecran portret 1080×1920: 1rem = 24px la lățimea de 1080px.
 * Pe ecrane mai mici totul se micșorează proporțional.
 */
export function useKioskScale() {
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.fontSize;
    const apply = () => {
      const w = Math.min(window.innerWidth, (window.innerHeight * 9) / 16);
      html.style.fontSize = `${(w / 1080) * 24}px`;
    };
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      html.style.fontSize = prev;
    };
  }, []);
}

/** Fără meniu contextual, fără selecție, fullscreen la prima atingere */
export function useKioskMode() {
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', block);
    document.body.classList.add('kiosk-mode');
    const goFull = () => {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', goFull);
    return () => {
      document.removeEventListener('contextmenu', block);
      document.body.classList.remove('kiosk-mode');
      window.removeEventListener('pointerdown', goFull);
    };
  }, []);
}
