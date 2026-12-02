// Fațada de trafic folosită de simulator și de motorul ETA.
// Implementarea live (TomTom) se înregistrează ca provider; fără el se folosește profilul orar.
import type { TrafficStatusDto } from '@stfbus/shared';
import { fallbackFactor } from './profile';

export interface TrafficProvider {
  readonly name: string;
  /** factorul de viteză (0.15 – 1.1) pe varianta dată, la distanța `along`, sau null dacă nu știe */
  factorAt(variantId: number, along: number): number | null;
  status(): TrafficStatusDto;
  start(): void;
  stop(): void;
}

let provider: TrafficProvider | null = null;

export const traffic = {
  use(p: TrafficProvider) {
    provider?.stop();
    provider = p;
    p.start();
  },
  /** factor + dacă provine din trafic live */
  factor(variantId: number, along: number, at: Date): { factor: number; live: boolean } {
    const f = provider?.factorAt(variantId, along);
    if (f != null) return { factor: f, live: true };
    return { factor: fallbackFactor(at), live: false };
  },
  isLive(): boolean {
    return provider?.status().live ?? false;
  },
  status(): TrafficStatusDto {
    return (
      provider?.status() ?? {
        provider: 'Profil orar',
        live: false,
        configured: false,
        lastUpdateAt: null,
        lastError: null,
        sampledPoints: 0,
        requestsToday: 0,
        dailyBudget: 0,
        refreshIntervalS: 0,
        incidents: 0,
        message: 'Lipsește TOMTOM_API_KEY: ETA-urile folosesc un profil orar de rezervă (ore de vârf), nu trafic real.',
      }
    );
  },
};
