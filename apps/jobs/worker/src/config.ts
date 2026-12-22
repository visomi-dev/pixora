import { redisUrlSchema } from '@pixora/shared-protocol';
import { z } from 'zod';

export const workerConfig = z.object({ REDIS_URL: redisUrlSchema });
