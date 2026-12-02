type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold = ORDER.info;

export function setLogLevel(level: string): void {
  threshold = ORDER[level as Level] ?? ORDER.info;
}

function write(level: Level, message: string, extra?: unknown): void {
  if (ORDER[level] < threshold) return;
  const time = new Date().toISOString().replace('T', ' ').slice(0, 19);
  let line = `${time} ${level.toUpperCase().padEnd(5)} ${message}`;
  if (extra instanceof Error) line += ` — ${extra.message}`;
  else if (extra !== undefined) line += ` ${JSON.stringify(extra)}`;
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(`${line}\n`);
}

/** Plain one-line logs; systemd/journald adds rotation and timestamps if needed. */
export const log = {
  debug: (message: string, extra?: unknown) => write('debug', message, extra),
  info: (message: string, extra?: unknown) => write('info', message, extra),
  warn: (message: string, extra?: unknown) => write('warn', message, extra),
  error: (message: string, extra?: unknown) => write('error', message, extra),
};
