export function createReportQueue(concurrency: number) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error("Report queue concurrency must be a positive integer.");
  }

  let active = 0;
  const waiting: Array<() => void> = [];

  function release() {
    active--;
    waiting.shift()?.();
  }

  return async function enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (active >= concurrency) {
      await new Promise<void>(resolve => waiting.push(resolve));
    }
    active++;
    try {
      return await task();
    } finally {
      release();
    }
  };
}

const configuredConcurrency = Number(process.env.REPORT_GENERATION_CONCURRENCY ?? "2");
export const enqueueReportGeneration = createReportQueue(configuredConcurrency);
