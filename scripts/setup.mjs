// Pregătește mediul local înainte de `npm run dev`:
//  1. creează `.env` din `.env.example` dacă lipsește;
//  2. sincronizează schema Prisma cu baza SQLite și generează clientul.
import { existsSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (!existsSync(envFile)) {
  copyFileSync(path.join(root, '.env.example'), envFile);
  console.log('[setup] Am creat .env din .env.example');
}
mkdirSync(path.join(root, 'apps/server/prisma/data'), { recursive: true });

// Citim .env (format simplu CHEIE=valoare) ca Prisma să primească DATABASE_URL
const env = { ...process.env };
for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^"|"$/g, '');
}

const run = (cmd) =>
  execSync(cmd, { cwd: path.join(root, 'apps/server'), stdio: 'inherit', env });
try {
  run('npx prisma db push --skip-generate');
  run('npx prisma generate');
} catch {
  console.error('[setup] Prisma a eșuat. Verifică DATABASE_URL din .env.');
  process.exit(1);
}
