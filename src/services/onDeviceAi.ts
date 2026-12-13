import type { MLCEngineInterface, InitProgressReport } from '@mlc-ai/web-llm';
import { AppLang, GripoAgentResponse } from '../types/grip';
import { parseAgentMessageLocally } from './gripStorage';
import { getExchangeRateSnapshot } from './currencyEngine';

export interface OnDeviceModelPack {
  id: string;
  nameAr: string;
  nameEn: string;
  sizeLabel: string;
  descAr: string;
  descEn: string;
}

export const ON_DEVICE_AI_PACKS: OnDeviceModelPack[] = [
  {
    id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
    nameAr: 'حزمة جريب الخفيفة السريعة (0.5B)',
    nameEn: 'Grip Fast Pack (Qwen2.5 0.5B)',
    sizeLabel: '~390 MB',
    descAr: 'تحميل سريع ورد فوري على الجهاز بدون إنترنت أو Gemini',
    descEn: 'Fast download, instant local replies — 100% on-device',
  },
  {
    id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    nameAr: 'حزمة جريب الذكية (1.5B · عربي/إنجليزي)',
    nameEn: 'Grip Smart Pack (Qwen2.5 1.5B)',
    sizeLabel: '~950 MB',
    descAr: 'فهم أعمق للعربي واللهجات وتنظيم المهام محلياً على جهازك',
    descEn: 'Stronger Arabic & English reasoning locally on your device',
  },
];

export const DEFAULT_ON_DEVICE_MODEL_ID = ON_DEVICE_AI_PACKS[0].id;

let activeEngine: MLCEngineInterface | null = null;
let loadedModelId: string | null = null;
let loadingPromise: Promise<MLCEngineInterface> | null = null;

export function isWebGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export function getLoadedOnDeviceModelId(): string | null {
  return loadedModelId;
}

export async function isOnDevicePackCached(modelId: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const webllm = await import('@mlc-ai/web-llm');
    return await webllm.hasModelInCache(modelId);
  } catch {
    return false;
  }
}

export async function loadOnDeviceModelPack(
  modelId: string,
  onProgress?: (report: { progress: number; text: string }) => void
): Promise<MLCEngineInterface> {
  if (!isWebGpuSupported()) {
    throw new Error(
      'WebGPU غير مدعوم في هذا المتصفح حالياً — جرّب Chrome أو Edge الحديث لتشغيل الحزمة على الجهاز.'
    );
  }

  if (activeEngine && loadedModelId === modelId) {
    onProgress?.({ progress: 1, text: 'Ready on device' });
    return activeEngine;
  }

  if (loadingPromise && loadedModelId === modelId) {
    return loadingPromise;
  }

  if (activeEngine) {
    try {
      await activeEngine.unload();
    } catch {
      // ignore
    }
    activeEngine = null;
    loadedModelId = null;
  }

  loadedModelId = modelId;
  loadingPromise = (async () => {
    try {
      const webllm = await import('@mlc-ai/web-llm');
      const engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (rep: InitProgressReport) => {
          onProgress?.({
            progress: typeof rep.progress === 'number' ? rep.progress : 0,
            text: rep.text || '',
          });
        },
      });
      activeEngine = engine;
      loadedModelId = modelId;
      return engine;
    } catch (err) {
      loadedModelId = null;
      activeEngine = null;
      throw err;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

export async function unloadOnDeviceModel(): Promise<void> {
  if (activeEngine) {
    try {
      await activeEngine.unload();
    } catch {
      // ignore
    }
    activeEngine = null;
  }
  loadedModelId = null;
}

/**
 * Runs Grip's standalone AI assistant 100% locally on the user's device GPU via WebLLM
 * (Zero Gemini API calls, works offline once downloaded).
 */
export async function runOnDeviceGripAgent(params: {
  message: string;
  lang: AppLang;
  currency: string;
  modelId?: string;
  contextSummary?: Record<string, unknown>;
  userMemory?: string;
  onProgress?: (report: { progress: number; text: string }) => void;
}): Promise<GripoAgentResponse> {
  const targetModel = params.modelId || DEFAULT_ON_DEVICE_MODEL_ID;
  const engine = await loadOnDeviceModelPack(targetModel, params.onProgress);

  const hasCurrencyWord =
    /\$|€|£|دولار|يورو|جنيه|مصري|مصرى|ريال|درهم|دينار|استرليني|إسترليني|usd|eur|egp|sar|aed|gbp|kwd|qar|jod|mad/i.test(
      params.message
    );
  const fxSnapshot = hasCurrencyWord ? await getExchangeRateSnapshot() : undefined;
  const ctx = params.contextSummary || {};
  const homeCurrency =
    typeof ctx.homeCurrency === 'string' && ctx.homeCurrency !== 'PTS'
      ? ctx.homeCurrency
      : undefined;
  const displayAsPoints =
    typeof ctx.displayAsPoints === 'boolean' ? ctx.displayAsPoints : params.currency === 'PTS';

  // Extract structured actions locally with full FX & homeCurrency context
  const structuredLocal = parseAgentMessageLocally(params.message, params.lang, params.currency, {
    homeCurrency,
    displayAsPoints,
    fxSnapshot,
  });

  const systemPrompt = `You are "Grip" (جريب), an independent on-device AI partner for ADHD focus, study planning, and budgeting.
Reply in the EXACT same language and dialect the user spoke (Egyptian Arabic if Egyptian, Arabic if Arabic, English if English).
Keep your reply warm, direct, smart, and short (2 to 3 clear sentences max). Never use markdown symbols like ** or ##.
User currency: ${homeCurrency || params.currency}.
${params.userMemory ? `User memory: ${params.userMemory.slice(0, 600)}` : ''}
${params.contextSummary ? `Current status: ${JSON.stringify(params.contextSummary).slice(0, 500)}` : ''}`;

  const completion = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: params.message },
    ],
    temperature: 0.65,
    max_tokens: 220,
  });

  const modelReply = completion.choices?.[0]?.message?.content?.trim();

  return {
    ...structuredLocal,
    reply: modelReply || structuredLocal.reply,
    mood: structuredLocal.mood || 'happy',
  };
}
