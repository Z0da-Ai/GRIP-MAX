import { authenticatedApiFetch } from '../firebase';
import {
  AiEngineMode,
  AppLang,
  DiscoverySessionAnswers,
  formatCurrencyUnit,
  GripoAgentResponse,
  GripoMood,
  HabitItem,
  LifeResetBlueprint,
  MicroStep,
  MirrorAnalysisReport,
} from '../types/grip';
import { buildLocalMicroSteps, parseAgentMessageLocally } from './gripStorage';
import { getCurrencyDisplayName, getExchangeRateSnapshot } from './currencyEngine';
import {
  DEFAULT_ON_DEVICE_MODEL_ID,
  getLoadedOnDeviceModelId,
  isOnDevicePackCached,
  isWebGpuSupported,
  loadOnDeviceModelPack,
  runOnDeviceGripAgent,
} from './onDeviceAi';

export type DetectedDialect = 'egyptian' | 'gulf' | 'levantine' | 'arabic' | 'english';

/** Automatically detects spoken language and Arabic dialect from text/speech */
export function detectSpokenDialect(text: string): DetectedDialect {
  const t = text.trim();
  if (!/[\u0600-\u06FF]/.test(t)) return 'english';

  const countMatches = (rx: RegExp) => (t.match(rx) || []).length;

  // Distinct high-signal markers per dialect (excluding shared pan-Arab words like عشان)
  const gulfScore = countMatches(
    /(ابغى|أبغى|ابي|أبي|الحين|وش\s|ليش|شلون|زين|بروح|بسوي|ودي|ياخي|عشان\s*كذا|كفو|طال\s*عمرك)/gi
  );
  const levantineScore = countMatches(
    /(بدي|هلق|هلا|شو\s|كتير|منيح|بكرا|مشان|يعني\s*هيك|هيك|عم\s|رح\s)/gi
  );
  const egyptianScore = countMatches(
    /(عايز|عاوز|دلوقتي|بكره|النهارده|النهاردة|ازاي|إزاي|كده|كدا|مفيش|مش\s|ليه|ايه|إيه|هعمل|هبدأ|هشتري|مصروفي|صاحي|تعبان|زهقت|يا\s*عم|يا\s*باشا|يا\s*بطل|حاجة|شوية|جامد|أوي|اوي)/gi
  );

  if (gulfScore > 0 && gulfScore >= egyptianScore && gulfScore >= levantineScore) {
    return 'gulf';
  }
  if (levantineScore > 0 && levantineScore > egyptianScore) {
    return 'levantine';
  }
  if (egyptianScore > 0) {
    return 'egyptian';
  }
  // Soft fallback for casual pan-Arab markers
  if (/(عشان|تمام|فلوس|ذاكر)/i.test(t)) {
    return 'egyptian';
  }

  return 'arabic';
}

function dialectGreeting(dialect: DetectedDialect, context: Record<string, unknown>): string {
  const focusMin = Number(context.focusedMinutesToday || 0);
  const topTask = typeof context.priorityTask === 'string' ? context.priorityTask : '';

  switch (dialect) {
    case 'egyptian':
      return topTask
        ? `أهلاً بيك يا بطل! سامعك كويس. أولويتك دلوقتي هي «${topTask}»${
            focusMin > 0 ? ` وعامل ${focusMin} دقيقة تركيز النهاردة` : ''
          }. تحب نبدأ خطوة صغيرة 5 دقايق ولا تسجل مهمة أو مصروف؟`
        : 'أهلاً بيك يا بطل! أنا جريب المستقل معاك أونلاين وأوفلاين. قولي عايز ترتب إيه في يومك أو مصروفك؟';
    case 'gulf':
      return topTask
        ? `هلا والله! أنا معاك وأسمعك زين. أهم شي عندك الحين «${topTask}». تبغى نبدأ بخطوة خفيفة 5 دقايق ولا نسجل مهمة أو مصروف؟`
        : 'هلا والله! أنا جريب مساعدك المستقل شغال معاك بأي وقت. قولي وش ودك نرتب اليوم؟';
    case 'levantine':
      return topTask
        ? `أهلاً فيك! سامعك منيح. أهم شغلة عندك هلأ هي «${topTask}». بدك نبلش بخطوة صغيرة 5 دقايق ولا نسجل مهمة أو فكرة؟`
        : 'أهلاً فيك! أنا جريب مساعدك المستقل جاهز معاك أونلاين وأوفلاين. شو بدك نرتب اليوم؟';
    case 'english':
      return topTask
        ? `Hey! I'm right here with you. Your #1 priority right now is "${topTask}"${
            focusMin > 0 ? ` and you already logged ${focusMin}m of focus today` : ''
          }. Want to kick off a tiny 5-minute step or capture a task, expense, or idea?`
        : "Hey! I'm Grip, your independent assistant running right on your device. What would you like to organize — a task, schedule, budget, or idea?";
    default:
      return topTask
        ? `أهلاً بك! أولويتك الحالية هي «${topTask}». هل نبدأ بخطوة قصيرة لمدة 5 دقائق أم نضيف مهمة أو مصروفاً جديداً؟`
        : 'أهلاً بك! أنا جريب، مساعدك الذكي المستقل على جهازك. كيف أساعدك في تنظيم يومك أو ميزانيتك الآن؟';
  }
}

function buildDialectSmartReply(params: {
  text: string;
  dialect: DetectedDialect;
  parsed: GripoAgentResponse;
  currency: string;
  context: Record<string, unknown>;
}): { reply: string; mood: GripoMood } {
  const { text, dialect, parsed, currency, context } = params;
  const isEn = dialect === 'english';
  const displayAsPoints =
    typeof context.displayAsPoints === 'boolean' ? context.displayAsPoints : currency === 'PTS';
  const unit = formatCurrencyUnit(currency, isEn ? 'en' : 'ar', displayAsPoints);
  const lower = text.toLowerCase();

  // Greeting / small-talk check
  if (
    /^(hi|hey|hello|sup|yo|ahlan|salam|اهلا|أهلا|أهلاً|هاي|السلام عليكم|ازيك|إزيك|عامل ايه|عامل إيه|كيفك|شلونك|صباح الخير|مساء الخير)[\s!؟?.,]*$/i.test(
      text.trim()
    ) ||
    /(اهلا جريب|أهلا جريب|أهلاً جريب|hi grip|hey grip)/i.test(text.trim())
  ) {
    return { reply: dialectGreeting(dialect, context), mood: 'happy' };
  }

  // Overwhelmed / tired / distracted / procrastinating support
  if (
    /(تعبان|زهقت|مشتت|مش قادر|كسلان|تسويف|مؤجل|مضغوط|مش عارف ابدأ|مش عارف أبدأ|overwhelmed|tired|stuck|procrastinat|distracted|anxious)/i.test(
      lower
    )
  ) {
    const topTask = typeof context.priorityTask === 'string' ? context.priorityTask : '';
    if (dialect === 'egyptian') {
      return {
        mood: 'happy',
        reply: topTask
          ? `طبيعي جداً تحس بكده، ده مش كسل ده ضغط على دماغك بس. سيب كل حاجة وافتح «${topTask}» لمدة 5 دقايق بس — ولو حابب تقف بعدها حقك تماماً.`
          : 'طبيعي جداً تحس بكده، ده مش كسل ده زحمة في دماغك. خد نفس عميق واختار خطوة واحدة تاخد 5 دقايق بس، وهتحس بفرق فوري.',
      };
    }
    if (dialect === 'gulf') {
      return {
        mood: 'happy',
        reply: topTask
          ? `عادي جداً تحس بضغط، مو كسل أبداً. جرب تفتح «${topTask}» لـ 5 دقايق بس كبداية خفيفة وبتشوف شلون يتحرك معاك اليوم.`
          : 'عادي جداً تحس بتشتت الحين، خذ نفس عميق وابدأ بخطوة صغيرة مدتها 5 دقايق بس.',
      };
    }
    if (dialect === 'levantine') {
      return {
        mood: 'happy',
        reply: topTask
          ? `كتير طبيعي تحس هيك، مو كسل أبداً. جرّب تفتح «${topTask}» 5 دقايق بس بلا أي ضغط، وبعدها بتقرر تكمل أو ترتاح.`
          : 'كتير طبيعي تحس بتعب أو تشتت. خذ نفس وبلّش بأصغر خطوة بتاخد 5 دقايق بس.',
      };
    }
    if (isEn) {
      return {
        mood: 'happy',
        reply: topTask
          ? `Totally normal — that's brain overload, not laziness. Just open "${topTask}" for 5 easy minutes, zero pressure to finish.`
          : "Totally normal — that's overload, not laziness. Pick one tiny 5-minute physical step and let momentum carry you.",
      };
    }
    return {
      mood: 'happy',
      reply: 'شعور طبيعي تماماً عند ازدحام المهام. ابدأ بخطوة واحدة بسيطة مدتها 5 دقائق فقط لتكسر حاجز البداية.',
    };
  }

  // Budget status question
  if (/(باقي كام|معايا كام|الميزانية|مصروفي|budget|how much left|remaining)/i.test(lower) && !parsed.budgetUpdate.hasUpdate && parsed.expenses.length === 0) {
    const rem = context.remainingBudget;
    const daily = context.dailySafeAllowance;
    if (typeof rem === 'number') {
      if (isEn) {
        return {
          mood: 'happy',
          reply: `You have ${rem} ${unit} remaining in your budget${
            typeof daily === 'number' ? `, with a safe daily limit of ${daily} ${unit}` : ''
          }.`,
        };
      }
      if (dialect === 'egyptian') {
        return {
          mood: 'happy',
          reply: `باقي معاك دلوقتي ${rem} ${unit} في ميزانيتك${
            typeof daily === 'number' ? `، والمسموحلك تصرفه يومياً بأمان هو ${daily} ${unit}` : ''
          }.`,
        };
      }
      return {
        mood: 'happy',
        reply: `المتبقي في ميزانيتك حالياً ${rem} ${unit}${
          typeof daily === 'number' ? `، والحد اليومي الآمن هو ${daily} ${unit}` : ''
        }.`,
      };
    }
  }

  // Structured action confirmations matched to dialect!
  if (parsed.budgetUpdate.hasUpdate) {
    const b = parsed.budgetUpdate;
    if (b.mode === 'add') {
      const convText = b.conversionNote ? ` (${b.conversionNote})` : '';
      const hintEn = b.needsHomeCurrencyHint
        ? ' Tell me your everyday currency anytime (e.g. "I use EGP") so I auto-convert foreign payouts.'
        : '';
      const hintAr = b.needsHomeCurrencyHint
        ? ' لو حابب أحولها تلقائي لعملتك اليومية قولي بس بتتعامل بإيه (مثلاً: «أنا بتعامل بالمصري»).'
        : '';
      if (isEn) {
        return {
          mood: 'celebrating',
          reply: b.conversionNote
            ? `Awesome! Converted ${b.conversionNote} and parked +${b.totalEgp} ${unit} safely in your Windfall Reserve so your daily spending pace stays calm. (You can edit the rate or spread it into daily pace anytime in Budget.)`
            : `Awesome! Parked +${b.totalEgp} ${unit} safely in your Windfall Reserve so your daily spending pace stays calm.${hintEn}`,
        };
      }
      if (dialect === 'egyptian') {
        return {
          mood: 'celebrating',
          reply: b.conversionNote
            ? `مبروك يا بطل! حوّلت المبلغ تلقائياً${convText} وحطيت +${b.totalEgp} ${unit} في رصيد الاحتياطي عشان ما يبوظش مسموحك اليومي. (تقدر تعدّل سعر الصرف أو تضمّه للمسموح اليومي من الميزانية في أي وقت.)`
            : `مبروك يا بطل! حطيت +${b.totalEgp} ${unit} في رصيد الاحتياطي عشان مسموحك اليومي يفضل متوازن.${hintAr}`,
        };
      }
      return {
        mood: 'celebrating',
        reply: b.conversionNote
          ? `تم تحويل المبلغ تلقائياً${convText} وحفظ +${b.totalEgp} ${unit} في رصيد الاحتياطي لحماية حدك اليومي (مع إمكانية تعديل السعر من الميزانية).`
          : `تم حفظ +${b.totalEgp} ${unit} في رصيد الاحتياطي لحماية حدك اليومي.${hintAr}`,
      };
    }

    const daily = Math.round(b.totalEgp / Math.max(1, b.periodDays));
    const convPrefix = b.conversionNote
      ? isEn
        ? `Converted ${b.conversionNote}. `
        : `تم التحويل (${b.conversionNote}). `
      : '';
    if (isEn) {
      return {
        mood: 'celebrating',
        reply: `${convPrefix}Done! Updated your ${b.periodDays}-day budget to ${b.totalEgp} ${unit} — your safe daily limit is ~${daily} ${unit}/day.`,
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: 'celebrating',
        reply: `${convPrefix}تم يا بطل! ظبّطتلك الميزانية على ${b.totalEgp} ${unit} لمدة ${b.periodDays} أيام، يعني ليك حوالي ${daily} ${unit} في اليوم بأمان.`,
      };
    }
    if (dialect === 'gulf') {
      return {
        mood: 'celebrating',
        reply: `${convPrefix}تم! ضبطت ميزانيتك على ${b.totalEgp} ${unit} لـ ${b.periodDays} أيام، يعني المسموح اليومي حول ${daily} ${unit}.`,
      };
    }
    return {
      mood: 'celebrating',
      reply: `${convPrefix}تم تحديث ميزانيتك إلى ${b.totalEgp} ${unit} لمدة ${b.periodDays} أيام، بمعدل يومي آمن ${daily} ${unit}.`,
    };
  }

  if (parsed.expenses.length > 0) {
    const ex = parsed.expenses[0];
    const convHint = parsed.budgetUpdate.conversionNote
      ? isEn
        ? ` (${parsed.budgetUpdate.conversionNote})`
        : ` (${parsed.budgetUpdate.conversionNote})`
      : '';
    if (isEn) {
      return {
        mood: ex.isImpulseRisk ? 'confused' : 'happy',
        reply: ex.isImpulseRisk
          ? `Logged ${ex.amountEgp} ${unit}${convHint} for "${ex.title}" — heads up, let's go easy on the rest of today.`
          : `Got it! Logged ${ex.amountEgp} ${unit}${convHint} for "${ex.title}" in your budget.`,
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: ex.isImpulseRisk ? 'confused' : 'happy',
        reply: ex.isImpulseRisk
          ? `سجّلت ${ex.amountEgp} ${unit}${convHint} (${ex.title}) — خلي بالك بس عشان ما يأثرش على باقي اليوم!`
          : `تم! سجّلت مصروف ${ex.amountEgp} ${unit}${convHint} (${ex.title}) في الميزانية.`,
      };
    }
    return {
      mood: 'happy',
      reply: `تم تسجيل مصروف ${ex.amountEgp} ${unit}${convHint} (${ex.title}) في ميزانيتك.`,
    };
  }

  // User declared their home currency without logging a number yet (e.g. "أنا بتعامل بالمصري")
  if (parsed.budgetUpdate.homeCurrencyLearned && parsed.tasks.length === 0 && parsed.calendarBlocks.length === 0) {
    const learnedName = getCurrencyDisplayName(
      parsed.budgetUpdate.homeCurrencyLearned,
      isEn ? 'en' : 'ar'
    );
    if (isEn) {
      return {
        mood: 'happy',
        reply: `Got it! I saved ${parsed.budgetUpdate.homeCurrencyLearned} (${learnedName}) as your base currency. Any income or expense in another currency (like USD or EUR) will convert automatically into ${parsed.budgetUpdate.homeCurrencyLearned} points!`,
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: 'happy',
        reply: `تمام يا بطل! حفظت إنك بتتعامل بـ ${learnedName} (${parsed.budgetUpdate.homeCurrencyLearned}). الأرقام هتفضل هادية كنقاط (أو عملتك زي ما تحب)، ولو جالك أي دخل أو مصروف بعملة تانية زي الدولار هحوّلهولك تلقائي للـ ${learnedName}!`,
      };
    }
    return {
      mood: 'happy',
      reply: `تم حفظ ${learnedName} (${parsed.budgetUpdate.homeCurrencyLearned}) كعملتك الأساسية! أي مبلغ يرد بعملة أخرى مثل الدولار سيتم تحويله تلقائياً إلى ${learnedName}.`,
    };
  }

  if (parsed.calendarBlocks.length > 0) {
    const blk = parsed.calendarBlocks[0];
    if (isEn) {
      return {
        mood: 'celebrating',
        reply: `Scheduled "${blk.title}" at ${blk.startTime} on your calendar with a prep alert ${blk.prepMinutesBefore || 15} minutes before!`,
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: 'celebrating',
        reply: `تمام! ضفتلك «${blk.title}» في التقويم الساعة ${blk.startTime}، وهفكرك قبلها بـ ${blk.prepMinutesBefore || 15} دقيقة.`,
      };
    }
    return {
      mood: 'celebrating',
      reply: `تمت إضافة «${blk.title}» إلى التقويم الساعة ${blk.startTime} مع تنبيه قبلها بـ ${blk.prepMinutesBefore || 15} دقيقة.`,
    };
  }

  if (parsed.tasks.length > 0) {
    const tk = parsed.tasks[0];
    if (isEn) {
      return {
        mood: 'excited',
        reply: `Added "${tk.title}" to your Tasks and broke it into ${tk.microSteps.length} tiny steps starting with a quick 5-minute win!`,
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: 'excited',
        reply: `عاش! ضفتلك «${tk.title}» في المهام وقسّمتها لـ ${tk.microSteps.length} خطوات صغيرة، تبدأ بأول خطوة خفيفة 5 دقايق بس.`,
      };
    }
    return {
      mood: 'excited',
      reply: `تمت إضافة «${tk.title}» إلى مهامك وتقسيمها إلى ${tk.microSteps.length} خطوات قصيرة سهلة البداية.`,
    };
  }

  if (parsed.intentions.length > 0) {
    if (isEn) {
      return {
        mood: 'lightbulb',
        reply: 'Saved that idea to your Ideas vault with a reminder so your mind stays clear!',
      };
    }
    if (dialect === 'egyptian') {
      return {
        mood: 'lightbulb',
        reply: 'حفظتلك الفكرة في قسم الأفكار وهفكرك بيها قريب عشان تفضل دماغك رايقة!',
      };
    }
    return {
      mood: 'lightbulb',
      reply: 'تم حفظ الفكرة في قسم الأفكار مع تذكير قريب لتبقى مركزاً.',
    };
  }

  return { reply: parsed.reply, mood: parsed.mood || 'happy' };
}

/**
 * 1. Smart Hybrid Grip Assistant (Server-side Gemini online -> Optional WebGPU -> Instant Offline Engine):
 * Always reconciles finance/FX deterministically via parseAgentMessageLocally so ledger math is 100% exact,
 * while routing conversational intelligence & open-ended questions through Gemini when online.
 * Respects aiEngine === 'offline' strictly (never hijacks into cached WebGPU pack).
 */
export async function runStandaloneGripAgent(params: {
  message: string;
  lang: AppLang;
  currency: string;
  aiEngine?: AiEngineMode;
  modelId?: string;
  contextSummary?: Record<string, unknown>;
  userMemory?: string;
  history?: Array<{ role: string; text: string }>;
  onProgress?: (report: { progress: number; text: string }) => void;
}): Promise<GripoAgentResponse> {
  const dialect = detectSpokenDialect(params.message);
  const replyLang: AppLang = dialect === 'english' ? 'en' : 'ar';
  const engineMode: AiEngineMode = params.aiEngine || 'gemini';
  const targetModel = params.modelId || DEFAULT_ON_DEVICE_MODEL_ID;
  const ctx = params.contextSummary || {};

  // Always extract deterministic FX & ledger finance actions locally first so currency conversion is exact
  const hasCurrencyWord =
    /\$|€|£|دولار|يورو|جنيه|مصري|مصرى|ريال|درهم|دينار|استرليني|إسترليني|usd|eur|egp|sar|aed|gbp|kwd|qar|jod|mad/i.test(
      params.message
    );
  const fxSnapshot = hasCurrencyWord ? await getExchangeRateSnapshot() : undefined;
  const homeCurrency =
    typeof ctx.homeCurrency === 'string' && ctx.homeCurrency !== 'PTS'
      ? ctx.homeCurrency
      : undefined;
  const displayAsPoints =
    typeof ctx.displayAsPoints === 'boolean' ? ctx.displayAsPoints : params.currency === 'PTS';

  const parsed = parseAgentMessageLocally(params.message, replyLang, params.currency, {
    homeCurrency,
    displayAsPoints,
    fxSnapshot,
  });

  // Path A: Online Server-Side Gemini (or dev open-source server) when online and not forced offline/ondevice
  const isBrowserOnline =
    typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (
    isBrowserOnline &&
    (engineMode === 'gemini' || engineMode === 'opensource') &&
    typeof fetch === 'function'
  ) {
    try {
      const resp = await authenticatedApiFetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
          message: params.message,
          lang: replyLang,
          currency: homeCurrency || params.currency,
          enginePreference: engineMode,
          context: {
            ...ctx,
            deterministicFinanceParsed: parsed.budgetUpdate.hasUpdate
              ? parsed.budgetUpdate
              : parsed.expenses.length > 0
                ? parsed.expenses
                : undefined,
          },
          userMemory: params.userMemory || '',
          history: params.history || [],
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { data?: Partial<GripoAgentResponse> };
        const remote = json?.data;
        if (remote && typeof remote.reply === 'string' && remote.reply.trim()) {
          const validMoods: GripoMood[] = [
            'happy',
            'excited',
            'listening',
            'reading',
            'lightbulb',
            'stern',
            'sleeping',
            'celebrating',
            'peeking',
            'confused',
          ];
          const mood: GripoMood =
            remote.mood && validMoods.includes(remote.mood) ? remote.mood : parsed.mood || 'happy';

          const remoteTasks = Array.isArray(remote.tasks) ? remote.tasks : [];
          const remoteBlocks = Array.isArray(remote.calendarBlocks) ? remote.calendarBlocks : [];
          const remoteIntentions = Array.isArray(remote.intentions) ? remote.intentions : [];

          return {
            ...parsed,
            reply: remote.reply.trim(),
            mood,
            spendingAdvice:
              typeof remote.spendingAdvice === 'string' && remote.spendingAdvice.trim()
                ? remote.spendingAdvice.trim()
                : parsed.spendingAdvice,
            tasks: remoteTasks.length > 0 ? remoteTasks : parsed.tasks,
            calendarBlocks: remoteBlocks.length > 0 ? remoteBlocks : parsed.calendarBlocks,
            intentions: remoteIntentions.length > 0 ? remoteIntentions : parsed.intentions,
          };
        }
      }
    } catch {
      // Fall through cleanly when offline or server unreachable
    }
  }

  // Path B: Optional On-Device WebGPU LLM — ONLY when engineMode is NOT 'offline'
  const canUseNeural =
    engineMode !== 'offline' &&
    isWebGpuSupported() &&
    (getLoadedOnDeviceModelId() !== null || (await isOnDevicePackCached(targetModel)));

  if (canUseNeural) {
    try {
      return await runOnDeviceGripAgent({
        ...params,
        lang: replyLang,
        modelId: getLoadedOnDeviceModelId() || targetModel,
      });
    } catch {
      // Gracefully fall back to built-in standalone brain
    }
  }

  // Path C: Instant Offline Deterministic Dialect Brain
  const smart = buildDialectSmartReply({
    text: params.message,
    dialect,
    parsed,
    currency: params.currency,
    context: ctx,
  });

  return {
    ...parsed,
    reply: smart.reply,
    mood: smart.mood,
  };
}

/**
 * 2. Standalone Academic Chunker & Study Hour Estimator (Online & Offline)
 */
export async function runStandaloneChunker(params: {
  title: string;
  notes: string;
  lang: AppLang;
  aiEngine?: AiEngineMode;
  modelId?: string;
}): Promise<{
  suggestedTitle: string;
  subject: string;
  estimatedMinutes: number;
  steps: MicroStep[];
}> {
  const cleanTitle = params.title.trim() || params.notes.trim().slice(0, 48) || 'Study Session';
  const engineMode: AiEngineMode = params.aiEngine || 'gemini';
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  if (isOnline && engineMode !== 'offline' && typeof fetch === 'function') {
    try {
      const resp = await authenticatedApiFetch('/api/ai/chunk-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          title: cleanTitle,
          notes: params.notes,
          lang: params.lang,
          enginePreference: engineMode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: {
            suggestedTitle?: string;
            subject?: string;
            estimatedMinutes?: number;
            steps?: Array<{ text?: string; minutes?: number }>;
          };
        };
        const d = json?.data;
        if (d && Array.isArray(d.steps) && d.steps.length > 0) {
          const ts = Date.now();
          const steps: MicroStep[] = d.steps
            .filter((s) => typeof s?.text === 'string' && s.text.trim())
            .slice(0, 6)
            .map((s, idx) => ({
              id: `ms-${ts}-${idx}`,
              text: String(s.text).trim(),
              minutes: Math.max(3, Math.min(30, Number(s.minutes) || 10)),
              done: false,
            }));
          if (steps.length > 0) {
            return {
              suggestedTitle: d.suggestedTitle?.trim() || cleanTitle,
              subject: d.subject?.trim() || (params.lang === 'ar' ? 'مهمة' : 'Task'),
              estimatedMinutes:
                Math.max(15, Number(d.estimatedMinutes) || steps.reduce((a, b) => a + b.minutes, 0)),
              steps,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to local chunker
    }
  }

  const combined = `${cleanTitle} ${params.notes}`.toLowerCase();

  // Detect subject intelligently
  let subject = params.lang === 'ar' ? 'مذاكرة' : 'Study';
  if (/(anatomy|plexus|nerve|muscle|bone|أناتومي|تشريح)/i.test(combined)) {
    subject = params.lang === 'ar' ? 'أناتومي' : 'Anatomy';
  } else if (/(pharma|drug|dose|فارما|أدوية)/i.test(combined)) {
    subject = params.lang === 'ar' ? 'فارماكولوجي' : 'Pharmacology';
  } else if (/(physio|heart|renal|فسيولوجي)/i.test(combined)) {
    subject = params.lang === 'ar' ? 'فسيولوجي' : 'Physiology';
  } else if (/(math|calc|algebra|رياضة|حساب)/i.test(combined)) {
    subject = params.lang === 'ar' ? 'رياضيات' : 'Math';
  } else if (/(code|react|python|js|برمجة|تطبيق)/i.test(combined)) {
    subject = params.lang === 'ar' ? 'برمجة' : 'Coding';
  }

  // Realistic time estimate from notes/topic complexity
  const wordCount = params.notes.trim().split(/\s+/).filter(Boolean).length;
  const estimatedMinutes = Math.min(180, Math.max(40, 50 + Math.round(wordCount * 0.8)));

  // Extract explicit bullet lines from user notes if provided
  const noteLines = params.notes
    .split(/\n|•|-|،/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && l.length <= 90)
    .slice(0, 4);

  const ts = Date.now();
  let steps: MicroStep[];
  if (noteLines.length >= 2) {
    steps = [
      {
        id: `ms-${ts}-0`,
        text:
          params.lang === 'ar'
            ? `افتح «${cleanTitle}» وحدّد أول جزء فقط بدون موبايل`
            : `Open "${cleanTitle}" and preview section 1 phone-free`,
        minutes: 5,
        done: false,
      },
      ...noteLines.map((line, idx) => ({
        id: `ms-${ts}-${idx + 1}`,
        text:
          params.lang === 'ar' ? `ذاكر ولخّص: ${line}` : `Study & summarize: ${line}`,
        minutes: 14,
        done: false,
      })),
      {
        id: `ms-${ts}-final`,
        text:
          params.lang === 'ar'
            ? 'اختبر نفسك في 3 أسئلة سريعة من الذاكرة'
            : 'Quick 3-question active recall check',
        minutes: 8,
        done: false,
      },
    ];
  } else {
    steps = buildLocalMicroSteps(cleanTitle, params.lang);
  }

  return {
    suggestedTitle: cleanTitle,
    subject,
    estimatedMinutes,
    steps,
  };
}

/**
 * 3. Standalone Dan Koe 3-Stage Life Reset Coach (Online & Offline)
 */
export async function runStandaloneLifeReset(params: {
  isStart: boolean;
  userMessage: string;
  history: Array<{ role: string; text: string }>;
  userMemory: string;
  currentStage: number;
  lang: AppLang;
  aiEngine?: AiEngineMode;
  modelId?: string;
}): Promise<{
  reply: string;
  stage: 1 | 2 | 3;
  mood: GripoMood;
  blueprintUpdate?: Partial<LifeResetBlueprint>;
}> {
  const isAr = params.lang === 'ar';
  const engineMode: AiEngineMode = params.aiEngine || 'gemini';
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  // Path A: Online Server-Side Gemini Coach
  if (isOnline && engineMode !== 'offline' && typeof fetch === 'function') {
    try {
      const resp = await authenticatedApiFetch('/api/ai/life-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
          isStart: params.isStart,
          userMessage: params.userMessage,
          history: params.history,
          userMemory: params.userMemory,
          currentStage: params.currentStage,
          lang: params.lang,
          enginePreference: engineMode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: {
            reply?: string;
            stage?: number;
            mood?: GripoMood;
            blueprintUpdate?: Partial<LifeResetBlueprint>;
          };
        };
        const d = json?.data;
        if (d && typeof d.reply === 'string' && d.reply.trim()) {
          const st = Number(d.stage);
          const stage: 1 | 2 | 3 = st === 2 ? 2 : st >= 3 ? 3 : 1;
          return {
            reply: d.reply.trim(),
            stage,
            mood: d.mood || (stage === 3 ? 'celebrating' : 'reading'),
            blueprintUpdate: d.blueprintUpdate,
          };
        }
      }
    } catch {
      // Fall through to WebGPU / offline coach
    }
  }

  const loadedModel = getLoadedOnDeviceModelId();

  // Path B: Loaded On-Device WebGPU LLM
  if (engineMode !== 'offline' && loadedModel && isWebGpuSupported()) {
    try {
      const engine = await loadOnDeviceModelPack(loadedModel);
      const prompt = params.isStart
        ? isAr
          ? 'ابدأ جلسة Dan Koe لإعادة ضبط الحياة في يوم واحد: رحّب بالمستخدم باختصار واسأله أول سؤال عميق عن الواقع اللي تعوّد يتحمله ورافض يكمل فيه (Anti-Vision).'
          : 'Start a Dan Koe 1-Day Life Reset session: greet briefly and ask 1 sharp question about the reality they refuse to keep living (Anti-Vision).'
        : isAr
          ? `أنت مدرب نفسي واستراتيجي صريح في المرحلة ${params.currentStage} من 3. رد على إجابة المستخدم بعمق بدون مجاملات واسأله سؤالاً واحداً عميقاً ينقله للخطوة التالية:\nإجابة المستخدم: "${params.userMessage}"`
          : `You are a candid strategic reset coach in stage ${params.currentStage}/3. Respond deeply and ask 1 sharp next question:\nUser said: "${params.userMessage}"`;

      const out = await engine.chat.completions.create({
        messages: [
          {
            role: 'system',
            content:
              'You are Grip, a deep psychological & strategic coach. Reply concisely (2-4 sentences) in the user language with zero markdown.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 240,
      });
      const text = out.choices?.[0]?.message?.content?.trim();
      if (text) {
        const nextStage: 1 | 2 | 3 = params.isStart
          ? 1
          : params.currentStage === 1
            ? 2
            : 3;
        const bp: Partial<LifeResetBlueprint> = {};
        if (!params.isStart && params.currentStage === 1) bp.antiVision = params.userMessage.slice(0, 220);
        if (!params.isStart && params.currentStage === 2) bp.vision = params.userMessage.slice(0, 220);
        if (!params.isStart && params.currentStage >= 3) {
          bp.oneMonthProject = params.userMessage.slice(0, 180);
          bp.dailyLevers = [
            isAr
              ? 'جلسة تركيز يومية 25 دقيقة بدون موبايل على أهم هدف'
              : 'One 25-min phone-free deep work block on top goal',
            isAr
              ? 'عزل السكرول والشورتس قبل ما أخلص أول مهمة'
              : 'Zero Shorts/Reels before finishing priority #1',
          ];
        }
        return { reply: text, stage: nextStage, mood: nextStage === 3 ? 'celebrating' : 'reading', blueprintUpdate: bp };
      }
    } catch {
      // fall through to structured standalone coach
    }
  }

  // Structured Built-In Independent Dan Koe 3-Stage Coach
  if (params.isStart) {
    return {
      stage: 1,
      mood: 'reading',
      reply: isAr
        ? 'أهلاً بيك في جلسة إعادة الضبط الحقيقية — مفيش كلام تحفيزي سطحي هنا. خلينا نبدأ بالمرحلة الأولى (الواقع والـ Anti-Vision): إيه أكتر 3 حاجات بتشتكي منها كل أسبوع ومع ذلك لسه بتعملها، ولو فضلت على نفس الوضع ده 5 سنين قدام، يومك العادي هيكون شكله إزاي؟'
        : "Welcome to your real 1-Day Reset — zero fluff. Stage 1 (Anti-Vision): What are the top habits you complain about every week yet keep repeating, and what does an ordinary Tuesday look like 5 years from now if nothing changes?",
    };
  }

  const userTurns = params.history.filter((m) => m.role === 'user').length;

  if (params.currentStage === 1 && userTurns <= 1) {
    return {
      stage: 2,
      mood: 'stern',
      blueprintUpdate: {
        antiVision: params.userMessage.slice(0, 240),
      },
      reply: isAr
        ? `كلامك صريح جداً ودي بداية التغيير الحقيقية. سجّلت ده كـ Anti-Vision عشان ما ترجعلوش. دلوقتي المرحلة التانية (كسر الطيار الآلي): لما بتهرب للسكرول أو بتأجّل مذاكرتك ومشاريعك، إيه الشعور أو الخوف اللي بتهرب منه فعلياً في اللحظة دي؟ وإيه النسخة اللي عايز تبنيها من نفسك السنة دي (Vision)؟`
        : `That honesty is the real turning point — I locked that in as your Anti-Vision. Stage 2 (Breaking Autopilot): When you escape into scrolling or delay your work, what feeling are you avoiding — and who is the version of yourself you actually want to build this year (Vision)?`,
    };
  }

  if (params.currentStage <= 2) {
    return {
      stage: 3,
      mood: 'lightbulb',
      blueprintUpdate: {
        vision: params.userMessage.slice(0, 240),
        oneYearGoal: params.userMessage.slice(0, 180),
      },
      reply: isAr
        ? 'ممتاز — الرؤية بقت أوضح بكتير وسجّلتها في خطتك. دلوقتي المرحلة التالتة (الخطة والرافعات اليومية): إيه مشروع الشهر الواحد اللي لو خلصته هيغيّر ثقتك في نفسك، وإيه أهم خطوتين يوميتين تلتزم بيهم كل يوم من غير ما تضحّي بصحتك أو نومك؟'
        : 'Clear and powerful — I saved your Vision & 1-Year direction. Stage 3 (Action Blueprint): What single 1-month project would transform your confidence, and what 2 daily levers will you commit to without burning out?',
    };
  }

  const extractedLevers = params.userMessage
    .split(/\n|،|,|و/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 6)
    .slice(0, 3);

  return {
    stage: 3,
    mood: 'celebrating',
    blueprintUpdate: {
      oneMonthProject: params.userMessage.slice(0, 180),
      dailyLevers:
        extractedLevers.length > 0
          ? extractedLevers
          : [
              isAr
                ? 'أول جلسة تركيز 25 دقيقة صباحاً بدون موبايل'
                : 'First 25-min phone-free focus session daily',
              isAr
                ? 'مراجعة المصروف والأفكار آخر اليوم في 3 دقايق'
                : '3-minute evening budget & ideas review',
            ],
      constraints: [
        isAr ? 'ممنوع التضحية بالنوم أو الراحة الحقيقية' : 'Never sacrifice sleep or real rest',
        isAr ? 'ممنوع السكرول الرخيص قبل إنجاز أول خطوة' : 'No cheap scrolling before step #1',
      ],
    },
    reply: isAr
      ? 'خطتك الـ 6 مكونات اكتملت وسجّلتها لك في الـ Blueprint تحت! دلوقتي اضغط «تحويل الرافعات اليومية لمهام» عشان نبدأ التنفيذ الفعلي النهاردة ونبدّل الدوبامين الرخيص بدوبامين الإنجاز.'
      : 'Your 6-part Blueprint is locked in below! Tap "Convert Daily Levers to Tasks" so we turn this clarity into earned dopamine today.',
  };
}

/**
 * 4. Standalone 5-Part Strategic Mirror Personality Analysis (Online & Offline)
 */
export async function runStandaloneMirrorAnalysis(params: {
  userMemory: string;
  extraAnswers: string;
  context: Record<string, unknown>;
  lang: AppLang;
  aiEngine?: AiEngineMode;
}): Promise<Omit<MirrorAnalysisReport, 'generatedAt'>> {
  const isAr = params.lang === 'ar';
  const engineMode: AiEngineMode = params.aiEngine || 'gemini';
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  // Path A: Online Server-Side Gemini Strategic Mirror (incorporates memory + telemetry + extraAnswers)
  if (isOnline && engineMode !== 'offline' && typeof fetch === 'function') {
    try {
      const resp = await authenticatedApiFetch('/api/ai/mirror-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(22_000),
        body: JSON.stringify({
          userMemory: params.userMemory,
          extraAnswers: params.extraAnswers,
          context: params.context,
          lang: params.lang,
          enginePreference: engineMode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: Partial<Omit<MirrorAnalysisReport, 'generatedAt'>>;
        };
        const d = json?.data;
        if (d && d.unfairAdvantages && d.blindSpots && d.actionPlan) {
          return {
            unfairAdvantages: String(d.unfairAdvantages),
            blindSpots: String(d.blindSpots),
            rootIssues: String(d.rootIssues || ''),
            actionPlan: String(d.actionPlan),
            lifeBalanceMap: String(d.lifeBalanceMap || ''),
            deepQuestions:
              Array.isArray(d.deepQuestions) && d.deepQuestions.length > 0
                ? d.deepQuestions.map(String).slice(0, 3)
                : [],
          };
        }
      }
    } catch {
      // Fall through cleanly to offline structured report
    }
  }

  const snoozes = Number(params.context.totalSnoozesToday || 0);
  const focusedMin = Number(params.context.focusedMinutesToday || 0);
  const firstTry = Number(params.context.completedFirstTryToday || 0);
  const challenges = Array.isArray(params.context.adhdChallenges)
    ? (params.context.adhdChallenges as string[])
    : [];
  const hasMem = params.userMemory.trim().length > 30;
  const memSnippet = hasMem ? params.userMemory.trim().slice(0, 180) : '';
  const extraClean = params.extraAnswers.trim();
  const extraSnippet = extraClean ? extraClean.slice(0, 220) : '';

  if (isAr) {
    return {
      unfairAdvantages: `${
        hasMem
          ? `من ذاكرتك المحفوظة («${memSnippet}...») يظهر إن عندك وعي ذاتي عالي وطموح حقيقي لتغيير يومك.`
          : 'بناء نظام مخصص لإدارة تشتتك ووقتك ومصروفك دليل وعي ذاتي ومبادرة حقيقية.'
      } النهاردة سجّلت ${focusedMin} دقيقة تركيز و${firstTry} إنجاز من أول مرة.${
        extraSnippet ? ` وإجابتك الإضافية («${extraSnippet}») تؤكد إنك شايف نمطك بوضوح.` : ''
      }`,
      blindSpots: `أكبر تسريب طاقة بيحصل قبل لحظة البداية${
        snoozes > 0 ? ` (أجّلت ${snoozes} مرات النهاردة)` : ''
      }.${
        extraSnippet
          ? ` بناءً على توضيحك («${extraSnippet}»)، ركّز على كسر المحفز ده قبل ما يكبر.`
          : ' دماغك بتكبر المهمة لحد ما تتشل، فتروح للدوبامين السريع هروباً من الضغط.'
      }`,
      rootIssues: `1) تضخيم حجم المهمة قبل البداية.\n2) الاعتماد على الحماس اللحظي بدل خطوة 5 دقايق.\n3) ${
        challenges.length > 0
          ? `التحديات المتكررة: ${challenges.slice(0, 3).join(' · ')}.`
          : 'تشتت الأفكار المفاجئة قبل تفريغها في مكان واحد.'
      }`,
      actionPlan: `${
        extraSnippet ? `• طبّق خطوة مباشرة على النقطة اللي ذكرتها: «${extraSnippet.slice(0, 90)}» لمدة 5 دقايق النهاردة.\n` : ''
      }• قاعدة الـ 5 دقايق: ابدأ بأصغر خطوة فعلية بس.\n• ارمي أي فكرة طارئة في «الأفكار» فوراً وارجع لمكانك.\n• اتصل بالإنترنت واضغط «تحديث التحليل» عشان Gemini يبني لك تحليل أعمق مبني على كامل ذاكرتك.`,
      lifeBalanceMap:
        'وزّع طاقتك 3 بلوكات واضحة: بلوك إنجاز عميق في وقت ذروتك، بلوك راحة حقيقية بدون شاشة، ومراجعة سريعة للميزانية آخر اليوم.',
      deepQuestions: [
        'إيه اللحظة الدقيقة في اليوم اللي بتمسك فيها الموبايل وتنسحب في السكرول من غير ما تحس؟',
        'لو قدرت تتخلص من عادة واحدة بس خلال الـ 30 يوم الجايين، إيه العادة اللي هتفتحلك باقي الأبواب؟',
        'إيه المهمة أو المشروع اللي بتأجله لأنك خايف ما يطلعش مثالي؟',
      ],
    };
  }

  return {
    unfairAdvantages: `${
      hasMem
        ? `From your saved memories ("${memSnippet}..."), you combine strong self-awareness with real drive to rewire your habits.`
        : 'Building an intentional system for focus, schedule, and spending shows strong self-awareness.'
    } Today you logged ${focusedMin}m of focus and ${firstTry} first-try wins.${
      extraSnippet ? ` Your follow-up reflection ("${extraSnippet}") sharpens this picture further.` : ''
    }`,
    blindSpots: `Your biggest energy leak happens right before starting${
      snoozes > 0 ? ` (${snoozes} snoozes logged today)` : ''
    }.${
      extraSnippet
        ? ` Based on what you shared ("${extraSnippet}"), interrupting that exact trigger is your highest leverage move.`
        : ' Over-scoping tasks creates paralysis and pushes you toward fast dopamine.'
    }`,
    rootIssues: `1) Over-scoping tasks into paralyzing chunks.\n2) Waiting for motivation instead of using 5-minute physical triggers.\n3) ${
      challenges.length > 0
        ? `Recurring hurdles: ${challenges.slice(0, 3).join(' · ')}.`
        : 'Mid-focus racing thoughts pulling you away before parking them.'
    }`,
    actionPlan: `${
      extraSnippet ? `• Take one 5-minute action directly on what you noted: "${extraSnippet.slice(0, 90)}".\n` : ''
    }• 5-Minute Ignition Rule: never start a whole chapter — only step #1.\n• Park every sudden thought in Ideas immediately.\n• Re-run while online for full Gemini deep analysis of your memory vault.`,
    lifeBalanceMap:
      'Anchor your day on 3 pillars: 1 deep-work peak block, 1 genuine phone-free recharge block, and a 2-minute evening budget check.',
    deepQuestions: [
      'What exact trigger moment pulls you into mindless scrolling without noticing?',
      'If you retired just one draining habit over the next 30 days, which one creates the biggest domino effect?',
      'Which task or project are you delaying mostly because you fear doing it imperfectly?',
    ],
  };
}

/**
 * 5. Standalone Schedule / Text File Parser (Online & Offline)
 */
export function runStandaloneScheduleParser(params: {
  textContent: string;
  fileName: string;
  lang: AppLang;
}): {
  reply: string;
  tasks: GripoAgentResponse['tasks'];
  calendarBlocks: GripoAgentResponse['calendarBlocks'];
} {
  const lines = params.textContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const tasks: GripoAgentResponse['tasks'] = [];
  const calendarBlocks: GripoAgentResponse['calendarBlocks'] = [];

  for (const line of lines.slice(0, 12)) {
    const timeMatch = line.match(/\b(\d{1,2}):(\d{2})\b/);
    if (timeMatch) {
      const hh = String(Math.min(23, Number(timeMatch[1]))).padStart(2, '0');
      const mm = timeMatch[2];
      const title = line.replace(timeMatch[0], '').replace(/^[-–•:|,\s]+/, '').trim() || line;
      calendarBlocks.push({
        title: title.slice(0, 70),
        startTime: `${hh}:${mm}`,
        durationMin: 60,
        category: 'lecture',
        isFirstLecture: calendarBlocks.length === 0,
        prepMinutesBefore: calendarBlocks.length === 0 ? 30 : 15,
      });
    } else if (tasks.length < 5) {
      tasks.push({
        title: line.slice(0, 72),
        subject: params.lang === 'ar' ? 'من الجدول' : 'Schedule',
        estimatedMinutes: 45,
        microSteps: buildLocalMicroSteps(line.slice(0, 48), params.lang)
          .slice(0, 3)
          .map((s) => ({ text: s.text, minutes: s.minutes })),
      });
    }
  }

  return {
    reply:
      params.lang === 'ar'
        ? `قرأت «${params.fileName}» محلياً على جهازك واستخرجت ${calendarBlocks.length} مواعيد و${tasks.length} مهام جاهزة للتنفيذ!`
        : `Parsed "${params.fileName}" locally on your device: extracted ${calendarBlocks.length} calendar blocks and ${tasks.length} tasks!`,
    tasks,
    calendarBlocks,
  };
}

/**
 * 6. Ephemeral Chat -> Grip Living Consciousness Distiller
 * Synthesizes meaningful behavioral, personal, goal, study, and budget patterns
 * from a chat session BEFORE the raw chat turns are auto-deleted.
 */
export async function distillConversationIntoConsciousness(params: {
  transcript: Array<{ role: 'user' | 'gripo'; text: string; timestamp?: string }>;
  existingConsciousness: string;
  importedMemories: string;
  lang: AppLang;
  aiEngine: AiEngineMode;
}): Promise<{
  updatedConsciousness: string;
  sessionHighlights: string[];
  usedAi: boolean;
}> {
  const userTurns = params.transcript
    .filter((t) => t.role === 'user' && t.text.trim().length >= 3)
    .map((t) => t.text.trim());

  if (userTurns.length === 0) {
    return {
      updatedConsciousness: params.existingConsciousness,
      sessionHighlights: [],
      usedAi: false,
    };
  }

  // Try cloud AI distillation first when online & not locked to offline mode
  if (
    params.aiEngine !== 'offline' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine !== false
  ) {
    try {
      const res = await authenticatedApiFetch('/api/ai/distill-memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: params.transcript.slice(-28),
          existingConsciousness: params.existingConsciousness,
          importedMemories: params.importedMemories,
          lang: params.lang,
          enginePreference: params.aiEngine === 'opensource' ? 'opensource' : 'gemini',
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data;
        if (
          data &&
          typeof data.updatedConsciousness === 'string' &&
          data.updatedConsciousness.trim().length > 20
        ) {
          return {
            updatedConsciousness: data.updatedConsciousness.trim().slice(0, 7500),
            sessionHighlights: Array.isArray(data.sessionHighlights)
              ? data.sessionHighlights.filter((s: unknown): s is string => typeof s === 'string').slice(0, 4)
              : [],
            usedAi: true,
          };
        }
      }
    } catch {
      // Fall through to deterministic local distillation
    }
  }

  // Deterministic Offline Consciousness Distiller (extracts structured cues with zero data loss)
  const isAr = params.lang === 'ar';
  const dateLabel = new Date().toISOString().slice(0, 10);
  const joined = userTurns.join(' | ');

  const goalsAndTasks = userTurns
    .filter((u) =>
      /(ذاكر|مذاكرة|محاضر|امتحان|كورس|مشروع|مهمة|هدف|عايز|عاوز|لازم|هعمل|هبدأ|study|exam|lecture|project|task|goal|need to|plan)/i.test(
        u
      )
    )
    .slice(-4);

  const emotionalAndFocusCues = userTurns
    .filter((u) =>
      /(تعبان|زهقت|مشتت|ضغط|قلق|كسل|تسويف|مؤجل|مبسوط|متحمس|فخور|overwhelmed|tired|stuck|anxious|distracted|procrastinat|motivated|stressed)/i.test(
        u
      )
    )
    .slice(-3);

  const financialCues = userTurns
    .filter((u) =>
      /(صرفت|مصروف|ميزاني|فلوس|جنيه|دولار|ريال|يورو|اشتريت|budget|spent|expense|money|egp|usd|sar)/i.test(
        u
      )
    )
    .slice(-3);

  const highlights: string[] = [];
  if (goalsAndTasks.length > 0) {
    highlights.push(
      isAr
        ? `أهداف ومهام نشطة: ${goalsAndTasks.map((g) => g.slice(0, 90)).join(' · ')}`
        : `Active goals/tasks: ${goalsAndTasks.map((g) => g.slice(0, 90)).join(' · ')}`
    );
  }
  if (emotionalAndFocusCues.length > 0) {
    highlights.push(
      isAr
        ? `حالة التركيز والمحفزات: ${emotionalAndFocusCues.map((e) => e.slice(0, 90)).join(' · ')}`
        : `Focus/emotional triggers: ${emotionalAndFocusCues.map((e) => e.slice(0, 90)).join(' · ')}`
    );
  }
  if (financialCues.length > 0) {
    highlights.push(
      isAr
        ? `إشارات الميزانية والمصروف: ${financialCues.map((f) => f.slice(0, 90)).join(' · ')}`
        : `Budget/spending cues: ${financialCues.map((f) => f.slice(0, 90)).join(' · ')}`
    );
  }
  if (highlights.length === 0) {
    highlights.push(
      isAr
        ? `نقاط الجلسة: ${joined.slice(0, 220)}`
        : `Session takeaways: ${joined.slice(0, 220)}`
    );
  }

  const sessionBlock = isAr
    ? `[جلسة ${dateLabel}]\n${highlights.map((h) => `• ${h}`).join('\n')}`
    : `[Session ${dateLabel}]\n${highlights.map((h) => `• ${h}`).join('\n')}`;

  const prev = params.existingConsciousness.trim();
  const merged = prev ? `${prev}\n\n${sessionBlock}` : sessionBlock;

  // Keep bounded to 7,500 chars by preserving the most recent sessions if it ever grows large
  const bounded = merged.length > 7500 ? merged.slice(merged.length - 7500) : merged;

  return {
    updatedConsciousness: bounded,
    sessionHighlights: highlights,
    usedAi: false,
  };
}

/**
 * 7. First-Launch Unified Consciousness Synthesizer
 * Merges the user's multi-select + custom Discovery Interview answers WITH
 * their combined imported memories from ChatGPT / Gemini / Claude / Grok / Kimi
 * into one tailored Living Consciousness, Dan Koe Blueprint, and Starter Habits.
 */
export async function synthesizeUnifiedOnboardingConsciousness(params: {
  answers: DiscoverySessionAnswers;
  importedMemories: string;
  lang: AppLang;
  aiEngine: AiEngineMode;
}): Promise<{
  unifiedConsciousness: string;
  blueprint: Partial<LifeResetBlueprint>;
  starterHabits: HabitItem[];
  partnerGreeting: string;
}> {
  const { answers, importedMemories, lang, aiEngine } = params;
  const isAr = lang === 'ar';
  const nowIso = new Date().toISOString();

  if (
    aiEngine !== 'offline' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine !== false
  ) {
    try {
      const res = await authenticatedApiFetch('/api/ai/synthesize-consciousness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          answers,
          importedMemories,
          lang,
          enginePreference: aiEngine === 'opensource' ? 'opensource' : 'gemini',
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const d = json?.data;
        if (d && typeof d.unifiedConsciousness === 'string' && d.unifiedConsciousness.trim().length > 20) {
          const rawHabits = Array.isArray(d.starterHabits) ? d.starterHabits : [];
          const starterHabits: HabitItem[] = rawHabits.slice(0, 3).map(
            (h: { title?: string; frequency?: string; attachedTo?: string; replaces?: string }, idx: number) => ({
              id: `hab-init-${Date.now()}-${idx}`,
              title: String(h.title || '').trim() || (isAr ? 'خطوة تركيز يومية' : 'Daily Focus Block'),
              frequency: h.frequency === 'weekly' ? 'weekly' : 'daily',
              attachedTo:
                String(h.attachedTo || '').trim() ||
                answers.anchorHabits[0] ||
                (isAr ? 'بعد قهوة الصبح / الصلاة' : 'After morning routine'),
              replaces:
                String(h.replaces || '').trim() ||
                answers.replaceHabits[0] ||
                (isAr ? 'بدل السكرول العشوائي' : 'Replaces mindless scrolling'),
              createdAt: nowIso,
              completedDates: [],
            })
          );

          return {
            unifiedConsciousness: d.unifiedConsciousness.trim().slice(0, 7500),
            blueprint: {
              stage: 1,
              antiVision: String(d.antiVision || '').trim(),
              vision: String(d.vision || '').trim(),
              oneYearGoal: String(d.oneYearGoal || d.vision || '').trim(),
              oneMonthProject: String(d.oneMonthProject || '').trim(),
              dailyLevers: Array.isArray(d.dailyLevers)
                ? d.dailyLevers.filter((x: unknown): x is string => typeof x === 'string').slice(0, 4)
                : [],
            },
            starterHabits,
            partnerGreeting: String(d.partnerGreeting || '').trim(),
          };
        }
      }
    } catch {
      // Fall through to deterministic local synthesis
    }
  }

  // Rich Deterministic Offline Unified Consciousness Synthesizer
  const routineText = answers.dailyRoutine.join(' · ') || (isAr ? 'جدول يومي متغير' : 'Flexible daily routine');
  const antiVisionText =
    answers.antiVisionTriggers.join('، ') ||
    (isAr ? 'التسويف والسكرول العشوائي' : 'Delay and endless scrolling');
  const visionText =
    answers.visionGoals.join('، ') ||
    (isAr ? 'شخص منضبط وهادي البال' : 'Calm, consistent achiever');
  const hurdlesText = answers.adhdChallenges.join(' · ');
  const chosenHabits = (answers.targetHabits.length > 0
    ? answers.targetHabits
    : [isAr ? `جلسة تركيز ${answers.focusSpanMin} دقيقة` : `${answers.focusSpanMin}-min deep focus`]
  ).slice(0, 3);
  const anchorDefault = answers.anchorHabits[0] || (isAr ? 'بعد أول صلاة أو قهوة الصبح' : 'After morning coffee');
  const replaceDefault = answers.replaceHabits[0] || (isAr ? 'بدل الـ Reels والشورتس' : 'Replaces Shorts/Reels');

  const importedSnippet = importedMemories.trim()
    ? importedMemories.trim().slice(0, 2200)
    : '';

  const unifiedConsciousness = isAr
    ? [
        `[الهوية والروتين اليومي]`,
        `الروتين: ${routineText}. مدة التركيز المريحة: ${answers.focusSpanMin} دقيقة. الميزانية: ${answers.budgetTotal} ${answers.currency} / ${answers.periodDays} أيام.`,
        ``,
        `[ما يرفضه المستخدم (Anti-Vision) وتحديات الـ ADHD]`,
        `الواقع المرفوض: ${antiVisionText}.`,
        `التحديات: ${hurdlesText || 'التشتت قبل البداية'}.`,
        ``,
        `[الرؤية والعادات المختارة (Habit Stacking)]`,
        `الهوية المستهدفة: ${visionText}.`,
        `العادات الأساسية (${chosenHabits.length}): ${chosenHabits.join(' · ')} | مربوطة بـ: ${answers.anchorHabits.join(' · ') || anchorDefault} | تستبدل: ${answers.replaceHabits.join(' · ') || replaceDefault}.`,
        ...(importedSnippet
          ? [``, `[خلاصة الذاكرة المدمجة من حسابات الـ AI السابقة]`, importedSnippet]
          : []),
      ].join('\n')
    : [
        `[Identity & Daily Rhythm]`,
        `Routine: ${routineText}. Preferred focus block: ${answers.focusSpanMin}m. Budget: ${answers.budgetTotal} ${answers.currency} / ${answers.periodDays} days.`,
        ``,
        `[Anti-Vision & ADHD Triggers]`,
        `Refusing to repeat: ${antiVisionText}.`,
        `Key hurdles: ${hurdlesText || 'Task initiation friction'}.`,
        ``,
        `[Vision & Habit Stack]`,
        `Target identity: ${visionText}.`,
        `Core habits (${chosenHabits.length}): ${chosenHabits.join(' · ')} | Attached to: ${answers.anchorHabits.join(' · ') || anchorDefault} | Replaces: ${answers.replaceHabits.join(' · ') || replaceDefault}.`,
        ...(importedSnippet
          ? [``, `[Merged Multi-AI Memory Summary]`, importedSnippet]
          : []),
      ].join('\n');

  const starterHabits: HabitItem[] = chosenHabits.map((title, idx) => ({
    id: `hab-init-${Date.now()}-${idx}`,
    title,
    frequency: /(أسبوع|عائل|weekly|family)/i.test(title) ? 'weekly' : 'daily',
    attachedTo: answers.anchorHabits[idx] || anchorDefault,
    replaces: answers.replaceHabits[idx] || replaceDefault,
    createdAt: nowIso,
    completedDates: [],
  }));

  return {
    unifiedConsciousness: unifiedConsciousness.slice(0, 7500),
    blueprint: {
      stage: 1,
      antiVision: antiVisionText,
      vision: visionText,
      oneYearGoal: visionText,
      oneMonthProject: chosenHabits[0] || visionText,
      dailyLevers: chosenHabits.slice(0, 2),
      constraints: answers.replaceHabits.slice(0, 2),
    },
    starterHabits,
    partnerGreeting: isAr
      ? `تم تكوين وعيك المدمج الخاص بيك ✓. أنا فاهم يومك وعاداتك وتحدياتك، ومجهزلك ${starterHabits.length} عادات واقعية تبدأ بيهم بهدوء.`
      : `Your unified Grip consciousness is ready ✓. I understand your routine and goals, and seeded ${starterHabits.length} realistic habits to start calmly.`,
  };
}


