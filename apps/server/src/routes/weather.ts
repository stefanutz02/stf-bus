// Vremea pentru ecranele din stații – Open-Meteo (fără cheie), cache 15 minute pe zonă.
import type { FastifyInstance } from 'fastify';

interface Weather {
  temperatureC: number;
  code: number;
  isDay: boolean;
  label: string;
  fetchedAt: number;
}

const cache = new Map<string, Weather>();
const TTL = 15 * 60e3;

const LABELS: [number[], string][] = [
  [[0], 'Senin'],
  [[1, 2], 'Parțial noros'],
  [[3], 'Înnorat'],
  [[45, 48], 'Ceață'],
  [[51, 53, 55, 56, 57], 'Burniță'],
  [[61, 63, 65, 66, 67, 80, 81, 82], 'Ploaie'],
  [[71, 73, 75, 77, 85, 86], 'Ninsoare'],
  [[95, 96, 99], 'Furtună'],
];

export async function weatherRoutes(app: FastifyInstance) {
  app.get('/api/weather', async (req, reply) => {
    const q = req.query as { lat?: string; lng?: string };
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return reply.code(400).send({ error: 'lat/lng lipsă' });
    const key = `${lat.toFixed(2)}:${lng.toFixed(2)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.fetchedAt < TTL) return hit;
    try {
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&current=temperature_2m,weather_code,is_day&timezone=Europe%2FBucharest`,
        { signal: AbortSignal.timeout(8000) },
      );
      const j = (await res.json()) as { current: { temperature_2m: number; weather_code: number; is_day: number } };
      const w: Weather = {
        temperatureC: Math.round(j.current.temperature_2m),
        code: j.current.weather_code,
        isDay: j.current.is_day === 1,
        label: LABELS.find(([codes]) => codes.includes(j.current.weather_code))?.[1] ?? '',
        fetchedAt: Date.now(),
      };
      cache.set(key, w);
      return w;
    } catch {
      if (hit) return hit;
      return reply.code(503).send({ error: 'Vremea nu e disponibilă.' });
    }
  });
}
