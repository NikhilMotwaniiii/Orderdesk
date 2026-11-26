import { spawnSync } from 'node:child_process';
if (process.env.ALLOW_LOCAL_RESET !== 'orderdesk-local-only')
  throw new Error(
    'Set ALLOW_LOCAL_RESET=orderdesk-local-only. This deletes the local Compose volumes.',
  );
if (process.env.NODE_ENV === 'production') throw new Error('Reset is forbidden in production.');
const result = spawnSync('docker', ['compose', 'down', '--volumes'], {
  stdio: 'inherit',
  shell: false,
});
process.exitCode = result.status ?? 1;
