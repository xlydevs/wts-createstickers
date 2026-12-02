import { log } from './log.ts';

/**
 * libsignal (used by Baileys) prints whole Signal sessions, private keys
 * included, with console.info/warn when sessions open or close. Keep only the
 * text of those messages, at debug level, and pass anything else through.
 */
const SIGNAL_NOISE = /session|prekey|decrypt|bucket|Migrating/i;

export function quietSignalLogs(): void {
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      const first = args[0];
      if (typeof first === 'string' && SIGNAL_NOISE.test(first)) {
        log.debug(`libsignal: ${first.replace(/[:\s]+$/, '')}`);
        return;
      }
      original(...args);
    };
  }
}
