import { once } from 'node:events';
import { createServer } from 'node:http';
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

import { attachRealtimeServer } from './app';

const url = process.env['REDIS_URL'];

if (!url) {
  console.info('Skipping realtime Redis integration. Set REDIS_URL to the isolated Compose test Redis.');
}

it.skipIf(!url)(
  'publishes a validated snapshot and enqueues the room summary on close',
  async () => {
    const logger = pino({ enabled: false });
    const info = vi.spyOn(logger, 'info');
    const server = createServer();
    const realtime = attachRealtimeServer(server, { logger, redisUrl: url });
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

      server.listen(0, '127.0.0.1');

      await once(server, 'listening');

      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      client = io(origin, { transports: ['websocket'] });

      await expect.poll(() => client?.connected).toBe(true);

      client.emit('join', { version: protocolVersion, roomId: 'redis-plaza' });

      await expect.poll(() => snapshot?.players[0]?.id).toBe(client.id);

      await realtime.close();

      expect(server.listening).toBe(false);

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

      await queue.close();
    }
  },
  10_000,
);
