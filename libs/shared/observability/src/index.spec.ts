import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { expect, it, vi } from 'vitest';

import { createTracing, traceSync } from './index';

it('keeps concurrent traces isolated across awaits and exports the service name', async () => {
  const exporter = new InMemorySpanExporter();
  const tracing = createTracing('test-service', [new SimpleSpanProcessor({ exporter })]);
  const roots = [tracing.startSpan('first', SpanKind.SERVER), tracing.startSpan('second', SpanKind.SERVER)];

  try {
    await Promise.all(
      roots.map((root) =>
        tracing.withSpan(root, async () => {
          await Promise.resolve();

          expect(tracing.logFields()).toEqual({
            traceId: root.spanContext().traceId,
            spanId: root.spanContext().spanId,
          });

          traceSync(tracing, 'child', SpanKind.INTERNAL, () => undefined);
          root.end();
        }),
      ),
    );

    expect(tracing.logFields()).toEqual({});

    const spans = exporter.getFinishedSpans();

    for (const root of roots) {
      const child = spans.find((span) => span.parentSpanContext?.spanId === root.spanContext().spanId);

      expect(child?.spanContext().traceId).toBe(root.spanContext().traceId);
      expect(child?.resource.attributes['service.name']).toBe('test-service');
    }
  } finally {
    await tracing.shutdown();
  }
});

it('keeps error details out of spans and preserves the thrown error', async () => {
  const exporter = new InMemorySpanExporter();
  const tracing = createTracing('test-service', [new SimpleSpanProcessor({ exporter })]);
  const error = new Error('synthetic-private-payload');

  try {
    expect(() =>
      traceSync(tracing, 'operation', SpanKind.INTERNAL, () => {
        throw error;
      }),
    ).toThrow(error);

    const [span] = exporter.getFinishedSpans();

    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.status.message).toBeUndefined();
    expect(span.events).toEqual([]);
    expect(span.attributes).toEqual({});
  } finally {
    await tracing.shutdown();
  }
});

it('provides local trace correlation without an OTLP endpoint', async () => {
  vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', undefined);

  const tracing = createTracing('test-service');

  try {
    traceSync(tracing, 'operation', SpanKind.INTERNAL, () => {
      expect(tracing.logFields().traceId).toMatch(/^[a-f0-9]{32}$/);
    });
  } finally {
    vi.unstubAllEnvs();

    await tracing.shutdown();
  }
});
