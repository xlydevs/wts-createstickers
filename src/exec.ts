import { execFile } from 'node:child_process';

export interface RunOptions {
  timeoutMs?: number;
  cwd?: string;
}

/** Run a program without a shell; reject with the tail of stderr on failure. */
export function run(bin: string, args: string[], options: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 120_000,
        killSignal: 'SIGKILL',
        maxBuffer: 16 * 1024 * 1024,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const timedOut = error.killed || (error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
        const reason = timedOut
          ? 'took too long'
          : (stderr.trim().split('\n').slice(-3).join(' | ') || error.message);
        reject(new Error(`${bin}: ${reason}`));
      },
    );
  });
}
