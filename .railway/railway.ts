import { readFileSync } from 'node:fs';

import { database, defineRailway, github, image, preserve, project, service, volume } from 'railway/iac';

export const jaegerImage =
  'jaegertracing/jaeger:2.22.0@sha256:4d9387a02389204ef9a256cf291a36cfbae91983010e403b4d300202d07eff2a';
const jaegerConfig = readFileSync(new URL('./jaeger.yaml', import.meta.url), 'utf8');

export const watchPatterns = [
  '/apps/web/**',
  '/apps/jobs/**',
  '/libs/**',
  '/assets/brand/**',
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
  '/patches/**',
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

  const traces = volume('jaeger-data', { sizeMB: 1024, region: 'us-east4-eqdc4a' });
  const jaeger = service('jaeger', {
    source: image(jaegerImage),
    tracing: { enabled: false, autoInstrumentation: false },
    replicas: { 'us-east4-eqdc4a': 1 },
    volumeMounts: { '/badger': traces },
    deploy: {
      startCommand: '/cmd/jaeger/jaeger-linux --config env:JAEGER_CONFIG',
      limitOverride: { containers: { cpu: 0.5, memoryBytes: 500000000 } },
      healthcheckPath: '/status',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 10,
      sleepApplication: false,
    },
    env: {
      PORT: '13133',
      // Railway volumes are root-owned.
      RAILWAY_RUN_UID: '0',
      JAEGER_CONFIG: jaegerConfig,
      JAEGER_HTPASSWD: preserve(),
      OTLP_AUTH_HEADER: preserve(),
    },
  });
  const otel = {
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://${{jaeger.RAILWAY_PRIVATE_DOMAIN}}:4318',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/protobuf',
    OTEL_EXPORTER_OTLP_HEADERS: jaeger.env.OTLP_AUTH_HEADER,
    OTEL_METRICS_EXPORTER: 'none',
    OTEL_LOGS_EXPORTER: 'none',
  };

  const gateway = service('web-gateway', {
    source,
    root: '/',
    tracing: { enabled: false, autoInstrumentation: false },
    domains: [{ domain: 'pixora.visomi.dev', port: 8080 }],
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
      HOST: '0.0.0.0',
      PORT: '8080',
      NODE_ENV: 'production',
      REALTIME_REDIS_URL: redis.env.REDIS_URL,
      ASTRO_TELEMETRY_DISABLED: '1',
      ...otel,
    },
  });

  const worker = service('worker', {
    source,
    root: '/',
    tracing: { enabled: false, autoInstrumentation: false },
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns },
    deploy: {
      startCommand: 'node dist/apps/jobs/worker/main.js',
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
      drainingSeconds: 12,
      sleepApplication: false,
    },
    env: { APP_NAME: 'worker', NODE_ENV: 'production', REDIS_URL: redis.env.REDIS_URL, ...otel },
  });

  return project('pixora', { resources: [gateway, worker, jaeger, traces, redis, redisData] });
});
