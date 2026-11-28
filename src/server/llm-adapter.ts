import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export type QwenModelProfileId = 'qwen-0.5b' | 'qwen-4b';

export interface QwenModelOption {
  id: QwenModelProfileId;
  name: string;
  label_ar: string;
  short_label_ar: string;
  badge_ar: string;
  description_ar: string;
  model_id: string;
  ollama_tag: string;
   ollama_command: string;
  speed_tier: 'FAST' | 'DEEP';
  accuracy_tier: 'STANDARD' | 'HIGH_PRECISION';
  rag_top_k: number;
  temperature: number;
  max_tokens: number;
}

export const QWEN_MODEL_OPTIONS: Record<QwenModelProfileId, QwenModelOption> = {
  'qwen-0.5b': {
    id: 'qwen-0.5b',
    name: 'سريع',
    label_ar: 'سريع',
    short_label_ar: 'سريع',
    badge_ar: '⚡ سريع',
    description_ar: 'استجابة فورية للأسئلة المباشرة وتلخيص الملفات واستكشاف البيانات.',
    model_id: process.env.QWEN_FAST_MODEL || 'qwen3:1.7b',
    ollama_tag: 'qwen3:1.7b',
    ollama_command: 'ollama run qwen3:1.7b',
    speed_tier: 'FAST',
    accuracy_tier: 'STANDARD',
    rag_top_k: 12,
    temperature: 0.15,
    max_tokens: 4096,
  },
  'qwen-4b': {
    id: 'qwen-4b',
    name: 'دقيق',
    label_ar: 'دقيق',
    short_label_ar: 'دقيق',
    badge_ar: '🎯 دقيق',
    description_ar: 'دقة فائقة لتحليل المستندات المعقدة والجداول، وبناء مصفوفة RCSA الشاملة وربط تصنيفات L1/L2/L3 وESG.',
    model_id: process.env.QWEN_ACCURATE_MODEL || 'qwen3.5:4b',
    ollama_tag: 'qwen3.5:4b',
    ollama_command: 'ollama run qwen3.5:4b',
    speed_tier: 'DEEP',
    accuracy_tier: 'HIGH_PRECISION',
    rag_top_k: 20,
    temperature: 0.1,
    max_tokens: 6144,
  },
};

export function resolveQwenModelProfile(profileId?: string | null): QwenModelOption {
  const raw = (profileId || process.env.LLM_MODEL || '').trim().toLowerCase();
  if (
    raw === 'qwen-0.5b' ||
    raw === 'qwen3:1.7b' ||
    raw === 'qwen3 1.7b' ||
    raw === 'ollama run qwen3:1.7b' ||
    raw === 'ollama run qwen3 1.7b' ||
    raw === 'qwen2.5:1.5b' ||
    raw === 'qwen2.5:0.5b' ||
    raw === 'qwen 2.5 0.5b' ||
    raw === '0.5b' ||
    raw === '1.7b' ||
    raw === 'fast' ||
    raw === 'سريع'
  ) {
    return QWEN_MODEL_OPTIONS['qwen-0.5b'];
  }
  if (
    raw === 'qwen-4b' ||
    raw === 'qwen3.5:4b' ||
    raw === 'qwen3.5 4b' ||
    raw === 'ollama run qwen3.5 4b' ||
    raw === 'ollama run qwen3.5:4b' ||
    raw === 'qwen3:8b' ||
    raw === 'aya-expanse:8b' ||
    raw === 'qwen2.5:7b' ||
    raw === 'deepseek-r1:8b' ||
    raw === 'qwen3:4b' ||
    raw === 'qwen 3 4b' ||
    raw === '4b' ||
    raw === '8b' ||
    raw === 'accurate' ||
    raw === 'دقيق'
  ) {
    return QWEN_MODEL_OPTIONS['qwen-4b'];
  }
  return QWEN_MODEL_OPTIONS['qwen-4b'];
}

/**
 * Resiliently parse JSON emitted by local or cloud LLMs (handles markdown fences, surrounding prose, and trailing commas).
 */
export function parseResilientLlmJson(rawText: string): any | null {
  if (!rawText || !rawText.trim()) return null;
  let cleaned = rawText.trim();
  // Strip <think>...</think> blocks emitted by reasoning models (e.g. Qwen3 / DeepSeek-R1)
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  // Strip markdown ```json ... ``` fences
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }
  const normalized = cleaned.replace(/,\s*([\]}])/g, '$1');
  try {
    return JSON.parse(normalized);
  } catch {
    // Try extracting the outermost JSON object or array in order of earliest appearance
    const firstBracket = normalized.indexOf('[');
    const lastBracket = normalized.lastIndexOf(']');
    const firstBrace = normalized.indexOf('{');
    const lastBrace = normalized.lastIndexOf('}');

    const candidateEntries: Array<{ start: number; text: string }> = [];
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidateEntries.push({ start: firstBrace, text: normalized.slice(firstBrace, lastBrace + 1) });
    }
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      candidateEntries.push({ start: firstBracket, text: normalized.slice(firstBracket, lastBracket + 1) });
    }
    candidateEntries.sort((a, b) => a.start - b.start);

    for (const entry of candidateEntries) {
      const noTrailingCommas = entry.text.replace(/,\s*([\]}])/g, '$1');
      try {
        return JSON.parse(noTrailingCommas);
      } catch {
        // continue
      }
    }
    return null;
  }
}

/**
 * Hard Guarantee (README §Hard guarantees):
 * "The LLM can never supply ratings, RRF, effectiveness, status or approvals (fields stripped + logged; engines own them)."
 */
const FORBIDDEN_LLM_SUPPLIED_FIELDS = new Set([
  'inherent_rating',
  'inherent_risk_rating',
  'residual_rating',
  'residual_risk_rating',
  'rrf',
  'control_rrf',
  'effective_max_rrf',
  'control_effectiveness',
  'effectiveness_score',
  'status',
  'approval_status',
  'approved_by',
  'approved_at',
  'finalized_by',
  'finalized_at',
]);

export function stripForbiddenLlmFields<T extends Record<string, any>>(
  candidate: T
): { sanitized: T; strippedFields: string[] } {
  if (!candidate || typeof candidate !== 'object') {
    return { sanitized: candidate, strippedFields: [] };
  }
  const copy: Record<string, any> = { ...candidate };
  const strippedFields: string[] = [];

  for (const key of Object.keys(copy)) {
    if (FORBIDDEN_LLM_SUPPLIED_FIELDS.has(key.toLowerCase())) {
      strippedFields.push(key);
      delete copy[key];
    }
  }

  if (Array.isArray(copy.controls)) {
    copy.controls = copy.controls.map((ctrl: any) => {
      if (!ctrl || typeof ctrl !== 'object') return ctrl;
      const ctrlCopy = { ...ctrl };
      for (const k of ['rrf', 'control_rrf', 'effectiveness_score', 'residual_rating', 'status', 'approved_by']) {
        if (k in ctrlCopy) {
          strippedFields.push(`controls.${k}`);
          delete ctrlCopy[k];
        }
      }
      return ctrlCopy;
    });
  }

  return { sanitized: copy as T, strippedFields };
}

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type GeminiErrorCategory =
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMIT'
  | 'AUTH_ERROR'
  | 'NOT_FOUND'
  | 'TRANSIENT'
  | 'UNKNOWN';

export interface ParsedGeminiErrorInfo {
  category: GeminiErrorCategory;
  isDailyQuota: boolean;
  retryDelaySeconds: number;
  conciseMessage: string;
}

/**
 * Parse Google GenAI error payloads cleanly without leaking massive raw JSON blobs.
 */
export function parseGeminiErrorInfo(errOrMessage: unknown): ParsedGeminiErrorInfo {
  const raw =
    typeof errOrMessage === 'string'
      ? errOrMessage
      : String((errOrMessage as any)?.message || errOrMessage || 'Gemini request failed');

  const is429 =
    /\b429\b/.test(raw) || /RESOURCE_EXHAUSTED/i.test(raw) || /quota exceeded/i.test(raw);
  const isDailyQuota =
    is429 &&
    (/PerDay/i.test(raw) ||
      /requests per day/i.test(raw) ||
      /GenerateRequestsPerDay/i.test(raw));

  let retryDelaySeconds = 0;
  const retrySecMatch = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (retrySecMatch) {
    retryDelaySeconds = Number(retrySecMatch[1]) || 0;
  } else {
    const humanRetryMatch = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
    if (humanRetryMatch) {
      const h = Number(humanRetryMatch[1] || 0);
      const m = Number(humanRetryMatch[2] || 0);
      const s = Math.ceil(Number(humanRetryMatch[3] || 0));
      retryDelaySeconds = h * 3600 + m * 60 + s;
    }
  }

  if (is429) {
    const effectiveDaily = isDailyQuota || retryDelaySeconds >= 60;
    const effectiveDelay =
      retryDelaySeconds > 0 ? retryDelaySeconds : effectiveDaily ? 3600 : 15;
    return {
      category: effectiveDaily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMIT',
      isDailyQuota: effectiveDaily,
      retryDelaySeconds: effectiveDelay,
      conciseMessage: effectiveDaily
        ? 'Gemini API daily free-tier quota exceeded (429 RESOURCE_EXHAUSTED).'
        : 'Gemini API short-term rate limit reached (429).',
    };
  }

  if (
    /PERMISSION_DENIED/i.test(raw) ||
    /API_KEY_INVALID/i.test(raw) ||
    /\b403\b/.test(raw) ||
    /API key not valid/i.test(raw)
  ) {
    return {
      category: 'AUTH_ERROR',
      isDailyQuota: false,
      retryDelaySeconds: 0,
      conciseMessage: 'Gemini API key invalid or permission denied.',
    };
  }

  if (/NOT_FOUND/i.test(raw) || /\b404\b/.test(raw)) {
    return {
      category: 'NOT_FOUND',
      isDailyQuota: false,
      retryDelaySeconds: 0,
      conciseMessage: 'Requested Gemini model not found or unsupported.',
    };
  }

  if (/\b(503|500|UNAVAILABLE|DEADLINE_EXCEEDED|ECONNRESET|ETIMEDOUT|fetch failed)\b/i.test(raw)) {
    return {
      category: 'TRANSIENT',
      isDailyQuota: false,
      retryDelaySeconds: 1,
      conciseMessage: 'Temporary Gemini service unavailability.',
    };
  }

  return {
    category: 'UNKNOWN',
    isDailyQuota: false,
    retryDelaySeconds: 0,
    conciseMessage: raw.slice(0, 240),
  };
}

// Per-key, per-model cooldown timestamps so exhausted free-tier models are skipped cleanly
const geminiModelCooldownUntil = new Map<string, number>();

function geminiCooldownKey(apiKey: string, model: string): string {
  const keyTag = apiKey.slice(-8) || 'nokey';
  return `${keyTag}:${model}`;
}

export function isGeminiModelInCooldown(apiKey: string, model: string, nowMs = Date.now()): boolean {
  const until = geminiModelCooldownUntil.get(geminiCooldownKey(apiKey, model));
  if (!until) return false;
  if (nowMs >= until) {
    geminiModelCooldownUntil.delete(geminiCooldownKey(apiKey, model));
    return false;
  }
  return true;
}

export function markGeminiModelCooldown(
  apiKey: string,
  model: string,
  seconds: number,
  nowMs = Date.now()
): void {
  const boundedSeconds = Math.max(1, Math.min(seconds, 24 * 3600));
  geminiModelCooldownUntil.set(
    geminiCooldownKey(apiKey, model),
    nowMs + boundedSeconds * 1000
  );
}

export function resetGeminiCooldownsForTest(): void {
  geminiModelCooldownUntil.clear();
  lastGeminiDiagnostic = null;
}

export function getGeminiModelFallbackPlan<T extends { model: string }>(
  apiKey: string,
  candidates: T[],
  nowMs = Date.now()
): T[] {
  const active = candidates.filter((c) => !isGeminiModelInCooldown(apiKey, c.model, nowMs));
  return active;
}

let lastGeminiDiagnostic: {
  at: string;
  model: string;
  code?: 'LLM_QUOTA_EXCEEDED' | 'LLM_API_KEY_ERROR' | 'LLM_UNAVAILABLE';
  retryAfterSeconds?: number;
  error: string;
  attempts?: Array<{ model: string; error: string }>;
} | null = null;

function getServerGeminiApiKey(): string | undefined {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    '';
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Gemini `generateContent` requires contents to start with `user` and strictly alternate `user` <-> `model`.
 */
function normalizeGeminiDialogueTurns(
  messages: LlmChatMessage[]
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const raw = messages
    .filter((m) => m.role !== 'system' && m.content && m.content.trim().length > 0)
    .map((m) => ({
      role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      text: m.content.trim(),
    }));

  const merged: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const item of raw) {
    if (merged.length === 0 && item.role === 'model') {
      // Drop orphan leading assistant turns so the first turn is always 'user'
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && prev.role === item.role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${item.text}`;
    } else {
      merged.push({ role: item.role, parts: [{ text: item.text }] });
    }
  }

  if (merged.length === 0) {
    return [{ role: 'user', parts: [{ text: 'مرحباً' }] }];
  }
  return merged;
}

export interface LlmConfigStatus {
  isConfigured: boolean;
  geminiConfigured?: boolean;
  lastGeminiDiagnostic?: {
    at: string;
    model: string;
    code?: 'LLM_QUOTA_EXCEEDED' | 'LLM_API_KEY_ERROR' | 'LLM_UNAVAILABLE';
    retryAfterSeconds?: number;
    error: string;
    attempts?: Array<{ model: string; error: string }>;
  } | null;
  provider: string;
  baseUrl?: string;
  modelName?: string;
  hasApiKey: boolean;
  selectedProfile: QwenModelProfileId;
  selectedModel: QwenModelOption;
  availableModels: QwenModelOption[];
  ragStatus: 'ACTIVE';
}

export function getLlmConfigStatus(profileId?: string | null): LlmConfigStatus {
  const provider = process.env.MODEL_PROVIDER || 'openai_compatible';
  const baseUrl =
    process.env.LLM_API_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    process.env.OLLAMA_BASE_URL ||
    process.env.OPENAI_API_BASE;
  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  const geminiKey = getServerGeminiApiKey();
  const selectedModel = resolveQwenModelProfile(profileId);
  const modelName =
    process.env.LLM_MODEL_NAME ||
    process.env.OPENAI_MODEL_NAME ||
    (profileId ? selectedModel.ollama_tag : process.env.LLM_MODEL || selectedModel.ollama_tag);

  const isConfigured = Boolean(baseUrl && baseUrl.trim().length > 0);

  return {
    isConfigured,
    geminiConfigured: Boolean(geminiKey),
    lastGeminiDiagnostic,
    provider,
    baseUrl: baseUrl || undefined,
    modelName,
    hasApiKey: Boolean(apiKey || geminiKey),
    selectedProfile: selectedModel.id,
    selectedModel,
    availableModels: [QWEN_MODEL_OPTIONS['qwen-0.5b'], QWEN_MODEL_OPTIONS['qwen-4b']],
    ragStatus: 'ACTIVE',
  };
}

export async function generateLlmCompletion(
  messages: LlmChatMessage[],
  options?: {
    modelProfile?: QwenModelProfileId | string;
    temperature?: number;
    responseFormatJson?: boolean;
    timeoutMs?: number;
  }
): Promise<{
  success: boolean;
  content: string;
  modelUsed: string;
  profileId: QwenModelProfileId;
  code?: string;
  error?: string;
}> {
  const status = getLlmConfigStatus(options?.modelProfile);
  const chosenOption = status.selectedModel;

  if (!status.isConfigured || !status.baseUrl) {
    return {
      success: false,
      content: '',
      modelUsed: chosenOption.ollama_tag,
      profileId: chosenOption.id,
      code: 'LLM_NOT_CONFIGURED',
      error:
        'النموذج الذكي غير مهيأ في إعدادات الخادم (OPENAI_BASE_URL / LLM_API_BASE_URL غير محدد). يعمل النظام في الوضع الحتمي الموثق.',
    };
  }

  const cleanBase = status.baseUrl.replace(/\/+$/, '');
  const endpoint = cleanBase.endsWith('/chat/completions')
    ? cleanBase
    : `${cleanBase}/chat/completions`;
  const timeoutMs = options?.timeoutMs || (chosenOption.id === 'qwen-0.5b' ? 25000 : 45000);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const targetModelName =
    process.env.LLM_MODEL_NAME ||
    (options?.modelProfile ? chosenOption.ollama_tag : process.env.LLM_MODEL || chosenOption.ollama_tag);

  const requestBody: any = {
    model: targetModelName,
    messages,
    temperature: options?.temperature ?? chosenOption.temperature,
    max_tokens: chosenOption.max_tokens,
  };

  if (options?.responseFormatJson) {
    requestBody['response_format'] = { type: 'json_object' };
  }

  try {
    const res = await globalThis.fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      return {
        success: false,
        content: '',
        modelUsed: targetModelName,
        profileId: chosenOption.id,
        code: 'LLM_UNAVAILABLE',
        error: `استجابة خادم النموذج الذكي غير متاحة (${res.status}): ${errorText.slice(0, 120)}`,
      };
    }

    const data: any = await res.json();
    const rawContent = data.choices?.[0]?.message?.content || data.message?.content || '';
    const content = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    if (!content) {
      return {
        success: false,
        content: '',
        modelUsed: targetModelName,
        profileId: chosenOption.id,
        code: 'LLM_EMPTY_RESPONSE',
        error: 'لم يقدم النموذج الذكي استجابة نصية.',
      };
    }

    return {
      success: true,
      content,
      modelUsed: targetModelName,
      profileId: chosenOption.id,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    const isAbort = err.name === 'AbortError';
    return {
      success: false,
      content: '',
      modelUsed: targetModelName,
      profileId: chosenOption.id,
      code: isAbort ? 'LLM_TIMEOUT' : 'LLM_UNAVAILABLE',
      error: isAbort
        ? `تجاوزت الاستجابة مهلة الانتظار المحدد (${timeoutMs / 1000} ثانية).`
        : `تعذر الاتصال ببيئة استدلال النموذج الذكي (${err.message || 'خطأ شبكة'}).`,
    };
  }
}

export interface GeminiPlanStep {
  model: string;
  thinkingLevel?: ThinkingLevel;
  retryOnTransientMs?: number;
}

export interface GeminiCallResult {
  success: boolean;
  text: string;
  modelUsed?: string;
  code?: 'LLM_QUOTA_EXCEEDED' | 'LLM_API_KEY_ERROR' | 'LLM_UNAVAILABLE';
  retryAfterSeconds?: number;
  error?: string;
}

/**
 * Shared server-side Gemini caller with:
 * - Per-model daily-quota cooldown tracking (avoids hammering exhausted models with 429s)
 * - Automatic fallback from `gemini-4-hydrogen` to `gemini-3.1-flash-lite`
 * - Strict compliance with Gemini 4 SDK config rules (no deprecated sampling params)
 * - Graceful exponential backoff on transient 500/503/short-RPM errors
 */
export async function callGeminiGenerateContentWithFallback(params: {
  apiKey?: string;
  contents: any;
  systemInstruction?: string;
  responseMimeType?: string;
  responseSchema?: any;
  plans?: GeminiPlanStep[];
}): Promise<GeminiCallResult> {
  const geminiKey = (params.apiKey || getServerGeminiApiKey() || '').trim();
  if (!geminiKey || process.env.NODE_ENV === 'test') {
    return { success: false, text: '', code: 'LLM_UNAVAILABLE' };
  }

  const defaultPlans: GeminiPlanStep[] = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, retryOnTransientMs: 700 },
    { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 500 },
  ];
  const candidatePlans = params.plans && params.plans.length > 0 ? params.plans : defaultPlans;
  const activePlans = getGeminiModelFallbackPlan(geminiKey, candidatePlans);

  if (activePlans.length === 0) {
    const retryAfter = lastGeminiDiagnostic?.retryAfterSeconds || 3600;
    return {
      success: false,
      text: '',
      code: 'LLM_QUOTA_EXCEEDED',
      retryAfterSeconds: retryAfter,
      error:
        lastGeminiDiagnostic?.error ||
        'Gemini API free-tier quota exceeded. Please try again later or select a billing-enabled API key in Settings > Secrets.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey: geminiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const attemptLogs: Array<{ model: string; error: string }> = [];
  let sawQuotaExhausted = false;
  let sawAuthError = false;
  let maxRetryAfter = 0;
  let lastConciseError = '';

  const invokeOnce = async (
    plan: GeminiPlanStep
  ): Promise<{ text?: string; info?: ParsedGeminiErrorInfo }> => {
    try {
      const config: any = {};
      if (params.systemInstruction) {
        config.systemInstruction = params.systemInstruction;
      }
      if (params.responseMimeType) {
        config.responseMimeType = params.responseMimeType;
      }
      if (params.responseSchema) {
        config.responseSchema = params.responseSchema;
      }
      if (plan.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: plan.thinkingLevel };
      }

      const response = await ai.models.generateContent({
        model: plan.model,
        contents: params.contents,
        config: Object.keys(config).length > 0 ? config : undefined,
      });

      const rawPartsText =
        response?.candidates?.[0]?.content?.parts
          ?.filter((p: any) => !p.thought && typeof p.text === 'string')
          .map((p: any) => p.text)
          .join('') || '';
      const text = (response.text || rawPartsText || '').trim();
      if (text) {
        return { text };
      }
      return {
        info: {
          category: 'TRANSIENT',
          isDailyQuota: false,
          retryDelaySeconds: 1,
          conciseMessage: `Empty response from ${plan.model}`,
        },
      };
    } catch (err: any) {
      return { info: parseGeminiErrorInfo(err) };
    }
  };

  for (const plan of activePlans) {
    let outcome = await invokeOnce(plan);

    if (
      !outcome.text &&
      outcome.info &&
      (outcome.info.category === 'TRANSIENT' ||
        (outcome.info.category === 'RATE_LIMIT' && outcome.info.retryDelaySeconds <= 3)) &&
      plan.retryOnTransientMs
    ) {
      const waitMs =
        outcome.info.category === 'RATE_LIMIT'
          ? Math.min(2500, outcome.info.retryDelaySeconds * 1000)
          : plan.retryOnTransientMs;
      await new Promise((r) => setTimeout(r, waitMs));
      outcome = await invokeOnce(plan);
    }

    if (outcome.text) {
      lastGeminiDiagnostic = null;
      return {
        success: true,
        text: outcome.text,
        modelUsed: plan.model,
      };
    }

    const info = outcome.info!;
    lastConciseError = info.conciseMessage;
    attemptLogs.push({ model: plan.model, error: info.conciseMessage });

    if (info.category === 'QUOTA_EXHAUSTED' || info.category === 'RATE_LIMIT') {
      sawQuotaExhausted = true;
      maxRetryAfter = Math.max(maxRetryAfter, info.retryDelaySeconds);
      markGeminiModelCooldown(geminiKey, plan.model, info.retryDelaySeconds);
    } else if (info.category === 'AUTH_ERROR') {
      sawAuthError = true;
    } else if (info.category === 'NOT_FOUND') {
      markGeminiModelCooldown(geminiKey, plan.model, 3600);
    }
  }

  const failureCode: GeminiCallResult['code'] = sawAuthError
    ? 'LLM_API_KEY_ERROR'
    : sawQuotaExhausted
      ? 'LLM_QUOTA_EXCEEDED'
      : 'LLM_UNAVAILABLE';

  if (attemptLogs.length > 0) {
    lastGeminiDiagnostic = {
      at: new Date().toISOString(),
      model: attemptLogs[0].model,
      code: failureCode,
      retryAfterSeconds: maxRetryAfter || undefined,
      error: lastConciseError,
      attempts: attemptLogs,
    };
  }

  return {
    success: false,
    text: '',
    code: failureCode,
    retryAfterSeconds: maxRetryAfter || undefined,
    error: lastConciseError,
  };
}

/**
 * Elevated Autonomous LLM Completion for the AI Agent with full Multi-Turn Conversation Memory:
 * 1. Uses local Ollama / OpenAI-compatible server when configured and reachable.
 * 2. Falls back to server-side `@google/genai` (`gemini-4-hydrogen`, then `gemini-3.1-flash-lite`) with normalized multi-turn `contents`,
 *    giving the LLM full authority to answer both RAG-grounded and open-domain questions outside the RAG index.
 */
export async function generateAgentAutonomousCompletion(
  messages: LlmChatMessage[],
  options?: {
    modelProfile?: QwenModelProfileId | string;
    temperature?: number;
    fastGeneralChat?: boolean;
  }
): Promise<{
  success: boolean;
  content: string;
  modelUsed: string;
  profileId: QwenModelProfileId;
  code?: string;
  error?: string;
}> {
  const chosenOption = resolveQwenModelProfile(options?.modelProfile);
  const status = getLlmConfigStatus(chosenOption.id);

  if (status.isConfigured) {
    const primaryRes = await generateLlmCompletion(messages, options);
    if (primaryRes.success) {
      return primaryRes;
    }
  }

  let lastError: string | undefined;
  let lastCode: string | undefined;
  const geminiKey = getServerGeminiApiKey();
  if (geminiKey && process.env.NODE_ENV !== 'test') {
    const systemInstruction = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const dialogueTurns = normalizeGeminiDialogueTurns(messages);

    const primaryPlan: GeminiPlanStep[] = options?.fastGeneralChat
      ? [
          { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, retryOnTransientMs: 800 },
          { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 600 },
        ]
      : [
          {
            model: 'gemini-4-hydrogen',
            thinkingLevel: chosenOption.id === 'qwen-0.5b' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
            retryOnTransientMs: 800,
          },
          { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 600 },
        ];

    const geminiRes = await callGeminiGenerateContentWithFallback({
      apiKey: geminiKey,
      contents: dialogueTurns,
      systemInstruction: systemInstruction || undefined,
      plans: primaryPlan,
    });

    if (geminiRes.success && geminiRes.text) {
      return {
        success: true,
        content: geminiRes.text,
        modelUsed: geminiRes.modelUsed || 'gemini-4-hydrogen',
        profileId: chosenOption.id,
      };
    }

    lastError = geminiRes.error;
    lastCode = geminiRes.code;
  }

  return {
    success: false,
    content: '',
    modelUsed: chosenOption.ollama_tag,
    profileId: chosenOption.id,
    code: lastCode || (lastError ? 'LLM_UNAVAILABLE' : 'LLM_NOT_CONFIGURED'),
    error: lastError,
  };
}

export interface LlmExtractedControlItem {
  control_name_ar: string;
  control_type: 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE';
  automation_level: 'AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL';
  control_frequency_ar: string;
  control_owner_ar?: string;
  control_description_ar: string;
}

export interface LlmExtractedRcsaItem {
  chunk_id: string;
  process_name_ar: string;
  strategic_objective_ar: string;
  risk_title_ar: string;
  risk_description_ar: string;
  inherent_frequency_ar?: string;
  control_name_ar?: string;
  control_type?: 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE';
  automation_level?: 'AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL';
  control_frequency_ar?: string;
  control_description_ar?: string;
  controls?: LlmExtractedControlItem[];
  estimated_loss_egp?: number;
  confidence_level?: 'CONFIRMED' | 'SUSPECTED';
  confidence_score_pct?: number;
  confidence_reason_ar?: string;
}

/**
 * Use configured LLM (Ollama/OpenAI or server-side Gemini `gemini-4-hydrogen`) to extract concrete,
 * named RCSA Risks and multiple Controls directly from document chunks as structured JSON.
 * Strictly calibrated to NBE 8-Page RCSA Methodology with Few-Shot Gold Standard Guidance.
 */
export async function generateStructuredRcsaProposalsWithLlm(params: {
  unitNameAr: string;
  chunks: Array<{ chunk_id: string; doc_title_ar: string; content_text: string }>;
  maxItems: number;
  modelProfile?: QwenModelProfileId | string;
  learnedPreferencesSummary?: string;
}): Promise<LlmExtractedRcsaItem[] | null> {
  const { unitNameAr, chunks, maxItems, modelProfile, learnedPreferencesSummary } = params;
  if (!chunks || chunks.length === 0 || process.env.NODE_ENV === 'test') {
    return null;
  }

  const chosenOption = resolveQwenModelProfile(modelProfile);
  const status = getLlmConfigStatus(chosenOption.id);
  const geminiKey = getServerGeminiApiKey();
  if (!status.isConfigured && !geminiKey) {
    return null;
  }

  const systemPrompt = `أنت خبير إدارة المخاطر التشغيلية (RCSA) بالبنك الأهلي المصري.
مهمتك قراءة المقاطع النصية المرفوعة للوحدة (${unitNameAr}) بعمق واستخراج المخاطر التشغيلية الفعلية والضوابط الرقابية التفصيلية الواردة بها فقط وفقاً لمنهجية البنك الأهلي المصري المعتمدة (29 عموداً):
قواعد إلزامية صارمة:
0) الالتزام الصارم بملفات الوحدة (${unitNameAr}) فقط: استخرج كل مخاطرة وضابط حصراً من الوقائع والإجراءات والنصوص المذكورة في المقاطع النصية المقدمة أدناه لهذه الوحدة. يُمنع منعاً باتاً اختراع أي مخاطر أو أمثلة خارج النص المرفوع، ويُحظر تماماً إدراج مخاطر التحويلات أو السويفت أو الحوالات أو النوسترو أو IBAN/MT103 إلا إذا وردت صراحةً داخل نص مستندات هذه الوحدة.
1) لا تكتب أبداً أرقام الصفحات أو المقاطع (مثل "صفحة 1 • مقطع (1)") ولا اسم الملف كاسم للخطر أو الضابط.
2) صياغة المخاطرة (risk_description_ar) بأسلوب التقارير المصرفية المعتمدة بالبنك الأهلي المصري: لا تبدأ أبداً بعبارة "احتمال..."، ولا تستخدم قوالب آلية مثل "قصور أو خطأ تنفيذي في إجراء (...) فيما يتعلق بـ (...)"، بل اكتب الصياغة في جملة مصرفية واضحة ومترابطة على النمط التالي: "<الحدث التشغيلي أو القصور المحدد في التنفيذ> نتيجة <السبب المباشر الوارد بالمستند>، مما يؤدي إلى <الآثار المباشرة المالية والتشغيلية والرقابية وعلى العملاء>".
   مثال مرجعي للصياغة المعتمدة: "تأخر أو إغفال تنفيذ طلبات الاستفسار أو المرتجعات أو التعديلات الواردة ضمن المهلة المحددة نتيجة عدم متابعة التنبيهات اليومية، مما يؤدي إلى تكبد غرامات تأخير وتأثر جودة الخدمة وشكاوى العملاء."
   مثال مرجعي ثانٍ: "إدخال بيانات غير صحيحة أو تمرير قيد مالي غير مطابق نتيجة القصور في المراجعة المزدوجة أو تجاوز التحقق، مما يؤدي إلى خسائر مالية محتملة وفروقات تسوية وملاحظات تفتيشية."
3) الأهداف الاستراتيجية (strategic_objective_ar): اختر حصراً أحد الأهداف الخمسة المعتمدة للبنك الأهلي المصري فقط:
   - التركيز على العملاء و تعظيم الأرباح
   - التحول الرقمي و تفعيل الذكاء الاصطناعي
   - النمو المربح و المستدام
   - الكفاءة و الامان والمرونة
   - الشمول المالي
4) نص الضابط الرقابي (control_description_ar): اكتب الإجراء الرقابي العملي فقط كما يطبق ميدانياً، واحذف تماماً آلية أو نوع الضابط من داخل النص (ممنوع كتابة "ضابط رقابي وقائي - آلي" أو "Semi-Automated" داخل النص).
5) دورية الضابط الرقابي (control_frequency_ar): اختر حصراً من القائمة الرسمية للبنك (ممنوع استخدام Per Transaction أو Per Event):
   - Multiple times a day (عدة مرات في اليوم)
   - Daily (يومياً)
   - Weekly (أسبوعياً)
   - Monthly (شهرياً)
   - Quarterly (ربع سنوي)
   - Annually (سنوي)
   - Ad-hoc (وفقاً والحالة)
6) استخرج عدة ضوابط رقابية (2 إلى 3 ضوابط مميزة ومتكاملة: مانعة وكاشفة) لكل مخاطرة في مصفوفة controls.
7) عدد مرات حدوث المخاطرة (inherent_frequency_ar): نوّع التكرار منطقياً حسب حجم النشاط (مرة كل سنتان / مرة واحدة كل سنة / مرة واحدة كل نصف سنة / مرة واحدة كل ربع سنة / مرة واحدة كل شهر) ولا تجعلها كلها سنوياً.
8) الأثر المالي الفردي المرجعي (estimated_loss_egp): إن ورد رقم خسارة فعلية بالمستند فاستخدمه، وإن لم يرد اختر حصراً من القيم المرجعية الـ 5 المعتمدة بمنهجية البنك فقط: 50000 أو 151000 أو 501000 أو 1501000 أو 3001000 (ممنوع استخدام 250000).
9) تصنيف بازل الرسمي المستوى الأول (Level 1 — عمود AD بالقالب المعتمد): التزم بالمسميات الرسمية الحرفية التالية فقط لعمود AD:
   - _1_احتيال داخلي
   - _2_احتيال خارجي
   - _3_وسائل الاحتيال على بطاقات الائتمان
   - _4_ممارسات العمالة وأمن مواقع العمل
   - _5_ عملاء و منتجات
   - _6_أضرار الأصول المادية
   - _7_تعطل العمل وفشل النظام
   - _8_تنفيذ وتوصيل وإدارة العمليات
10) مصفوفة تقييم الأثر غير المالي (NFI - شريحة 4 بمنهجية البنك):
   - تقديم الخدمة: L (عطل داخلي بسيط دون تأثير على العملاء) | M (اضطراب طفيف بمستوى الخدمة لبعض العملاء) | H (تعطل جزئي بخط أعمال/خدمة رئيسية) | VH (تعطل شامل لوظيفة جوهرية > يوم) | C (فقدان قدرة تقديم الخدمة لأجل غير مسمى).
   - السمعة والعملاء: L (شكاوى محدودة تعالج فوراً) | M (تغطية سلبية محلية محدودة/فقدان عملاء محدودين) | H (انتقاد إعلامي محلي مستمر أو فقدان شريحة مهمة) | VH (تغطية سلبية واسعة وفقدان كبير للعملاء) | C (انهيار ثقة الجمهور وتدخل قيادي/إعلامي واسع).
   - الجهات الرقابية: L (ملاحظات تفتيش داخلي بسيطة) | M (مخالفات محدودة لإجراءات/سياسات وتوصيات تفتيشية) | H (مخالفات جسيمة وعقوبات مالية/إشرافية من الجهة الرقابية) | VH (تحذيرات رسمية وتغليظ إشرافي على البنك) | C (تهديد للترخيص أو فرض قيود رقابية شاملة).
   - الإجراءات القضائية: استخدم "-" (لا يوجد تعرض لإجراءات قضائية) إذا لم يكن هناك دعاوى أو نزاع قضائي مباشر (مثل أخطاء تشغيلية داخلية مغطاة بنماذج معتمدة)، ولا تقيّم القانوني L تلقائياً إلا عند وجود خطر تعاقدي/قضائي حقيقي (L/M/H/VH/C).
   - قاعدة التجميع الحاكمة: * يتم الاعتماد على التأثير الأعلى تقييماً وفقاً ومبدأ الأكثر تحوطاً.
11) مخاطرة رئيسية (Key Risk) ومصفوفة القبول:
   - تُصنّف المخاطرة كمخاطرة رئيسية (YES) وفق المعايير الثلاثة المعتمدة: (1) وقوعها في المنطقة الحرجة بمصفوفة المخاطر 5×5، أو (2) كونها من المخاطر الأكثر تكرارية أو ذات التأثير المالي الكبير (H/VH/C)، أو (3) أن يؤدي فشل أو عدم تطبيق ضوابطها الرئيسية (Key Controls) إلى خسائر مالية كبيرة (High Severity) أو أثر غير مالي H/VH/C.
   - إذا كانت جميع الضوابط "ضابط رقابي فعال" والخطر المتبقي مقبولاً، يكون التصنيف الفئة (1) مخاطرة مقبولة / ضوابط رقابية كافية بدون إجراء تصحيحي، وإذا احتاج الضابط للتطوير فاستخدم الصياغة الحرفية "ضابط رقابي يحتاج الى التطوير".
12) الاستدامة (ESG - وثيقة أمثلة ESG وكتالوج CBE): لا تجعل التصنيف G بشكل تلقائي؛ ميّز بدقة بين البيئية (E: تعطل النظم/الكوارث/الأوبئة/إدارة المرافق والبيئة)، والاجتماعية (S: طلبات وشكاوى العملاء/سرية البيانات/البطاقات/السلامة المهنية/خدمة المتعاملين)، والحوكمة (G: المطابقات المحاسبية/الامتثال وAML/الاحتيال الداخلي/دقة التقارير الرقابية والصلاحيات).
13) الشمولية وعدم الاختصار وتحديد نسبة التأكد (Confidence Scoring):
   - استخرج كافة المخاطر الموجودة في كل مقطع وإجراء وجدول (المخاطر المؤكدة والمباشرة "CONFIRMED" بنسبة 75-98%، وكذلك المخاطر المشتبه فيها أو غير المباشرة والمستنبطة من الثغرات الرقابية أو الخطوات اليدوية أو المهل الزمنية "SUSPECTED" بنسبة 45-74%). لا تدمج إجراءات مختلفة في مخاطرة واحدة ولا تختصر 8 إجراءات إلى 4؛ أخرج مخاطرة مستقلة لكل إجراء أو فجوة جوهرية.
   - حدد لكل مخاطرة: confidence_level ("CONFIRMED" أو "SUSPECTED")، و confidence_score_pct (رقم صحيح من 45 إلى 98)، و confidence_reason_ar (سبب مختصر يوضح هل هي موثقة صراحةً أم مشتبه بها نتيجة ثغرة أو إشارة ضمنية).

هيكل JSON المطلوب (التزم بالبنية فقط واستخرج كل القيم من نص المقطع المرفوع لوحدة ${unitNameAr} دون نسخ أي أمثلة خارجية):
{
  "chunk_id": "<نفس معرف chunk_id الوارد مع المقطع>",
  "process_name_ar": "<اسم العملية أو الإجراء المستخرج مباشرة من المقطع المرفوع>",
  "strategic_objective_ar": "<أحد الأهداف الخمسة المعتمدة أعلاه>",
  "risk_title_ar": "<عنوان محدد للخطر التشغيلي الوارد في نفس المقطع>",
  "risk_description_ar": "<الحدث التشغيلي الفعلي من المقطع + السبب + الأثر المترتب دون البدء بكلمة احتمال>",
  "inherent_frequency_ar": "مرة واحدة كل سنة",
  "estimated_loss_egp": 151000,
  "confidence_level": "CONFIRMED",
  "confidence_score_pct": 90,
  "confidence_reason_ar": "موثقة صراحةً ضمن بنود الإجراءات والضوابط الرقابية في المستند المرفوع.",
  "controls": [
    {
      "control_name_ar": "<اسم الضابط الوقائي المستخرج من المقطع>",
      "control_type": "PREVENTIVE",
      "automation_level": "AUTOMATED",
      "control_frequency_ar": "Daily",
      "control_owner_ar": "<المسؤول أو الجهة المالكة للضابط من المستند>",
      "control_description_ar": "<وصف الإجراء الرقابي العملي من المقطع بدون ذكر نوعه أو آليته داخل النص>"
    },
    {
      "control_name_ar": "<اسم الضابط الكاشف أو التكميلي من المقطع>",
      "control_type": "DETECTIVE",
      "automation_level": "SEMI_AUTOMATED",
      "control_frequency_ar": "Daily",
      "control_owner_ar": "السلطة الإشرافية",
      "control_description_ar": "<وصف إجراء المتابعة أو المراجعة الدورية المرتبط بنفس العملية>"
    }
  ]
}${learnedPreferencesSummary ? `\n\nتعديلات وتفضيلات سابقة معتمدة من المستخدمين لهذه الوحدة (التزم بها دون مخالفة المنهجية):\n${learnedPreferencesSummary}` : ''}`;

  const chunksBlock = chunks
    .map(
      (c, idx) =>
        `[${idx + 1}] chunk_id=${c.chunk_id} | المصدر=${c.doc_title_ar}\n${c.content_text.slice(0, 2200)}`
    )
    .join('\n\n---\n\n');

  const userPrompt = `استخرج جميع المخاطر التشغيلية (سواء المؤكدة CONFIRMED أو المشتبه فيها SUSPECTED) بحد أقصى (${maxItems}) مخاطرة شاملة وضوابطها من كل المقاطع التالية لوحدة (${unitNameAr}) فقط (وإذا احتوى المقطع الواحد على عدة إجراءات أو بنود أو صفوف جدول متميزة، استخرج خطراً مستقلاً لكل بند بنفس chunk_id ولا تدمجها أو تختصرها):\n\n${chunksBlock}`;

  if (status.isConfigured) {
    try {
      const jsonRes = await generateLlmCompletion(
        [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `${userPrompt}\n\nأعد النتيجة بصيغة JSON object يحتوي على مفتاح "items" كمصفوفة بهذه الحقول فقط: chunk_id, process_name_ar, strategic_objective_ar, risk_title_ar, risk_description_ar, inherent_frequency_ar, estimated_loss_egp, confidence_level [CONFIRMED|SUSPECTED], confidence_score_pct [45-98], confidence_reason_ar, controls (مصفوفة من 2-3 ضوابط لكل منها: control_name_ar, control_type [PREVENTIVE|DETECTIVE|CORRECTIVE], automation_level [AUTOMATED|SEMI_AUTOMATED|MANUAL], control_frequency_ar, control_owner_ar, control_description_ar).`,
          },
        ],
        { modelProfile: chosenOption.id, responseFormatJson: true, timeoutMs: 55000 }
      );
      if (jsonRes.success && jsonRes.content) {
        const parsed = parseResilientLlmJson(jsonRes.content);
        const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
        if (items && items.length > 0) return items;
      }
    } catch {
      // Fall through to Gemini or deterministic extractor
    }
  }

  if (geminiKey && geminiKey.trim().length > 0) {
    const geminiRes = await callGeminiGenerateContentWithFallback({
      apiKey: geminiKey,
      contents: userPrompt,
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            chunk_id: { type: Type.STRING },
            process_name_ar: { type: Type.STRING },
            strategic_objective_ar: { type: Type.STRING },
            risk_title_ar: { type: Type.STRING },
            risk_description_ar: { type: Type.STRING },
            inherent_frequency_ar: { type: Type.STRING },
            estimated_loss_egp: { type: Type.NUMBER },
            confidence_level: { type: Type.STRING },
            confidence_score_pct: { type: Type.NUMBER },
            confidence_reason_ar: { type: Type.STRING },
            controls: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  control_name_ar: { type: Type.STRING },
                  control_type: { type: Type.STRING },
                  automation_level: { type: Type.STRING },
                  control_frequency_ar: { type: Type.STRING },
                  control_owner_ar: { type: Type.STRING },
                  control_description_ar: { type: Type.STRING },
                },
                required: [
                  'control_name_ar',
                  'control_type',
                  'automation_level',
                  'control_frequency_ar',
                  'control_description_ar',
                ],
              },
            },
          },
          required: [
            'chunk_id',
            'process_name_ar',
            'strategic_objective_ar',
            'risk_title_ar',
            'risk_description_ar',
            'confidence_level',
            'confidence_score_pct',
            'controls',
          ],
        },
      },
      plans: [
        {
          model: 'gemini-4-hydrogen',
          thinkingLevel: chosenOption.id === 'qwen-0.5b' ? ThinkingLevel.LOW : ThinkingLevel.HIGH,
          retryOnTransientMs: 700,
        },
        { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 500 },
      ],
    });
    if (geminiRes.success && geminiRes.text) {
      const parsed = parseResilientLlmJson(geminiRes.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  }

  return null;
}

export interface ProposalQaCritique {
  qa_passed: boolean;
  qa_score_pct: number;
  checked_rules_count: number;
  passed_rules_count: number;
  auto_repaired_issues: string[];
  warnings: string[];
  loss_calibration_alert?: string;
}

const VALID_STRATEGIC_OBJECTIVES_SET = new Set([
  'التركيز على العملاء و تعظيم الأرباح',
  'التحول الرقمي و تفعيل الذكاء الاصطناعي',
  'النمو المربح و المستدام',
  'الكفاءة و الامان والمرونة',
  'الشمول المالي',
]);

function qaStripLocationNoise(text: string): string {
  if (!text) return '';
  return text
    .replace(/صفحة\s*\d+\s*[•·\-–—|]*\s*مقطع\s*\(\s*\d+\s*\)\s*:?\s*/gi, '')
    .replace(/مقطع\s*(?:رقم)?\s*\(?\d+\)?\s*:?\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function qaStripMechanismLeakage(text: string): string {
  if (!text) return '';
  return text
    .replace(/ضابط\s+رقابي\s+(?:وقائي|مانع|كاشف|تصحيحي)\s*[-–—:]*\s*(?:آلي|الي|شبه آلي|نصف آلي|يدوي)?\s*[:\-–—]?\s*/gi, '')
    .replace(/\((?:Preventive|Detective|Corrective|Automated|Semi-Automated|Manual)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Self-Critique QA Evaluator Pass (NBE 8-Page Methodology Compliance & Loss Calibration):
 * Audits and auto-repairs extracted RCSA risk/control fields before presenting to the Maker,
 * while strictly keeping ratings, RRF, and approvals under deterministic Python engine ownership.
 */
export function evaluateAndRefineRcsaProposalQa<T extends Record<string, any>>(
  proposalData: T,
  context?: { historicalMaxLossEgp?: number; incidentSummaryAr?: string }
): T & { qa_critique: ProposalQaCritique } {
  const repaired: Record<string, any> = { ...proposalData };
  const autoRepairedIssues: string[] = [];
  const warnings: string[] = [];
  let checkedRules = 0;
  let passedRules = 0;

  // Rule 1: No "احتمال..." prefix & repair robotic wrapper phrasing in risk description
  checkedRules++;
  let rawDesc = String(repaired.description_ar || repaired.risk_description || '').trim();
  if (/^(?:احتمال|احتمالية)\s+/i.test(rawDesc)) {
    rawDesc = rawDesc.replace(/^(?:احتمال|احتمالية)\s+/i, '').trim();
    repaired.description_ar = rawDesc;
    autoRepairedIssues.push('إزالة كلمة "احتمال" من بداية وصف المخاطرة لصياغة الحدث التشغيلي مباشرة.');
  }
  const roboticWrapperMatch = rawDesc.match(
    /^قصور\s+أو\s+خطأ\s+تنفيذي\s+في\s+إجراء\s*\(([^)]+)\)\s*فيما\s+يتعلق\s+بـ\s*\(([^)]+)\)\s*(.*)$/i
  );
  if (roboticWrapperMatch) {
    const procPart = roboticWrapperMatch[1].trim();
    const causePart = roboticWrapperMatch[2].trim();
    const tailPart = roboticWrapperMatch[3].trim() || '، مما يؤدي إلى تعثر انتظام الخدمة وخسائر مالية محتملة وملاحظات رقابية.';
    repaired.description_ar = `أخطاء أو قصور في (${procPart}) نتيجة ${causePart}${tailPart.startsWith('،') ? '' : ' '}${tailPart}`;
    autoRepairedIssues.push('تحويل الصياغة الآلية للمخاطرة إلى صياغة مصرفية معتمدة وفق منهجية البنك.');
  } else if (/^حدوث\s+أخطاء\s+تشغيلية\s+أو\s+تأخر\s+في\s+تنفيذ\s+/i.test(rawDesc)) {
    repaired.description_ar = rawDesc
      .replace(/^حدوث\s+أخطاء\s+تشغيلية\s+أو\s+تأخر\s+في\s+تنفيذ\s+/i, 'أخطاء أو قصور في ')
      .replace(/\.\s*،/g, '،');
    autoRepairedIssues.push('استبدال البداية النمطية المكررة بصياغة مصرفية مباشرة.');
  }
  passedRules++;

  // Rule 2: No PDF page/chunk location markers leaked into titles, process, or descriptions
  checkedRules++;
  const cleanTitle = qaStripLocationNoise(String(repaired.risk_title_ar || ''));
  const cleanProc = qaStripLocationNoise(String(repaired.process_name_ar || ''));
  if (cleanTitle !== String(repaired.risk_title_ar || '').trim()) {
    repaired.risk_title_ar = cleanTitle || repaired.risk_title_ar;
    autoRepairedIssues.push('تنظيف مسمى الخطر من إشارات أرقام الصفحات والمقاطع.');
  }
  if (cleanProc !== String(repaired.process_name_ar || '').trim()) {
    repaired.process_name_ar = cleanProc || repaired.process_name_ar;
    autoRepairedIssues.push('تنظيف اسم العملية من علامات المقاطع النصية.');
  }
  passedRules++;

  // Rule 3: Cause + Event + Impact completeness in risk description
  checkedRules++;
  const activeDesc = String(repaired.description_ar || '');
  const hasCauseOrImpact =
    /(نتيجة|بسبب|إثر|مما يؤدي|يؤدي إلى|خسائر|غرامات|تأثر|مخالفات|تعطل|ارتداد)/.test(activeDesc) ||
    activeDesc.length >= 65;
  if (hasCauseOrImpact) {
    passedRules++;
  } else {
    warnings.push('يفضل توضيح السبب التشغيلي والأثر المترتب على المخاطرة بشكل أكثر تفصيلاً.');
  }

  // Rule 4: Strategic Objective strictly belongs to NBE 5 official objectives
  checkedRules++;
  const obj = String(repaired.strategic_objective_ar || '').trim();
  if (!VALID_STRATEGIC_OBJECTIVES_SET.has(obj)) {
    repaired.strategic_objective_ar = 'الكفاءة و الامان والمرونة';
    autoRepairedIssues.push('ضبط الهدف الاستراتيجي ليطابق قائمة الأهداف الخمسة المعتمدة بمنهجية البنك.');
  }
  passedRules++;

  // Rule 5: Controls present & clean of mechanism/type leakage + valid NBE frequency (not Per Transaction)
  checkedRules++;
  const controls: any[] = Array.isArray(repaired.controls) ? repaired.controls : [];
  if (controls.length > 0) {
    repaired.controls = controls.map((c) => {
      const nextC = { ...c };
      const origDesc = String(nextC.description_ar || nextC.control_description || '');
      const cleanedCtrlDesc = qaStripMechanismLeakage(qaStripLocationNoise(origDesc));
      if (cleanedCtrlDesc !== origDesc.trim()) {
        nextC.description_ar = cleanedCtrlDesc || origDesc;
        autoRepairedIssues.push('إزالة تسميات النوع والآلية من داخل نص الضابط الرقابي التزاماً بقواعد العرض.');
      }
      const freqStr = String(nextC.control_frequency_raw || nextC.control_frequency || '');
      if (/per\s*transaction|per\s*event/i.test(freqStr)) {
        nextC.control_frequency_raw = 'Multiple times a day\nعدة مرات في اليوم';
        autoRepairedIssues.push('استبدال دورية الضابط غير المعتمدة (Per Transaction) بالدورية الرسمية (عدة مرات في اليوم).');
      }
      return nextC;
    });
    passedRules++;
  } else {
    warnings.push('المخاطرة لا تتضمن ضوابط رقابية مرتبطة حتى الآن.');
  }

  // Rule 6: Control design diversity (Preventive + Detective coverage)
  checkedRules++;
  const types = new Set(
    (repaired.controls || []).map((c: any) => String(c.design_classification || c.control_type || 'PREVENTIVE').toUpperCase())
  );
  if (types.size >= 2 || (repaired.controls || []).length >= 2) {
    passedRules++;
  } else {
    warnings.push('يوصى بإضافة ضابط كاشف (Detective) بجانب الضابط المانع لتحقيق تغطية رقابية متكاملة.');
  }

  // Rule 7: Historical Loss Calibration check against real unit incidents
  checkedRules++;
  let lossCalibrationAlert: string | undefined;
  const histMax = Number(context?.historicalMaxLossEgp || 0);
  const estImpact = Number(repaired.financial_impact_amount || repaired.single_incident_max_loss || 0);
  if (histMax > 0 && estImpact > 0 && estImpact < histMax * 0.75) {
    lossCalibrationAlert = `تنبيه معايرة الخسائر التاريخية: التقدير المالي الفردي (${estImpact.toLocaleString()} ج.م) أقل من أعلى خسارة فعلية مسجلة بالوحدة (${histMax.toLocaleString()} ج.م${context?.incidentSummaryAr ? ` — ${context.incidentSummaryAr}` : ''}). يُنصح بمراجعة التقدير مع المراجع المستقل.`;
    warnings.push(lossCalibrationAlert);
  } else {
    passedRules++;
  }

  // Rule 8: NBE Risk Matrix, Control Effectiveness & Acceptance Class Consistency (Client Notes 1, 2, 6)
  checkedRules++;
  const p2c = repaired.phase2c_inputs && typeof repaired.phase2c_inputs === 'object' ? { ...repaired.phase2c_inputs } : null;
  if (p2c) {
    const allControlsEffective = (repaired.controls || []).every((c: any) => {
      const eff = String(c.effectiveness_raw || 'ضابط رقابي فعال');
      return !eff.includes('تطوير') && !eff.includes('لا يوجد') && !eff.includes('ضعيف');
    });
    const resRating = String(repaired.residual_rating || 'L');
    const nfiDims = [
      p2c.nfi?.service?.rating,
      p2c.nfi?.reputation?.rating,
      p2c.nfi?.regulatory?.rating,
      p2c.nfi?.legal?.rating,
    ];
    const hasHighNfi = nfiDims.some((r) => r === 'H' || r === 'VH' || r === 'C');

    if (allControlsEffective && (resRating === 'L' || resRating === 'M') && p2c.acceptance_class !== 1) {
      p2c.acceptance_class = 1;
      p2c.corrective_action = '';
      repaired.corrective_action_ar = '';
      autoRepairedIssues.push('توحيد تصنيف قبول المخاطرة إلى الفئة (1) مقبولة بدون خطة تصحيحية لتوافق تمام فاعلية جميع الضوابط وانخفاض الأثر المتبقي.');
    } else if (p2c.acceptance_class === 3 && resRating === 'L' && !hasHighNfi) {
      p2c.acceptance_class = 2;
      autoRepairedIssues.push('تعديل تصنيف القبول من "غير مقبولة" إلى الفئة (2) مقبولة مع تجويد مستقبلي للضوابط اتساقاً مع مصفوفة المخاطر.');
    }
    if (p2c.acceptance_class === 1) {
      p2c.corrective_action = '';
      repaired.corrective_action_ar = '';
    }
    repaired.phase2c_inputs = p2c;
  }
  passedRules++;

  const qaScorePct = Math.round((passedRules / checkedRules) * 100);
  return {
    ...(repaired as T),
    qa_critique: {
      qa_passed: warnings.length === 0,
      qa_score_pct: qaScorePct,
      checked_rules_count: checkedRules,
      passed_rules_count: passedRules,
      auto_repaired_issues: Array.from(new Set(autoRepairedIssues)),
      warnings,
      loss_calibration_alert: lossCalibrationAlert,
    },
  };
}

/**
 * Optional LLM Self-Critique Pass on structured RCSA items before deterministic QA & Python recalculation.
 * Safely returns original items when offline or in test mode.
 */
export async function runLlmSelfCritiquePass(params: {
  unitNameAr: string;
  items: LlmExtractedRcsaItem[];
  modelProfile?: QwenModelProfileId | string;
}): Promise<LlmExtractedRcsaItem[]> {
  const { unitNameAr, items, modelProfile } = params;
  if (!items || items.length === 0 || process.env.NODE_ENV === 'test') {
    return items;
  }
  const chosenOption = resolveQwenModelProfile(modelProfile);
  const status = getLlmConfigStatus(chosenOption.id);
  const geminiKey = getServerGeminiApiKey();
  if (!status.isConfigured && !geminiKey) {
    return items;
  }

  const critiqueSystemPrompt = `أنت مدقق جودة RCSA (QA Critic Agent) بالبنك الأهلي المصري لوحدة (${unitNameAr}).
راجع مصفوفة المخاطر والضوابط التالية وأعد نفس المصفوفة مصححة:
1) حافظ بدقة على مجال نشاط وحدة (${unitNameAr}) وموضوع كل عنصر كما ورد في المصفوفة المدخلة، ويُحظر تماماً استبدال أو إضافة مصطلحات التحويلات أو السويفت أو النوسترو ما لم تكن موجودة أصلاً في العنصر نفسه.
2) تأكد ألا يبدأ أي وصف خطر بكلمة "احتمال" وأعد صياغة أي جملة جامدة مثل "قصور أو خطأ تنفيذي في إجراء (...) فيما يتعلق بـ (...)" إلى صياغة مصرفية سلسة ومهنية: "<الحدث التشغيلي المحدد> نتيجة <السبب المباشر>، مما يؤدي إلى <الآثار المالية والتشغيلية والرقابية>".
3) تأكد من خلو نصوص الضوابط من كلمات مثل "ضابط وقائي - آلي"، وأن آلية الضابط بالإنجليزية فقط (Automated / Semi-Automated / Manual) وتصنيفه ثنائي اللغة (ضوابط مانعة Preventive / ضوابط كاشفة Detective / ضوابط تصحيحية Corrective)، وأن الفاعلية عند الحاجة للتطوير هي "ضابط رقابي يحتاج الى التطوير".
4) تأكد من وجود ضابطين على الأقل (وقائي + كاشف) لكل خطر إن أمكن وبأعلى جودة مهنية.
5) تأكد من الالتزام بمسميات تصنيف المستوى الأول الرسمية (_1_احتيال داخلي ... _8_تنفيذ وتوصيل وإدارة العمليات)، وتصنيف ESG الدقيق (E / S / G) وفق وثيقة أمثلة ESG، ومعايير المخاطر الرئيسية الثلاثة.
6) أعد نفس JSON المصفوفة بنفس الحقول (بما فيها confidence_level و confidence_score_pct و confidence_reason_ar) بدون حذف أي عنصر وبدون اختراع تقييمات مالية أو RRF.`;

  const itemsJson = JSON.stringify(items.slice(0, 18));

  if (status.isConfigured) {
    try {
      const res = await generateLlmCompletion(
        [
          { role: 'system', content: critiqueSystemPrompt },
          { role: 'user', content: `راجع وحسّن العناصر التالية وأعد JSON Array:\n${itemsJson}` },
        ],
        { modelProfile: chosenOption.id, responseFormatJson: true, timeoutMs: 35000 }
      );
      if (res.success && res.content) {
        const parsed = parseResilientLlmJson(res.content);
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
        if (arr && arr.length > 0) return arr;
      }
    } catch {
      // Fall through to Gemini
    }
  }

  if (geminiKey && geminiKey.trim().length > 0) {
    const geminiRes = await callGeminiGenerateContentWithFallback({
      apiKey: geminiKey,
      contents: `راجع وحسّن العناصر التالية وأعد JSON Array:\n${itemsJson}`,
      systemInstruction: critiqueSystemPrompt,
      responseMimeType: 'application/json',
      plans: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, retryOnTransientMs: 600 },
        { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 500 },
      ],
    });
    if (geminiRes.success && geminiRes.text) {
      const parsed = parseResilientLlmJson(geminiRes.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  }

  return items;
}

export interface LlmConversationalProposalEditPlan {
  target_risk_id?: string;
  blocked_derived_field?: 'KEY_RISK' | 'INHERENT_RATING' | 'RESIDUAL_RATING' | 'NFI_OVERALL' | null;
  blocked_reason_ar?: string;
  updates?: {
    risk_title_ar?: string;
    description_ar?: string;
    process_name_ar?: string;
    strategic_objective_ar?: string;
    financial_impact_amount?: number;
    financial_impact_evidence_ar?: string;
    inherent_frequency_text?: string;
    corrective_action_ar?: string;
    esg_pillar_letter?: 'E' | 'S' | 'G';
    nfi_updates?: {
      service?: 'L' | 'M' | 'H' | 'VH' | 'C' | '-';
      reputation?: 'L' | 'M' | 'H' | 'VH' | 'C' | '-';
      regulatory?: 'L' | 'M' | 'H' | 'VH' | 'C' | '-';
      legal?: 'L' | 'M' | 'H' | 'VH' | 'C' | '-';
      evidence_ar?: string;
    };
    control_updates?: Array<{
      control_index?: number;
      control_name_ar?: string;
      description_ar?: string;
      design_classification?: 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE';
      automation_level?: 'AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL';
      control_frequency_raw?: string;
      control_owner?: string;
      effectiveness_raw?: 'ضابط رقابي فعال' | 'ضابط رقابي يحتاج الى التطوير' | 'ضابط رقابي غير فعال';
    }>;
    add_control?: {
      control_name_ar: string;
      description_ar: string;
      design_classification?: 'PREVENTIVE' | 'DETECTIVE' | 'CORRECTIVE';
      automation_level?: 'AUTOMATED' | 'SEMI_AUTOMATED' | 'MANUAL';
      control_frequency_raw?: string;
      control_owner?: string;
      effectiveness_raw?: 'ضابط رقابي فعال' | 'ضابط رقابي يحتاج الى التطوير' | 'ضابط رقابي غير فعال';
    };
    remove_control_index?: number;
  };
}

/**
 * Translates natural-language Arabic/English proposal modification requests into a strict
 * structured edit plan. Calculated fields (Inherent/Residual/RRF/KeyRisk/Approvals) are never
 * modified directly by the LLM; attempts to change them directly return `blocked_derived_field`.
 */
export async function extractConversationalProposalEditWithLlm(params: {
  userMessageText: string;
  proposalsSummary: Array<{
    index: number;
    risk_id: string;
    risk_title_ar: string;
    process_name_ar: string;
    description_ar: string;
    financial_impact_amount: number;
    inherent_frequency_text: string;
    corrective_action_ar: string;
    controls: Array<{
      index: number;
      control_id: string;
      control_name_ar: string;
      description_ar: string;
      control_type_raw: string;
      control_method_raw: string;
      control_frequency_raw: string;
      effectiveness_raw: string;
      control_owner: string;
    }>;
  }>;
  modelProfile?: QwenModelProfileId | string;
}): Promise<LlmConversationalProposalEditPlan | null> {
  if (process.env.NODE_ENV === 'test' || !params.proposalsSummary.length) {
    return null;
  }
  const chosenOption = resolveQwenModelProfile(params.modelProfile);
  const status = getLlmConfigStatus(chosenOption.id);
  const geminiKey = getServerGeminiApiKey();
  if (!status.isConfigured && !geminiKey) {
    return null;
  }

  const systemPrompt = `أنت محلل تعديلات RCSA ذكي بالبنك الأهلي المصري.
مهمتك تحويل طلب التعديل المكتوب باللغة الطبيعية من المستخدم إلى خطة تعديل JSON دقيقة على إحدى التوصيات الحالية.
القواعد الصارمة:
1) لا يمكن أبداً تعديل القيم المحسوبة آلياً مباشرة (Key Risk أو التقييم الكامن أو التقييم المتبقي أو RRF أو إجمالي NFI). إذا طلب المستخدم تعديلها مباشرة دون تحديد المدخل الأساسي، ضع blocked_derived_field المناسب واشرح في blocked_reason_ar المدخل الذي يجب تعديله أولاً.
2) الأهداف الاستراتيجية المعتمدة 5 فقط: التركيز على العملاء و تعظيم الأرباح | التحول الرقمي و تفعيل الذكاء الاصطناعي | النمو المربح و المستدام | الكفاءة و الامان والمرونة | الشمول المالي.
3) وصف المخاطرة لا يبدأ بكلمة "احتمال"، ووصف الضابط لا يحتوي على نوع أو آلية الضابط.
4) control_index في control_updates أو remove_control_index يبدأ من 0 (الضابط الأول = 0، الثاني = 1).
5) أعد JSON فقط مطابقاً للبنية المطلوبة دون أي نص إضافي.`;

  const userPrompt = `التوصيات الحالية بالجلسة:\n${JSON.stringify(params.proposalsSummary, null, 2)}\n\nطلب المستخدم:\n"${params.userMessageText}"\n\nأعد JSON يحتوي على target_risk_id و updates (أو blocked_derived_field + blocked_reason_ar).`;

  if (status.isConfigured) {
    try {
      const res = await generateLlmCompletion(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { modelProfile: chosenOption.id, responseFormatJson: true, timeoutMs: 25000 }
      );
      if (res.success && res.content) {
        const parsed = parseResilientLlmJson(res.content);
        if (parsed && typeof parsed === 'object') return parsed as LlmConversationalProposalEditPlan;
      }
    } catch {
      // Fall through to Gemini
    }
  }

  if (geminiKey && geminiKey.trim().length > 0) {
    const geminiRes = await callGeminiGenerateContentWithFallback({
      apiKey: geminiKey,
      contents: userPrompt,
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      plans: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, retryOnTransientMs: 600 },
        { model: 'gemini-3.1-flash-lite', retryOnTransientMs: 500 },
      ],
    });
    if (geminiRes.success && geminiRes.text) {
      const parsed = parseResilientLlmJson(geminiRes.text);
      if (parsed && typeof parsed === 'object') {
        return parsed as LlmConversationalProposalEditPlan;
      }
    }
  }

  return null;
}
