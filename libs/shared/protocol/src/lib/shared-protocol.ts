import { z } from 'zod';

export const protocolVersion = 1;
export const socketPath = '/socket.io/';
export const worldWidth = 320;
export const worldHeight = 180;
export const tickMs = 100;
export const maxPlayers = 32;

const version = z.literal(protocolVersion);
const roomId = z.string().regex(/^[a-z0-9-]{1,32}$/);
const playerId = z.string().min(1).max(64);
const counter = z.int().nonnegative();

export const joinSchema = z.strictObject({ version, roomId });
export const leaveSchema = z.strictObject({ version, roomId });
export const moveSchema = z.strictObject({
  version,
  roomId,
  sequence: counter,
  direction: z.enum(['left', 'right', 'up', 'down']),
});

export const playerSchema = z.strictObject({
  id: playerId,
  x: z
    .int()
    .min(8)
    .max(worldWidth - 8),
  y: z
    .int()
    .min(8)
    .max(worldHeight - 8),
  distance: counter,
});

export const snapshotSchema = z.strictObject({
  version,
  roomId,
  matchId: z.uuid(),
  tick: counter,
  players: z.array(playerSchema).max(maxPlayers),
});

export const redisUrlSchema = z.url({ protocol: /^rediss?$/ });
export const snapshotChannel = 'pixora:world:v1:snapshot';
export const matchQueue = 'pixora-match-v1';
export const matchJob = 'match-summary';
export const matchSummarySchema = snapshotSchema.extend({
  peakPlayers: z.int().min(1).max(maxPlayers),
});

export type Join = z.infer<typeof joinSchema>;
export type Leave = z.infer<typeof leaveSchema>;
export type Move = z.infer<typeof moveSchema>;
export type Player = z.infer<typeof playerSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type ClosedMatch = z.infer<typeof matchSummarySchema>;
