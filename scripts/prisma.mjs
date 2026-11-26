import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
config({ path: path.join(root, '.env'), quiet: true });
const result = spawnSync(
  process.execPath,
  [
    path.join(root, 'node_modules/prisma/build/index.js'),
    ...process.argv.slice(2),
    '--schema',
    path.join(root, 'apps/api/prisma/schema.prisma'),
  ],
  { cwd: root, env: process.env, stdio: 'inherit' },
);
process.exitCode = result.status ?? 1;
