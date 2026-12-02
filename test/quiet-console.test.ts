import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quietSignalLogs } from '../src/quiet-console.ts';

test('libsignal session dumps never reach the console', (t) => {
  const seen: unknown[][] = [];
  t.mock.method(console, 'info', (...args: unknown[]) => void seen.push(args));
  quietSignalLogs();
  console.info('Closing session:', { privKey: Buffer.from('secret') });
  console.info('something else');
  assert.deepEqual(seen, [['something else']]);
});
