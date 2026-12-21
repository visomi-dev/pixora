import { type ClosedMatch, matchJob, matchQueue, type Snapshot, snapshotChannel } from '@pixora/shared-protocol';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export function createRedisTransport(url: string, logger: Logger) {
  const connection = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 5000,
  });
  const queue = new Queue<ClosedMatch>(matchQueue, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 500,
      removeOnFail: 500,
    },
  });

  connection.on('error', () => logger.warn('Snapshot Redis connection error'));
  queue.on('error', () => logger.warn('Match queue connection error'));
  logger.info('Realtime Redis transport configured');

  return {
    broadcast(snapshot: Snapshot) {
      if (connection.status === 'ready') {
        void connection.publish(snapshotChannel, JSON.stringify(snapshot)).catch(() => {
          logger.warn('Snapshot publish failed');
        });
      }
    },
    async closeMatch(match: ClosedMatch) {
      if (connection.status !== 'ready') {
        throw new Error('Redis is unavailable');
      }

      return queue.add(matchJob, match, { jobId: match.matchId });
    },
    async close() {
      try {
        await queue.close();
      } finally {
        connection.disconnect();
      }
    },
  };
}
