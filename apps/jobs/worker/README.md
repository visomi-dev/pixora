# Pixora worker

Set `REDIS_URL` and run `pnpm nx serve jobs-worker`. The BullMQ worker consumes `match-summary` jobs from the `pixora-match-v1` queue.

Realtime records each participant's final position and distance, the peak number of concurrent players, and the number of ticks. The worker validates the payload and returns a per-match leaderboard ordered by distance. BullMQ keeps the result on the completed job. The processor is deterministic and has no external side effects, so retrying the same payload gives the same result.

Run `pnpm nx test jobs-worker` for isolated processor and configuration tests. Run `pnpm nx run jobs-worker:test-redis` with the isolated Redis instance from the [development guide](../../../docs/development.md#redis) to verify job processing through BullMQ.
