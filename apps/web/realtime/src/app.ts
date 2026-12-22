import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';

import { SpanKind } from '@opentelemetry/api';
import { type Tracing, traceSync } from '@pixora/shared-observability';
import {
  type ClosedMatch,
  joinSchema,
  leaveSchema,
  moveSchema,
  redisUrlSchema,
  type Snapshot,
  socketPath,
  tickMs,
} from '@pixora/shared-protocol';
import type { Logger } from 'pino';
import { Server, type Socket } from 'socket.io';

import { createRedisTransport } from './redis';
import { Room } from './room';

export type WorldTransport = {
  broadcast: (snapshot: Snapshot) => void;
  closeMatch: (match: ClosedMatch) => Promise<unknown>;
};

type RealtimeOptions = { logger: Logger; tracing?: Tracing } & ({ redisUrl?: string } | { transport: WorldTransport });

export function attachRealtimeServer(server: HttpServer, options: RealtimeOptions) {
  const { logger, tracing } = options;
  const redisUrl = 'redisUrl' in options ? options.redisUrl : undefined;
  const redis = redisUrl === undefined ? undefined : createRedisTransport(redisUrlSchema.parse(redisUrl), logger);
  const transport = 'transport' in options ? options.transport : redis;
  const io = new Server(server, { path: socketPath, maxHttpBufferSize: 2048, serveClient: false });
  const rooms = new Map<string, Room>();
  const jobs = new Set<Promise<unknown>>();
  const timer = setInterval(() => {
    for (const room of rooms.values()) {
      const snapshot = room.advance();

      io.to(`world:${room.roomId}`).volatile.emit('snapshot', snapshot);
      transport?.broadcast(snapshot);
    }
  }, tickMs);

  io.on('connection', (socket) => traceSync(tracing, 'socket.io connect', SpanKind.SERVER, () => connect(socket)));

  function connect(socket: Socket) {
    let room: Room | undefined;
    let budget = 30;
    let windowStart = performance.now();

    socket.use((_packet, next) => {
      const now = performance.now();

      if (now - windowStart >= 1000) {
        windowStart = now;
        budget = 30;
      }

      if (budget-- > 0) {
        next();
      }
    });

    function leave() {
      if (!room) {
        return;
      }

      void socket.leave(`world:${room.roomId}`);
      room.leave(socket.id);

      if (room.empty) {
        rooms.delete(room.roomId);

        const job = transport?.closeMatch(room.close()).catch(() => {
          logger.error('Match enqueue failed');
        });

        if (job) {
          jobs.add(job);
          void job.finally(() => jobs.delete(job));
        }
      }

      room = undefined;
    }

    function joinRoom(payload: unknown) {
      const join = joinSchema.safeParse(payload);

      if (!join.success || room) {
        return;
      }

      const { roomId } = join.data;
      const nextRoom = rooms.get(roomId) ?? new Room(roomId, randomUUID());

      if (!nextRoom.join(socket.id)) {
        return;
      }

      room = nextRoom;
      rooms.set(roomId, nextRoom);
      void socket.join(`world:${roomId}`);
    }

    socket.on('join', (payload: unknown) =>
      traceSync(tracing, 'socket.io join', SpanKind.SERVER, () => joinRoom(payload)),
    );
    socket.on('move', (payload: unknown) => {
      const move = moveSchema.safeParse(payload);

      if (!move.success || room?.roomId !== move.data.roomId) {
        return;
      }

      room.move(socket.id, move.data);
    });
    socket.on('leave', (payload: unknown) => {
      const message = leaveSchema.safeParse(payload);

      if (!message.success || room?.roomId !== message.data.roomId) {
        return;
      }

      leave();
    });
    socket.on('disconnect', leave);
  }

  async function close() {
    clearInterval(timer);

    try {
      // Socket.IO closes its clients and drains the attached HTTP listener.
      await io.close();

      await Promise.all(jobs);
    } finally {
      await redis?.close();
    }
  }

  let closing: Promise<void> | undefined;

  return { close: () => (closing ??= close()) };
}
