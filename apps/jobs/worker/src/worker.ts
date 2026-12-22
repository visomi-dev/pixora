import { SpanKind } from '@opentelemetry/api';
import { type Tracing, traceSync } from '@pixora/shared-observability';
import { matchQueue } from '@pixora/shared-protocol';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

import { summarizeMatch } from './match-summary';

export function createMatchWorker(url: string, logger: Logger, tracing?: Tracing) {
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  const worker = new Worker<unknown, ReturnType<typeof summarizeMatch>>(
    matchQueue,
    async (job) =>
      traceSync(tracing, 'match-summary process', SpanKind.CONSUMER, () => summarizeMatch(job.name, job.data)),
    { connection, autorun: false },
  );

  connection.on('error', () => logger.warn('Worker Redis connection error'));
  worker.on('error', () => logger.error('Match worker error'));
  worker.on('failed', (job) => logger.warn({ jobId: job?.id }, 'Match summary failed'));
  worker.on('completed', (job) => logger.info({ jobId: job.id }, 'Match summary completed'));

  return {
    worker,
    async close() {
      try {
        await worker.close();
      } finally {
        connection.disconnect();
      }
    },
  };
}
