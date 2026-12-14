import {
  AiEngineMode,
  BudgetPlan,
  CalendarBlock,
  ChatTurn,
  ExpenseEntry,
  formatCurrencyUnit,
  GripoAgentResponse,
  GripSettings,
  HabitItem,
  IntentionItem,
  LifeResetBlueprint,
  MedicalCourseRoadmap,
  MicroStep,
  MirrorAnalysisReport,
  PointsLedgerEntry,
  StudyTask,
  UserMemoryVault,
  WinRecord,
} from '../types/grip';
import {
  convertCurrencyAmount,
  detectCurrencyNearNumber,
  detectDeclaredHomeCurrency,
  detectDirectFxQuery,
  extractAllCurrencyMentions,
  formatRateSourceLabel,
  FxRateSnapshot,
  getCurrencyDisplayName,
  normalizeMessyFinanceText,
} from './currencyEngine';

const STORAGE_KEYS = {
  settings: 'gripo_settings_v3',
  tasks: 'gripo_tasks_v2',
  blocks: 'gripo_blocks_v2',
  budget: 'gripo_budget_v2',
  expenses: 'gripo_expenses_v2',
  ledger: 'gripo_points_ledger_v1',
  intentions: 'gripo_intentions_v2',
  wins: 'gripo_wins_v2',
  chat: 'gripo_chat_v2',
  memory: 'gripo_memory_vault_v1',
  resetChat: 'gripo_reset_chat_v1',
  blueprint: 'gripo_life_blueprint_v1',
  mirror: 'gripo_mirror_report_v1',
  roadmaps: 'gripo_medical_roadmaps_v1',
  habits: 'gripo_habits_v1',
} as const;

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffCalendarDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((toUtc - fromUtc) / 86_400_000));
}

/**
 * Mindset-first streak evaluator:
 * Allows up to 2 full missed days (maxGraceDays = 2) WITHOUT breaking the user's streak!
 */
export function evaluateStreakWithGrace(
  settings: GripSettings,
  todayKey: string = getTodayKey()
): {
  streakDays: number;
  graceDaysUsed: number;
  missedDays: number;
  status: 'active' | 'grace_protected' | 'fresh_start';
} {
  const maxGrace = settings.maxGraceDays ?? 2;
  const diff = diffCalendarDays(settings.lastActiveDate || todayKey, todayKey);
  const missedDays = Math.max(0, diff - 1);

  if (missedDays === 0) {
    return {
      streakDays: settings.streakDays,
      graceDaysUsed: 0,
      missedDays: 0,
      status: 'active',
    };
  }
  if (missedDays <= maxGrace) {
    return {
      streakDays: settings.streakDays,
      graceDaysUsed: missedDays,
      missedDays,
      status: 'grace_protected',
    };
  }
  return {
    streakDays: 0,
    graceDaysUsed: 0,
    missedDays,
    status: 'fresh_start',
  };
}

export function applyActivityToStreak(
  settings: GripSettings,
  todayKey: string = getTodayKey()
): Partial<GripSettings> {
  const evaluated = evaluateStreakWithGrace(settings, todayKey);
  const alreadyActiveToday = settings.lastActiveDate === todayKey && settings.streakDays > 0;
  return {
    streakDays: alreadyActiveToday ? evaluated.streakDays : evaluated.streakDays + 1,
    graceDaysUsed: 0,
    lastActiveDate: todayKey,
  };
}

export function getDefaultSettings(): GripSettings {
  return {
    hasCompletedOnboarding: false,
    lang: 'ar',
    theme: 'dark',
    aiEngine: 'gemini',
    bionicReading: false,
    focusSpanMin: 25,
    adhdChallenges: ['الشلل قبل البداية والتسويف', 'سحبة الشورتس والريلز (الدوبامين الرخيص)'],
    dailyFocusGoalMin: 120,
    streakDays: 0,
    graceDaysUsed: 0,
    maxGraceDays: 2,
    focusedMinutesToday: 0,
    dailyFocusLog: {},
    totalSnoozesToday: 0,
    completedFirstTryToday: 0,
    lastActiveDate: getTodayKey(),
    quickIdeaNotifEnabled: true,
    wakeWordEnabled: false,
    shortFormGuard: {
      enabled: false,
      guardYoutubeShorts: true,
      guardInstagramReels: true,
      guardTiktok: true,
      autoPauseOnCalls: true,
      shortsExitedToday: 0,
    },
  };
}

export function getSeedBudget(): BudgetPlan {
  return {
    label: 'ميزانية الأسبوع',
    totalEgp: 700,
    currency: 'PTS',
    displayAsPoints: true,
    periodDays: 7,
    startDateKey: getTodayKey(),
    aiAdvice:
      'الـ 700 نقطة على 7 أيام يعملوا 100 نقطة في اليوم. لما تذكر عملتك في الشات (مثلاً بالمصري) وأي مبلغ بعملة تانية زي الدولار، جريب بيحوّله تلقائي لنفس عملتك!',
  };
}

export function getSeedTasks(): StudyTask[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'task-starter-1',
      title: 'أول جلسة تركيز هادية (25 دقيقة بدون تشتت)',
      subject: 'أولوية اليوم',
      estimatedMinutes: 25,
      isPriority: true,
      completed: false,
      snoozeCount: 0,
      createdAt: now,
      microSteps: [
        {
          id: 'ms-1',
          text: 'افتح الملف أو المهمة اللي مأجلها واقرأ أول سطرين بس بدون ضغط',
          minutes: 5,
          done: false,
        },
        {
          id: 'ms-2',
          text: 'اشتغل أو ذاكر 15 دقيقة متواصلة والموبايل بعيد عن إيدك',
          minutes: 15,
          done: false,
        },
        {
          id: 'ms-3',
          text: 'اكتب في سطر واحد إيه اللي أنجزته عشان تكسب دوبامين حقيقي',
          minutes: 5,
          done: false,
        },
      ],
    },
  ];
}

export function getSeedBlocks(): CalendarBlock[] {
  return [];
}

export function getSeedExpenses(): ExpenseEntry[] {
  return [];
}

export function getSeedIntentions(): IntentionItem[] {
  return [];
}

export function getSeedWins(): WinRecord[] {
  return [];
}

export function getSeedHabits(): HabitItem[] {
  return [];
}

export function getSeedChat(): ChatTurn[] {
  return [
    {
      id: 'chat-welcome',
      role: 'gripo',
      mood: 'happy',
      text: 'أهلاً يا بطل! أنا جريب. اكتبلي أو كلمني عن مهامك، مواعيدك، مصاريفك بأي عملة، أو ارفعلي ملف محاضرة (PDF/PPTX/DOCX) عشان نقسّمه لمحطات ونذاكره مع بعض.',
      timestamp: new Date().toISOString(),
    },
  ];
}

export function getDefaultBlueprint(): LifeResetBlueprint {
  return {
    stage: 1,
    antiVision: '',
    vision: '',
    oneYearGoal: '',
    oneMonthProject: '',
    dailyLevers: [],
    constraints: [],
  };
}

export function getDefaultMemory(): UserMemoryVault {
  return { rawMemories: '', updatedAt: '' };
}

export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded: boolean;
  recovered: boolean;
}

type StorageHealthListener = (issue: {
  type: 'quota_exceeded' | 'corrupted_recovered';
  key: string;
}) => void;

const storageHealthListeners = new Set<StorageHealthListener>();

export function subscribeStorageHealth(listener: StorageHealthListener): () => void {
  storageHealthListeners.add(listener);
  return () => {
    storageHealthListeners.delete(listener);
  };
}

function notifyStorageHealth(type: 'quota_exceeded' | 'corrupted_recovered', key: string): void {
  for (const listener of storageHealthListeners) {
    try {
      listener({ type, key });
    } catch {
      // Never let listener errors cascade into storage operations
    }
  }
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readArray<T>(key: string, fallback: () => T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      notifyStorageHealth('corrupted_recovered', key);
      return fallback();
    }
    return parsed as T[];
  } catch {
    notifyStorageHealth('corrupted_recovered', key);
    return fallback();
  }
}

function readObject<T extends object>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      notifyStorageHealth('corrupted_recovered', key);
      return fallback();
    }
    return parsed as T;
  } catch {
    notifyStorageHealth('corrupted_recovered', key);
    return fallback();
  }
}

function readNullableObject<T extends object>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null) return null;
    if (!isPlainObject(parsed)) {
      notifyStorageHealth('corrupted_recovered', key);
      return null;
    }
    return parsed as T;
  } catch {
    notifyStorageHealth('corrupted_recovered', key);
    return null;
  }
}

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(err.message)
  );
}

function trimNonCriticalStorageCaches(): void {
  try {
    // Trim chat history to the most recent 40 turns to free space without touching ledger/tasks
    const rawChat = localStorage.getItem(STORAGE_KEYS.chat);
    if (rawChat) {
      const parsed: unknown = JSON.parse(rawChat);
      if (Array.isArray(parsed) && parsed.length > 40) {
        localStorage.setItem(STORAGE_KEYS.chat, JSON.stringify(parsed.slice(-40)));
      }
    }
    const rawReset = localStorage.getItem(STORAGE_KEYS.resetChat);
    if (rawReset) {
      const parsed: unknown = JSON.parse(rawReset);
      if (Array.isArray(parsed) && parsed.length > 20) {
        localStorage.setItem(STORAGE_KEYS.resetChat, JSON.stringify(parsed.slice(-20)));
      }
    }
  } catch {
    // Ignore secondary cleanup failure
  }
}

function writeJson<T>(key: string, val: T): StorageWriteResult {
  const payload = JSON.stringify(val);
  try {
    localStorage.setItem(key, payload);
    return { ok: true, quotaExceeded: false, recovered: false };
  } catch (err) {
    if (isQuotaError(err)) {
      trimNonCriticalStorageCaches();
      try {
        localStorage.setItem(key, payload);
        return { ok: true, quotaExceeded: true, recovered: true };
      } catch {
        notifyStorageHealth('quota_exceeded', key);
        return { ok: false, quotaExceeded: true, recovered: false };
      }
    }
    return { ok: false, quotaExceeded: false, recovered: false };
  }
}

export const gripStorage = {
  loadSettings: (): GripSettings => {
    const loaded = readObject(STORAGE_KEYS.settings, getDefaultSettings);
    const normalizedEngine: AiEngineMode =
      loaded.aiEngine === 'gemini' ||
      loaded.aiEngine === 'ondevice' ||
      loaded.aiEngine === 'opensource' ||
      loaded.aiEngine === 'offline'
        ? loaded.aiEngine
        : 'gemini';
    const today = getTodayKey();
    const isSameDay = !loaded.lastActiveDate || loaded.lastActiveDate === today;
    const rawLog = isPlainObject(loaded.dailyFocusLog)
      ? (loaded.dailyFocusLog as Record<string, number>)
      : {};
    const focusedMinutesToday = isSameDay
      ? Math.max(0, Number(loaded.focusedMinutesToday) || 0)
      : Math.max(0, Number(rawLog[today]) || 0);
    return {
      ...getDefaultSettings(),
      ...loaded,
      aiEngine: normalizedEngine,
      focusedMinutesToday,
      dailyFocusLog: rawLog,
      totalSnoozesToday: isSameDay ? Math.max(0, Number(loaded.totalSnoozesToday) || 0) : 0,
      completedFirstTryToday: isSameDay
        ? Math.max(0, Number(loaded.completedFirstTryToday) || 0)
        : 0,
      shortFormGuard: {
        ...getDefaultSettings().shortFormGuard,
        ...(isPlainObject(loaded.shortFormGuard) ? loaded.shortFormGuard : {}),
      },
    };
  },
  saveSettings: (v: GripSettings) => writeJson(STORAGE_KEYS.settings, v),

  loadTasks: () => readArray(STORAGE_KEYS.tasks, getSeedTasks),
  saveTasks: (v: StudyTask[]) => writeJson(STORAGE_KEYS.tasks, v),

  loadBlocks: () => readArray(STORAGE_KEYS.blocks, getSeedBlocks),
  saveBlocks: (v: CalendarBlock[]) => writeJson(STORAGE_KEYS.blocks, v),

  loadBudget: () => {
    const loaded = readObject(STORAGE_KEYS.budget, getSeedBudget);
    return {
      ...getSeedBudget(),
      ...loaded,
      currency: typeof loaded.currency === 'string' && loaded.currency ? loaded.currency : 'PTS',
      displayAsPoints: typeof loaded.displayAsPoints === 'boolean' ? loaded.displayAsPoints : true,
    };
  },
  saveBudget: (v: BudgetPlan) => writeJson(STORAGE_KEYS.budget, v),

  loadExpenses: () => readArray(STORAGE_KEYS.expenses, getSeedExpenses),
  saveExpenses: (v: ExpenseEntry[]) => writeJson(STORAGE_KEYS.expenses, v),

  loadIntentions: () => readArray(STORAGE_KEYS.intentions, getSeedIntentions),
  saveIntentions: (v: IntentionItem[]) => writeJson(STORAGE_KEYS.intentions, v),

  loadWins: () => readArray(STORAGE_KEYS.wins, getSeedWins),
  saveWins: (v: WinRecord[]) => writeJson(STORAGE_KEYS.wins, v),

  loadChat: () => readArray(STORAGE_KEYS.chat, getSeedChat),
  saveChat: (v: ChatTurn[]) => writeJson(STORAGE_KEYS.chat, v),

  loadMemory: () => readObject(STORAGE_KEYS.memory, getDefaultMemory),
  saveMemory: (v: UserMemoryVault) => writeJson(STORAGE_KEYS.memory, v),

  loadResetChat: () => readArray<ChatTurn>(STORAGE_KEYS.resetChat, () => []),
  saveResetChat: (v: ChatTurn[]) => writeJson(STORAGE_KEYS.resetChat, v),

  loadBlueprint: () => readObject(STORAGE_KEYS.blueprint, getDefaultBlueprint),
  saveBlueprint: (v: LifeResetBlueprint) => writeJson(STORAGE_KEYS.blueprint, v),

  loadMirror: () => readNullableObject<MirrorAnalysisReport>(STORAGE_KEYS.mirror),
  saveMirror: (v: MirrorAnalysisReport | null) => writeJson(STORAGE_KEYS.mirror, v),

  loadRoadmaps: () => readArray<MedicalCourseRoadmap>(STORAGE_KEYS.roadmaps, () => []),
  saveRoadmaps: (v: MedicalCourseRoadmap[]) => writeJson(STORAGE_KEYS.roadmaps, v),

  loadLedger: () => readArray<PointsLedgerEntry>(STORAGE_KEYS.ledger, () => []),
  saveLedger: (v: PointsLedgerEntry[]) => writeJson(STORAGE_KEYS.ledger, v),

  loadHabits: () => readArray<HabitItem>(STORAGE_KEYS.habits, getSeedHabits),
  saveHabits: (v: HabitItem[]) => writeJson(STORAGE_KEYS.habits, v),

  loadTaskWhy: (taskId: string): string => {
    try {
      const modern = localStorage.getItem(`gripo_task_why_${taskId}`);
      if (modern !== null) return modern;
      // Migrate legacy un-prefixed key cleanly
      const legacy = localStorage.getItem(`grip_task_why_${taskId}`);
      if (legacy !== null) {
        localStorage.setItem(`gripo_task_why_${taskId}`, legacy);
        localStorage.removeItem(`grip_task_why_${taskId}`);
        return legacy;
      }
      return '';
    } catch {
      return '';
    }
  },
  saveTaskWhy: (taskId: string, text: string): void => {
    try {
      if (text.trim()) {
        localStorage.setItem(`gripo_task_why_${taskId}`, text);
      } else {
        localStorage.removeItem(`gripo_task_why_${taskId}`);
      }
      localStorage.removeItem(`grip_task_why_${taskId}`);
    } catch {
      // ignore
    }
  },
  removeTaskWhy: (taskId: string): void => {
    try {
      localStorage.removeItem(`gripo_task_why_${taskId}`);
      localStorage.removeItem(`grip_task_why_${taskId}`);
    } catch {
      // ignore
    }
  },

  exportFullBackupJson: (): string => {
    const dump: Record<string, unknown> = {
      _format: 'grip-backup-v2',
      _exportedAt: new Date().toISOString(),
      keys: {} as Record<string, unknown>,
    };
    const keysBucket = dump.keys as Record<string, unknown>;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('gripo_') ||
            k.startsWith('grip_task_why_') ||
            k === 'grip_fx_usd_rates_v2')
        ) {
          const raw = localStorage.getItem(k);
          if (raw === null) continue;
          try {
            keysBucket[k] = JSON.parse(raw);
          } catch {
            keysBucket[k] = raw;
          }
        }
      }
    } catch {
      // ignore
    }
    return JSON.stringify(dump, null, 2);
  },

  importFullBackupJson: (rawJson: string): { ok: boolean; restoredCount: number; error?: string } => {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (!isPlainObject(parsed)) {
        return { ok: false, restoredCount: 0, error: 'Invalid backup JSON object.' };
      }
      const sourceMap = isPlainObject(parsed.keys)
        ? (parsed.keys as Record<string, unknown>)
        : (parsed as Record<string, unknown>);
      let restoredCount = 0;
      for (const [k, v] of Object.entries(sourceMap)) {
        if (
          k.startsWith('gripo_') ||
          k.startsWith('grip_task_why_') ||
          k === 'grip_fx_usd_rates_v2'
        ) {
          const targetKey = k.startsWith('grip_task_why_')
            ? k.replace(/^grip_task_why_/, 'gripo_task_why_')
            : k;
          localStorage.setItem(
            targetKey,
            typeof v === 'string' && targetKey.startsWith('gripo_task_why_')
              ? v
              : JSON.stringify(v)
          );
          restoredCount++;
        }
      }
      if (restoredCount === 0) {
        return { ok: false, restoredCount: 0, error: 'No Grip keys found in backup file.' };
      }
      return { ok: true, restoredCount };
    } catch (err) {
      return {
        ok: false,
        restoredCount: 0,
        error: err instanceof Error ? err.message : 'Failed to parse backup JSON.',
      };
    }
  },
};

export function buildLocalMicroSteps(title: string, lang: 'ar' | 'en'): MicroStep[] {
  const ts = Date.now();
  if (lang === 'en') {
    return [
      { id: `ms-${ts}-1`, text: `Open "${title}" and read only the first heading`, minutes: 4, done: false },
      { id: `ms-${ts}-2`, text: `Study the core section calmly without rushing`, minutes: 15, done: false },
      { id: `ms-${ts}-3`, text: `Write 3 quick recall points on scratch paper`, minutes: 10, done: false },
    ];
  }
  return [
    { id: `ms-${ts}-1`, text: `افتح "${title}" واقرأ أول عنوان بس عشان تكسر رهبة البداية`, minutes: 4, done: false },
    { id: `ms-${ts}-2`, text: `ذاكر أول جزء بتركيز هادي 15 دقيقة`, minutes: 15, done: false },
    { id: `ms-${ts}-3`, text: `اكتب 3 نقاط فهمتهم بإيدك على ورقة جانبية`, minutes: 10, done: false },
  ];
}

export function parseAgentMessageLocally(
  rawText: string,
  lang: 'ar' | 'en',
  defaultCurrency: string = 'PTS',
  options?: {
    homeCurrency?: string;
    displayAsPoints?: boolean;
    rates?: Record<string, number>;
    fxSnapshot?: FxRateSnapshot;
  }
): GripoAgentResponse {
  const normalized = normalizeMessyFinanceText(rawText);
  const fxInput = options?.fxSnapshot || options?.rates;

  const existingHome =
    options?.homeCurrency && options.homeCurrency !== 'PTS'
      ? options.homeCurrency.toUpperCase()
      : defaultCurrency && defaultCurrency !== 'PTS'
        ? defaultCurrency.toUpperCase()
        : undefined;

  const declaredHome = detectDeclaredHomeCurrency(normalized);
  const allMentions = extractAllCurrencyMentions(normalized);
  const effectiveHomeCurrency = declaredHome || existingHome;
  const displayAsPoints = options?.displayAsPoints ?? defaultCurrency === 'PTS';
  const unitForDisplay = formatCurrencyUnit(
    effectiveHomeCurrency || defaultCurrency || 'PTS',
    lang,
    displayAsPoints
  );

  const res: GripoAgentResponse = {
    reply: '',
    mood: 'happy',
    spendingAdvice: '',
    tasks: [],
    calendarBlocks: [],
    budgetUpdate: {
      hasUpdate: false,
      totalEgp: 0,
      currency: defaultCurrency || 'PTS',
      homeCurrencyLearned: declaredHome || undefined,
      periodDays: 7,
      label: '',
    },
    expenses: [],
    intentions: [],
  };

  // 0) Direct FX query without mutating balance (e.g. "100 دولار بكام مصري؟" / "convert 50 EUR to EGP")
  const fxQuery = detectDirectFxQuery(normalized, effectiveHomeCurrency);
  if (fxQuery) {
    const fx = convertCurrencyAmount(fxQuery.amount, fxQuery.fromCode, fxQuery.toCode, fxInput);
    if (fx.usedConversion) {
      const fromLabel = getCurrencyDisplayName(fxQuery.fromCode, lang);
      const toLabel = getCurrencyDisplayName(fxQuery.toCode, lang);
      const srcLabel = formatRateSourceLabel(fx.rateSource, lang);
      res.budgetUpdate.conversionNote = `${fxQuery.amount} ${fromLabel} ≈ ${fx.converted} ${toLabel}`;
      res.budgetUpdate.fxRate = fx.rate;
      res.budgetUpdate.rateSource = fx.rateSource;
      res.budgetUpdate.rateTimestamp = fx.rateTimestamp;
      res.reply =
        lang === 'ar'
          ? `${fxQuery.amount} ${fromLabel} تساوي تقريباً ${fx.converted} ${toLabel} (سعر الصرف ${fx.rate} · ${srcLabel}).`
          : `${fxQuery.amount} ${fromLabel} is approximately ${fx.converted} ${toLabel} (rate ${fx.rate} · ${srcLabel}).`;
      res.mood = 'lightbulb';
      return res;
    }
  }

  // 1) Sudden income / windfall / bonus (e.g. "جالي دخل مفاجئ 100 دولار" / "جالي مية دولار فجأة" / "got $100 bonus")
  const suddenIncomeRegex =
    /(?:دخل\s*مفاج(?:ئ|أ|ء)?|جالي|جالى|جاتلي|جاتلى|وصلني|وصلنى|اتحولي|اتحولى|حولولي|كسبت|مكافأة|مكافأه|بونص|إضافي|اضافي|فجأة|مفاجئ|مفاجأ|windfall|bonus|sudden\s*income|extra\s*income|received|earned|got\s*(?:paid|extra|a\s+sudden)?)\D{0,28}(\d+(?:\.\d+)?)/i;
  const suddenMatch = suddenIncomeRegex.exec(normalized);

  // 2) Explicit base budget set (e.g. "مصروفي 3000 جنيه" / "معايا 2000 جنيه لأسبوع" / "حطيت 3000 جنيه أسبوعين")
  const baseBudgetRegex =
    /(?:مصروف(?:ي|ى)?|راتب(?:ي|ى)?|مرتب(?:ي|ى)?|ميزاني(?:ة|تي|تى)|أخذت|اخدت|معايا|معاي|حطيت|budget|allowance)\D{0,18}(\d+(?:\.\d+)?)/i;
  const budgetMatch = baseBudgetRegex.exec(normalized);

  if (suddenMatch) {
    const rawAmount = parseFloat(suddenMatch[1]);
    const numPos = suddenMatch.index + suddenMatch[0].indexOf(suddenMatch[1]);
    const amountCurrency =
      detectCurrencyNearNumber(normalized, numPos, suddenMatch[1].length) ||
      allMentions.find((m) => m.code !== effectiveHomeCurrency)?.code ||
      effectiveHomeCurrency ||
      'PTS';

    let finalAmount = Math.round(rawAmount);
    let fxRate = 1;
    let rateSource: GripoAgentResponse['budgetUpdate']['rateSource'] = 'none';
    let rateTimestamp = new Date().toISOString();
    let conversionNote = '';
    const learnedHome = declaredHome || effectiveHomeCurrency;
    let needsHomeCurrencyHint = false;

    if (
      effectiveHomeCurrency &&
      amountCurrency !== 'PTS' &&
      amountCurrency !== effectiveHomeCurrency
    ) {
      const fx = convertCurrencyAmount(rawAmount, amountCurrency, effectiveHomeCurrency, fxInput);
      if (fx.usedConversion) {
        finalAmount = fx.converted;
        fxRate = fx.rate;
        rateSource = fx.rateSource;
        rateTimestamp = fx.rateTimestamp;
        const fromLabel = getCurrencyDisplayName(amountCurrency, lang);
        const toLabel = getCurrencyDisplayName(effectiveHomeCurrency, lang);
        const srcLabel = formatRateSourceLabel(fx.rateSource, lang);
        conversionNote =
          lang === 'ar'
            ? `${rawAmount} ${fromLabel} × ${fx.rate} = ${fx.converted} ${toLabel} (${srcLabel})`
            : `${rawAmount} ${fromLabel} × ${fx.rate} = ${fx.converted} ${toLabel} (${srcLabel})`;
      }
    } else if (!learnedHome && amountCurrency !== 'PTS') {
      // Do NOT silently guess or lock a wrong home currency on a one-off windfall; surface a gentle hint!
      needsHomeCurrencyHint = true;
    }

    res.budgetUpdate = {
      hasUpdate: true,
      mode: 'add',
      totalEgp: finalAmount,
      currency: defaultCurrency || 'PTS',
      homeCurrencyLearned: learnedHome,
      conversionNote: conversionNote || undefined,
      originalAmount: rawAmount,
      originalCurrency: amountCurrency,
      targetCurrency: effectiveHomeCurrency || amountCurrency,
      fxRate,
      rateSource,
      rateTimestamp,
      needsHomeCurrencyHint,
      periodDays: 7,
      label: lang === 'ar' ? 'دخل مفاجئ (احتياطي)' : 'Windfall Reserve',
    };
    res.spendingAdvice = conversionNote
      ? lang === 'ar'
        ? `تم تحويل ${conversionNote} وحفظ +${finalAmount} ${unitForDisplay} في الاحتياطي بدون تضخيم مسموحك اليومي.`
        : `Converted ${conversionNote} and parked +${finalAmount} ${unitForDisplay} safely in Reserve so your daily pace stays steady.`
      : lang === 'ar'
        ? `تمت إضافة +${finalAmount} ${unitForDisplay} إلى رصيد الاحتياطي.`
        : `Parked +${finalAmount} ${unitForDisplay} in your Windfall Reserve.`;
    res.reply = res.spendingAdvice;
    res.mood = 'celebrating';
  } else if (budgetMatch) {
    const rawTotal = parseFloat(budgetMatch[1]);
    const numPos = budgetMatch.index + budgetMatch[0].indexOf(budgetMatch[1]);
    const amountCurrency =
      detectCurrencyNearNumber(normalized, numPos, budgetMatch[1].length) ||
      declaredHome ||
      effectiveHomeCurrency ||
      'PTS';

    let finalTotal = Math.round(rawTotal);
    let fxRate = 1;
    let rateSource: GripoAgentResponse['budgetUpdate']['rateSource'] = 'none';
    let rateTimestamp = new Date().toISOString();
    let conversionNote = '';
    const learnedHome =
      declaredHome || (amountCurrency !== 'PTS' ? amountCurrency : effectiveHomeCurrency);

    if (
      effectiveHomeCurrency &&
      declaredHome === null &&
      amountCurrency !== 'PTS' &&
      amountCurrency !== effectiveHomeCurrency
    ) {
      const fx = convertCurrencyAmount(rawTotal, amountCurrency, effectiveHomeCurrency, fxInput);
      if (fx.usedConversion) {
        finalTotal = fx.converted;
        fxRate = fx.rate;
        rateSource = fx.rateSource;
        rateTimestamp = fx.rateTimestamp;
        const fromLabel = getCurrencyDisplayName(amountCurrency, lang);
        const toLabel = getCurrencyDisplayName(effectiveHomeCurrency, lang);
        const srcLabel = formatRateSourceLabel(fx.rateSource, lang);
        conversionNote =
          lang === 'ar'
            ? `${rawTotal} ${fromLabel} × ${fx.rate} = ${fx.converted} ${toLabel} (${srcLabel})`
            : `${rawTotal} ${fromLabel} × ${fx.rate} = ${fx.converted} ${toLabel} (${srcLabel})`;
      }
    }

    const customDaysMatch = normalized.match(/(\d+)\s*(?:يوم|أيام|ايام|days?)/i);
    const isMonth = /شهر|month/i.test(normalized);
    const periodDays = customDaysMatch
      ? Math.max(1, parseInt(customDaysMatch[1], 10))
      : isMonth
        ? 30
        : 7;
    const perDay = Math.round(finalTotal / periodDays);
    res.budgetUpdate = {
      hasUpdate: true,
      mode: 'set',
      totalEgp: finalTotal,
      currency: defaultCurrency || 'PTS',
      homeCurrencyLearned: learnedHome,
      conversionNote: conversionNote || undefined,
      originalAmount: rawTotal,
      originalCurrency: amountCurrency,
      targetCurrency: learnedHome || amountCurrency,
      fxRate,
      rateSource,
      rateTimestamp,
      periodDays,
      label: isMonth ? 'ميزانية الشهر' : `ميزانية ${periodDays} أيام`,
    };
    res.spendingAdvice =
      lang === 'ar'
        ? `الـ ${finalTotal} ${unitForDisplay} على ${periodDays} أيام يعني ليك حوالي ${perDay} ${unitForDisplay} في اليوم.`
        : `${finalTotal} ${unitForDisplay} over ${periodDays} days gives you ~${perDay} ${unitForDisplay} per day.`;
    res.reply = res.spendingAdvice;
    res.mood = 'celebrating';
  }

  // 3) Expenses — supports BOTH verb-first ("صرفت 12 دولار على شات") AND item-first ("اشتريت كورس بـ 20 يورو" / "bought coffee for €5")
  const expVerbAmountRegex =
    /(?:صرفت|دفعت|اشتريت|spent|paid|bought)\s*(?:\$|€|£)?\s*(\d+(?:\.\d+)?)\s*(?:جنيه(?:ات)?|ج\.?م\.?|دولار(?:ات)?|ريال(?:ات)?|درهم|دراهم|دينار|يورو|نقطة|نقطه|نقط|بوينت|points?|pts|egp|usd|sar|aed|eur|gbp|\$|€|£)?\s*([^،,.]*)/i;
  const expItemFirstRegex =
    /(?:اشتريت|دفعت|صرفت|bought|paid\s+for|spent\s+on)\s+([^،,.\d]{2,36}?)\s*(?:بـ|ب\s*|for\s+)?(?:\$|€|£)?\s*(\d+(?:\.\d+)?)\s*(?:جنيه(?:ات)?|ج\.?م\.?|دولار(?:ات)?|ريال(?:ات)?|درهم|دراهم|دينار|يورو|نقطة|نقطه|نقط|بوينت|points?|pts|egp|usd|sar|aed|eur|gbp|\$|€|£)?/i;

  const expMatchDirect = expVerbAmountRegex.exec(normalized);
  const expMatchItemFirst = !expMatchDirect ? expItemFirstRegex.exec(normalized) : null;

  if (expMatchDirect || expMatchItemFirst) {
    const rawNumStr = expMatchDirect ? expMatchDirect[1] : expMatchItemFirst![2];
    const rawAmount = parseFloat(rawNumStr);
    const fullMatch = expMatchDirect || expMatchItemFirst!;
    const numPos = fullMatch.index + fullMatch[0].indexOf(rawNumStr);
    const expCurrency =
      detectCurrencyNearNumber(normalized, numPos, rawNumStr.length) ||
      effectiveHomeCurrency ||
      'PTS';

    let finalExpAmount = Math.round(rawAmount);
    let fxRate = 1;
    let rateSource: GripoAgentResponse['budgetUpdate']['rateSource'] = 'none';
    let rateTimestamp = new Date().toISOString();

    if (
      effectiveHomeCurrency &&
      expCurrency !== 'PTS' &&
      expCurrency !== effectiveHomeCurrency
    ) {
      const fx = convertCurrencyAmount(rawAmount, expCurrency, effectiveHomeCurrency, fxInput);
      if (fx.usedConversion) {
        finalExpAmount = fx.converted;
        fxRate = fx.rate;
        rateSource = fx.rateSource;
        rateTimestamp = fx.rateTimestamp;
        const fromLabel = getCurrencyDisplayName(expCurrency, lang);
        const toLabel = getCurrencyDisplayName(effectiveHomeCurrency, lang);
        const srcLabel = formatRateSourceLabel(fx.rateSource, lang);
        res.budgetUpdate.conversionNote = `${rawAmount} ${fromLabel} × ${fx.rate} = ${fx.converted} ${toLabel} (${srcLabel})`;
      }
    } else if (!res.budgetUpdate.homeCurrencyLearned && expCurrency !== 'PTS') {
      res.budgetUpdate.homeCurrencyLearned = expCurrency;
    }

    const rawTitle = expMatchDirect ? expMatchDirect[2] || '' : expMatchItemFirst![1] || '';
    const baseTitle =
      rawTitle.replace(/^(على|في|من|on|for)\s+/i, '').trim() ||
      (lang === 'ar' ? 'مصروف' : 'Expense');

    const detectedTag = /قهوة|coffee|شاي|latte/i.test(baseTitle)
      ? 'coffee'
      : /مواصلات|أوبر|uber|تاكسي/i.test(baseTitle)
        ? 'transport'
        : /كورس|كتاب|محاضر|study|course|book/i.test(baseTitle)
          ? 'study'
          : /أكل|اكل|غدا|عشا|فطار|food|lunch|dinner/i.test(baseTitle)
            ? 'food'
            : 'impulse';

    res.expenses.push({
      title: baseTitle,
      amountEgp: finalExpAmount,
      originalAmount: rawAmount,
      originalCurrency: expCurrency,
      targetCurrency: effectiveHomeCurrency || expCurrency,
      fxRate,
      rateSource,
      rateTimestamp,
      tag: detectedTag,
      isImpulseRisk: detectedTag === 'impulse',
    });
  }

  if (/جاي في دماغي|نية|فكرة|عايز أعمل|idea/i.test(normalized)) {
    res.intentions.push({ text: normalized });
    res.mood = 'lightbulb';
  }

  const timeMatch = normalized.match(
    /(?:الساعة|ساعة|at)\s*(\d{1,2})(?::(\d{2}))?\s*(الصبح|صبح|صباحاً?|بليل|مساءً?|مساء|العصر|am|pm)?/i
  );
  const isStudyTask =
    /محاضرة|أذاكر|اذاكر|أراجع|اراجع|مادة|امتحان|lecture|study|anatomy|pharma|exam|chapter/i.test(
      normalized
    );
  const isGeneralTask =
    !res.budgetUpdate.hasUpdate &&
    res.expenses.length === 0 &&
    /(?:مهمة|تاسك|لازم\s+(?:أ|ا)|محتاج\s+(?:أ|ا)|فكرني|أخلص|اخلص|أبعت|ابعت|أكلم|اكلم|أجهز|اجهز|مشروع|شغل|ميعاد|اجتماع|ميتينج|task|todo|remind\s+me|need\s+to|finish|submit|prepare|meeting|deadline|call\s+\w+)/i.test(
      normalized
    );

  if (isStudyTask || isGeneralTask) {
    const isLecture = /محاضرة|lecture/i.test(normalized);
    let hour = 19;
    let min = 0;
    if (timeMatch) {
      hour = parseInt(timeMatch[1], 10);
      min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
      const period = (timeMatch[3] || '').toLowerCase();
      if (/بليل|مساء|عصر|pm/.test(period) && hour < 12) hour += 12;
      if (/صبح|صباح|am/.test(period) && hour === 12) hour = 0;
    }
    const startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    const isMorningFirst = hour >= 5 && hour <= 9 && isLecture;

    res.tasks.push({
      title: normalized.slice(0, 72),
      subject: /anatomy|أناتومي|اناتومي/i.test(normalized)
        ? 'Anatomy'
        : isStudyTask
          ? lang === 'ar'
            ? 'مذاكرة'
            : 'Study'
          : lang === 'ar'
            ? 'مهمة'
            : 'Task',
      estimatedMinutes: isLecture ? 90 : isStudyTask ? 60 : 30,
      microSteps: isStudyTask
        ? [
            {
              text:
                lang === 'ar'
                  ? 'افتح الملف وحدد أول 3 عناوين بس بدون ضغط'
                  : 'Open the material and scan only the first 3 headings',
              minutes: 5,
            },
            {
              text:
                lang === 'ar'
                  ? 'جلسة تركيز أولى 15 دقيقة بدون موبايل'
                  : 'First 15-minute phone-free focus sprint',
              minutes: 15,
            },
          ]
        : [
            {
              text:
                lang === 'ar'
                  ? 'ابدأ بأصغر خطوة فعلية لمدة 5 دقايق فقط'
                  : 'Start the smallest physical step for just 5 minutes',
              minutes: 5,
            },
            {
              text:
                lang === 'ar'
                  ? 'أكمل الجزء الأساسي وأغلق المهمة'
                  : 'Complete the core step and close it out',
              minutes: 15,
            },
          ],
    });

    if (timeMatch) {
      res.calendarBlocks.push({
        title: normalized.slice(0, 60),
        startTime,
        durationMin: isLecture ? 90 : 45,
        category: isLecture ? 'lecture' : isStudyTask ? 'study' : 'personal',
        isFirstLecture: isMorningFirst,
        prepMinutesBefore: isMorningFirst ? 30 : 15,
      });
      res.mood = isMorningFirst ? 'sleeping' : 'reading';
    }
  }

  // Honest fallback when zero structured actions were parsed (never falsely claim data was saved!)
  if (!res.reply) {
    const didSaveAnything =
      res.budgetUpdate.hasUpdate ||
      Boolean(res.budgetUpdate.homeCurrencyLearned) ||
      res.expenses.length > 0 ||
      res.tasks.length > 0 ||
      res.calendarBlocks.length > 0 ||
      res.intentions.length > 0;

    if (didSaveAnything) {
      res.reply =
        lang === 'ar'
          ? 'تم التنفيذ والحفظ في مساحتك بنجاح!'
          : 'Done and saved to your workspace!';
    } else {
      res.reply =
        lang === 'ar'
          ? 'أنا شغال دلوقتي بالوضع المحلي السريع (أوفلاين) فمقدرتش أرد على سؤال مفتوح — بس أقدر أسجّلك فوراً أي مهمة، ميعاد، مصروف، دخل مفاجئ، أو فكرة، ولو متصل بالإنترنت هيشتغل الذكاء الكامل تلقائياً.'
          : "I'm currently in offline quick-rule mode so I can't answer open-ended questions right now — I can still log any task, time block, expense, windfall, or idea immediately, and full AI answers resume automatically when online.";
    }
  }

  return res;
}
