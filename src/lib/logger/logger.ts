import pino from 'pino';
import { env } from '../config/env';
import { getCorrelationId } from '../correlation/correlation';
import { createPrettyStream } from './pretty-stream';

/** Colored, readable output in development; structured JSON to stdout in production (§15). */
const stream = env.isProduction ? undefined : createPrettyStream();

let base: pino.Logger | undefined;

function getBase(): pino.Logger {
  if (!base) {
    base = pino({ level: env.logLevel, base: { service: 'quick-bite-core-service' } }, stream);
  }
  return base;
}

export interface LogMeta {
  traceId?: string;
  userId?: string;
  tenantId?: string;
  durationMs?: number;
  [key: string]: unknown;
}

function makeContext(event: string, meta: LogMeta): LogMeta & { correlationId?: string; event: string } {
  return { ...meta, correlationId: getCorrelationId(), event };
}

export type AppLogger = {
  debug(event: string, meta?: LogMeta): void;
  info(event: string, meta?: LogMeta): void;
  warn(event: string, meta?: LogMeta): void;
  error(event: string, meta?: LogMeta): void;
};

export const logger: AppLogger = {
  debug(event: string, meta: LogMeta = {}): void {
    getBase().debug(makeContext(event, meta), event);
  },
  info(event: string, meta: LogMeta = {}): void {
    getBase().info(makeContext(event, meta), event);
  },
  warn(event: string, meta: LogMeta = {}): void {
    getBase().warn(makeContext(event, meta), event);
  },
  error(event: string, meta: LogMeta = {}): void {
    getBase().error(makeContext(event, meta), event);
  },
};
