import type { Server } from 'node:http';

import type { Logger } from 'pino';

type RealtimeModule = {
  attachRealtimeServer: (
    server: Server,
    options: { logger: Logger; redisUrl?: string },
  ) => {
    close: () => Promise<void>;
  };
};

export async function loadRealtime(entry: URL): Promise<RealtimeModule> {
  return import(entry.href);
}
