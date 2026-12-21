import { database, defineRailway, github, project, service, volume } from 'railway/iac';

const watchPatterns = [
  '/apps/web/**',
  '/libs/core/**',
  '/libs/shared/**',
  '/apps/worker/**',
  '/package.json',
  '/pnpm-lock.yaml',
  '/pnpm-workspace.yaml',
  '/nx.json',
  '/tsconfig.base.json',
  '/tools/development/**',
  '/.node-version',
  '/Dockerfile',
  '/.dockerignore',
  '/.railway/**',
];

export default defineRailway(() => {
  const source = github('visomi-dev/pixora', { branch: 'main', commitSha: null, checkSuites: true });
  const build = { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns } as const;
  const redisData = volume('redis-volume', { sizeMB: 1000, region: 'us-east4-eqdc4a' });
  const redis = database('Redis', 'redis', {
    image: 'redis:7-alpine',
    output: 'REDIS_URL',
    defaultMountPath: '/data',
    region: 'us-east4-eqdc4a',
  });

  redis.volumeAttachments = {
    'redis-volume': { volume: redisData.address, mountPath: '/data', volumeConfig: redisData.config },
  };

  const gateway = service('web-gateway', {
    source,
    root: '/',
    domains: [{ domain: 'pixora.visomi.dev', port: 3000 }],
    build,
    deploy: {
      startCommand: 'node dist/apps/web/gateway/main.js',
      healthcheckPath: '/healthz',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
    },
    env: {
      NODE_ENV: 'production',
      HOST: '0.0.0.0',
      PORT: '3000',
      REALTIME_ORIGIN: 'http://${{web-realtime.RAILWAY_PRIVATE_DOMAIN}}:3001',
    },
  });

  const realtime = service('web-realtime', {
    source,
    root: '/',
    build,
    deploy: {
      startCommand: 'node dist/apps/web/realtime/main.js',
      healthcheckPath: '/healthz',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 12,
    },
    env: { NODE_ENV: 'production', HOST: '::', PORT: '3001', REDIS_URL: redis.env.REDIS_URL },
  });
  const worker = service('worker', {
    source,
    root: '/',
    build,
    deploy: {
      startCommand: 'node dist/apps/worker/main.js',
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 12,
    },
    env: { APP_NAME: 'worker', NODE_ENV: 'production', REDIS_URL: redis.env.REDIS_URL },
  });

  return project('pixora', { resources: [gateway, realtime, worker, redis, redisData] });
});
