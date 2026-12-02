/** Runs jobs with a concurrency limit and a cap on how many may wait. */
export class JobQueue {
  readonly #concurrency: number;
  readonly #maxPending: number;
  readonly #waiting: Array<() => Promise<void>> = [];
  #running = 0;
  #idleWaiters: Array<() => void> = [];

  constructor(concurrency: number, maxPending = 30) {
    this.#concurrency = concurrency;
    this.#maxPending = maxPending;
  }

  get size(): number {
    return this.#running + this.#waiting.length;
  }

  /** Queue a job; returns false (and drops it) when the queue is full. */
  push(job: () => Promise<void>): boolean {
    if (this.#waiting.length >= this.#maxPending) return false;
    this.#waiting.push(job);
    this.#next();
    return true;
  }

  #next(): void {
    while (this.#running < this.#concurrency && this.#waiting.length > 0) {
      const job = this.#waiting.shift()!;
      this.#running++;
      job()
        .catch(() => {})
        .finally(() => {
          this.#running--;
          this.#next();
          if (this.size === 0) for (const resolve of this.#idleWaiters.splice(0)) resolve();
        });
    }
  }

  /** Resolves once nothing is running or waiting. */
  idle(): Promise<void> {
    if (this.size === 0) return Promise.resolve();
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }
}
