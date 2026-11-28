import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry, isAbortError } from '../src/utils/apiFetch.js';

test('fetchWithRetry retries transient network errors and 503 responses, and respects AbortSignal', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 1. Recovers after 2 transient TypeError("Failed to fetch") errors
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts++;
      if (attempts <= 2) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const res = await fetchWithRetry('/api/dashboard', {}, { retries: 2, retryDelaysMs: [5, 5] });
    assert.equal(res.status, 200);
    assert.equal(attempts, 3);

    // 2. Retries transient 503 status
    let statusAttempts = 0;
    globalThis.fetch = (async () => {
      statusAttempts++;
      if (statusAttempts === 1) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ business_units: [] }), { status: 200 });
    }) as typeof fetch;

    const res503 = await fetchWithRetry('/api/business-units', {}, { retries: 2, retryDelaysMs: [5, 5] });
    assert.equal(res503.status, 200);
    assert.equal(statusAttempts, 2);

    // 3. Respects AbortController without retrying
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      () => fetchWithRetry('/api/dashboard', { signal: controller.signal }, { retries: 2, retryDelaysMs: [5, 5] }),
      (err) => isAbortError(err)
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
