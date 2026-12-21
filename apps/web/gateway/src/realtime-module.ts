import { request, type Server } from 'node:http';
import type { Duplex } from 'node:stream';

import { socketPath } from '@pixora/shared-protocol';
import type { RequestHandler } from 'express';

function isSocketPath(url: string | undefined) {
  return url?.split('?', 1)[0] === socketPath;
}

export function realtimePolling(origin: URL): RequestHandler {
  return (incoming, outgoing, next) => {
    if (!isSocketPath(incoming.originalUrl)) {
      next();

      return;
    }

    const upstream = request(
      origin,
      {
        method: incoming.method,
        path: incoming.originalUrl,
        headers: { ...incoming.headers, host: origin.host, connection: 'close' },
        timeout: 35_000,
      },
      (response) => {
        outgoing.status(response.statusCode ?? 502);

        for (const header of ['content-type', 'content-length', 'cache-control'] as const) {
          const value = response.headers[header];

          if (value) {
            outgoing.setHeader(header, value);
          }
        }

        response.on('error', () => outgoing.destroy());
        response.pipe(outgoing);
      },
    );

    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (outgoing.headersSent) {
        outgoing.destroy();
      } else {
        outgoing.sendStatus(502);
      }
    });
    outgoing.on('close', () => upstream.destroy());
    incoming.pipe(upstream);
  };
}

export function attachRealtimeUpgrade(server: Server, origin: URL) {
  const clients = new Set<Duplex>();

  server.on('upgrade', (incoming, client, head) => {
    if (!isSocketPath(incoming.url) || incoming.headers.upgrade?.toLowerCase() !== 'websocket') {
      client.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');

      return;
    }

    clients.add(client);

    const upstream = request(origin, {
      path: incoming.url,
      headers: { ...incoming.headers, host: origin.host },
      timeout: 5000,
    });

    client.on('error', () => client.destroy());
    client.once('close', () => {
      clients.delete(client);
      upstream.destroy();
    });
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'));
    upstream.on('response', (response) => {
      response.resume();
      client.end(`HTTP/1.1 ${response.statusCode ?? 502} Upgrade Rejected\r\nConnection: close\r\n\r\n`);
    });
    upstream.on('upgrade', (response, socket, upstreamHead) => {
      const headers = response.rawHeaders
        .map((value, index) => (index % 2 === 0 ? `${value}: ` : `${value}\r\n`))
        .join('');

      socket.setTimeout(0);
      client.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
      client.write(upstreamHead);
      socket.write(head);
      socket.on('error', () => client.destroy());
      socket.once('close', () => client.destroy());
      client.once('close', () => socket.destroy());
      socket.pipe(client).pipe(socket);
    });
    upstream.end();
  });

  return () => {
    for (const client of clients) {
      client.destroy();
    }
  };
}
