import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, '../../..');
loadEnv({ path: path.join(ROOT_DIR, '.env') });
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./data/stfbus.db';

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 4000),
  jwtSecret: process.env.JWT_SECRET || 'stfbus-dev-secret-schimba-ma',
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@stfbus.local',
    password: process.env.ADMIN_PASSWORD || 'stfbus-admin',
    name: process.env.ADMIN_NAME || 'Administrator',
  },
  orsKey: process.env.ORS_API_KEY?.trim() || '',
  tomtomKey: process.env.TOMTOM_API_KEY?.trim() || '',
  tomtomDailyBudget: num(process.env.TOMTOM_DAILY_BUDGET, 2000),
  nominatimUrl: process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
  nominatimUserAgent: process.env.NOMINATIM_USER_AGENT || 'STFBus-demo/0.1',
  refSpeedKmh: num(process.env.REF_SPEED_KMH, 28),
  dwellSeconds: num(process.env.DWELL_SECONDS, 20),
  layoverMinutes: num(process.env.LAYOVER_MINUTES, 4),
  publicAppUrl: process.env.PUBLIC_APP_URL?.trim() || '',
};
