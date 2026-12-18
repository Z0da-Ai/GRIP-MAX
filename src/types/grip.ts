export type AppLang = 'ar' | 'en';
export type AppTheme = 'dark' | 'light';

export type CategoryFilter = 'all' | 'study' | 'schedule' | 'expenses' | 'intentions' | 'wins';

export type ExpenseTag = 'coffee' | 'food' | 'transport' | 'study' | 'impulse' | 'other';

export type GripoMood =
  | 'happy'
  | 'excited'
  | 'listening'
  | 'reading'
  | 'lightbulb'
  | 'stern'
  | 'sleeping'
  | 'celebrating'
  | 'peeking'
  | 'confused';

export interface MicroStep {
  id: string;
  text: string;
  minutes: number;
  done: boolean;
}

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  estimatedMinutes: number;
  isPriority: boolean;
  completed: boolean;
  snoozeCount: number;
  microSteps: MicroStep[];
  createdAt: string;
}

export type CommitmentType = 'fixed' | 'flexible' | 'deadline' | 'project';
export type ScheduleSource = 'chat' | 'manual' | 'import' | 'recurrence';

/** Weekly repetition rule. Weekdays use 0 = Sunday … 6 = Saturday. */
export interface RecurrenceRule {
  frequency: 'weekly';
  weekdays: number[];
  /** Last date the rule may generate, inclusive (YYYY-MM-DD). */
  until?: string;
}

export interface CalendarBlock {
  id: string;
  title: string;
  startTime: string;
  durationMin: number;
  category: 'lecture' | 'study' | 'personal' | 'rest';
  isFirstLecture?: boolean;
  prepMinutesBefore?: number;
  completed: boolean;
  dateKey: string;
  /** Absolute deadline for commitmentType 'deadline' (ISO string). */
  dueAt?: string;
  /** Set when this block repeats every week. */
  recurrence?: RecurrenceRule;
  location?: string;
  /** Section / group label, e.g. "A" or "2". */
  groupLabel?: string;
  commitmentType?: CommitmentType;
  source?: ScheduleSource;
  /** 0–1 confidence from the parser or the user. */
  confidence?: number;
}

/** Schedule proposal produced by chat, import or manual entry before it is saved. */
export interface CalendarBlockDraft {
  title: string;
  startTime: string;
  durationMin: number;
  category: 'lecture' | 'study' | 'personal' | 'rest';
  isFirstLecture?: boolean;
  prepMinutesBefore?: number;
  dateKey?: string;
  dueAt?: string;
  recurrence?: RecurrenceRule;
  location?: string;
  groupLabel?: string;
  commitmentType?: CommitmentType;
  source?: ScheduleSource;
  confidence?: number;
  /** True when the parser needs one answer before this proposal is safe to save. */
  needsClarification?: boolean;
  clarificationReason?: 'time_ambiguous' | 'time_missing' | 'weekday_missing' | 'group_ambiguous';
}

export interface CurrencyOption {
  code: string;
  ar: string;
  en: string;
  labelAr: string;
  labelEn: string;
}

export const SUPPORTED_CURRENCIES: CurrencyOption[] = [
  { code: 'PTS', ar: 'نقطة', en: 'pts', labelAr: 'نقاط محايدة (Points — بدون دولة)', labelEn: 'Neutral Points (pts — country-free)' },
  { code: 'EGP', ar: 'ج.م', en: 'EGP', labelAr: 'جنيه مصري (EGP)', labelEn: 'Egyptian Pound (EGP)' },
  { code: 'USD', ar: 'دولار', en: 'USD', labelAr: 'دولار أمريكي ($)', labelEn: 'US Dollar (USD)' },
  { code: 'EUR', ar: 'يورو', en: 'EUR', labelAr: 'يورو (€)', labelEn: 'Euro (EUR)' },
  { code: 'SAR', ar: 'ر.س', en: 'SAR', labelAr: 'ريال سعودي (SAR)', labelEn: 'Saudi Riyal (SAR)' },
  { code: 'AED', ar: 'د.إ', en: 'AED', labelAr: 'درهم إماراتي (AED)', labelEn: 'UAE Dirham (AED)' },
  { code: 'GBP', ar: '£', en: 'GBP', labelAr: 'جنيه إسترليني (GBP)', labelEn: 'British Pound (GBP)' },
  { code: 'KWD', ar: 'د.ك', en: 'KWD', labelAr: 'دينار كويتي (KWD)', labelEn: 'Kuwaiti Dinar (KWD)' },
  { code: 'QAR', ar: 'ر.ق', en: 'QAR', labelAr: 'ريال قطري (QAR)', labelEn: 'Qatari Riyal (QAR)' },
  { code: 'JOD', ar: 'د.أ', en: 'JOD', labelAr: 'دينار أردني (JOD)', labelEn: 'Jordanian Dinar (JOD)' },
  { code: 'MAD', ar: 'د.م', en: 'MAD', labelAr: 'درهم مغربي (MAD)', labelEn: 'Moroccan Dirham (MAD)' },
];

export function formatCurrencyUnit(
  code: string | undefined,
  lang: AppLang,
  displayAsPoints?: boolean
): string {
  if (displayAsPoints) return lang === 'ar' ? 'نقطة' : 'pts';
  const clean = (code || 'PTS').toUpperCase();
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === clean);
  if (found) return lang === 'ar' ? found.ar : found.en;
  return clean;
}

export type FxRateSource = 'live' | 'cached' | 'offline' | 'manual' | 'none';
export type LedgerEntryKind = 'allowance' | 'windfall' | 'expense';

export interface PointsLedgerEntry {
  id: string;
  kind: LedgerEntryKind;
  title: string;
  tag?: ExpenseTag;
  originalAmount: number;
  originalCurrency: string;
  targetCurrency: string;
  fxRate: number;
  rateSource: FxRateSource;
  rateTimestamp: string;
  /** Always strictly reconciled: Math.round(originalAmount * fxRate) */
  convertedPoints: number;
  /** Used when kind === 'allowance' */
  periodDays?: number;
  /** When kind === 'windfall': false keeps it in Reserve so daily spending pace is never distorted */
  absorbIntoDaily?: boolean;
  createdAt: string;
}

export interface BudgetPlan {
  label: string;
  totalEgp: number;
  currency?: string;
  /** Real currency learned automatically from chat (e.g. 'EGP') for smart FX conversion */
  homeCurrency?: string;
  /** When true, displays calm neutral Points (نقطة / pts) while still auto-converting foreign currencies */
  displayAsPoints?: boolean;
  periodDays: number;
  startDateKey: string;
  aiAdvice: string;
}

export interface ExpenseEntry {
  id: string;
  title: string;
  amountEgp: number;
  tag: ExpenseTag;
  createdAt: string;
  /** Optional immutable FX audit trail when logged in a foreign currency */
  originalAmount?: number;
  originalCurrency?: string;
  targetCurrency?: string;
  fxRate?: number;
  rateSource?: FxRateSource;
  rateTimestamp?: string;
}

export interface IntentionItem {
  id: string;
  text: string;
  source?: 'popup' | 'voice' | 'manual' | 'notification';
  remindAt?: string;
  createdAt: string;
}

export interface WinRecord {
  id: string;
  title: string;
  category: 'study' | 'schedule' | 'budget' | 'dopamine';
  minutesFocused?: number;
  snoozesBeforeDone?: number;
  timestamp: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'gripo';
  text: string;
  mood?: GripoMood;
  roadmapId?: string;
  attachments?: string[];
  timestamp: string;
}

export type MedicalDifficulty = 'Easy' | 'Moderate' | 'Hard' | 'Very Hard';
export type MedicalPriority = 'High' | 'Medium' | 'Standard';

export interface CourseCheckpoint {
  id: string;
  number: number;
  title: string;
  topics: string[];
  slidesRange: string;
  estimatedMinutes: number;
  difficulty: MedicalDifficulty;
  learningOutcome: string;
  recallQuestions: string[];
  completed: boolean;
  recallAnswer?: string;
  recallScore?: number;
  recallFeedback?: string;
  pacingFeedback?: 'faster' | 'as_expected' | 'harder';
  /** Compact excerpt of extracted slides for active recall completion verification */
  sourceExcerpt?: string;
}

export interface LectureTimeBreakdown {
  explanationMin: number;
  mechanismsMin: number;
  diagramsMin: number;
  clinicalMin: number;
  confusingMin: number;
  recallPracticeMin: number;
  consolidationMin: number;
}

export interface LectureComplexityFactors {
  conceptualDifficulty: number;
  contentDensity: number;
  mechanismComplexity: number;
  memorizationBurden: number;
  clinicalApplication: number;
  activeRecallLoad: number;
  integrationDifficulty: number;
}

export interface LectureAnalysis {
  id: string;
  fileName: string;
  lectureName: string;
  slidesCount: number;
  wordCount: number;
  avgWordsPerSlide: number;
  difficulty: MedicalDifficulty;
  priority: MedicalPriority;
  estimatedTotalMinutes: number;
  timeBreakdown: LectureTimeBreakdown;
  suggestedBreakPlan: string;
  factors: LectureComplexityFactors;
  reasonForEstimate: string;
  detectedSignals: {
    mechanisms: string[];
    drugsOrClasses: string[];
    clinicalTerms: string[];
    confusingPoints: string[];
    diagramsCount: number;
  };
  checkpoints: CourseCheckpoint[];
}

export interface MedicalCourseRoadmap {
  id: string;
  courseTitle: string;
  createdAt: string;
  lectures: LectureAnalysis[];
  totals: {
    totalLectures: number;
    totalSlides: number;
    totalCheckpoints: number;
    totalEstimatedMinutes: number;
    avgMinutesPerLecture: number;
    avgMinutesPerCheckpoint: number;
  };
}

export interface UserMemoryVault {
  rawMemories: string;
  updatedAt: string;
  /** Grip's persistent auto-distilled living consciousness built from ephemeral chats before deletion */
  consciousnessSummary?: string;
  distilledSessionsCount?: number;
  lastDistilledAt?: string;
}

/**
 * Combines the user's imported external AI memories with Grip's auto-distilled
 * Living Consciousness into one bounded prompt/sync string (<= 15,000 chars).
 */
export function buildCombinedGripMemory(vault: UserMemoryVault): string {
  const imported = (vault.rawMemories || '').trim();
  const living = (vault.consciousnessSummary || '').trim();
  if (!imported && !living) return '';
  if (!living) return imported.slice(0, 15000);
  if (!imported) return `[GRIP LIVING CONSCIOUSNESS]\n${living}`.slice(0, 15000);

  const livingBlock = `[GRIP LIVING CONSCIOUSNESS]\n${living.slice(0, 7500)}`;
  const importedBudget = Math.max(1500, 14800 - livingBlock.length);
  const importedBlock = `[IMPORTED AI MEMORIES]\n${imported.slice(0, importedBudget)}`;
  return `${livingBlock}\n\n${importedBlock}`.slice(0, 15000);
}

export interface LifeResetBlueprint {
  stage: 1 | 2 | 3;
  antiVision: string;
  vision: string;
  oneYearGoal: string;
  oneMonthProject: string;
  dailyLevers: string[];
  constraints: string[];
}

export interface MirrorAnalysisReport {
  unfairAdvantages: string;
  blindSpots: string;
  rootIssues: string;
  actionPlan: string;
  lifeBalanceMap: string;
  deepQuestions: string[];
  generatedAt: string;
}

export type HabitFrequency = 'daily' | 'weekly';

export interface HabitItem {
  id: string;
  title: string;
  frequency: HabitFrequency;
  /** Daily anchor this habit attaches to (e.g., "بعد صلاة العصر" or "After morning coffee") */
  attachedTo: string;
  /** Friction/distraction habit it replaces (e.g., "بدل السكرول الصباحي") */
  replaces: string;
  createdAt: string;
  /** Completed check-in date keys (YYYY-MM-DD) — NEVER erased when editing/leveling up */
  completedDates: string[];
  /** Preserved level-up / adjustment notes without breaking streak history */
  historyNotes?: Array<{ dateKey: string; note: string }>;
}

export interface DiscoverySessionAnswers {
  dailyRoutine: string[];
  antiVisionTriggers: string[];
  adhdChallenges: string[];
  targetHabits: string[];
  anchorHabits: string[];
  replaceHabits: string[];
  visionGoals: string[];
  focusSpanMin: number;
  budgetTotal: number;
  currency: string;
  periodDays: number;
}

export interface ShortFormGuardConfig {
  enabled: boolean;
  guardYoutubeShorts: boolean;
  guardInstagramReels: boolean;
  guardTiktok: boolean;
  autoPauseOnCalls: boolean;
  shortsExitedToday: number;
}

export type AiEngineMode = 'gemini' | 'ondevice' | 'opensource' | 'offline';

export interface GripSettings {
  hasCompletedOnboarding: boolean;
  lang: AppLang;
  theme: AppTheme;
  aiEngine: AiEngineMode;
  onDeviceModelId?: string;
  bionicReading: boolean;
  focusSpanMin: number;
  adhdChallenges: string[];
  dailyFocusGoalMin: number;
  streakDays: number;
  graceDaysUsed: number;
  maxGraceDays: number;
  focusedMinutesToday: number;
  /** Real persisted daily focus minutes keyed by YYYY-MM-DD (replaces mock weekly bars) */
  dailyFocusLog?: Record<string, number>;
  totalSnoozesToday: number;
  completedFirstTryToday: number;
  lastActiveDate: string;
  quickIdeaNotifEnabled?: boolean;
  wakeWordEnabled?: boolean;
  shortFormGuard: ShortFormGuardConfig;
}

export interface GripoAgentResponse {
  reply: string;
  mood: GripoMood;
  spendingAdvice: string;
  tasks: Array<{
    title: string;
    subject: string;
    estimatedMinutes: number;
    microSteps: Array<{ text: string; minutes: number }>;
  }>;
  calendarBlocks: CalendarBlockDraft[];
  budgetUpdate: {
    hasUpdate: boolean;
    totalEgp: number;
    currency?: string;
    mode?: 'set' | 'add';
    homeCurrencyLearned?: string;
    conversionNote?: string;
    originalAmount?: number;
    originalCurrency?: string;
    targetCurrency?: string;
    fxRate?: number;
    rateSource?: FxRateSource;
    rateTimestamp?: string;
    needsHomeCurrencyHint?: boolean;
    periodDays: number;
    label: string;
  };
  expenses: Array<{
    title: string;
    amountEgp: number;
    tag: ExpenseTag;
    isImpulseRisk?: boolean;
    originalAmount?: number;
    originalCurrency?: string;
    targetCurrency?: string;
    fxRate?: number;
    rateSource?: FxRateSource;
    rateTimestamp?: string;
  }>;
  intentions: Array<{
    text: string;
  }>;
}

export const SEMANTIC_COLORS = {
  study: '#8B5CF6',
  expenses: '#34D399',
  wins: '#FB923C',
  intentions: '#FACC15',
  schedule: '#60A5FA',
  lavender: '#C4B5FD',
  royal: '#6D28D9',
} as const;

export const ADHD_CHALLENGES = {
  ar: [
    'الشلل قبل البداية والتسويف',
    'سحبة الشورتس والريلز (الدوبامين الرخيص)',
    'نسيان المواعيد والمحاضرات الصباحية',
    'المصاريف العشوائية السريعة',
    'زحمة الأفكار والنوايا في الدماغ',
  ],
  en: [
    'Task paralysis & procrastination',
    'Shorts & Reels cheap-dopamine drift',
    'Missing early morning classes or meetings',
    'Impulse spending',
    'Racing thoughts during focus',
  ],
} as const;

/** Universal copyable prompt users paste into Gemini, ChatGPT, Claude, Grok, Kimi across all accounts */
export const UNIVERSAL_MEMORY_EXPORT_PROMPT = `أريد نقل ذاكرتي الكاملة عني إلى تطبيق Grip (جريب) لمساعدتي في تنظيم حياتي وعلاج التشتت والـ ADHD.
بناءً على كل محادثاتنا السابقة وذاكرتك عني، اكتب لي ملخصاً منظماً وشاملاً ودقيقاً جداً (بدون مجاملات عامة) يغطي:
1. هويتي ودراستي/شغلي ومشاريعي الحالية وطموحاتي الكبيرة.
2. طريقة تفكيري، نقاط قوتي الحقيقية، وأسلوبي في التعلم والعمل.
3. نقاط ضعفي، أنماط التسويف والتشتت، الأشياء التي أشتكي منها ولا أغيرها، ومصادر تسريب وقتي وطاقتي.
4. عاداتي المالية والمصاريف والضغوط اليومية والتزاماتي.
5. أهدافي القريبة (شهر – سنة) وما الذي يرهقني أو يسبب لي Burnout.

اجعل الإخراج بصيغة نص مرتب وواضح وقابل للنسخ المباشر في ملف Note لأدمجه مع حساباتي الأخرى.`;

export function getSnoozeHoldSeconds(currentSnoozeCount: number): number {
  if (currentSnoozeCount < 3) return 10;
  if (currentSnoozeCount < 6) return 20;
  return 30;
}

export function formatDurationLabel(minutes: number, lang: AppLang): string {
  if (minutes < 60) {
    return lang === 'ar' ? `${minutes} د` : `${minutes}m`;
  }
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (lang === 'ar') {
    if (rem === 0) return hrs === 1 ? 'ساعة' : hrs === 2 ? 'ساعتين' : `${hrs} ساعات`;
    return `${hrs} س ${rem} د`;
  }
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}
