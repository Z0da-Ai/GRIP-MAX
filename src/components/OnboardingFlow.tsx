import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ADHD_CHALLENGES,
  AppLang,
  AppTheme,
  BudgetPlan,
  DiscoverySessionAnswers,
  formatCurrencyUnit,
  GripSettings,
  HabitItem,
  LifeResetBlueprint,
  SUPPORTED_CURRENCIES,
  UNIVERSAL_MEMORY_EXPORT_PROMPT,
} from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { synthesizeUnifiedOnboardingConsciousness } from '../services/gripLocalBrain';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  Check,
  Copy,
  Eye,
  FileUp,
  Languages,
  Loader2,
  Moon,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';

export interface OnboardingCompletionResult {
  unifiedConsciousness: string;
  blueprint: Partial<LifeResetBlueprint>;
  starterHabits: HabitItem[];
  partnerGreeting: string;
}

interface OnboardingFlowProps {
  settings: GripSettings;
  budget: BudgetPlan;
  initialMemoryText: string;
  onChangeLang: (lang: AppLang) => void;
  onChangeTheme: (theme: AppTheme) => void;
  onToggleBionic: (enabled: boolean) => void;
  onComplete: (
    settingsUpdates: Partial<GripSettings>,
    budgetUpdates: Partial<BudgetPlan>,
    rawMemories: string,
    openResetCoachImmediately: boolean,
    day1Blueprint?: Partial<LifeResetBlueprint>,
    unifiedResult?: OnboardingCompletionResult
  ) => void;
}

interface MultiSelectWithOtherProps {
  lang: AppLang;
  options: readonly string[];
  selected: string[];
  onToggle: (val: string) => void;
  otherOpen: boolean;
  onToggleOther: () => void;
  otherDraft: string;
  onOtherDraftChange: (val: string) => void;
  onAddCustom: () => void;
  customPlaceholder: string;
  accent?: string;
}

const MultiSelectWithOther: React.FC<MultiSelectWithOtherProps> = ({
  lang,
  options,
  selected,
  onToggle,
  otherOpen,
  onToggleOther,
  otherDraft,
  onOtherDraftChange,
  onAddCustom,
  customPlaceholder,
  accent = '#8B5CF6',
}) => {
  const customItems = selected.filter((item) => !options.includes(item));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {options.map((item) => {
          const active = selected.includes(item);
          return (
            <button
              key={item}
              type="button"
              onClick={() => onToggle(item)}
              style={
                active
                  ? {
                      borderColor: accent,
                      backgroundColor: `${accent}26`,
                    }
                  : undefined
              }
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 text-start cursor-pointer ${
                active
                  ? 'text-white'
                  : 'bg-[#1B1B27] border-white/[0.06] text-slate-300 hover:border-white/20'
              }`}
            >
              {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#34D399]" />}
              <span>{item}</span>
            </button>
          );
        })}

        {customItems.map((custom) => (
          <button
            key={custom}
            type="button"
            onClick={() => onToggle(custom)}
            className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border border-[#34D399]/60 bg-[#34D399]/18 text-[#6EE7B7] flex items-center gap-1.5 text-start cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{custom}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={onToggleOther}
          className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border border-dashed transition-colors flex items-center gap-1.5 cursor-pointer ${
            otherOpen || otherDraft.trim()
              ? 'bg-[#FACC15]/15 border-[#FACC15]/60 text-[#FDE047]'
              : 'bg-[#1B1B27] border-white/20 text-slate-300 hover:border-[#FACC15]/50'
          }`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>{lang === 'ar' ? 'أخرى (اكتب براحتك)' : 'Other (Write freely)'}</span>
        </button>
      </div>

      {otherOpen && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={otherDraft}
            onChange={(e) => onOtherDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddCustom();
              }
            }}
            placeholder={customPlaceholder}
            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#13131C] border border-[#FACC15]/40 focus:border-[#FACC15] text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
          />
          <button
            type="button"
            onClick={onAddCustom}
            disabled={!otherDraft.trim()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FACC15] disabled:opacity-35 text-[#0B0B10] text-xs font-extrabold cursor-pointer shrink-0"
          >
            {lang === 'ar' ? 'أضف' : 'Add'}
          </button>
        </div>
      )}
    </div>
  );
};

const ROUTINE_OPTIONS = {
  ar: [
    'جامعة / محاضرات الصبح',
    'شغل أو تدريب يومي',
    'أوقات الصلاة كمحطات أساسية',
    'مواصلات طويلة يومياً',
    'نشاط وتركيز أكتر بليل',
    'استراحات قصيرة بين المهام',
  ],
  en: [
    'University / morning lectures',
    'Daily job or clinical shifts',
    'Prayer times as daily anchors',
    'Long daily commute',
    'Higher energy at night',
    'Short breaks between tasks',
  ],
} as const;

const ANTI_VISION_OPTIONS = {
  ar: [
    'تأجيل المذاكرة والشغل لحد ليلة الامتحان',
    'سحبة الـ Reels والشورتس بالساعات',
    'صرف عشوائي وقت الزهق أو الضغط',
    'التفكير الزيادة والاحتراق (Burnout)',
    'فوضى النوم والصحوة متأخر بندم',
  ],
  en: [
    'Delaying study/work until last-minute panic',
    'Hours lost to Reels & Shorts loops',
    'Impulse spending when bored or stressed',
    'Overthinking & chronic burnout',
    'Chaotic sleep and waking up with regret',
  ],
} as const;

const HABIT_OPTIONS = {
  ar: [
    'جلسة تركيز يومية بدون موبايل',
    'قراءة 5-10 صفحات أو ورد يومي',
    'مشي أو حركة خفيفة 20 دقيقة',
    'نوم بدري وموبايل بره السرير',
    'اتصال أو لمة أسبوعية مع العيلة',
  ],
  en: [
    'Daily phone-free focus sprint',
    'Read 5-10 pages / daily reflection',
    '20-min walk or light movement',
    'Sleep on time with phone off bed',
    'Weekly family call or lunch',
  ],
} as const;

const ANCHOR_OPTIONS = {
  ar: [
    'بعد صلاة الفجر أو العصر',
    'بعد قهوة أو فطار الصبح',
    'أول ما أرجع من الجامعة/الشغل',
    'قبل ما أنام مباشرة',
  ],
  en: [
    'Right after morning/afternoon prayer',
    'Right after morning coffee or breakfast',
    'As soon as I get back from uni/work',
    'Right before going to sleep',
  ],
} as const;

const REPLACE_OPTIONS = {
  ar: [
    'سكرول Reels و Shorts الصبح',
    'تأجيل البداية والتسويف',
    'السهر على الموبايل قبل النوم',
    'أول ما أصحى أفتح السوشيال ميديا',
  ],
  en: [
    'Morning Reels & Shorts scrolling',
    'Task paralysis & endless delay',
    'Late-night phone scrolling in bed',
    'Checking social media right upon waking',
  ],
} as const;

const VISION_OPTIONS = {
  ar: [
    'شخص هادي ومنضبط بينجز خطوته اليومية',
    'تفوق في دراستي/شغلي بدون ضغط ليلة الامتحان',
    'تحكم حقيقي في وقتي وميزانيتي',
    'صحة نفسية متوازنة ونوم مريح',
  ],
  en: [
    'Calm, consistent person who wins the daily step',
    'Excelling in study/work without cramming stress',
    'Full command over my time and budget',
    'Balanced mental health and restful sleep',
  ],
} as const;

const TOTAL_QUESTION_STEPS = 8; // 1..7 questions + 8 Multi-AI Memory & Synthesis

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  settings,
  budget,
  initialMemoryText,
  onChangeLang,
  onChangeTheme,
  onToggleBionic,
  onComplete,
}) => {
  const lang = settings.lang;
  const isRtl = lang === 'ar';

  // Step 0 = calm welcome; 1..7 = 1-question-at-a-time Discovery; 8 = Multi-AI Memory Merge & Synthesis
  const [step, setStep] = useState<number>(0);

  // Q1: Daily Routine
  const [dailyRoutine, setDailyRoutine] = useState<string[]>([]);
  const [routineOtherOpen, setRoutineOtherOpen] = useState(false);
  const [routineOtherDraft, setRoutineOtherDraft] = useState('');

  // Q2: Anti-Vision Triggers
  const [antiVisionTriggers, setAntiVisionTriggers] = useState<string[]>([]);
  const [antiOtherOpen, setAntiOtherOpen] = useState(false);
  const [antiOtherDraft, setAntiOtherDraft] = useState('');

  // Q3: Focus Span & ADHD Hurdles
  const [focusSpanMin, setFocusSpanMin] = useState<number>(settings.focusSpanMin || 25);
  const [adhdChallenges, setAdhdChallenges] = useState<string[]>(settings.adhdChallenges || []);
  const [challengeOtherOpen, setChallengeOtherOpen] = useState(false);
  const [challengeOtherDraft, setChallengeOtherDraft] = useState('');

  // Q4: Habits to build + Realistic filter
  const [targetHabits, setTargetHabits] = useState<string[]>([]);
  const [habitOtherOpen, setHabitOtherOpen] = useState(false);
  const [habitOtherDraft, setHabitOtherDraft] = useState('');

  // Q5: Habit Stacking (Attached To & Replaces)
  const [anchorHabits, setAnchorHabits] = useState<string[]>([]);
  const [anchorOtherOpen, setAnchorOtherOpen] = useState(false);
  const [anchorOtherDraft, setAnchorOtherDraft] = useState('');

  const [replaceHabits, setReplaceHabits] = useState<string[]>([]);
  const [replaceOtherOpen, setReplaceOtherOpen] = useState(false);
  const [replaceOtherDraft, setReplaceOtherDraft] = useState('');

  // Q6: Vision & 1-Year / 1-Month identity
  const [visionGoals, setVisionGoals] = useState<string[]>([]);
  const [visionOtherOpen, setVisionOtherOpen] = useState(false);
  const [visionOtherDraft, setVisionOtherDraft] = useState('');

  // Q7: Currency & Period Budget
  const [budgetEgp, setBudgetEgp] = useState<number>(budget.totalEgp || 700);
  const [currency, setCurrency] = useState<string>((budget.currency || 'PTS').toUpperCase());
  const [periodDays, setPeriodDays] = useState<number>(budget.periodDays || 7);

  // Step 8: Multi-AI Memory Export & Combined Note Upload/Paste
  const [memoryText, setMemoryText] = useState(initialMemoryText);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currencyUnit = formatCurrencyUnit(currency, lang);
  const dailySafeEgp = periodDays > 0 ? Math.round(budgetEgp / periodDays) : budgetEgp;

  const toggleInList = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string
  ) => {
    setter((prev) =>
      prev.includes(value) ? prev.filter((x) => x !== value) : [...prev, value]
    );
  };

  const commitDraft = (
    draft: string,
    setDraft: React.Dispatch<React.SetStateAction<string>>,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    const clean = draft.trim();
    if (!clean) return;
    setter((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setDraft('');
  };

  // Flush any unsubmitted "Other" text box seamlessly when clicking Next
  const flushCurrentStepOtherDraft = (currentStep: number) => {
    if (currentStep === 1) commitDraft(routineOtherDraft, setRoutineOtherDraft, setDailyRoutine);
    if (currentStep === 2) commitDraft(antiOtherDraft, setAntiOtherDraft, setAntiVisionTriggers);
    if (currentStep === 3) commitDraft(challengeOtherDraft, setChallengeOtherDraft, setAdhdChallenges);
    if (currentStep === 4) commitDraft(habitOtherDraft, setHabitOtherDraft, setTargetHabits);
    if (currentStep === 5) {
      commitDraft(anchorOtherDraft, setAnchorOtherDraft, setAnchorHabits);
      commitDraft(replaceOtherDraft, setReplaceOtherDraft, setReplaceHabits);
    }
    if (currentStep === 6) commitDraft(visionOtherDraft, setVisionOtherDraft, setVisionGoals);
  };

  const handleNextStep = () => {
    flushCurrentStepOtherDraft(step);
    setStep((s) => Math.min(TOTAL_QUESTION_STEPS, s + 1));
  };

  const handlePrevStep = () => {
    flushCurrentStepOtherDraft(step);
    setStep((s) => Math.max(0, s - 1));
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(UNIVERSAL_MEMORY_EXPORT_PROMPT);
    } catch {
      // ignore
    }
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2400);
  };

  const handleUploadMemoryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      if (content.trim()) {
        setMemoryText((prev) =>
          prev.trim() ? `${prev.trim()}\n\n${content.trim()}` : content.trim()
        );
      }
    } catch {
      // ignore file read failure
    }
    e.target.value = '';
  };

  const handleFinishAndSynthesize = async (openResetAfter: boolean) => {
    setIsSynthesizing(true);
    try {
      const mergedRoutine = [...dailyRoutine];
      if (routineOtherDraft.trim() && !mergedRoutine.includes(routineOtherDraft.trim())) {
        mergedRoutine.push(routineOtherDraft.trim());
      }
      const mergedAnti = [...antiVisionTriggers];
      if (antiOtherDraft.trim() && !mergedAnti.includes(antiOtherDraft.trim())) {
        mergedAnti.push(antiOtherDraft.trim());
      }
      const mergedChallenges = [...adhdChallenges];
      if (challengeOtherDraft.trim() && !mergedChallenges.includes(challengeOtherDraft.trim())) {
        mergedChallenges.push(challengeOtherDraft.trim());
      }
      const mergedHabits = [...targetHabits];
      if (habitOtherDraft.trim() && !mergedHabits.includes(habitOtherDraft.trim())) {
        mergedHabits.push(habitOtherDraft.trim());
      }
      const mergedAnchors = [...anchorHabits];
      if (anchorOtherDraft.trim() && !mergedAnchors.includes(anchorOtherDraft.trim())) {
        mergedAnchors.push(anchorOtherDraft.trim());
      }
      const mergedReplaces = [...replaceHabits];
      if (replaceOtherDraft.trim() && !mergedReplaces.includes(replaceOtherDraft.trim())) {
        mergedReplaces.push(replaceOtherDraft.trim());
      }
      const mergedVisions = [...visionGoals];
      if (visionOtherDraft.trim() && !mergedVisions.includes(visionOtherDraft.trim())) {
        mergedVisions.push(visionOtherDraft.trim());
      }

      const answers: DiscoverySessionAnswers = {
        dailyRoutine: mergedRoutine,
        antiVisionTriggers: mergedAnti,
        adhdChallenges: mergedChallenges,
        targetHabits: mergedHabits,
        anchorHabits: mergedAnchors,
        replaceHabits: mergedReplaces,
        visionGoals: mergedVisions,
        focusSpanMin,
        budgetTotal: budgetEgp,
        currency,
        periodDays,
      };

      const synthesized = await synthesizeUnifiedOnboardingConsciousness({
        answers,
        importedMemories: memoryText.trim(),
        lang,
        aiEngine: settings.aiEngine || 'gemini',
      });

      onComplete(
        {
          hasCompletedOnboarding: true,
          focusSpanMin,
          adhdChallenges: mergedChallenges.length > 0 ? mergedChallenges : settings.adhdChallenges,
        },
        {
          totalEgp: budgetEgp,
          currency,
          homeCurrency: currency === 'PTS' ? undefined : currency,
          displayAsPoints: currency === 'PTS',
          periodDays,
          label:
            periodDays === 30
              ? lang === 'ar'
                ? 'ميزانية الشهر'
                : 'Monthly Budget'
              : lang === 'ar'
                ? `ميزانية ${periodDays} أيام`
                : `${periodDays}-Day Budget`,
          aiAdvice:
            lang === 'ar'
              ? `الـ ${budgetEgp} ${currencyUnit} على ${periodDays} أيام يعني ليك حوالي ${dailySafeEgp} ${currencyUnit} في اليوم. لو وفّرت شوية في الأول هترتاح آخر الفترة.`
              : `${budgetEgp} ${currencyUnit} across ${periodDays} days gives you ~${dailySafeEgp} ${currencyUnit} per day.`,
        },
        memoryText.trim(),
        openResetAfter,
        synthesized.blueprint,
        synthesized
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B0B10] text-slate-100 flex flex-col justify-between px-4 sm:px-6 py-5 overflow-y-auto"
    >
      {/* Top Bar: Logo, Theme & Language */}
      <header className="max-w-xl w-full mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <GripoMascot mood="happy" size={38} animate={false} />
          <div className="leading-tight">
            <span className="text-base font-bold text-white block">
              {lang === 'ar' ? 'جريب · Grip' : 'Grip'}
            </span>
            {step > 0 && (
              <span className="text-[11px] font-mono-tabular text-[#C4B5FD]">
                {lang === 'ar'
                  ? `خطوة ${step} من ${TOTAL_QUESTION_STEPS}`
                  : `Step ${step} of ${TOTAL_QUESTION_STEPS}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeTheme(settings.theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme"
            className="min-h-[40px] px-3 rounded-xl bg-[#13131C] border border-white/[0.07] text-xs font-semibold text-[#C4B5FD] flex items-center gap-1.5 cursor-pointer"
          >
            {settings.theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {settings.theme === 'dark'
                ? lang === 'ar'
                  ? 'نهاري'
                  : 'Light'
                : lang === 'ar'
                  ? 'ليلي'
                  : 'Dark'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeLang(lang === 'ar' ? 'en' : 'ar')}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#13131C] border border-white/[0.07] text-xs font-semibold text-[#C4B5FD] flex items-center gap-1.5 cursor-pointer"
          >
            <Languages className="w-4 h-4" />
            <span>{lang === 'ar' ? 'English' : 'مصري'}</span>
          </button>
        </div>
      </header>

      {/* Progress Bar during Discovery */}
      {step > 0 && (
        <div className="max-w-xl w-full mx-auto pt-3">
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#34D399] transition-all duration-300"
              style={{ width: `${Math.round((step / TOTAL_QUESTION_STEPS) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Centered Question Stage */}
      <main className="max-w-lg w-full mx-auto my-auto py-5">
        <AnimatePresence mode="wait">
          {/* STEP 0: CALM WELCOME & VISUAL COMFORT */}
          {step === 0 && (
            <motion.div
              key="s0"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex flex-col items-center text-center space-y-5"
            >
              <GripoMascot mood="excited" size={140} />

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#C4B5FD]">
                  {lang === 'ar'
                    ? 'جلسة تعارف ذكية في دقيقتين — سؤال واحد في المرة بدون زحمة'
                    : '2-minute calm discovery — 1 question at a time, zero overwhelm'}
                </p>
                <h1
                  className="text-3xl sm:text-4xl font-bold text-white leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  {lang === 'ar' ? 'أهلاً يا بطل! أنا جريب' : "Hey there! I'm Grip"}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
                  <BionicText
                    text={
                      lang === 'ar'
                        ? 'هسألك 7 أسئلة سريعة باختيارات جاهزة وخانة «أخرى» تكتب فيها براحتك، وبعدها ندمج ذاكرة كل حسابات الـ AI بتاعتك عشان أكون شريكك الفاهمك 100%.'
                        : 'I’ll ask 7 quick questions (with multi-select + an "Other" free-write box), then merge memories from all your AI accounts into one tailored Grip consciousness.'
                    }
                    enabled={settings.bionicReading}
                  />
                </p>
              </div>

              <div className="w-full max-w-sm grip-card rounded-2xl p-4 space-y-3 text-start">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      settings.theme === 'dark'
                        ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                        : 'bg-[#1B1B27] border-white/[0.07] text-slate-300'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'ليلي (Dark)' : 'Dark'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      settings.theme === 'light'
                        ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                        : 'bg-[#1B1B27] border-white/[0.07] text-slate-300'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'نهاري (Light)' : 'Light'}</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#C4B5FD]" />
                      <span>{lang === 'ar' ? 'نمط Bionic (اختياري)' : 'Bionic Reading'}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {lang === 'ar' ? 'تغميق نص الكلمة لتقليل السرحان' : 'Bold half-words'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleBionic(!settings.bionicReading)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                      settings.bionicReading
                        ? 'bg-[#6D28D9] text-white'
                        : 'bg-[#1B1B27] border border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {settings.bionicReading
                      ? lang === 'ar'
                        ? 'مفعّل'
                        : 'On'
                      : lang === 'ar'
                        ? 'متوقف'
                        : 'Off'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full max-w-sm min-h-[54px] px-6 rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white font-semibold text-sm cursor-pointer"
              >
                {lang === 'ar' ? 'ابدأ جلسة التعارف مع جريب' : 'Start Discovery Session'}
              </button>
            </motion.div>
          )}

          {/* STEP 1: DAILY ROUTINE */}
          {step === 1 && (
            <motion.div
              key="s1"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="listening" size={92} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'يومك الطبيعي شكله إيه؟ (اختار أكتر من حاجة)'
                    : 'What does your normal day look like?'}
                </h2>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? 'عشان أربط خطتك ومهامك بالمحطات اللي بتحصل فعلاً في يومك'
                    : 'So Grip anchors your habits to moments that already happen in your day'}
                </p>
              </div>

              <div className="grip-card rounded-2xl p-4 sm:p-5">
                <MultiSelectWithOther
                  lang={lang}
                  options={ROUTINE_OPTIONS[lang]}
                  selected={dailyRoutine}
                  onToggle={(val) => toggleInList(setDailyRoutine, val)}
                  otherOpen={routineOtherOpen}
                  onToggleOther={() => setRoutineOtherOpen((p) => !p)}
                  otherDraft={routineOtherDraft}
                  onOtherDraftChange={setRoutineOtherDraft}
                  onAddCustom={() =>
                    commitDraft(routineOtherDraft, setRoutineOtherDraft, setDailyRoutine)
                  }
                  customPlaceholder={
                    lang === 'ar'
                      ? 'اكتب تفاصيل يومك براحتك (مثلاً: تمرين الساعة 5)...'
                      : 'Write freely about your day (e.g. gym at 5pm)...'
                  }
                  accent="#60A5FA"
                />
              </div>
            </motion.div>
          )}

          {/* STEP 2: ANTI-VISION TRIGGERS (DAN KOE) */}
          {step === 2 && (
            <motion.div
              key="s2"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="stern" accent="orange" size={92} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'إيه الواقع أو العادات اللي رافض تكمل فيها؟'
                    : 'What habits or cycle are you refusing to repeat?'}
                </h2>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? 'ده بيبني الـ Anti-Vision بتاعك عشان جريب يفكّرك بيه بلطف وقت التشتت'
                    : 'This forms your Anti-Vision anchor so Grip gently catches old loops'}
                </p>
              </div>

              <div className="grip-card rounded-2xl p-4 sm:p-5">
                <MultiSelectWithOther
                  lang={lang}
                  options={ANTI_VISION_OPTIONS[lang]}
                  selected={antiVisionTriggers}
                  onToggle={(val) => toggleInList(setAntiVisionTriggers, val)}
                  otherOpen={antiOtherOpen}
                  onToggleOther={() => setAntiOtherOpen((p) => !p)}
                  otherDraft={antiOtherDraft}
                  onOtherDraftChange={setAntiOtherDraft}
                  onAddCustom={() =>
                    commitDraft(antiOtherDraft, setAntiOtherDraft, setAntiVisionTriggers)
                  }
                  customPlaceholder={
                    lang === 'ar'
                      ? 'اكتب أي عادة أو واقع رافض ترجعله...'
                      : 'Write anything you refuse to keep repeating...'
                  }
                  accent="#FB923C"
                />
              </div>
            </motion.div>
          )}

          {/* STEP 3: FOCUS SPAN + ADHD CHALLENGES */}
          {step === 3 && (
            <motion.div
              key="s3"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="reading" size={88} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'مدة تركيزك المريحة + إيه أكتر حاجة بتعطلك؟'
                    : 'Your comfortable focus span & ADHD hurdles'}
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[15, 25, 45].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setFocusSpanMin(mins)}
                    className={`min-h-[48px] rounded-2xl font-mono-tabular text-sm font-bold border transition-colors cursor-pointer ${
                      focusSpanMin === mins
                        ? 'bg-[#6D28D9]/30 border-[#C4B5FD]/50 text-[#C4B5FD]'
                        : 'bg-[#13131C] border-white/[0.06] text-slate-400'
                    }`}
                  >
                    {mins} {lang === 'ar' ? 'دقيقة' : 'min'}
                  </button>
                ))}
              </div>

              <div className="grip-card rounded-2xl p-4 sm:p-5">
                <MultiSelectWithOther
                  lang={lang}
                  options={ADHD_CHALLENGES[lang]}
                  selected={adhdChallenges}
                  onToggle={(val) => toggleInList(setAdhdChallenges, val)}
                  otherOpen={challengeOtherOpen}
                  onToggleOther={() => setChallengeOtherOpen((p) => !p)}
                  otherDraft={challengeOtherDraft}
                  onOtherDraftChange={setChallengeOtherDraft}
                  onAddCustom={() =>
                    commitDraft(challengeOtherDraft, setChallengeOtherDraft, setAdhdChallenges)
                  }
                  customPlaceholder={
                    lang === 'ar'
                      ? 'اكتب تحدي تاني بيواجهك في التركيز...'
                      : 'Add another focus or ADHD challenge...'
                  }
                />
              </div>
            </motion.div>
          )}

          {/* STEP 4: TARGET HABITS + REALISTIC FILTER */}
          {step === 4 && (
            <motion.div
              key="s4"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="happy" accent="orange" size={88} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'إيه العادات اللي عايز تبنيها دلوقتي؟'
                    : 'Which habits do you want to build right now?'}
                </h2>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? 'اختار اللي يفرق معاك فعلاً — لو زودت عن 3 جريب هينبهك بصراحة'
                    : 'Pick what matters most right now — Grip will give an honest check if >3'}
                </p>
              </div>

              {targetHabits.length > 3 && (
                <div className="p-3.5 rounded-2xl bg-[#FF7B29]/15 border border-[#FF7B29]/45 flex items-start gap-2.5 text-xs text-[#FDBA74]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FB923C]" />
                  <span>
                    {lang === 'ar'
                      ? `مختار ${targetHabits.length} عادات مع بعض! مع الـ ADHD الأفضل نبدأ بـ 2 أو 3 عادات بالكتير عشان نثبت عليهم، والباقي نضيفه لاحقاً.`
                      : `You picked ${targetHabits.length} habits at once! For ADHD consistency, starting with 2–3 key habits works much better — you can add more anytime.`}
                  </span>
                </div>
              )}

              <div className="grip-card rounded-2xl p-4 sm:p-5">
                <MultiSelectWithOther
                  lang={lang}
                  options={HABIT_OPTIONS[lang]}
                  selected={targetHabits}
                  onToggle={(val) => toggleInList(setTargetHabits, val)}
                  otherOpen={habitOtherOpen}
                  onToggleOther={() => setHabitOtherOpen((p) => !p)}
                  otherDraft={habitOtherDraft}
                  onOtherDraftChange={setHabitOtherDraft}
                  onAddCustom={() =>
                    commitDraft(habitOtherDraft, setHabitOtherDraft, setTargetHabits)
                  }
                  customPlaceholder={
                    lang === 'ar'
                      ? 'اكتب أي عادة خاصة بيك (مثلاً: مراجعة 10 سلايدات يومياً)...'
                      : 'Write a custom habit (e.g. review 10 slides daily)...'
                  }
                  accent="#FF7B29"
                />
              </div>
            </motion.div>
          )}

          {/* STEP 5: HABIT STACKING (ATTACHED TO + REPLACES) */}
          {step === 5 && (
            <motion.div
              key="s5"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="lightbulb" size={86} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'نربط عاداتك الجديدة بإيه، وتستبدل إيه؟'
                    : 'Habit Stacking: Attach to & Replace'}
                </h2>
              </div>

              <div className="grip-card rounded-2xl p-4 space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#34D399]">
                    {lang === 'ar'
                      ? '1. عادة بتعملها كل يوم بالفعل نربط بيها الجديد (Attached to):'
                      : '1. Daily anchor you already do (Attached to):'}
                  </p>
                  <MultiSelectWithOther
                    lang={lang}
                    options={ANCHOR_OPTIONS[lang]}
                    selected={anchorHabits}
                    onToggle={(val) => toggleInList(setAnchorHabits, val)}
                    otherOpen={anchorOtherOpen}
                    onToggleOther={() => setAnchorOtherOpen((p) => !p)}
                    otherDraft={anchorOtherDraft}
                    onOtherDraftChange={setAnchorOtherDraft}
                    onAddCustom={() =>
                      commitDraft(anchorOtherDraft, setAnchorOtherDraft, setAnchorHabits)
                    }
                    customPlaceholder={
                      lang === 'ar' ? 'مثلاً: بعد ما أشرب شاي العصر...' : 'e.g. After afternoon tea...'
                    }
                    accent="#34D399"
                  />
                </div>

                <div className="pt-3 border-t border-white/[0.06] space-y-2">
                  <p className="text-xs font-bold text-[#FB923C]">
                    {lang === 'ar'
                      ? '2. إيه اللي هنشيله من يومك عشان نفضي مكانها (Replaces):'
                      : '2. What distraction it replaces (Replaces):'}
                  </p>
                  <MultiSelectWithOther
                    lang={lang}
                    options={REPLACE_OPTIONS[lang]}
                    selected={replaceHabits}
                    onToggle={(val) => toggleInList(setReplaceHabits, val)}
                    otherOpen={replaceOtherOpen}
                    onToggleOther={() => setReplaceOtherOpen((p) => !p)}
                    otherDraft={replaceOtherDraft}
                    onOtherDraftChange={setReplaceOtherDraft}
                    onAddCustom={() =>
                      commitDraft(replaceOtherDraft, setReplaceOtherDraft, setReplaceHabits)
                    }
                    customPlaceholder={
                      lang === 'ar' ? 'مثلاً: فتح تيك توك بعد الغدا...' : 'e.g. Opening TikTok after lunch...'
                    }
                    accent="#FB923C"
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 6: VISION & TARGET IDENTITY */}
          {step === 6 && (
            <motion.div
              key="s6"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="celebrating" size={92} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'النسخة اللي عايز توصل لها (Vision)'
                    : 'Who are you becoming? (Your Vision)'}
                </h2>
                <p className="text-xs text-slate-400">
                  {lang === 'ar'
                    ? 'في أوقات التكاسل أو الـ Freeze، جريب هيفكّرك بالصورة دي بدعم هادي بدون لوم'
                    : 'During moments of freeze, Grip will gently anchor you back to this identity'}
                </p>
              </div>

              <div className="grip-card rounded-2xl p-4 sm:p-5">
                <MultiSelectWithOther
                  lang={lang}
                  options={VISION_OPTIONS[lang]}
                  selected={visionGoals}
                  onToggle={(val) => toggleInList(setVisionGoals, val)}
                  otherOpen={visionOtherOpen}
                  onToggleOther={() => setVisionOtherOpen((p) => !p)}
                  otherDraft={visionOtherDraft}
                  onOtherDraftChange={setVisionOtherDraft}
                  onAddCustom={() =>
                    commitDraft(visionOtherDraft, setVisionOtherDraft, setVisionGoals)
                  }
                  customPlaceholder={
                    lang === 'ar'
                      ? 'اكتب هدفك أو الصورة اللي نفسك تشوف نفسك فيها...'
                      : 'Write your personal vision or 1-month target...'
                  }
                  accent="#C4B5FD"
                />
              </div>
            </motion.div>
          )}

          {/* STEP 7: BUDGET & POINTS SETUP */}
          {step === 7 && (
            <motion.div
              key="s7"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="happy" accent="green" size={88} />
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar' ? 'تظبيط المصروف / النقاط' : 'Your Allowance / Points'}
                </h2>
              </div>

              <div className="grip-card rounded-2xl p-5 space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="onboard-currency" className="text-xs font-semibold text-slate-300 block">
                    {lang === 'ar'
                      ? 'الوحدة (نقاط أو عملتك — وجريب بيحوّل أي عملة تلقائي من الشات)'
                      : 'Unit (Points or currency — Grip auto-converts in chat)'}
                  </label>
                  <select
                    id="onboard-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#1B1B27] border border-white/[0.08] text-xs font-semibold text-[#00E676] outline-none"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {lang === 'ar' ? c.labelAr : c.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="onboard-total-egp" className="text-xs font-semibold text-slate-300">
                    {lang === 'ar'
                      ? `المبلغ الإجمالي (${currencyUnit})`
                      : `Total Amount (${currencyUnit})`}
                  </label>
                  <input
                    id="onboard-total-egp"
                    type="number"
                    min={0}
                    step={10}
                    value={budgetEgp}
                    onChange={(e) => setBudgetEgp(Math.max(0, Number(e.target.value)))}
                    className="w-32 min-h-[44px] px-3 rounded-xl bg-[#1B1B27] border border-[#00E676]/40 text-[#00E676] font-mono-tabular font-bold text-sm text-center outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { days: 7, ar: '7 أيام', en: '7 days' },
                    { days: 14, ar: '14 يوم', en: '14 days' },
                    { days: 30, ar: '30 يوم', en: '30 days' },
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setPeriodDays(opt.days)}
                      className={`min-h-[42px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        periodDays === opt.days
                          ? 'bg-[#00E676]/20 border-[#00E676]/60 text-[#00E676]'
                          : 'bg-[#1B1B27] border-white/[0.06] text-slate-400'
                      }`}
                    >
                      {lang === 'ar' ? opt.ar : opt.en}
                    </button>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-[#1B1B27] text-xs text-slate-300 flex items-center justify-between">
                  <span>{lang === 'ar' ? 'المسموح يومياً بأمان:' : 'Safe daily allowance:'}</span>
                  <span className="font-mono-tabular text-base font-bold text-[#00E676]">
                    {dailySafeEgp} {currencyUnit} / {lang === 'ar' ? 'يوم' : 'day'}
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 8: MULTI-AI ACCOUNT MEMORY AGGREGATION -> UNIFIED CONSCIOUSNESS */}
          {step === 8 && (
            <motion.div
              key="s8"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <GripoMascot mood="excited" size={92} />
                <p className="text-xs font-semibold text-[#C4B5FD]">
                  {lang === 'ar'
                    ? 'الخطوة الأخيرة · تكوين وعيك المدمج الخاص بيك'
                    : 'Final Step · Build Your Unified Grip Consciousness'}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {lang === 'ar'
                    ? 'جمّع ذاكرتك من كل حسابات الـ AI بتاعتك'
                    : 'Merge Memories From All Your AI Accounts'}
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {lang === 'ar'
                    ? 'عارفين إن التشتت بيخليك تتكلم في أكتر من حساب وتطبيق (Gemini، ChatGPT، Claude، Grok، Kimi). انسخ البرومبت ده فيهم كلهم، حط الردود في Note واحدة، وابعتها هنا عشان جريب يدمجها مع إجاباتك ويكوّن وعيه المخصّص ليك:'
                    : 'ADHD spreads conversations across multiple accounts (Gemini, ChatGPT, Claude, Grok, Kimi). Copy this prompt into all of them, gather every reply into one Note, and paste or upload it below so Grip merges it with your answers:'}
                </p>
              </div>

              <div className="grip-card rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#6D28D9]/25 hover:bg-[#6D28D9]/40 border border-[#C4B5FD]/35 text-[#C4B5FD] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedPrompt ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                    <span>
                      {copiedPrompt
                        ? lang === 'ar'
                          ? 'تم النسخ ✓ ابعته لكل حساباتك وجمّعهم في Note'
                          : 'Copied ✓ Send to all your AI accounts'
                        : lang === 'ar'
                          ? 'نسخ برومبت جمع الذاكرة لكل حسابات الـ AI'
                          : 'Copy Universal Multi-AI Prompt'}
                    </span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.json,text/plain,text/markdown"
                    onChange={handleUploadMemoryFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#1B1B27] hover:bg-[#242436] border border-white/15 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <FileUp className="w-4 h-4 text-[#34D399]" />
                    <span>{lang === 'ar' ? 'رفع Note (.txt)' : 'Upload Note'}</span>
                  </button>
                </div>

                <textarea
                  rows={5}
                  value={memoryText}
                  onChange={(e) => setMemoryText(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'الصق هنا التجميعة اللي جمعتها من كل حسابات الـ AI (اختياري — ولو فاضية جريب هيكوّن وعيك من إجاباتك اللي فوق)...'
                      : 'Paste your combined Note from all AI accounts here (optional — Grip still builds your tailored consciousness from your answers above)...'
                  }
                  className="w-full p-3.5 rounded-xl bg-[#1B1B27] border border-white/[0.08] focus:border-[#8B5CF6] text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={isSynthesizing}
                  onClick={() => handleFinishAndSynthesize(false)}
                  className="w-full min-h-[54px] px-6 rounded-2xl bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] hover:brightness-110 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-[0_12px_30px_rgba(109,40,217,0.38)]"
                >
                  {isSynthesizing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {lang === 'ar'
                          ? 'جريب بيكوّن وعيك المدمج الخاص بيك...'
                          : 'Synthesizing your unified Grip consciousness...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Brain className="w-4 h-4" />
                      <span>
                        {memoryText.trim()
                          ? lang === 'ar'
                            ? 'دمج كل حساباتي وتكوين وعي جريب الآن'
                            : 'Merge Accounts & Build My Grip Consciousness'
                          : lang === 'ar'
                            ? 'تكوين وعي جريب من إجاباتي وابدأ الآن'
                            : 'Build My Grip Consciousness & Start'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isSynthesizing}
                  onClick={() => handleFinishAndSynthesize(true)}
                  className="w-full min-h-[44px] px-5 rounded-2xl bg-[#13131C] hover:bg-[#1B1B27] border border-[#C4B5FD]/25 text-[#C4B5FD] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'تكوين الوعي + فتح جلسة Dan Koe التعمّق فوراً'
                      : 'Build Consciousness + Open Deep 3-Stage Reset'}
                  </span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Step Navigation Controls for Questions 1..7 */}
        {step >= 1 && step <= 7 && (
          <div className="flex items-center gap-2.5 pt-5">
            <button
              type="button"
              onClick={handlePrevStep}
              className="min-h-[50px] px-4 rounded-2xl bg-[#13131C] hover:bg-[#1B1B27] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
            >
              {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
              <span>{lang === 'ar' ? 'رجوع' : 'Back'}</span>
            </button>
            <button
              type="button"
              onClick={handleNextStep}
              className="flex-1 min-h-[50px] px-6 rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{lang === 'ar' ? 'التالي' : 'Next'}</span>
              {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        )}

        {step === 8 && (
          <div className="pt-3 flex justify-center">
            <button
              type="button"
              disabled={isSynthesizing}
              onClick={handlePrevStep}
              className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-4 cursor-pointer disabled:opacity-40"
            >
              {lang === 'ar' ? 'تعديل إجابات الجلسة' : 'Edit my discovery answers'}
            </button>
          </div>
        )}
      </main>

      {/* Pagination Dots */}
      <footer className="flex items-center justify-center gap-1.5 pb-2" aria-hidden="true">
        {Array.from({ length: TOTAL_QUESTION_STEPS + 1 }, (_, idx) => (
          <span
            key={idx}
            className={`h-1.5 rounded-full transition-all ${
              step === idx ? 'w-6 bg-[#C4B5FD]' : idx < step ? 'w-2 bg-[#34D399]/70' : 'w-2 bg-white/15'
            }`}
          />
        ))}
      </footer>
    </div>
  );
};
