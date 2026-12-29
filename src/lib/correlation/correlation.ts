import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export const CORRELATION_HEADER = 'x-correlation-id';

const storage = new AsyncLocalStorage<{ correlationId: string }>();

export function runWithCorrelationId<T>(correlationId: string, fn: () => T): T {
  return storage.run({ correlationId }, fn);
}

export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}

export function ensureCorrelationId(incoming?: string): string {
  const id = incoming && /^[\w-]{8,128}$/.test(incoming) ? incoming : randomUUID();
  runWithCorrelationId(id, () => undefined);
  return id;
}
