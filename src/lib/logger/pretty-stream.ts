import pretty from 'pino-pretty';

/** Colored, readable single-line stream for development logs. */
export function createPrettyStream() {
  return pretty({
    colorize: true,
    translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
    ignore: 'pid,hostname,event',
    singleLine: true,
  });
}
