import { spawn } from 'node:child_process';

import { resolvePorts } from './ports.mjs';

const [service, command, ...args] = process.argv.slice(2);
const ports = resolvePorts();

if (!['site', 'gateway', 'realtime'].includes(service) || !command) {
  throw new Error('Usage: node tools/development/serve.mjs <site|gateway|realtime> <command> [args]');
}

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT ?? ports[service]);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

if (service === 'site') {
  args.push('--host', host, '--port', String(port));
}

const realtimeOrigin = process.env.REALTIME_ORIGIN ?? `http://127.0.0.1:${ports.realtime}`;
const child = spawn(command, args, {
  stdio: 'inherit',
  env: { ...process.env, REALTIME_ORIGIN: realtimeOrigin, HOST: host, PORT: String(port) },
});
const interrupt = () => child.kill('SIGINT');
const terminate = () => child.kill('SIGTERM');

process.once('SIGINT', interrupt);
process.once('SIGTERM', terminate);

child.once('error', (error) => {
  console.error(error.message);
});
child.once('close', (code) => {
  process.off('SIGINT', interrupt);
  process.off('SIGTERM', terminate);
  process.exitCode = code ?? 1;
});
