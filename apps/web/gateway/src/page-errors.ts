import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { RequestHandler } from 'express';

export async function notFound(directory: string): Promise<RequestHandler> {
  const body = await readFile(join(directory, '404.html'));

  return (_request, response) => {
    response.status(404).type('html').send(body);
  };
}
