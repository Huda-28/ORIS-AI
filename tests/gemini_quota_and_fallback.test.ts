import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseGeminiErrorInfo,
  isGeminiModelInCooldown,
  markGeminiModelCooldown,
  resetGeminiCooldownsForTest,
  getGeminiModelFallbackPlan,
} from '../src/server/llm-adapter.js';

describe('Gemini 429 Quota Classification, Cooldown Routing & SDK Compliance', () => {
  beforeEach(() => {
    resetGeminiCooldownsForTest();
  });

  test('1. Accurately classifies the exact 429 RESOURCE_EXHAUSTED free-tier daily quota error', () => {
    const exactError = JSON.stringify({
      error: {
        code: 429,
        message:
          'You exceeded your current quota, please check your plan and billing details. \n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-4-hydrogen, description: Generate content requests per day limit exceeded on Free Tier.\nPlease retry in 15h54m30.138587182s.',
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
            violations: [
              {
                quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
                quotaValue: '20',
              },
            ],
          },
          {
            '@type': 'type.googleapis.com/google.rpc.RetryInfo',
            retryDelay: '57270s',
          },
        ],
      },
    });

    const parsed = parseGeminiErrorInfo(exactError);
    assert.equal(parsed.category, 'QUOTA_EXHAUSTED');
    assert.equal(parsed.isDailyQuota, true);
    assert.equal(parsed.retryDelaySeconds, 57270);
    assert.ok(parsed.conciseMessage.includes('429'));
  });

  test('2. Distinguishes short-term RPM rate limits, auth errors, 404 NOT_FOUND, and transient 503 errors', () => {
    const rpmErr = parseGeminiErrorInfo('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"retryDelay":"8s"}]}}');
    assert.equal(rpmErr.category, 'RATE_LIMIT');
    assert.equal(rpmErr.isDailyQuota, false);
    assert.equal(rpmErr.retryDelaySeconds, 8);

    const authErr = parseGeminiErrorInfo('403 PERMISSION_DENIED: API_KEY_INVALID');
    assert.equal(authErr.category, 'AUTH_ERROR');

    const notFoundErr = parseGeminiErrorInfo('404 NOT_FOUND: models/bad-model is not found');
    assert.equal(notFoundErr.category, 'NOT_FOUND');

    const transientErr = parseGeminiErrorInfo('503 Service UNAVAILABLE');
    assert.equal(transientErr.category, 'TRANSIENT');
  });

  test('3. Skips cooled-down gemini-4-hydrogen and falls back straight to gemini-3.1-flash-lite', () => {
    const fakeKey = 'AIzaSyTestKey12345678';
    const baseTime = 1_700_000_000_000;
    const plan = [
      { model: 'gemini-4-hydrogen' },
      { model: 'gemini-3.1-flash-lite' },
    ];

    assert.deepEqual(
      getGeminiModelFallbackPlan(fakeKey, plan, baseTime).map((p) => p.model),
      ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']
    );

    markGeminiModelCooldown(fakeKey, 'gemini-4-hydrogen', 57270, baseTime);
    assert.equal(isGeminiModelInCooldown(fakeKey, 'gemini-4-hydrogen', baseTime + 60_000), true);
    assert.equal(isGeminiModelInCooldown(fakeKey, 'gemini-3.1-flash-lite', baseTime + 60_000), false);

    assert.deepEqual(
      getGeminiModelFallbackPlan(fakeKey, plan, baseTime + 60_000).map((p) => p.model),
      ['gemini-3.1-flash-lite']
    );

    // After 24h cap elapses, cooldown expires cleanly
    assert.equal(isGeminiModelInCooldown(fakeKey, 'gemini-4-hydrogen', baseTime + 24 * 3600 * 1000 + 1), false);
  });

  test('4. Vision parser and LLM adapter never pass deprecated temperature parameter to gemini-4-* models', () => {
    const visionSrc = fs.readFileSync(path.resolve('src/server/vision-document-parser.ts'), 'utf-8');
    const geminiVisionBlock = visionSrc.slice(
      visionSrc.indexOf('async function callGeminiVision'),
      visionSrc.indexOf('export async function parseDocumentWithVision')
    );
    assert.equal(
      geminiVisionBlock.includes('temperature'),
      false,
      'callGeminiVision must not pass deprecated temperature sampling parameter to Gemini 4/3 models'
    );
    assert.ok(
      geminiVisionBlock.includes('callGeminiGenerateContentWithFallback'),
      'callGeminiVision must route through shared fallback helper'
    );
  });
});
