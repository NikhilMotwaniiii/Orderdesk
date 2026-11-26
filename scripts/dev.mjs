import { spawn } from 'node:child_process';
const windows = process.platform === 'win32';
const children = ['apps/api', 'apps/web'].map((dir) =>
  spawn(windows ? 'npm.cmd' : 'npm', ['--prefix', dir, 'run', 'dev'], {
    stdio: 'inherit',
    shell: windows,
  }),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    for (const child of children) child.kill(signal);
  });
for (const child of children)
  child.on('exit', (code) => {
    if (code) {
      for (const other of children) other.kill();
      process.exitCode = code;
    }
  });
