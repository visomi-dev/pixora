import { defineRailway, github, project, service } from 'railway/iac';

const watchPatterns = [
  '/apps/web/**',
  '/libs/core/**',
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
  const gateway = service('web-gateway', {
    source: github('visomi-dev/pixora', { branch: 'main', commitSha: null, checkSuites: true }),
    root: '/',
    domains: [{ domain: 'pixora.visomi.dev', port: 3000 }],
    build: { builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile', watchPatterns },
    deploy: {
      startCommand: 'node dist/apps/web/gateway/main.js',
      healthcheckPath: '/healthz',
      healthcheckTimeout: 60,
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
    },
    env: { NODE_ENV: 'production', HOST: '0.0.0.0', PORT: '3000' },
  });

  return project('pixora', { resources: [gateway] });
});
