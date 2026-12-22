import { randomUUID } from 'node:crypto';

import { SpanKind } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { createTracing } from '@pixora/shared-observability';
import { matchJob, matchQueue, protocolVersion } from '@pixora/shared-protocol';
import { Queue, QueueEvents } from 'bullmq';
import pino from 'pino';
import { expect, it } from 'vitest';

import { createMatchWorker } from './worker';

const url = process.env['REDIS_URL'];

if (!url) {
  console.info('Skipping Redis integration. Set REDIS_URL to the isolated Compose test Redis.');
}

it.skipIf(!url)(
  'processes a match-summary through BullMQ and Redis',
  async () => {
    const connection = { url, maxRetriesPerRequest: 1 };
    const queue = new Queue(matchQueue, { connection });
    const events = new QueueEvents(matchQueue, { connection: { url, maxRetriesPerRequest: null } });
    const exporter = new InMemorySpanExporter();
    const tracing = createTracing('worker', [new SimpleSpanProcessor({ exporter })]);
    const runtime = createMatchWorker(url!, pino({ enabled: false }), tracing);
    const matchId = randomUUID();

    try {
      await Promise.all([queue.waitUntilReady(), events.waitUntilReady(), runtime.worker.waitUntilReady()]);

      const running = runtime.worker.run();

      try {
        const job = await queue.add(
          matchJob,
          {
            version: protocolVersion,
            matchId,
            roomId: 'plaza',
            tick: 5,
            peakPlayers: 1,
            players: [{ id: 'p1', x: 56, y: 90, distance: 8 }],
          },
          { jobId: matchId },
        );
        const result: unknown = await job.waitUntilFinished(events, 5000);

        expect(result).toEqual({
          roomId: 'plaza',
          matchId,
          ticks: 5,
          peakPlayers: 1,
          leaderboard: [{ id: 'p1', distance: 8 }],
        });
        expect(exporter.getFinishedSpans()).toMatchObject([
          {
            name: 'match-summary process',
            kind: SpanKind.CONSUMER,
            events: [],
            attributes: {},
            resource: { attributes: { 'service.name': 'worker' } },
          },
        ]);

        await job.remove();
      } finally {
        await runtime.close();

        await running;
      }
    } finally {
      await Promise.all([runtime.close().finally(() => tracing.shutdown()), queue.close(), events.close()]);
    }
  },
  10_000,
);
