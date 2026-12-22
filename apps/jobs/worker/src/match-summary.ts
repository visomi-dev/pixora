import { matchJob, matchSummarySchema } from '@pixora/shared-protocol';
import { UnrecoverableError } from 'bullmq';

export function summarizeMatch(name: string, data: unknown) {
  const parsed = matchSummarySchema.safeParse(data);

  if (name !== matchJob || !parsed.success) {
    throw new UnrecoverableError('Invalid match-summary job');
  }

  const { roomId, matchId, tick, peakPlayers, players } = parsed.data;
  const leaderboard = players
    .map(({ id, distance }) => ({ id, distance }))
    .sort((a, b) => b.distance - a.distance || a.id.localeCompare(b.id, 'en'));

  return { roomId, matchId, ticks: tick, peakPlayers, leaderboard };
}
