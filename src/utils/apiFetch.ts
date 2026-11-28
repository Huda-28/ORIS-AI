export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

/**
 * Resilient fetch wrapper that retries transient network/proxy hiccups
 * (`TypeError: Failed to fetch` or 502/503/504) while respecting AbortSignal.
 */
export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: { retries?: number; retryDelaysMs?: number[] } = {}
): Promise<Response> {
  const retries = options.retries ?? 2;
  const delays = options.retryDelaysMs ?? [350, 850];
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (init.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    try {
      const response = await fetch(input, init);
      if (TRANSIENT_HTTP_STATUSES.has(response.status) && attempt < retries) {
        await sleep(delays[attempt] ?? 850, init.signal ?? undefined);
        continue;
      }
      return response;
    } catch (err) {
      if (isAbortError(err) || init.signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (attempt < retries) {
        await sleep(delays[attempt] ?? 850, init.signal ?? undefined);
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}
