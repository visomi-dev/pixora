# Shared game protocol

Import `@pixora/shared-protocol` from Pixora workspace apps. Version 1 defines Socket.IO join, move, leave, and snapshot schemas along with the Redis match-summary job payload. All coordinates are server-authored integers in a 320 × 180 world. Match IDs distinguish successive runs of the same named room.

Run `pnpm nx test shared-protocol` to verify the wire contract.
