import { spawn } from 'node:child_process';

if (process.env.REDIS_URL) {
  const child = spawn(process.execPath, ['dist/apps/jobs/worker/main.js'], {
    stdio: 'inherit',
  });

  process.once('SIGINT', () => child.kill('SIGINT'));
  process.once('SIGTERM', () => child.kill('SIGTERM'));
  child.once('exit', (code) => {
    process.exitCode = code ?? 1;
  });
} else {
  console.log('Worker skipped. Set REDIS_URL to enable match summaries.');
}
