import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

import {
  type ClosedMatch,
  matchQueue,
  protocolVersion,
  type Snapshot,
  snapshotChannel,
  snapshotSchema,
} from '@pixora/shared-protocol';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import pino from 'pino';
import { io, type Socket } from 'socket.io-client';
import { expect, it, vi } from 'vitest';

import { createRealtime } from './app';
import { createRedisTransport } from './redis';

const url = process.env['REDIS_URL'];

if (!url) {
  console.info('Skipping realtime Redis integration. Set REDIS_URL to the isolated Compose test Redis.');
}

it.skipIf(!url)(
  'publishes a validated snapshot and enqueues the room summary on close',
  async () => {
    const logger = pino({ enabled: false });
    const info = vi.spyOn(logger, 'info');
    const transport = createRedisTransport(url!, logger);
    const realtime = createRealtime(logger, transport);
    const subscriber = new Redis(url!, { maxRetriesPerRequest: 1 });
    const queue = new Queue<ClosedMatch>(matchQueue, { connection: { url, maxRetriesPerRequest: 1 } });
    let client: Socket | undefined;
    let snapshot: Snapshot | undefined;

    subscriber.on('message', (_channel, payload) => {
      const parsed = snapshotSchema.parse(JSON.parse(payload));

      if (parsed.roomId === 'redis-plaza') {
        snapshot = parsed;
      }
    });

    try {
      expect(info.mock.calls).toEqual([['Realtime Redis transport configured']]);

      await subscriber.subscribe(snapshotChannel);

      realtime.server.listen(0, '127.0.0.1');

      await once(realtime.server, 'listening');

      const origin = `http://127.0.0.1:${(realtime.server.address() as AddressInfo).port}`;

      client = io(origin, { transports: ['websocket'] });

      await expect.poll(() => client?.connected).toBe(true);

      client.emit('join', { version: protocolVersion, roomId: 'redis-plaza' });

      await expect.poll(() => snapshot?.players[0]?.id).toBe(client.id);

      client.disconnect();

      const id = snapshot!.matchId;

      await expect
        .poll(async () => {
          const job = await queue.getJob(id);

          return job?.data.matchId;
        })
        .toBe(id);

      await queue.remove(id);
    } finally {
      client?.disconnect();
      subscriber.disconnect();

      await realtime.close();

      await Promise.all([transport.close(), queue.close()]);
    }
  },
  10_000,
);
