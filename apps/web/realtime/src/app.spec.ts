import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { createTracing } from '@pixora/shared-observability';
import { type ClosedMatch, protocolVersion, type Snapshot, snapshotSchema, socketPath } from '@pixora/shared-protocol';
import pino from 'pino';
import { io } from 'socket.io-client';
import { expect, it, vi } from 'vitest';

import { attachRealtimeServer } from './app';

it('validates and limits messages, broadcasts positions, and submits the closing snapshot', async () => {
  const enqueueError = new Error('redis://fixture:synthetic-password@example.test');
  const logger = pino({ enabled: false });
  const error = vi.spyOn(logger, 'error');
  const closeMatch = vi.fn<(_match: ClosedMatch) => Promise<unknown>>().mockRejectedValue(enqueueError);
  const server = createServer((_request, response) => response.writeHead(200).end('Gateway response'));
  const exporter = new InMemorySpanExporter();
  const tracing = createTracing('web-gateway', [new SimpleSpanProcessor({ exporter })]);
  const realtime = attachRealtimeServer(server, { logger, tracing, transport: { closeMatch, broadcast: vi.fn() } });

  enqueueError.name = enqueueError.message;

  server.listen(0, '127.0.0.1');

  await once(server, 'listening');

  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const a = io(origin, { path: socketPath, transports: ['websocket'] });
  const b = io(origin, { path: socketPath, transports: ['websocket'] });
  const c = io(origin, { path: socketPath, transports: ['websocket'] });
  const join = { version: protocolVersion, roomId: 'plaza' };
  let snapshot: Snapshot | undefined;
  let otherRoom: Snapshot | undefined;

  b.on('snapshot', (value: unknown) => (snapshot = snapshotSchema.parse(value)));
  c.on('snapshot', (value: unknown) => (otherRoom = snapshotSchema.parse(value)));

  try {
    const response = await fetch(`${origin}/healthz`);

    expect(response.status).toBe(200);

    const body = await response.text();

    expect(body).toBe('Gateway response');

    await expect.poll(() => [a.connected, b.connected, c.connected]).toEqual([true, true, true]);

    a.emit('join', { ...join, version: 2 });
    b.emit('join', join);
    c.emit('join', { ...join, roomId: 'elsewhere' });

    await expect.poll(() => snapshot?.players.map(({ id }) => id)).toEqual([b.id]);

    a.emit('join', join);

    await expect.poll(() => snapshot?.players.length).toBe(2);

    a.emit('move', { ...join, sequence: 1, direction: 'right' });

    const playerDistance = () => snapshot?.players.find(({ id }) => id === a.id)?.distance;

    await expect.poll(playerDistance).toBe(8);

    for (let index = 0; index < 35; index++) {
      b.emit('move', { ...join, sequence: index, direction: 'warp', x: 999 });
    }

    b.emit('move', { ...join, sequence: 35, direction: 'right' });

    const tick = snapshot!.tick;

    await expect.poll(() => snapshot?.tick).toBeGreaterThan(tick);

    expect(snapshot?.players.find(({ id }) => id === b.id)?.distance).toBe(0);
    expect(otherRoom?.players.map(({ id }) => id)).toEqual([c.id]);

    a.emit('leave', join);

    await expect.poll(() => snapshot?.players.length).toBe(1);

    b.disconnect();

    await expect
      .poll(() => closeMatch.mock.calls.flat())
      .toContainEqual(
        expect.objectContaining({
          roomId: 'plaza',
          peakPlayers: 2,
          players: expect.arrayContaining([expect.objectContaining({ id: a.id, distance: 8 })]),
        }),
      );

    expect(error.mock.calls).toEqual([['Match enqueue failed']]);

    const spans = exporter.getFinishedSpans();

    expect(spans.filter((span) => span.name === 'socket.io connect')).toHaveLength(3);
    expect(spans.filter((span) => span.name === 'socket.io join')).toHaveLength(4);
    expect(spans.every((span) => Object.keys(span.attributes).length === 0)).toBe(true);
  } finally {
    a.disconnect();
    b.disconnect();
    c.disconnect();

    await realtime.close().finally(() => tracing.shutdown());
  }
});
