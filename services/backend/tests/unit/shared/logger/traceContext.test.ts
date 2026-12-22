import { trace, type SpanContext } from '@opentelemetry/api';
import { describe, expect, it, vi } from 'vitest';
import { traceContextMixin } from '@/shared/logger/traceContext';

const inSpan = (spanContext: SpanContext): void => {
  vi.spyOn(trace, 'getActiveSpan').mockReturnValue(trace.wrapSpanContext(spanContext));
};

describe('traceContextMixin', () => {
  it('returns empty context when no span is active', () => {
    expect(traceContextMixin()).toEqual({});
  });

  it('returns empty context when trace id is invalid', () => {
    inSpan({ traceId: '00000000000000000000000000000000', spanId: 'span-1', traceFlags: 0 });

    expect(traceContextMixin()).toEqual({});
  });

  it('returns trace and span ids when span is active', () => {
    inSpan({ traceId: 'trace-123', spanId: 'span-456', traceFlags: 1 });

    expect(traceContextMixin()).toEqual({ traceId: 'trace-123', spanId: 'span-456' });
  });
});
