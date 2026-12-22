import { database, defineRailway, github, project, service, volume } from 'railway/iac';

export const watchPatterns = [
  '/apps/web/**',
  '/libs/core/**',
  '/libs/shared/**',
  '/apps/worker/**',
  '/styles.base.css',
  '/.postcssrc.json',
  '/package.json',
  '/pnpm-lock.yaml',
  '/pnpm-workspace.yaml',
  '/nx.json',
  '/tsconfig*.json',
  '/tools/development/**',
  '/.node-version',
  '/Dockerfile',
  '/.dockerignore',
  '/.railway/**',
];

export default defineRailway(() => {
  const source = github('visomi-dev/pixora', { branch: 'main', commitSha: null, checkSuites: true });
  const redisData = volume('redis-volume', { sizeMB: 50000, region: 'us-east4-eqdc4a' });
  const redis = database('Redis', 'redis', {
    image: 'redis:7-alpine',
    output: 'REDIS_URL',
    defaultMountPath: '/data',
    region: 'us-east4-eqdc4a',
  });

  redis.tracing = { enabled: false, autoInstrumentation: false };
  redis.volumeAttachments = {
    'redis-volume': { volume: redisData.address, mountPath: '/data', volumeConfig: redisData.config },
  };

  const gateway = service('web-gateway', {
    source,
    root: '/',
    tracing: { enabled: false, autoInstrumentation: false },
    domains: [{ domain: 'pixora.visomi.dev', port: 3000 }],
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns },
    deploy: {
      startCommand: 'node dist/apps/web/gateway/main.js',
      healthcheckPath: '/healthz',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 10,
      sleepApplication: false,
    },
    env: {
      APP_NAME: 'web-gateway',
      NODE_ENV: 'production',
      HOST: '0.0.0.0',
      PORT: '3000',
      REALTIME_ORIGIN: 'http://${{web-realtime.RAILWAY_PRIVATE_DOMAIN}}:3001',
    },
  });

  const realtime = service('web-realtime', {
    source,
    root: '/',
    tracing: { enabled: false, autoInstrumentation: false },
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns },
    deploy: {
      startCommand: 'node dist/apps/web/realtime/main.js',
      healthcheckPath: '/healthz',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 12,
      sleepApplication: false,
    },
    env: { APP_NAME: 'web-realtime', NODE_ENV: 'production', HOST: '::', PORT: '3001', REDIS_URL: redis.env.REDIS_URL },
  });
  const worker = service('worker', {
    source,
    root: '/',
    tracing: { enabled: false, autoInstrumentation: false },
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns },
    deploy: {
      startCommand: 'node dist/apps/worker/main.js',
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 12,
      sleepApplication: false,
    },
    env: { APP_NAME: 'worker', NODE_ENV: 'production', REDIS_URL: redis.env.REDIS_URL },
  });

  return project('pixora', { resources: [gateway, realtime, worker, redis, redisData] });
});
