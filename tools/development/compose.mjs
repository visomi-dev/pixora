import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { resolvePorts, validPort } from './ports.mjs';

export const workspace = fileURLToPath(new URL('../../', import.meta.url));

export function composeOptions({ env, cwd = workspace, redisOnly = false }) {
  const ports = resolvePorts(env);
  const port = validPort(env.PORT ?? ports.gateway);
  const checkout = createHash('sha256').update(cwd).digest('hex').slice(0, 12);
  const project = redisOnly ? `pixora-${checkout}-redis-${process.pid}` : `pixora-${checkout}-dev-${port}`;

  return {
    args: ['compose', '-p', project, '-f', 'compose.yaml', '-f', 'compose.dev.yaml'],
    options: {
      cwd,
      stdio: 'inherit',
      env: { ...env, COMPOSE_PROJECT_NAME: project, DEV_HOST_PORT: String(port), REDIS_HOST_PORT: String(ports.redis) },
    },
  };
}

export function localRedis(env, cwd) {
  const { args, options } = composeOptions({ env, cwd, redisOnly: true });

  async function run(...command) {
    const code = await new Promise((resolve, reject) => {
      const child = spawn('podman', [...args, ...command], { ...options, detached: true });

      child.once('error', reject);
      child.once('close', resolve);
    });

    if (code !== 0) {
      throw new Error(`Redis Compose ${command[0]} failed. Check Podman and the Redis port from pnpm ports.`);
    }
  }

  return {
    url: `redis://127.0.0.1:${options.env.REDIS_HOST_PORT}`,
    start: () => run('up', '-d', '--wait', 'redis'),
    stop: () => run('down', '-v'),
  };
}

if (import.meta.main) {
  try {
    const { args, options } = composeOptions({ env: process.env });
    const result = spawnSync('podman', [...args, ...process.argv.slice(2)], options);

    if (result.error) {
      throw result.error;
    }

    process.exitCode = result.status ?? 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
