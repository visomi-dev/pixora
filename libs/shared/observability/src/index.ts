import { type Span, type SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, type SpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';

export type Tracing = ReturnType<typeof createTracing>;

export function createTracing(
  serviceName: string,
  spanProcessors: SpanProcessor[] = process.env['OTEL_EXPORTER_OTLP_ENDPOINT']?.trim()
    ? [
        new BatchSpanProcessor({
          exporter: new OTLPTraceExporter({ timeoutMillis: 2000 }),
          exportTimeoutMillis: 2500,
        }),
      ]
    : [],
) {
  const context = new AsyncLocalStorageContextManager().enable();
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': serviceName }),
    spanProcessors,
  });
  const tracer = provider.getTracer('pixora');

  return {
    startSpan(name: string, kind: SpanKind) {
      return tracer.startSpan(name, { kind }, context.active());
    },
    withSpan<T>(span: Span, work: () => T): T {
      return context.with(trace.setSpan(context.active(), span), work);
    },
    logFields() {
      const span = trace.getSpanContext(context.active());

      return span ? { traceId: span.traceId, spanId: span.spanId } : {};
    },
    async shutdown() {
      try {
        await provider.shutdown();
      } finally {
        context.disable();
      }
    },
  };
}

// Use for the synchronous connection, join and match-summary handlers.
export function traceSync<T>(tracing: Tracing | undefined, name: string, kind: SpanKind, work: () => T): T {
  if (!tracing) {
    return work();
  }

  const span = tracing.startSpan(name, kind);

  try {
    return tracing.withSpan(span, work);
  } catch (error) {
    span.setStatus({ code: SpanStatusCode.ERROR });

    throw error;
  } finally {
    span.end();
  }
}
