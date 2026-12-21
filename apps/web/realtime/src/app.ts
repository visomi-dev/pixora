import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import {
  type ClosedMatch,
  joinSchema,
  leaveSchema,
  moveSchema,
  type Snapshot,
  socketPath,
  tickMs,
} from '@pixora/shared-protocol';
import type { Logger } from 'pino';
import { Server } from 'socket.io';

import { Room } from './room';

export type WorldTransport = {
  broadcast: (snapshot: Snapshot) => void;
  closeMatch: (match: ClosedMatch) => Promise<unknown>;
};

export function createRealtime(logger: Logger, transport?: WorldTransport) {
  const server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/healthz') {
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end('{"status":"ok"}');

      return;
    }

    response.writeHead(404).end();
  });
  const io = new Server(server, { path: socketPath, maxHttpBufferSize: 2048 });
  const rooms = new Map<string, Room>();
  const jobs = new Set<Promise<unknown>>();
  const timer = setInterval(() => {
    for (const room of rooms.values()) {
      const snapshot = room.advance();

      io.to(`world:${room.roomId}`).volatile.emit('snapshot', snapshot);
      transport?.broadcast(snapshot);
    }
  }, tickMs);

  io.on('connection', (socket) => {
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

        const job = transport?.closeMatch(room.close()).catch((error: unknown) => {
          logger.error({ errorType: error instanceof Error ? error.name : 'unknown' }, 'Match enqueue failed');
        });

        if (job) {
          jobs.add(job);
          void job.finally(() => jobs.delete(job));
        }
      }

      room = undefined;
    }

    socket.on('join', (payload: unknown) => {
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
    });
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
  });

  return {
    server,
    async close() {
      clearInterval(timer);

      await io.close();

      await Promise.all(jobs);
    },
  };
}
