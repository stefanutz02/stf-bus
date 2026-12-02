// Pregătește mediul local înainte de `npm run dev`:
//  1. creează `.env` din `.env.example` dacă lipsește;
//  2. sincronizează schema Prisma cu baza SQLite și generează clientul.
import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
// Generăm clientul Prisma doar când schema s-a schimbat (pe Windows, un server pornit
// ține DLL-ul motorului blocat și o regenerare inutilă ar eșua).
const schemaPath = path.join(root, 'apps/server/prisma/schema.prisma');
const hash = createHash('sha256').update(readFileSync(schemaPath)).digest('hex');
const marker = path.join(root, 'node_modules/.prisma/client/.stfbus-schema-hash');
const upToDate = existsSync(marker) && readFileSync(marker, 'utf8') === hash;
try {
  run('npx prisma db push --skip-generate --schema prisma/schema.prisma');
  if (!upToDate) {
    run('npx prisma generate --schema prisma/schema.prisma');
    writeFileSync(marker, hash);
  }
} catch {
  console.error('[setup] Prisma a eșuat. Verifică DATABASE_URL din .env.');
  process.exit(1);
}
