import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import type { Tracing } from '@pixora/shared-observability';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';

export function route(template: string): RequestHandler {
  return (_request, response, next) => {
    response.locals['traceRoute'] = template;
    next();
  };
}

export function observeRequests(logger: Logger, tracing?: Tracing): RequestHandler {
  return (request, response, next) => {
    const start = performance.now();
    const method = request.method;
    const span = tracing?.startSpan(method, SpanKind.SERVER);

    function finish() {
      response.off('finish', finish);
      response.off('close', finish);

      if (span) {
        const template: unknown = response.locals['traceRoute'];

        if (typeof template === 'string') {
          span.updateName(`${method} ${template}`);
          span.setAttribute('http.route', template);
        }

        span.setAttribute('http.request.method', method);

        if (response.headersSent) {
          span.setAttribute('http.response.status_code', response.statusCode);
        }

        if (response.statusCode >= 500 || !response.writableFinished) {
          span.setStatus({ code: SpanStatusCode.ERROR });
        }

        span.end();
      }

      if (!response.writableFinished) {
        return;
      }

      const trace = span?.spanContext();

      logger.info(
        {
          status: response.statusCode,
          durationMs: Math.round(performance.now() - start),
          ...(trace && { traceId: trace.traceId, spanId: trace.spanId }),
        },
        'Request completed',
      );
    }

    response.set('Cache-Control', 'no-cache');
    response.once('finish', finish);
    response.once('close', finish);

    if (tracing && span) {
      tracing.withSpan(span, next);
    } else {
      next();
    }
  };
}
