import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AiEngineMode,
  BudgetPlan,
  buildCombinedGripMemory,
  CalendarBlock,
  ChatTurn,
  CourseCheckpoint,
  ExpenseEntry,
  ExpenseTag,
  formatCurrencyUnit,
  formatDurationLabel,
  getSnoozeHoldSeconds,
  GripoAgentResponse,
  GripoMood,
  GripSettings,
  HabitFrequency,
  HabitItem,
  IntentionItem,
  LectureAnalysis,
  LifeResetBlueprint,
  MedicalCourseRoadmap,
  MicroStep,
  MirrorAnalysisReport,
  PointsLedgerEntry,
  StudyTask,
  SUPPORTED_CURRENCIES,
  UserMemoryVault,
  WinRecord,
} from './types/grip';
import {
  applyActivityToStreak,
  buildLocalMicroSteps,
  evaluateStreakWithGrace,
  getDefaultSettings,
  getSeedBlocks,
  getSeedBudget,
  getSeedChat,
  getSeedExpenses,
  getSeedIntentions,
  getSeedTasks,
  getSeedWins,
  getTodayKey,
  gripStorage,
  subscribeStorageHealth,
} from './services/gripStorage';
import { expandRecurrenceOnSave, insertScheduleBlocks } from './services/scheduleService';
import {
  auth,
  fetchAdminStatus,
  loadDeveloperAiEngine,
  loadUserPreferencesAndWorkspace,
  saveDeveloperAiEngine,
  saveUserWorkspaceSnapshot,
  signInWithGoogleAccount,
  signOutGoogleAccount,
  syncUserProfileAndPreferences,
} from './firebase';
import { GripoMascot, OrbAccent } from './components/GripoMascot';
import { BionicText } from './components/BionicText';
import { FloatingGripo } from './components/FloatingGripo';
import { QuickIdeaNotificationBar } from './components/QuickIdeaNotificationBar';
import { GripChatWorkspace } from './components/GripChatWorkspace';
import { PriorityNotificationButton } from './components/PriorityNotificationButton';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { completeCheckpointWithAdaptiveRecalibration } from './services/medicalCoursePlanner';
import { formatRateSourceLabel, getCurrencyDisplayName } from './services/currencyEngine';
import { distillConversationIntoConsciousness } from './services/gripLocalBrain';

// Lazy-load secondary modals & overlays so initial mobile cold-start stays lean
const OnboardingFlow = lazy(() =>
  import('./components/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
const GripoAgentSheet = lazy(() =>
  import('./components/GripoAgentSheet').then((m) => ({ default: m.GripoAgentSheet }))
);
const EnforcementPopup = lazy(() =>
  import('./components/EnforcementPopup').then((m) => ({ default: m.EnforcementPopup }))
);
const WakeUpAlarmModal = lazy(() =>
  import('./components/WakeUpAlarmModal').then((m) => ({ default: m.WakeUpAlarmModal }))
);
const AcademicChunkerModal = lazy(() =>
  import('./components/AcademicChunkerModal').then((m) => ({ default: m.AcademicChunkerModal }))
);
const FocusSessionOverlay = lazy(() =>
  import('./components/FocusSessionOverlay').then((m) => ({ default: m.FocusSessionOverlay }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const MemoryAndCoachModal = lazy(() =>
  import('./components/MemoryAndCoachModal').then((m) => ({ default: m.MemoryAndCoachModal }))
);
const ShortFormGuardModal = lazy(() =>
  import('./components/ShortFormGuardModal').then((m) => ({ default: m.ShortFormGuardModal }))
);
const HabitsPatternsPanel = lazy(() =>
  import('./components/HabitsPatternsPanel').then((m) => ({ default: m.HabitsPatternsPanel }))
);
import {
  createLedgerEntry,
  derivePointsSummary,
  recalculateLedgerEntryRate,
  toggleWindfallAbsorbIntoDaily,
} from './services/pointsLedger';
import { useWakeWordListener } from './hooks/useWakeWordListener';
import {
  AlarmClock,
  ArrowUpRight,
  BellRing,
  Brain,
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileUp,
  Flame,
  Lightbulb,
  LogIn,
  MessageSquare,
  X,
  PhoneCall,
  Pin,
  Play,
  Plus,
  Scissors,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';

type MainTabId = 'chat' | 'tasks_calendar' | 'budget' | 'momentum' | 'ideas';
type TasksCalendarSubTab = 'tasks' | 'calendar';

interface TabTheme {
  orbAccent: OrbAccent;
  primary: string;
  bright: string;
  gradient: string;
  softBg: string;
  cardGlow: string;
  pageGlow: string;
  border: string;
  onPrimary: string;
  shadow: string;
}

const TAB_THEMES_DARK: Record<MainTabId, TabTheme> = {
  chat: {
    orbAccent: 'neutral',
    primary: '#94A3B8',
    bright: '#E2E8F0',
    gradient: 'linear-gradient(135deg, #CBD5E1 0%, #64748B 100%)',
    softBg: 'rgba(148, 163, 184, 0.16)',
    cardGlow:
      'radial-gradient(90% 65% at 50% 0%, rgba(148, 163, 184, 0.12) 0%, rgba(148, 163, 184, 0) 72%)',
    pageGlow:
      'radial-gradient(60% 35% at 50% 0%, rgba(148, 163, 184, 0.14) 0%, transparent 70%)',
    border: 'rgba(148, 163, 184, 0.34)',
    onPrimary: '#0F172A',
    shadow: '0 10px 26px rgba(148, 163, 184, 0.24)',
  },
  tasks_calendar: {
    orbAccent: 'blue',
    primary: '#2563FF',
    bright: '#5CA0FF',
    gradient: 'linear-gradient(135deg, #3B82FF 0%, #1D4ED8 100%)',
    softBg: 'rgba(37, 99, 255, 0.22)',
    cardGlow:
      'radial-gradient(90% 65% at 50% 0%, rgba(37, 99, 255, 0.20) 0%, rgba(37, 99, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(60% 35% at 50% 0%, rgba(37, 99, 255, 0.22) 0%, transparent 70%)',
    border: 'rgba(59, 130, 255, 0.56)',
    onPrimary: '#FFFFFF',
    shadow: '0 12px 30px rgba(37, 99, 255, 0.44)',
  },
  budget: {
    orbAccent: 'green',
    primary: '#00D86B',
    bright: '#1EFF8E',
    gradient: 'linear-gradient(135deg, #1EFF8E 0%, #00C45E 100%)',
    softBg: 'rgba(0, 216, 107, 0.22)',
    cardGlow:
      'radial-gradient(90% 65% at 50% 0%, rgba(0, 216, 107, 0.22) 0%, rgba(0, 216, 107, 0) 72%)',
    pageGlow:
      'radial-gradient(60% 35% at 50% 0%, rgba(0, 216, 107, 0.22) 0%, transparent 70%)',
    border: 'rgba(0, 216, 107, 0.58)',
    onPrimary: '#06150D',
    shadow: '0 12px 30px rgba(0, 216, 107, 0.42)',
  },
  momentum: {
    orbAccent: 'orange',
    primary: '#FF5500',
    bright: '#FF7B29',
    gradient: 'linear-gradient(135deg, #FF7B29 0%, #FF3D00 100%)',
    softBg: 'rgba(255, 85, 0, 0.22)',
    cardGlow:
      'radial-gradient(90% 65% at 50% 0%, rgba(255, 85, 0, 0.24) 0%, rgba(255, 85, 0, 0) 72%)',
    pageGlow:
      'radial-gradient(60% 35% at 50% 0%, rgba(255, 85, 0, 0.24) 0%, transparent 70%)',
    border: 'rgba(255, 102, 26, 0.60)',
    onPrimary: '#FFFFFF',
    shadow: '0 12px 30px rgba(255, 85, 0, 0.46)',
  },
  ideas: {
    orbAccent: 'yellow',
    primary: '#FFCC00',
    bright: '#FFE033',
    gradient: 'linear-gradient(135deg, #FFE033 0%, #FFB300 100%)',
    softBg: 'rgba(255, 204, 0, 0.22)',
    cardGlow:
      'radial-gradient(90% 65% at 50% 0%, rgba(255, 204, 0, 0.22) 0%, rgba(255, 204, 0, 0) 72%)',
    pageGlow:
      'radial-gradient(60% 35% at 50% 0%, rgba(255, 204, 0, 0.22) 0%, transparent 70%)',
    border: 'rgba(255, 204, 0, 0.62)',
    onPrimary: '#141002',
    shadow: '0 12px 30px rgba(255, 204, 0, 0.42)',
  },
};

const TAB_THEMES_LIGHT: Record<MainTabId, TabTheme> = {
  chat: {
    orbAccent: 'neutral',
    primary: '#64748B',
    bright: '#334155',
    gradient: 'linear-gradient(135deg, #475569 0%, #1E293B 100%)',
    softBg: '#EEF1F5',
    cardGlow:
      'radial-gradient(95% 60% at 50% 0%, rgba(100, 116, 139, 0.10) 0%, rgba(255, 255, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(75% 45% at 50% 100%, rgba(148, 163, 184, 0.20) 0%, transparent 75%)',
    border: 'rgba(100, 116, 139, 0.30)',
    onPrimary: '#FFFFFF',
    shadow: '0 10px 24px rgba(71, 85, 105, 0.20)',
  },
  tasks_calendar: {
    orbAccent: 'blue',
    primary: '#2563FF',
    bright: '#1D4ED8',
    gradient: 'linear-gradient(135deg, #3B82FF 0%, #1D4ED8 100%)',
    softBg: '#EBF2FF',
    cardGlow:
      'radial-gradient(95% 60% at 50% 0%, rgba(37, 99, 255, 0.13) 0%, rgba(255, 255, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(70% 40% at 50% 0%, rgba(37, 99, 255, 0.18) 0%, transparent 74%)',
    border: 'rgba(37, 99, 255, 0.40)',
    onPrimary: '#FFFFFF',
    shadow: '0 10px 26px rgba(37, 99, 255, 0.34)',
  },
  budget: {
    orbAccent: 'green',
    primary: '#00C25B',
    bright: '#00994C',
    gradient: 'linear-gradient(135deg, #00DF70 0%, #00B053 100%)',
    softBg: '#E6FBF0',
    cardGlow:
      'radial-gradient(95% 60% at 50% 0%, rgba(0, 194, 91, 0.15) 0%, rgba(255, 255, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(70% 40% at 50% 0%, rgba(0, 204, 98, 0.18) 0%, transparent 74%)',
    border: 'rgba(0, 184, 88, 0.42)',
    onPrimary: '#FFFFFF',
    shadow: '0 10px 26px rgba(0, 184, 88, 0.32)',
  },
  momentum: {
    orbAccent: 'orange',
    primary: '#FF4D00',
    bright: '#E04300',
    gradient: 'linear-gradient(135deg, #FF7426 0%, #FF3D00 100%)',
    softBg: '#FFF0E8',
    cardGlow:
      'radial-gradient(95% 60% at 50% 0%, rgba(255, 77, 0, 0.15) 0%, rgba(255, 255, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(70% 40% at 50% 0%, rgba(255, 85, 0, 0.20) 0%, transparent 74%)',
    border: 'rgba(255, 85, 0, 0.44)',
    onPrimary: '#FFFFFF',
    shadow: '0 10px 26px rgba(255, 77, 0, 0.34)',
  },
  ideas: {
    orbAccent: 'yellow',
    primary: '#F5B700',
    bright: '#B87800',
    gradient: 'linear-gradient(135deg, #FFD426 0%, #F59E0B 100%)',
    softBg: '#FFF8DB',
    cardGlow:
      'radial-gradient(95% 60% at 50% 0%, rgba(255, 204, 0, 0.22) 0%, rgba(255, 255, 255, 0) 72%)',
    pageGlow:
      'radial-gradient(70% 40% at 50% 0%, rgba(255, 204, 0, 0.24) 0%, transparent 74%)',
    border: 'rgba(245, 168, 0, 0.50)',
    onPrimary: '#1C1302',
    shadow: '0 10px 26px rgba(245, 168, 0, 0.34)',
  },
};

function buildWeekDays(lang: 'ar' | 'en', weekOffset = 0) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const arDays = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() + weekOffset * 7 + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    return {
      dateKey,
      dayNum: d.getDate(),
      dayLabel: lang === 'ar' ? arDays[d.getDay()] : enDays[d.getDay()],
      isToday: dateKey === todayKey,
    };
  });
}

export default function App() {
  const [settings, setSettings] = useState<GripSettings>(() => gripStorage.loadSettings());
  const [tasks, setTasks] = useState<StudyTask[]>(() => gripStorage.loadTasks());
  const [blocks, setBlocks] = useState<CalendarBlock[]>(() => gripStorage.loadBlocks());
  const [budget, setBudget] = useState<BudgetPlan>(() => gripStorage.loadBudget());
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(() => gripStorage.loadExpenses());
  const [ledger, setLedger] = useState<PointsLedgerEntry[]>(() => gripStorage.loadLedger());
  const [intentions, setIntentions] = useState<IntentionItem[]>(() =>
    gripStorage.loadIntentions()
  );
  const [wins, setWins] = useState<WinRecord[]>(() => gripStorage.loadWins());
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>(() => gripStorage.loadChat());
  const [memory, setMemory] = useState<UserMemoryVault>(() => gripStorage.loadMemory());
  const [resetChat, setResetChat] = useState<ChatTurn[]>(() => gripStorage.loadResetChat());
  const [blueprint, setBlueprint] = useState<LifeResetBlueprint>(() => gripStorage.loadBlueprint());
  const [mirrorReport, setMirrorReport] = useState<MirrorAnalysisReport | null>(() =>
    gripStorage.loadMirror()
  );
  const [roadmaps, setRoadmaps] = useState<MedicalCourseRoadmap[]>(() =>
    gripStorage.loadRoadmaps()
  );
  const [habits, setHabits] = useState<HabitItem[]>(() => gripStorage.loadHabits());

  // 5 Core Workspace Buttons: opens directly on Grip AI Chat for daily use!
  const [activeTab, setActiveTab] = useState<MainTabId>('chat');
  const [subView, setSubView] = useState<TasksCalendarSubTab>('tasks');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getTodayKey());
  // Week pager for the calendar strip: 0 is this week, 1 the next one.
  const [weekOffset, setWeekOffset] = useState(0);

  const [agentOpen, setAgentOpen] = useState(false);
  const [agentAutoMic, setAgentAutoMic] = useState(false);
  const [chunkerOpen, setChunkerOpen] = useState(false);
  const [chunkerTarget, setChunkerTarget] = useState<StudyTask | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [priorityNotifOpen, setPriorityNotifOpen] = useState(false);
  const [editingRateEntryId, setEditingRateEntryId] = useState<string | null>(null);
  const [editingRateValue, setEditingRateValue] = useState<string>('');

  // Deep Coach Hub (Memory Vault + Dan Koe 3-Stage Reset + 5-Part Mirror) & Surgical Short-Form Guard
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachTab, setCoachTab] = useState<'memory' | 'reset' | 'mirror'>('memory');
  const [shortGuardOpen, setShortGuardOpen] = useState(false);

  // Enforcement Pop-Up, Free Window (3-min break), & Incoming Call/Zoom Auto-Pause
  const [enforcementOpen, setEnforcementOpen] = useState(false);
  const [freeWindowSecondsLeft, setFreeWindowSecondsLeft] = useState<number | null>(null);
  const [activeCallPausedPopup, setActiveCallPausedPopup] = useState(false);

  // Duolingo-style micro-celebration toast
  const [celebrationToast, setCelebrationToast] = useState<{
    id: number;
    title: string;
    subtitle: string;
    mood: GripoMood;
  } | null>(null);

  // Wake-Up Alarm Preview for first morning lecture
  const [activeWakeUpBlock, setActiveWakeUpBlock] = useState<CalendarBlock | null>(null);

  // Floating Gripo dynamic mood & transient contextual note (starts null — FloatingGripo handles its own first-time tip & periodic thoughts)
  const [gripoMood, setGripoMood] = useState<GripoMood>('happy');
  const [gripoBubble, setGripoBubble] = useState<string | null>(null);

  // Impulse Purchase Check ("أنت متأكد إنك هتشتري ده؟")
  const [pendingExpense, setPendingExpense] = useState<{
    title: string;
    amountEgp: number;
    tag: ExpenseTag;
  } | null>(null);

  // Quick-add local form states
  const [addingBlock, setAddingBlock] = useState(false);
  const [newBlockTitle, setNewBlockTitle] = useState('');
  const [newBlockTime, setNewBlockTime] = useState('06:00');
  const [newBlockDuration, setNewBlockDuration] = useState(60);
  const [newBlockIsFirst, setNewBlockIsFirst] = useState(false);
  const [newBlockPrep, setNewBlockPrep] = useState(15);

  const [addingExpense, setAddingExpense] = useState(false);
  const [newExpenseTitle, setNewExpenseTitle] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState('');
  const [newExpenseTag, setNewExpenseTag] = useState<ExpenseTag>('coffee');

  const [newIntentionText, setNewIntentionText] = useState('');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [isDistillingChat, setIsDistillingChat] = useState(false);
  const distillingRef = useRef(false);
  const rolloverCheckedRef = useRef(false);

  // Firebase Google Auth & backend-verified delegated admin access
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [isOwner, setIsOwner] = useState(false);

  useEffect(() => {
    let active = true;
    if (!authUser) { setIsDeveloper(false); setIsOwner(false); return; }
    // Clear prior-account privileges immediately while the new account is verified by the backend.
    setIsDeveloper(false);
    setIsOwner(false);
    fetchAdminStatus()
      .then((status) => {
        if (!active) return;
        setIsOwner(status.isAdmin && status.role === 'owner');
        setIsDeveloper(status.isAdmin && (status.role === 'owner' || status.permissions.includes('config.ai.manage')));
      })
      .catch(() => { if (active) { setIsDeveloper(false); setIsOwner(false); } });
    return () => { active = false; };
  }, [authUser]);
  const effectiveAiEngine: AiEngineMode =
    isDeveloper && settings.aiEngine === 'opensource'
      ? 'opensource'
      : settings.aiEngine === 'offline'
        ? 'offline'
        : settings.aiEngine === 'ondevice'
          ? 'ondevice'
          : 'gemini';

  // Hands-free wake-word listener ("أهلاً جريب" / "Hi Grip") — opt-in via Settings
  const wakeWordEnabled = settings.wakeWordEnabled ?? false;
  useWakeWordListener({
    enabled: wakeWordEnabled && settings.hasCompletedOnboarding,
    paused: agentOpen || focusOpen,
    lang: settings.lang,
    onWakeDetected: () => {
      setGripoMood('listening');
      setGripoBubble(
        settings.lang === 'ar'
          ? 'أهلاً بيك! أنا سامعك لايف...'
          : 'Hey! Listening live...'
      );
      setAgentAutoMic(true);
      setAgentOpen(true);
    },
  });

  const lang = settings.lang;
  const isRtl = lang === 'ar';
  const bionic = settings.bionicReading;
  const todayKey = getTodayKey();
  const weekDays = useMemo(() => buildWeekDays(lang, weekOffset), [lang, weekOffset]);
  const currencyCode = (budget.currency || 'PTS').toUpperCase();
  const displayAsPoints = budget.displayAsPoints ?? currencyCode === 'PTS';
  const learnedHomeCurrency =
    budget.homeCurrency || (currencyCode !== 'PTS' ? currencyCode : undefined);
  const currencyUnit = formatCurrencyUnit(currencyCode, lang, displayAsPoints);
  const isLight = settings.theme === 'light';
  const activeThemes = isLight ? TAB_THEMES_LIGHT : TAB_THEMES_DARK;
  const currentTabTheme = activeThemes[activeTab];

  // Surface local storage quota warnings transparently instead of silent write drops
  useEffect(() => {
    return subscribeStorageHealth((issue) => {
      if (issue.type === 'quota_exceeded') {
        setGripoMood('stern');
        setGripoBubble(
          settings.lang === 'ar'
            ? 'مساحة التخزين المحلية في المتصفح امتلأت — يُفضّل مسح محادثات قديمة أو أخذ نسخة احتياطية.'
            : 'Browser local storage is full — clear old chats or export a backup to keep saving.'
        );
      }
    });
  }, [settings.lang]);

  const cloudHydratedUidRef = useRef<string | null>(null);
  const skipNextCloudSaveRef = useRef(false);
  const reminderTimeoutsRef = useRef<number[]>([]);
  const triggeredBlocksRef = useRef<Set<string>>(new Set());

  // Subscribe to Firebase Google Auth state & hydrate bidirectional cloud workspace
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      if (!u) {
        cloudHydratedUidRef.current = null;
        return;
      }

      if (cloudHydratedUidRef.current !== u.uid) {
        cloudHydratedUidRef.current = u.uid;
        loadUserPreferencesAndWorkspace(u)
          .then((cloud) => {
            if (!cloud) return;
            skipNextCloudSaveRef.current = true;
            if (cloud.preferences) {
              const p = cloud.preferences;
              setSettings((prev) => ({
                ...prev,
                ...(p.lang ? { lang: p.lang } : {}),
                ...(p.theme ? { theme: p.theme } : {}),
                ...(typeof p.bionicReading === 'boolean' ? { bionicReading: p.bionicReading } : {}),
                ...(typeof p.focusSpanMin === 'number' ? { focusSpanMin: p.focusSpanMin } : {}),
                ...(typeof p.dailyFocusGoalMin === 'number'
                  ? { dailyFocusGoalMin: p.dailyFocusGoalMin }
                  : {}),
              }));
            }
            if (cloud.workspace) {
              const w = cloud.workspace;
              if (w.tasks && w.tasks.length > 0) setTasks(w.tasks);
              if (w.blocks && w.blocks.length > 0) setBlocks(w.blocks);
              if (w.budget) setBudget((prev) => ({ ...prev, ...w.budget }));
              if (w.ledger && w.ledger.length > 0) setLedger(w.ledger);
              if (w.intentions) setIntentions(w.intentions);
              if (w.wins) setWins(w.wins);
              if (w.dailyFocusLog) {
                setSettings((prev) => {
                  const merged = { ...(prev.dailyFocusLog || {}), ...w.dailyFocusLog };
                  const todayFocus = Math.max(prev.focusedMinutesToday, merged[getTodayKey()] || 0);
                  return { ...prev, dailyFocusLog: merged, focusedMinutesToday: todayFocus };
                });
              }
              if (w.blueprint) setBlueprint((prev) => ({ ...prev, ...w.blueprint }));
              if (Array.isArray(w.habits)) setHabits(w.habits);
              if (typeof w.memoryText === 'string' && w.memoryText.trim()) {
                const text = w.memoryText.trim();
                const livingMarker = '[GRIP LIVING CONSCIOUSNESS]';
                const importedMarker = '[IMPORTED AI MEMORIES]';
                if (text.includes(livingMarker)) {
                  const afterLiving = text.slice(text.indexOf(livingMarker) + livingMarker.length);
                  const impIdx = afterLiving.indexOf(importedMarker);
                  const livingPart = (impIdx >= 0 ? afterLiving.slice(0, impIdx) : afterLiving).trim();
                  const importedPart =
                    impIdx >= 0 ? afterLiving.slice(impIdx + importedMarker.length).trim() : '';
                  setMemory((prev) => ({
                    ...prev,
                    rawMemories: importedPart || prev.rawMemories,
                    consciousnessSummary: livingPart || prev.consciousnessSummary,
                    updatedAt: new Date().toISOString(),
                  }));
                } else {
                  setMemory((prev) => ({
                    ...prev,
                    rawMemories: text,
                    updatedAt: new Date().toISOString(),
                  }));
                }
              }
            }
          })
          .catch(() => {
            // offline-first: keep local state intact
          });
      }

      fetchAdminStatus().then((status) => {
        if (!status.isAdmin || !(status.role === 'owner' || status.permissions.includes('config.ai.manage'))) return;
        loadDeveloperAiEngine(u)
          .then((savedEngine) => {
            if (savedEngine) {
              setSettings((prev) => ({ ...prev, aiEngine: savedEngine }));
            }
          })
          .catch(() => {
            // ignore on first load
          });
      }).catch(() => { setIsDeveloper(false); });
    });
    return () => unsub();
  }, []);

  // Sync signed-in user profile & preferences to Firestore
  useEffect(() => {
    if (!authUser) return;
    const timer = window.setTimeout(() => {
      syncUserProfileAndPreferences(authUser, settings, budget).catch(() => {
        // non-blocking offline-first sync
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    authUser,
    settings.lang,
    settings.theme,
    settings.bionicReading,
    settings.focusSpanMin,
    settings.dailyFocusGoalMin,
    budget.currency,
    budget.totalEgp,
    budget.periodDays,
  ]);

  const combinedMemoryText = useMemo(() => buildCombinedGripMemory(memory), [memory]);

  // Debounced bidirectional cloud workspace snapshot sync to Firestore
  useEffect(() => {
    if (!authUser) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      saveUserWorkspaceSnapshot(authUser, {
        tasks,
        blocks,
        budget,
        ledger,
        intentions,
        wins,
        dailyFocusLog: settings.dailyFocusLog || {},
        blueprint,
        memoryText: combinedMemoryText,
        habits,
      }).catch(() => {
        // non-blocking offline-first sync
      });
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [
    authUser,
    tasks,
    blocks,
    budget,
    ledger,
    intentions,
    wins,
    settings.dailyFocusLog,
    blueprint,
    combinedMemoryText,
    habits,
  ]);

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    try {
      const signedIn = await signInWithGoogleAccount();
      setAuthUser(signedIn);
      const adminStatus = await fetchAdminStatus().catch((): { isAdmin: boolean; role: string | null; permissions: string[] } => ({ isAdmin: false, role: null, permissions: [] }));
      const hasOwnerAccess = adminStatus.isAdmin && adminStatus.role === 'owner';
      const hasDeveloperAccess = adminStatus.isAdmin && (hasOwnerAccess || adminStatus.permissions.includes('config.ai.manage'));
      setIsOwner(hasOwnerAccess);
      setIsDeveloper(hasDeveloperAccess);
      if (hasDeveloperAccess) {
        triggerCelebration(
          lang === 'ar' ? 'أهلاً بالمطور!' : 'Welcome, Developer!',
          lang === 'ar'
            ? 'خيارات المطور اتفتحت لحسابك في الإعدادات.'
            : 'Developer tools unlocked in Settings.',
          'celebrating'
        );
      }
    } catch (err) {
      console.error('[Gripo Auth] Google sign-in error:', err);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      await signOutGoogleAccount();
      setAuthUser(null);
      setIsDeveloper(false);
      setIsOwner(false);
    } catch (err) {
      console.error('[Gripo Auth] Sign-out error:', err);
    }
  };

  const handleUpdateDeveloperAiEngine = (engine: AiEngineMode) => {
    if (!isDeveloper || !authUser) return;
    updateSettings({ aiEngine: engine });
    saveDeveloperAiEngine(authUser, engine).catch(() => {
      // ignore
    });
  };

  // Sync HTML dir/lang & Dark/Light theme attribute
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = settings.theme || 'dark';
  }, [lang, isRtl, settings.theme]);

  // Evaluate 2-Day Mindset Grace Streak on app load
  const streakInfo = useMemo(
    () => evaluateStreakWithGrace(settings, todayKey),
    [settings, todayKey]
  );

  useEffect(() => {
    if (
      streakInfo.streakDays !== settings.streakDays ||
      streakInfo.graceDaysUsed !== settings.graceDaysUsed
    ) {
      setSettings((prev) => ({
        ...prev,
        streakDays: streakInfo.streakDays,
        graceDaysUsed: streakInfo.graceDaysUsed,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  // Persist offline automatically
  useEffect(() => { gripStorage.saveSettings(settings); }, [settings]);
  useEffect(() => { gripStorage.saveTasks(tasks); }, [tasks]);
  useEffect(() => { gripStorage.saveBlocks(blocks); }, [blocks]);
  useEffect(() => { gripStorage.saveBudget(budget); }, [budget]);
  useEffect(() => { gripStorage.saveExpenses(expenses); }, [expenses]);
  useEffect(() => { gripStorage.saveLedger(ledger); }, [ledger]);
  useEffect(() => { gripStorage.saveIntentions(intentions); }, [intentions]);
  useEffect(() => { gripStorage.saveWins(wins); }, [wins]);
  useEffect(() => { gripStorage.saveChat(chatHistory); }, [chatHistory]);
  useEffect(() => { gripStorage.saveMemory(memory); }, [memory]);
  useEffect(() => { gripStorage.saveResetChat(resetChat); }, [resetChat]);
  useEffect(() => { gripStorage.saveBlueprint(blueprint); }, [blueprint]);
  useEffect(() => { gripStorage.saveMirror(mirrorReport); }, [mirrorReport]);
  useEffect(() => { gripStorage.saveRoadmaps(roadmaps); }, [roadmaps]);
  useEffect(() => { gripStorage.saveHabits(habits); }, [habits]);

  const triggerCelebration = (title: string, subtitle: string, mood: GripoMood = 'celebrating') => {
    const id = Date.now();
    setCelebrationToast({ id, title, subtitle, mood });
    window.setTimeout(() => {
      setCelebrationToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  };

  // Free window 3-minute countdown after snoozing -> automatically re-triggers Enforcement Pop-Up!
  useEffect(() => {
    if (freeWindowSecondsLeft === null) return;
    if (freeWindowSecondsLeft <= 0) {
      setFreeWindowSecondsLeft(null);
      setEnforcementOpen(true);
      return;
    }
    const id = window.setInterval(() => {
      setFreeWindowSecondsLeft((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [freeWindowSecondsLeft]);

  // Re-hydrate & manage Idea Reminders across page reloads
  useEffect(() => {
    reminderTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
    reminderTimeoutsRef.current = [];
    const now = Date.now();

    for (const item of intentions) {
      if (!item.remindAt) continue;
      const targetMs = new Date(item.remindAt).getTime();
      if (Number.isNaN(targetMs)) continue;
      const delay = targetMs - now;
      if (delay <= 0 || delay > 24 * 60 * 60 * 1000) continue;

      const timerId = window.setTimeout(() => {
        triggerCelebration(
          lang === 'ar' ? 'تذكير بفكرتك السريعة 💡' : 'Quick Idea Reminder 💡',
          item.text,
          'lightbulb'
        );
        setGripoBubble(lang === 'ar' ? `بفكرك بفكرتك: ${item.text}` : `Reminder: ${item.text}`);
        setIntentions((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, remindAt: undefined } : x))
        );
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(lang === 'ar' ? 'جريب · تذكير فكرة 💡' : 'Grip · Idea Reminder 💡', {
              body: item.text,
            });
          } catch {
            // ignore notification errors
          }
        }
      }, delay);
      reminderTimeoutsRef.current.push(timerId);
    }

    return () => {
      reminderTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
      reminderTimeoutsRef.current = [];
    };
  }, [intentions, lang]);

  // Single Priority Hero Task
  const heroTask = useMemo(() => {
    const active = tasks.filter((tk) => !tk.completed);
    return active.find((tk) => tk.isPriority) || active[0] || null;
  }, [tasks]);

  // Scheduled in-tab trigger for Wake-Up Alarms & Why-Lock session starts
  useEffect(() => {
    if (!settings.hasCompletedOnboarding) return;
    const checkSchedule = () => {
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const currentDayKey = getTodayKey();

      for (const blk of blocks) {
        if (blk.completed) continue;
        if (blk.dateKey && blk.dateKey !== currentDayKey) continue;
        const [hh, mm] = blk.startTime.split(':').map((n) => parseInt(n, 10));
        if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
        const startMin = hh * 60 + mm;

        if (blk.isFirstLecture) {
          const alarmKey = `${currentDayKey}:alarm:${blk.id}`;
          const prepBefore = blk.prepMinutesBefore || 30;
          if (
            !triggeredBlocksRef.current.has(alarmKey) &&
            nowMin >= startMin - prepBefore &&
            nowMin <= startMin + 10
          ) {
            triggeredBlocksRef.current.add(alarmKey);
            setActiveWakeUpBlock(blk);
            return;
          }
        } else {
          const whyKey = `${currentDayKey}:why:${blk.id}`;
          if (
            !triggeredBlocksRef.current.has(whyKey) &&
            nowMin >= startMin &&
            nowMin <= startMin + 5 &&
            heroTask &&
            !enforcementOpen &&
            !focusOpen &&
            !activeCallPausedPopup &&
            freeWindowSecondsLeft === null
          ) {
            triggeredBlocksRef.current.add(whyKey);
            setEnforcementOpen(true);
            return;
          }
        }
      }
    };

    checkSchedule();
    const id = window.setInterval(checkSchedule, 30_000);
    return () => window.clearInterval(id);
  }, [
    settings.hasCompletedOnboarding,
    blocks,
    heroTask,
    enforcementOpen,
    focusOpen,
    activeCallPausedPopup,
    freeWindowSecondsLeft,
  ]);

  const updateSettings = (updates: Partial<GripSettings>) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  };

  const recordFocusMinutes = (mins: number, isFirstTryBonus = false) => {
    const cleanMins = Math.max(0, Math.round(mins));
    setSettings((prev) => {
      const nextFocused = prev.focusedMinutesToday + cleanMins;
      return {
        ...prev,
        ...applyActivityToStreak(prev, todayKey),
        focusedMinutesToday: nextFocused,
        dailyFocusLog: {
          ...(prev.dailyFocusLog || {}),
          [todayKey]: nextFocused,
        },
        completedFirstTryToday: isFirstTryBonus
          ? prev.completedFirstTryToday + 1
          : prev.completedFirstTryToday,
      };
    });
  };

  const heroNextStep = useMemo(() => {
    if (!heroTask) return null;
    return heroTask.microSteps.find((s) => !s.done) || null;
  }, [heroTask]);

  const activeTasksCount = useMemo(
    () => tasks.filter((tk) => !tk.completed).length,
    [tasks]
  );

  // Pure Deterministic Points & Multi-Currency Ledger Summary (View-Independent)
  const pointsSummary = useMemo(
    () =>
      derivePointsSummary({
        budget,
        ledger,
        legacyExpenses: expenses,
        todayKey,
      }),
    [budget, ledger, expenses, todayKey]
  );
  const totalSpentEgp = pointsSummary.spentTotalPoints;
  const spentTodayEgp = pointsSummary.spentTodayPoints;
  const remainingPeriodEgp = pointsSummary.baseRemainingPoints;
  const dailySafeAllowanceEgp = pointsSummary.dailySafePacePoints;
  const periodSpentRatio = pointsSummary.baseSpentRatioPct;

  // Calendar blocks filtered for the selected day (with today's seed blocks always shown on today)
  const blocksForSelectedDay = useMemo(
    () =>
      blocks.filter((b) =>
        selectedDateKey === todayKey
          ? !b.dateKey || b.dateKey === todayKey
          : b.dateKey === selectedDateKey
      ),
    [blocks, selectedDateKey, todayKey]
  );

  // Weekly momentum bars (must stay above the onboarding early return so hook order is stable)
  const weeklyMomentumBars = useMemo(() => {
    const arDays = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
    const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const log = settings.dailyFocusLog || {};
    const now = new Date();
    return Array.from({ length: 7 }, (_, idx) => {
      const offset = 6 - idx;
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      const isToday = offset === 0;
      const mins = isToday
        ? Math.max(settings.focusedMinutesToday, log[key] || 0)
        : Math.max(0, log[key] || 0);
      return {
        key,
        label: isToday
          ? lang === 'ar'
            ? 'اليوم'
            : 'Today'
          : lang === 'ar'
            ? arDays[d.getDay()]
            : enDays[d.getDay()],
        mins,
        isToday,
      };
    });
  }, [settings.dailyFocusLog, settings.focusedMinutesToday, lang]);

  // Apply structured response from Gripo AI Agent (voice, text, or uploaded timetable)
  const handleApplyAgentResponse = (userText: string, agentData: GripoAgentResponse) => {
    const ts = Date.now();
    const nowIso = new Date().toISOString();
    const cleanUserText = userText.trim();
    const cleanReply = (agentData.reply || '').trim();

    if (cleanUserText || cleanReply) {
      setChatHistory((prev) => {
        const next = [...prev.slice(-24)];
        if (cleanUserText) {
          next.push({ id: `u-${ts}`, role: 'user', text: cleanUserText, timestamp: nowIso });
        }
        if (cleanReply) {
          next.push({
            id: `g-${ts + 1}`,
            role: 'gripo',
            text: cleanReply,
            mood: agentData.mood || 'happy',
            timestamp: nowIso,
          });
        }
        return next;
      });
    }

    setGripoMood(agentData.mood || 'happy');
    if (cleanReply) {
      setGripoBubble(cleanReply.slice(0, 140));
    }

    if (agentData.budgetUpdate?.hasUpdate && agentData.budgetUpdate.totalEgp > 0) {
      const bu = agentData.budgetUpdate;
      const amountVal = Number(bu.totalEgp);
      const learnedHome = bu.homeCurrencyLearned?.toUpperCase();
      const isAddMode = bu.mode === 'add';

      if (isAddMode) {
        // Append immutable Windfall entry (kept safely in Reserve by default so daily pace is never distorted!)
        const windfallEntry = createLedgerEntry({
          id: `winf-${ts}`,
          kind: 'windfall',
          title: bu.label || (lang === 'ar' ? 'دخل مفاجئ (احتياطي)' : 'Windfall Reserve'),
          originalAmount: bu.originalAmount ?? amountVal,
          originalCurrency: bu.originalCurrency || learnedHome || currencyCode,
          targetCurrency: bu.targetCurrency || learnedHome || currencyCode,
          fxRate: bu.fxRate ?? 1,
          rateSource: bu.rateSource || 'none',
          rateTimestamp: bu.rateTimestamp || nowIso,
          absorbIntoDaily: false,
          createdAt: nowIso,
        });
        setLedger((prev) => [...prev, windfallEntry]);
        setBudget((prev) => ({
          ...prev,
          homeCurrency: learnedHome || prev.homeCurrency,
          aiAdvice: agentData.spendingAdvice || prev.aiAdvice,
        }));
      } else {
        const days = Math.max(1, Number(bu.periodDays) || 7);
        const allowanceEntry = createLedgerEntry({
          id: `allw-${ts}`,
          kind: 'allowance',
          title: bu.label || (days >= 28 ? 'ميزانية الشهر' : `ميزانية ${days} أيام`),
          originalAmount: bu.originalAmount ?? amountVal,
          originalCurrency: bu.originalCurrency || learnedHome || currencyCode,
          targetCurrency: bu.targetCurrency || learnedHome || currencyCode,
          fxRate: bu.fxRate ?? 1,
          rateSource: bu.rateSource || 'none',
          rateTimestamp: bu.rateTimestamp || nowIso,
          periodDays: days,
          createdAt: nowIso,
        });
        setLedger((prev) => [...prev, allowanceEntry]);
        setBudget((prev) => {
          const nextHome = learnedHome || prev.homeCurrency;
          const nextCurrency = prev.currency || 'PTS';
          const nextDisplayAsPoints = prev.displayAsPoints ?? nextCurrency === 'PTS';
          const nextUnit = formatCurrencyUnit(nextHome || nextCurrency, lang, nextDisplayAsPoints);
          return {
            ...prev,
            label: bu.label || (days >= 28 ? 'ميزانية الشهر' : `ميزانية ${days} أيام`),
            totalEgp: allowanceEntry.convertedPoints,
            currency: nextCurrency,
            homeCurrency: nextHome,
            displayAsPoints: nextDisplayAsPoints,
            periodDays: days,
            startDateKey: todayKey,
            aiAdvice:
              agentData.spendingAdvice ||
              (lang === 'ar'
                ? `الـ ${allowanceEntry.convertedPoints} ${nextUnit} على ${days} أيام يعملوا حوالي ${Math.round(allowanceEntry.convertedPoints / days)} ${nextUnit} في اليوم.`
                : `${allowanceEntry.convertedPoints} ${nextUnit} over ${days} days gives ~${Math.round(allowanceEntry.convertedPoints / days)} ${nextUnit} per day.`),
          };
        });
      }
    } else if (agentData.budgetUpdate?.homeCurrencyLearned) {
      const learned = agentData.budgetUpdate.homeCurrencyLearned.toUpperCase();
      setBudget((prev) => ({
        ...prev,
        homeCurrency: learned,
        aiAdvice: agentData.spendingAdvice || prev.aiAdvice,
      }));
    } else if (agentData.spendingAdvice) {
      setBudget((prev) => ({ ...prev, aiAdvice: agentData.spendingAdvice }));
    }

    if (agentData.tasks?.length) {
      const hasActive = tasks.some((t) => !t.completed);
      const created: StudyTask[] = agentData.tasks.map((item, idx) => ({
        id: `task-${ts}-${idx}`,
        title: item.title,
        subject: item.subject || 'Study',
        estimatedMinutes: Math.max(15, Number(item.estimatedMinutes) || 90),
        isPriority: !hasActive && idx === 0,
        completed: false,
        snoozeCount: 0,
        createdAt: nowIso,
        microSteps:
          item.microSteps?.length > 0
            ? item.microSteps.map((s, sIdx) => ({
                id: `ms-${ts}-${idx}-${sIdx}`,
                text: s.text,
                minutes: Math.min(19, Math.max(3, Number(s.minutes) || 12)),
                done: false,
              }))
            : buildLocalMicroSteps(item.title, lang).slice(0, 2),
      }));
      setTasks((prev) => [...created, ...prev]);
    }

    if (agentData.calendarBlocks?.length) {
      const createdBlocks: CalendarBlock[] = agentData.calendarBlocks.map((bk, idx) => ({
        id: `blk-${ts}-${idx}`,
        title: bk.title,
        startTime: bk.startTime || '19:00',
        durationMin: Math.max(15, Number(bk.durationMin) || 60),
        category: bk.category || 'study',
        isFirstLecture: Boolean(bk.isFirstLecture),
        prepMinutesBefore: bk.prepMinutesBefore || (bk.isFirstLecture ? 30 : 15),
        completed: false,
        dateKey: bk.dateKey || selectedDateKey || todayKey,
        dueAt: bk.dueAt,
        recurrence: bk.recurrence,
        location: bk.location,
        groupLabel: bk.groupLabel,
        commitmentType: bk.commitmentType,
        source: bk.source || 'chat',
        confidence: bk.confidence,
      }));
      // A recurring block is saved as its first weeks of real dates.
      const occurrences = createdBlocks.flatMap((block) => expandRecurrenceOnSave(block));
      // Duplicate blocks from repeated messages are dropped here, not in the UI.
      setBlocks((prev) =>
        insertScheduleBlocks(prev, occurrences).sort((a, b) =>
          a.startTime.localeCompare(b.startTime)
        )
      );
    }

    if (agentData.expenses?.length) {
      const createdLedgerExps: PointsLedgerEntry[] = agentData.expenses.map((ex, idx) =>
        createLedgerEntry({
          id: `exp-${ts}-${idx}`,
          kind: 'expense',
          title: ex.title,
          tag: ex.tag || 'other',
          originalAmount: ex.originalAmount ?? Math.max(0, Number(ex.amountEgp) || 0),
          originalCurrency: ex.originalCurrency || learnedHomeCurrency || currencyCode,
          targetCurrency: ex.targetCurrency || learnedHomeCurrency || currencyCode,
          fxRate: ex.fxRate ?? 1,
          rateSource: ex.rateSource || 'none',
          rateTimestamp: ex.rateTimestamp || nowIso,
          createdAt: nowIso,
        })
      );
      const createdExp: ExpenseEntry[] = createdLedgerExps.map((le) => ({
        id: le.id,
        title: le.title,
        amountEgp: le.convertedPoints,
        tag: le.tag || 'other',
        originalAmount: le.originalAmount,
        originalCurrency: le.originalCurrency,
        targetCurrency: le.targetCurrency,
        fxRate: le.fxRate,
        rateSource: le.rateSource,
        rateTimestamp: le.rateTimestamp,
        createdAt: le.createdAt,
      }));
      setLedger((prev) => [...prev, ...createdLedgerExps]);
      setExpenses((prev) => [...createdExp, ...prev]);
    }

    if (agentData.intentions?.length) {
      const createdInts: IntentionItem[] = agentData.intentions.map((it, idx) => ({
        id: `int-${ts}-${idx}`,
        text: it.text,
        source: 'voice',
        createdAt: nowIso,
      }));
      setIntentions((prev) => [...createdInts, ...prev]);
    }
  };

  const handleAppendChatTurns = (turns: ChatTurn[]) => {
    setChatHistory((prev) => [...prev.slice(-36), ...turns]);
  };

  /**
   * Ephemeral Chat -> Grip Living Consciousness:
   * Distills meaningful user patterns into memory.consciousnessSummary BEFORE deleting raw chat turns.
   */
  const distillTurnsIntoConsciousness = async (
    turnsToDistill: ChatTurn[],
    keepRecentCount = 0,
    showFeedbackToast = true
  ) => {
    if (distillingRef.current) return;
    const hasRealUserTurns = turnsToDistill.some(
      (t) => t.role === 'user' && t.text.trim().length >= 3
    );

    if (!hasRealUserTurns) {
      if (keepRecentCount === 0) {
        setChatHistory([]);
      }
      return;
    }

    distillingRef.current = true;
    setIsDistillingChat(true);
    try {
      const result = await distillConversationIntoConsciousness({
        transcript: turnsToDistill.map((t) => ({
          role: t.role,
          text: t.text,
          timestamp: t.timestamp,
        })),
        existingConsciousness: memory.consciousnessSummary || '',
        importedMemories: memory.rawMemories || '',
        lang,
        aiEngine: effectiveAiEngine,
      });

      const nowIso = new Date().toISOString();
      setMemory((prev) => ({
        ...prev,
        consciousnessSummary: result.updatedConsciousness || prev.consciousnessSummary || '',
        distilledSessionsCount: (prev.distilledSessionsCount || 0) + 1,
        lastDistilledAt: nowIso,
        updatedAt: nowIso,
      }));

      setChatHistory((prev) => (keepRecentCount > 0 ? prev.slice(-keepRecentCount) : []));

      if (showFeedbackToast) {
        triggerCelebration(
          lang === 'ar' ? 'تم تحديث وعي جريب وحذف الشات ✓' : 'Grip Memory Updated & Chat Cleared ✓',
          result.sessionHighlights[0] ||
            (lang === 'ar'
              ? 'الشات الخام اتحذف وملخصه المفصّل اندمج في وعي جريب.'
              : 'Raw turns deleted after detailed synthesis into Living Consciousness.'),
          'lightbulb'
        );
      }
    } finally {
      distillingRef.current = false;
      setIsDistillingChat(false);
    }
  };

  const handleDistillAndClearChat = async () => {
    await distillTurnsIntoConsciousness(chatHistory, 0, true);
  };

  // Auto-distill & wipe leftover raw chats from previous days on launch
  useEffect(() => {
    if (rolloverCheckedRef.current || !settings.hasCompletedOnboarding) return;
    rolloverCheckedRef.current = true;
    const staleTurns = chatHistory.filter((t) => {
      const turnDay = (t.timestamp || '').slice(0, 10);
      return Boolean(turnDay && turnDay !== todayKey);
    });
    if (staleTurns.length > 0) {
      void distillTurnsIntoConsciousness(staleTurns, 0, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.hasCompletedOnboarding]);

  // Rolling auto-distillation: once active chat exceeds 16 messages, distill oldest 10 turns & prune them automatically
  useEffect(() => {
    if (!settings.hasCompletedOnboarding || chatHistory.length < 16 || distillingRef.current) return;
    const oldest = chatHistory.slice(0, chatHistory.length - 6);
    void distillTurnsIntoConsciousness(oldest, 6, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatHistory.length, settings.hasCompletedOnboarding]);

  const handleAddRoadmap = (roadmap: MedicalCourseRoadmap) => {
    setRoadmaps((prev) => [roadmap, ...prev.slice(0, 9)]);
    triggerCelebration(
      lang === 'ar' ? 'تم تحليل المحاضرات وبناء الخريطة!' : 'Medical Roadmap Ready!',
      lang === 'ar'
        ? `${roadmap.totals.totalLectures} محاضرة · ${roadmap.totals.totalCheckpoints} محطة مذاكرة`
        : `${roadmap.totals.totalLectures} lecture(s) · ${roadmap.totals.totalCheckpoints} checkpoints`,
      'reading'
    );
  };

  const handleDeleteRoadmap = (roadmapId: string) => {
    setRoadmaps((prev) => prev.filter((r) => r.id !== roadmapId));
  };

  const handleQuickAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickTaskTitle.trim();
    if (!clean) return;
    const nowIso = new Date().toISOString();
    const newTask: StudyTask = {
      id: `task-q-${Date.now()}`,
      title: clean,
      subject: lang === 'ar' ? 'مهمة سريعة' : 'Quick Task',
      estimatedMinutes: 35,
      isPriority: !heroTask,
      completed: false,
      snoozeCount: 0,
      createdAt: nowIso,
      microSteps: buildLocalMicroSteps(clean, lang).slice(0, 3),
    };
    setTasks((prev) => [newTask, ...prev]);
    setQuickTaskTitle('');
    setGripoMood('happy');
    setGripoBubble(
      lang === 'ar'
        ? `أضفت «${clean}» ومعاها خطوات صغيرة جاهزة للبدء!`
        : `Added "${clean}" with ready-to-start micro-steps!`
    );
  };

  const handleCompleteRoadmapCheckpoint = (
    roadmapId: string,
    lectureId: string,
    checkpointId: string,
    recallAnswer: string,
    pacing: 'faster' | 'as_expected' | 'harder'
  ) => {
    let completedTitle = '';
    let earnedMin = 25;

    setRoadmaps((prev) =>
      prev.map((rm) => {
        if (rm.id !== roadmapId) return rm;
        const lec = rm.lectures.find((l) => l.id === lectureId);
        const cp = lec?.checkpoints.find((c) => c.id === checkpointId);
        if (cp) {
          completedTitle = cp.title;
          earnedMin = cp.estimatedMinutes;
        }
        return completeCheckpointWithAdaptiveRecalibration(
          rm,
          lectureId,
          checkpointId,
          recallAnswer,
          pacing
        );
      })
    );

    if (completedTitle) {
      setWins((prev) => [
        {
          id: `win-cp-${Date.now()}`,
          title:
            lang === 'ar'
              ? `إتقان محطة: ${completedTitle} (بعد اختبار الاسترجاع)`
              : `Mastered Checkpoint: ${completedTitle}`,
          category: 'study',
          minutesFocused: earnedMin,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      recordFocusMinutes(earnedMin, false);
      triggerCelebration(
        lang === 'ar' ? 'تم إثبات الفهم وتحديث الخريطة!' : 'Mastery Verified & Roadmap Updated!',
        completedTitle,
        'celebrating'
      );
    }
  };

  const handleStartCheckpointFocus = (lecture: LectureAnalysis, checkpoint: CourseCheckpoint) => {
    const ts = Date.now();
    const stepLabel = `${checkpoint.number}. ${checkpoint.title} (${checkpoint.slidesRange})`;
    setTasks((prev) => {
      const existing = prev.find(
        (tk) => !tk.completed && tk.title === lecture.lectureName
      );
      if (existing) {
        const hasStep = existing.microSteps.some((s) => s.text === stepLabel);
        const updatedTask: StudyTask = {
          ...existing,
          isPriority: true,
          microSteps: hasStep
            ? [
                ...existing.microSteps.filter((s) => s.text === stepLabel),
                ...existing.microSteps.filter((s) => s.text !== stepLabel),
              ]
            : [
                {
                  id: `ms-cp-${ts}`,
                  text: stepLabel,
                  minutes: checkpoint.estimatedMinutes,
                  done: false,
                },
                ...existing.microSteps,
              ],
        };
        return [
          updatedTask,
          ...prev.filter((x) => x.id !== existing.id).map((x) => ({ ...x, isPriority: false })),
        ];
      }

      const created: StudyTask = {
        id: `task-cp-${ts}`,
        title: lecture.lectureName,
        subject: lang === 'ar' ? 'مذاكرة' : 'Study',
        estimatedMinutes: lecture.estimatedTotalMinutes,
        isPriority: true,
        completed: false,
        snoozeCount: 0,
        createdAt: new Date().toISOString(),
        microSteps: [
          {
            id: `ms-cp-${ts}-0`,
            text: stepLabel,
            minutes: checkpoint.estimatedMinutes,
            done: false,
          },
          ...lecture.checkpoints
            .filter((cp) => cp.id !== checkpoint.id && !cp.completed)
            .map((cp, idx) => ({
              id: `ms-cp-${ts}-${idx + 1}`,
              text: `${cp.number}. ${cp.title} (${cp.slidesRange})`,
              minutes: cp.estimatedMinutes,
              done: false,
            })),
        ],
      };
      return [created, ...prev.map((x) => ({ ...x, isPriority: false }))];
    });
    setFocusOpen(true);
  };

  const handleSendLectureToTasks = (lecture: LectureAnalysis) => {
    const ts = Date.now();
    const created: StudyTask = {
      id: `task-lec-${ts}`,
      title: lecture.lectureName,
      subject: lang === 'ar' ? 'مذاكرة' : 'Study',
      estimatedMinutes: lecture.estimatedTotalMinutes,
      isPriority: !heroTask,
      completed: false,
      snoozeCount: 0,
      createdAt: new Date().toISOString(),
      microSteps: lecture.checkpoints.map((cp, idx) => ({
        id: `ms-lec-${ts}-${idx}`,
        text: `${cp.number}. ${cp.title} (${cp.slidesRange})`,
        minutes: cp.estimatedMinutes,
        done: cp.completed,
      })),
    };
    setTasks((prev) => [created, ...prev]);
    triggerCelebration(
      lang === 'ar' ? 'تمت إضافة المحاضرة لقسم المهام!' : 'Lecture Added to Tasks!',
      lang === 'ar'
        ? `${lecture.checkpoints.length} محطات جاهزة في المهام`
        : `${lecture.checkpoints.length} checkpoints ready in Tasks`,
      'excited'
    );
  };

  // Toggle micro-step & log achievement
  const handleToggleMicroStep = (taskId: string, stepId: string, minutesFocused?: number) => {
    let winTitle: string | null = null;
    let mins = 10;
    let snoozes = 0;

    setTasks((prev) =>
      prev.map((tk) => {
        if (tk.id !== taskId) return tk;
        snoozes = tk.snoozeCount;
        const nextSteps = tk.microSteps.map((st) => {
          if (st.id !== stepId) return st;
          if (!st.done) {
            winTitle = st.text;
            mins = minutesFocused ?? st.minutes;
          }
          return { ...st, done: !st.done };
        });
        const allDone = nextSteps.length > 0 && nextSteps.every((st) => st.done);
        return { ...tk, microSteps: nextSteps, completed: allDone };
      })
    );

    if (winTitle) {
      setGripoMood('celebrating');
      setGripoBubble(
        lang === 'ar'
          ? 'عاش يا بطل! خطوة كمان خلصت — دماغك هتشكرك بليل.'
          : 'Nice work! Another micro-step done.'
      );
      setWins((prev) => [
        {
          id: `win-${Date.now()}`,
          title: winTitle!,
          category: 'study',
          minutesFocused: mins,
          snoozesBeforeDone: snoozes,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      recordFocusMinutes(mins, snoozes === 0);
      triggerCelebration(
        lang === 'ar' ? 'دوبامين حقيقي بعد تعب!' : 'Earned Dopamine Unlocked!',
        lang === 'ar'
          ? `خلصت "${winTitle}" (+${mins} د تركيز)`
          : `Completed "${winTitle}" (+${mins}m focused)`,
        'celebrating'
      );
    }
  };

  // Progressive Snooze completed inside Enforcement Pop-Up -> starts 3-minute free window
  const handleSnoozeCompleted = (taskId: string) => {
    setEnforcementOpen(false);
    setTasks((prev) =>
      prev.map((tk) =>
        tk.id === taskId ? { ...tk, snoozeCount: tk.snoozeCount + 1 } : tk
      )
    );
    setSettings((prev) => ({
      ...prev,
      totalSnoozesToday: prev.totalSnoozesToday + 1,
    }));
    setFreeWindowSecondsLeft(180);
    setGripoMood('peeking');
    setGripoBubble(
      lang === 'ar'
        ? 'معاك 3 دقايق تبعت رسالتك أو الـ PDF، وراجعلك تاني!'
        : 'You have 3 minutes to finish that quick message, then I am popping back!'
    );
  };

  // "I have done it" 5-min hold completed inside Enforcement Pop-Up
  const handleMarkDoneFromPopup = (taskId: string) => {
    const target = tasks.find((tk) => tk.id === taskId);
    setEnforcementOpen(false);
    setFreeWindowSecondsLeft(null);
    setTasks((prev) =>
      prev.map((tk) =>
        tk.id === taskId
          ? {
              ...tk,
              completed: true,
              microSteps: tk.microSteps.map((s) => ({ ...s, done: true })),
            }
          : tk
      )
    );
    if (target) {
      setWins((prev) => [
        {
          id: `win-${Date.now()}`,
          title: target.title,
          category: 'study',
          minutesFocused: target.estimatedMinutes,
          snoozesBeforeDone: target.snoozeCount,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      recordFocusMinutes(Math.min(60, target.estimatedMinutes), target.snoozeCount === 0);
    }
    setGripoMood('celebrating');
    setGripoBubble(
      lang === 'ar' ? 'بطل والله! خلصتها وارتحت منها.' : 'Awesome! Task completed.'
    );
  };

  const handleCaptureIntention = (
    text: string,
    source: 'popup' | 'manual' | 'notification' = 'manual',
    remindInMinutes?: number
  ) => {
    const remindAtIso = remindInMinutes
      ? new Date(Date.now() + remindInMinutes * 60_000).toISOString()
      : undefined;

    setIntentions((prev) => [
      {
        id: `int-${Date.now()}`,
        text,
        source,
        remindAt: remindAtIso,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setGripoMood('lightbulb');
  };

  const handleSaveChunkedTask = (payload: {
    targetTaskId?: string;
    title: string;
    subject: string;
    estimatedMinutes: number;
    steps: MicroStep[];
  }) => {
    if (payload.targetTaskId) {
      setTasks((prev) =>
        prev.map((tk) =>
          tk.id === payload.targetTaskId
            ? {
                ...tk,
                title: payload.title,
                subject: payload.subject,
                estimatedMinutes: payload.estimatedMinutes,
                microSteps: payload.steps,
                completed: false,
              }
            : tk
        )
      );
      return;
    }
    setTasks((prev) => [
      {
        id: `task-${Date.now()}`,
        title: payload.title,
        subject: payload.subject,
        estimatedMinutes: payload.estimatedMinutes,
        isPriority: !heroTask,
        completed: false,
        snoozeCount: 0,
        microSteps: payload.steps,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleRequestExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(newExpenseAmount);
    if (!newExpenseTitle.trim() || Number.isNaN(amount) || amount <= 0) return;

    const item = {
      title: newExpenseTitle.trim(),
      amountEgp: amount,
      tag: newExpenseTag,
    };

    if (newExpenseTag !== 'transport' && newExpenseTag !== 'study' && amount >= Math.max(10, Math.round(dailySafeAllowanceEgp * 0.25))) {
      setPendingExpense(item);
      setGripoMood('confused');
      setGripoBubble(
        lang === 'ar'
          ? `أنت متأكد إنك هتشتري "${item.title}" بـ ${item.amountEgp} ${currencyUnit}؟`
          : `Are you sure you want to buy "${item.title}" for ${item.amountEgp} ${currencyUnit}?`
      );
      return;
    }

    commitExpense(item);
  };

  const commitExpense = (item: { title: string; amountEgp: number; tag: ExpenseTag }) => {
    const nowIso = new Date().toISOString();
    const id = `exp-${Date.now()}`;
    const entry = createLedgerEntry({
      id,
      kind: 'expense',
      title: item.title,
      tag: item.tag,
      originalAmount: item.amountEgp,
      originalCurrency: learnedHomeCurrency || currencyCode,
      targetCurrency: learnedHomeCurrency || currencyCode,
      fxRate: 1,
      rateSource: 'none',
      rateTimestamp: nowIso,
      createdAt: nowIso,
    });
    setLedger((prev) => [...prev, entry]);
    setExpenses((prev) => [
      {
        id,
        title: item.title,
        amountEgp: entry.convertedPoints,
        tag: item.tag,
        originalAmount: entry.originalAmount,
        originalCurrency: entry.originalCurrency,
        targetCurrency: entry.targetCurrency,
        fxRate: entry.fxRate,
        rateSource: entry.rateSource,
        rateTimestamp: entry.rateTimestamp,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    setPendingExpense(null);
    setNewExpenseTitle('');
    setNewExpenseAmount('');
    setAddingExpense(false);
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockTitle.trim()) return;
    const created: CalendarBlock = {
      id: `blk-${Date.now()}`,
      title: newBlockTitle.trim(),
      startTime: newBlockTime || '06:00',
      durationMin: Math.max(15, Number(newBlockDuration) || 60),
      category: newBlockIsFirst ? 'lecture' : 'study',
      isFirstLecture: newBlockIsFirst,
      prepMinutesBefore: newBlockPrep,
      completed: false,
      dateKey: selectedDateKey || todayKey,
    };
    setBlocks((prev) =>
      [...prev, created].sort((a, b) => a.startTime.localeCompare(b.startTime))
    );
    setNewBlockTitle('');
    setAddingBlock(false);
  };

  const handleResetDemoData = () => {
    setTasks(getSeedTasks());
    setBlocks(getSeedBlocks());
    setBudget(getSeedBudget());
    setExpenses(getSeedExpenses());
    setIntentions(getSeedIntentions());
    setWins(getSeedWins());
    setChatHistory(getSeedChat());
    setSettings((prev) => ({
      ...getDefaultSettings(),
      hasCompletedOnboarding: true,
      lang: prev.lang,
    }));
    setSettingsOpen(false);
  };

  const handleSaveMemory = (rawMemories: string) => {
    setMemory((prev) => ({
      ...prev,
      rawMemories,
      updatedAt: new Date().toISOString(),
    }));
    setGripoMood('excited');
    setGripoBubble(
      lang === 'ar'
        ? 'ذاكرتك بقت في دماغي! دلوقتي فاهمك أعمق بكتير.'
        : 'Memories saved to Grip brain! Ready for personalized coaching.'
    );
  };

  const handleSaveConsciousness = (consciousnessSummary: string) => {
    setMemory((prev) => ({
      ...prev,
      consciousnessSummary,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleConvertLeversToTasks = (levers: string[]) => {
    const nowIso = new Date().toISOString();
    const ts = Date.now();
    const created: StudyTask[] = levers
      .filter((l) => l.trim().length > 0)
      .map((lever, idx) => ({
        id: `lever-${ts}-${idx}`,
        title: lever.trim(),
        subject: lang === 'ar' ? 'خطة التغيير (Dan Koe)' : 'Life Reset Lever',
        estimatedMinutes: 35,
        isPriority: idx === 0 && !heroTask,
        completed: false,
        snoozeCount: 0,
        createdAt: nowIso,
        microSteps: buildLocalMicroSteps(lever.trim(), lang).slice(0, 2),
      }));

    if (created.length > 0) {
      setTasks((prev) => [...created, ...prev]);
      setCoachOpen(false);
      triggerCelebration(
        lang === 'ar' ? 'تم تحويل الرافعات لمهام يومية!' : 'Daily Levers Added!',
        lang === 'ar'
          ? `ضفنالك ${created.length} مهام جديدة من خطة هويتك الجديدة.`
          : `Added ${created.length} daily lever tasks to your plan.`,
        'excited'
      );
    }
  };

  const handleTriggerScrollGuardExit = (platform: string) => {
    setWins((prev) => [
      {
        id: `win-sf-${Date.now()}`,
        title:
          lang === 'ar'
            ? `جريب عزلك عن سكرول ${platform}`
            : `Grip auto-exited ${platform} scroll loop`,
        category: 'study',
        minutesFocused: 5,
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ]);
    setGripoMood('stern');
    setGripoBubble(
      lang === 'ar'
        ? `لحقتك قبل ما تسرح في ${platform}! خرجتك منه — المذاكرة أريح بكتير.`
        : `Caught ${platform} scroll loop! Auto-exited so your focus stays intact.`
    );
  };

  const handleToggleHabitDate = (habitId: string, dateKey: string) => {
    let wasCheckedOn = false;
    let toggledTitle = '';
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        toggledTitle = h.title;
        const exists = h.completedDates.includes(dateKey);
        wasCheckedOn = !exists;
        return {
          ...h,
          completedDates: exists
            ? h.completedDates.filter((d) => d !== dateKey)
            : [...h.completedDates, dateKey].sort(),
        };
      })
    );
    if (wasCheckedOn && dateKey === todayKey) {
      setSettings((prev) => ({
        ...prev,
        ...applyActivityToStreak(prev, todayKey),
      }));
      if (toggledTitle) {
        setGripoMood('celebrating');
        setGripoBubble(
          lang === 'ar'
            ? `عاش! ثبتّ «${toggledTitle}» النهاردة ✓`
            : `Nice! Checked off "${toggledTitle}" today ✓`
        );
      }
    }
  };

  const handleAddHabit = (input: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => {
    const newHabit: HabitItem = {
      id: `hab-${Date.now()}`,
      ...input,
      createdAt: new Date().toISOString(),
      completedDates: [],
    };
    setHabits((prev) => [newHabit, ...prev]);
  };

  const handleUpdateHabitPreserveHistory = (
    habitId: string,
    updates: {
      title: string;
      frequency: HabitFrequency;
      attachedTo: string;
      replaces: string;
    },
    levelUpNote?: string
  ) => {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        const noteText =
          levelUpNote ||
          (h.title !== updates.title
            ? lang === 'ar'
              ? `تطوير العادة من «${h.title}» إلى «${updates.title}»`
              : `Updated "${h.title}" → "${updates.title}"`
            : '');
        const nextNotes = noteText
          ? [...(h.historyNotes || []), { dateKey: todayKey, note: noteText }]
          : h.historyNotes;
        return {
          ...h,
          ...updates,
          // Strictly preserve all past check-ins & streak history!
          completedDates: h.completedDates,
          historyNotes: nextNotes,
        };
      })
    );
  };

  const handleDeleteHabit = (habitId: string) => {
    setHabits((prev) => prev.filter((h) => h.id !== habitId));
  };

  // First-Launch Grip ADHD Calibration Onboarding
  if (!settings.hasCompletedOnboarding) {
    return (
      <AppErrorBoundary lang={lang} scope="root" sectionName="Onboarding">
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#0B0B10] text-sm text-zinc-400">
              {lang === 'ar' ? 'جاري تجهيز جريب...' : 'Preparing Grip...'}
            </div>
          }
        >
          <OnboardingFlow
            settings={settings}
            budget={budget}
            initialMemoryText={memory.rawMemories}
            onChangeLang={(nextLang) => updateSettings({ lang: nextLang })}
            onChangeTheme={(nextTheme) => updateSettings({ theme: nextTheme })}
            onToggleBionic={(enabled) => updateSettings({ bionicReading: enabled })}
            onComplete={(
              sUpdates,
              bUpdates,
              rawMemories,
              openResetCoachImmediately,
              day1Blueprint,
              unifiedResult
            ) => {
              const nowIso = new Date().toISOString();
              updateSettings(sUpdates);
              setBudget((prev) => ({ ...prev, ...bUpdates }));

              if (rawMemories.trim() || unifiedResult?.unifiedConsciousness) {
                setMemory((prev) => ({
                  ...prev,
                  rawMemories: rawMemories.trim() || prev.rawMemories,
                  consciousnessSummary:
                    unifiedResult?.unifiedConsciousness || prev.consciousnessSummary,
                  distilledSessionsCount: unifiedResult?.unifiedConsciousness
                    ? Math.max(1, prev.distilledSessionsCount || 0)
                    : prev.distilledSessionsCount,
                  lastDistilledAt: unifiedResult?.unifiedConsciousness
                    ? nowIso
                    : prev.lastDistilledAt,
                  updatedAt: nowIso,
                }));
              }

              const targetBlueprint = unifiedResult?.blueprint || day1Blueprint;
              if (targetBlueprint) {
                setBlueprint((prev) => ({
                  ...prev,
                  ...targetBlueprint,
                }));
                if (targetBlueprint.dailyLevers?.length) {
                  handleConvertLeversToTasks(targetBlueprint.dailyLevers);
                }
              }

              if (unifiedResult?.starterHabits?.length) {
                setHabits((prev) => {
                  const existingTitles = new Set(prev.map((h) => h.title.trim().toLowerCase()));
                  const fresh = unifiedResult.starterHabits.filter(
                    (h) => !existingTitles.has(h.title.trim().toLowerCase())
                  );
                  return [...fresh, ...prev];
                });
              }

              if (unifiedResult?.partnerGreeting) {
                setChatHistory((prev) => [
                  ...prev.slice(-18),
                  {
                    id: `grip-init-${Date.now()}`,
                    role: 'gripo',
                    mood: 'excited',
                    text: unifiedResult.partnerGreeting,
                    timestamp: nowIso,
                  },
                ]);
              }

              if (openResetCoachImmediately) {
                setCoachTab('reset');
                setCoachOpen(true);
              }
            }}
          />
        </Suspense>
      </AppErrorBoundary>
    );
  }

  const freeMm =
    freeWindowSecondsLeft !== null
      ? String(Math.floor(freeWindowSecondsLeft / 60)).padStart(2, '0')
      : '00';
  const freeSs =
    freeWindowSecondsLeft !== null
      ? String(freeWindowSecondsLeft % 60).padStart(2, '0')
      : '00';

  const contextSummary = {
    focusSpanMin: settings.focusSpanMin,
    focusedMinutesToday: settings.focusedMinutesToday,
    priorityTask: heroTask?.title || '',
    homeCurrency: learnedHomeCurrency || '',
    displayAsPoints,
    remainingBudget: Math.max(0, remainingPeriodEgp),
    dailySafeAllowance: dailySafeAllowanceEgp,
    activeTasks: tasks
      .filter((t) => !t.completed)
      .map((t) => ({
        title: t.title,
        subject: t.subject,
        estimatedMinutes: t.estimatedMinutes,
        snoozeCount: t.snoozeCount,
      })),
    budgetPlan: {
      totalEgp: budget.totalEgp,
      periodDays: budget.periodDays,
      spentTotalEgp: totalSpentEgp,
      remainingEgp: remainingPeriodEgp,
      dailySafeAllowanceEgp,
      homeCurrency: learnedHomeCurrency || 'PTS',
      displayAsPoints,
    },
    upcomingBlocks: blocks.map((b) => ({
      title: b.title,
      startTime: b.startTime,
      isFirstLecture: b.isFirstLecture,
    })),
  };

  // Live Momentum ("الهمة") Progress & Focus Analytics
  const totalStepsCount = tasks.reduce((sum, tk) => sum + tk.microSteps.length, 0);
  const completedStepsCount = tasks.reduce(
    (sum, tk) => sum + tk.microSteps.filter((s) => s.done).length,
    0
  );
  const completedTasksCount = tasks.filter((tk) => tk.completed).length;
  const stepsProgressPct =
    totalStepsCount > 0 ? Math.round((completedStepsCount / totalStepsCount) * 100) : 0;
  const dailyStudyGoalMin = Math.max(60, settings.focusSpanMin * 4);
  const studyGoalPct = Math.min(
    100,
    Math.round((settings.focusedMinutesToday / dailyStudyGoalMin) * 100)
  );
  const scrollExitsCount = wins.filter(
    (w) => w.title.includes('سكرول') || w.title.includes('دوبامين') || w.title.includes('scroll')
  ).length;
  const estimatedScrollSavedMin = scrollExitsCount * 12 + settings.completedFirstTryToday * 8;
  const distractionLevel: 'low' | 'medium' | 'high' =
    settings.totalSnoozesToday <= 1 ? 'low' : settings.totalSnoozesToday <= 3 ? 'medium' : 'high';
  const previousSixDays = weeklyMomentumBars.slice(0, 6);
  const previousActiveDays = previousSixDays.filter((d) => d.mins > 0);
  const earlierAvgMin =
    previousActiveDays.length > 0
      ? Math.round(
          previousActiveDays.reduce((s, d) => s + d.mins, 0) / previousActiveDays.length
        )
      : 0;
  const growthDeltaPct =
    earlierAvgMin > 0
      ? Math.round(((settings.focusedMinutesToday - earlierAvgMin) / earlierAvgMin) * 100)
      : 0;

  const navButtons: Array<{
    id: MainTabId;
    label: string;
    sub: string;
    icon: React.ReactNode;
    accentColor: string;
  }> = [
    {
      id: 'chat',
      label: lang === 'ar' ? 'شات جريب' : 'Grip Chat',
      sub:
        roadmaps.length > 0
          ? lang === 'ar'
            ? `${roadmaps.length} خريطة كورس · AI مستقل`
            : `${roadmaps.length} roadmap(s) · AI`
          : lang === 'ar'
            ? 'شات وملفات محاضرات'
            : 'AI chat & lectures',
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
      accentColor: activeThemes.chat.bright,
    },
    {
      id: 'tasks_calendar',
      label: lang === 'ar' ? 'المهام والتقويم' : 'Tasks & Calendar',
      sub: lang === 'ar' ? `${activeTasksCount} مهام · ${blocks.length} مواعيد` : `${activeTasksCount} tasks · ${blocks.length} events`,
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      accentColor: activeThemes.tasks_calendar.bright,
    },
    {
      id: 'budget',
      label: lang === 'ar' ? 'الميزانية' : 'Budget',
      sub:
        lang === 'ar'
          ? `متبقي ${Math.max(0, remainingPeriodEgp)} ${currencyUnit}`
          : `${Math.max(0, remainingPeriodEgp)} ${currencyUnit} left`,
      icon: <Wallet className="w-4 h-4 shrink-0" />,
      accentColor: activeThemes.budget.bright,
    },
    {
      id: 'momentum',
      label: lang === 'ar' ? 'الهمة' : 'Momentum',
      sub:
        lang === 'ar'
          ? `${settings.focusedMinutesToday} د تركيز · ${streakInfo.streakDays} يوم`
          : `${settings.focusedMinutesToday}m focus · ${streakInfo.streakDays}d`,
      icon: <Flame className="w-4 h-4 shrink-0" />,
      accentColor: activeThemes.momentum.bright,
    },
    {
      id: 'ideas',
      label: lang === 'ar' ? 'الأفكار' : 'Ideas',
      sub: lang === 'ar' ? `${intentions.length} فكرة محفوظة` : `${intentions.length} saved`,
      icon: <Lightbulb className="w-4 h-4 shrink-0" />,
      accentColor: activeThemes.ideas.bright,
    },
  ];

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{ backgroundImage: currentTabTheme.pageGlow }}
      className={
        activeTab === 'chat'
          ? 'h-[100dvh] overflow-hidden flex flex-col bg-[#0A0B10] text-slate-100 transition-colors duration-300'
          : 'min-h-screen bg-[#0A0B10] text-slate-100 pb-10 transition-colors duration-300'
      }
    >
      {/* Clean, Minimal Top Bar — Adaptive Pearl Orb + Priority + Google Account + Settings */}
      <header className="sticky top-0 shrink-0 z-30 h-14 bg-[#0A0B10]/85 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
            title={lang === 'ar' ? 'العودة للشات' : 'Return to Chat'}
          >
            <GripoMascot
              mood={gripoMood}
              accent={currentTabTheme.orbAccent}
              size={34}
              animate={false}
            />
            <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
              {lang === 'ar' ? 'جريب' : 'Grip'}
            </span>
          </button>

          <div className="flex items-center gap-2">
            {!authUser ? (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleSignInGoogle}
                className="min-h-[38px] px-3 rounded-xl bg-[#13131C] hover:bg-[#1B1B27] border border-white/[0.08] text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'دخول Google' : 'Sign in'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title={authUser.email || 'Account'}
                className="min-h-[38px] px-2.5 rounded-xl bg-[#13131C] border border-white/[0.08] flex items-center gap-2 cursor-pointer"
              >
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Account'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-slate-700 text-[11px] font-bold flex items-center justify-center">
                    {(authUser.email || 'U')[0].toUpperCase()}
                  </span>
                )}
                {isDeveloper && (
                  <span className="text-[10px] font-bold text-[#60A5FA] hidden sm:inline">
                    DEV
                  </span>
                )}
              </button>
            )}

            {/* Compact Accessible Priority Notification Button with ADHD Salience States */}
            <PriorityNotificationButton
              lang={lang}
              isLight={isLight}
              bionic={bionic}
              open={priorityNotifOpen}
              onOpenChange={setPriorityNotifOpen}
              heroTask={heroTask}
              heroNextStep={heroNextStep}
              onStartFocus={() => setFocusOpen(true)}
              onOpenEnforcement={() => setEnforcementOpen(true)}
              onAddTask={() => {
                setChunkerTarget(null);
                setChunkerOpen(true);
              }}
            />

            <div className="hidden sm:block">
              <PWAInstallButton lang={lang} compact />
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              className="min-h-[38px] px-3.5 rounded-xl bg-[#13131C] hover:bg-[#1B1B27] border border-white/[0.06] text-xs font-semibold text-slate-300 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{lang === 'ar' ? 'الإعدادات' : 'Settings'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* QUICK-IDEA BAR: shown on workspace tabs so Chat home stays 100% full-screen & uncluttered */}
      {activeTab !== 'chat' && (
        <QuickIdeaNotificationBar
          lang={lang}
          visible={settings.quickIdeaNotifEnabled ?? true}
          onCaptureIdeaWithReminder={(text, mins) =>
            handleCaptureIntention(text, 'notification', mins)
          }
          onHideBar={() => updateSettings({ quickIdeaNotifEnabled: false })}
        />
      )}

      <main
        className={
          activeTab === 'chat'
            ? 'flex-1 min-h-0 w-full max-w-4xl mx-auto px-3 sm:px-6 flex flex-col overflow-hidden'
            : 'max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-5'
        }
      >
        {/* INCOMING CALL / ZOOM MEETING AUTO-PAUSE BANNER */}
        <AnimatePresence>
          {activeCallPausedPopup && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="grip-card rounded-2xl p-4 border-[#60A5FA]/45 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <GripoMascot mood="sleeping" size={40} />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#60A5FA] flex items-center gap-1.5">
                    <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'مكالمة أو ميتينج Zoom جاري — البوب-أب مختفي مؤقتاً'
                        : 'Call / Zoom Meeting active — Pop-up paused'}
                    </span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {lang === 'ar'
                      ? 'رد براحتك، وأول ما المكالمة تخلص جريب هيرجع تلقائي يكمل معاك.'
                      : 'Take your call freely. Grip will automatically resume once it ends.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCallPausedPopup(false);
                  setEnforcementOpen(true);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[#2563FF] hover:bg-[#3B82FF] text-white text-xs font-bold cursor-pointer whitespace-nowrap shadow-[0_8px_20px_rgba(37,99,255,0.4)]"
              >
                {lang === 'ar' ? 'انتهت المكالمة — رجّع جريب' : 'End Call — Restore Grip'}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ACTIVE 3-MINUTE FREE WINDOW BANNER */}
        {freeWindowSecondsLeft !== null && heroTask && (
          <div
            className="grip-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: currentTabTheme.border }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <GripoMascot mood="peeking" accent={currentTabTheme.orbAccent} size={40} />
              <div className="min-w-0">
                <p className="text-xs font-bold" style={{ color: currentTabTheme.bright }}>
                  {lang === 'ar'
                    ? `مهلة الـ 3 دقايق شغالة (باقي ${freeMm}:${freeSs})`
                    : `3-Min Free Window active (${freeMm}:${freeSs} left)`}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {lang === 'ar'
                    ? `التأجيل الجاي هيتطلب ضغط مطوّل ${getSnoozeHoldSeconds(heroTask.snoozeCount)} ثانية`
                    : `Next snooze will require holding ${getSnoozeHoldSeconds(heroTask.snoozeCount)}s`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFreeWindowSecondsLeft(null);
                setEnforcementOpen(true);
              }}
              style={{
                backgroundColor: currentTabTheme.primary,
                color: currentTabTheme.onPrimary,
              }}
              className="min-h-[40px] px-4 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {lang === 'ar' ? 'أظهر البوب-أب دلوقتي' : 'Show Pop-Up Now'}
            </button>
          </div>
        )}

        {/* Single Priority Now lives compactly as a top-bar notification button so tabs stay uncluttered */}

        {/* 2. WORKSPACE SECTION SWITCHER + EXPLICIT BACK TO CHAT BUTTON */}
        {activeTab !== 'chat' && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`min-h-[38px] px-3.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                isLight
                  ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                  : 'bg-white/12 text-white border-white/15 hover:bg-white/20'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'العودة للشات' : 'Back to Chat'}</span>
            </button>
            <nav
              aria-label={lang === 'ar' ? 'أقسام التطبيق' : 'App sections'}
              className={`inline-flex flex-wrap items-center justify-center gap-1 p-1 rounded-full max-w-full border ${
                isLight
                  ? 'bg-slate-100/90 border-slate-200/80'
                  : 'bg-[#13131C]/90 border-white/[0.08]'
              }`}
            >
              {navButtons
                .filter((btn) => btn.id !== 'chat')
                .map((btn) => {
                  const isActive = activeTab === btn.id;
                  const shortLabel =
                    btn.id === 'tasks_calendar'
                      ? lang === 'ar'
                        ? 'المهام'
                        : 'Tasks'
                      : btn.label;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setActiveTab(isActive ? 'chat' : btn.id)}
                      className={`min-h-[36px] px-3.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        isActive
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-[0_2px_10px_rgba(15,23,42,0.10)]'
                            : 'bg-white/15 text-white shadow-[0_2px_10px_rgba(0,0,0,0.35)]'
                          : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
            </nav>
          </div>
        )}

        {/* 3. ACTIVE WORKSPACE PANEL — FULL-SCREEN CALM SPACE (no vertical slide/bounce/drag) */}
        <section
          style={{
            borderColor: currentTabTheme.border,
            backgroundImage: currentTabTheme.cardGlow,
          }}
          className={
            activeTab === 'chat'
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'grip-card rounded-3xl p-5 sm:p-6 space-y-5'
          }
        >
            {/* =====================================================
                BUTTON 0: شات جريب (DEDICATED AI CHAT + 7-PHASE MEDICAL PLANNER)
               ===================================================== */}
            {activeTab === 'chat' && (
              <GripChatWorkspace
                lang={lang}
                isLight={isLight}
                userName={authUser?.displayName}
                aiEngine={effectiveAiEngine}
                onDeviceModelId={settings.onDeviceModelId}
                currency={currencyCode}
                bionicReading={bionic}
                activeTab={activeTab}
                onSelectTab={setActiveTab}
                chatHistory={chatHistory}
                roadmaps={roadmaps}
                contextSummary={{
                  ...contextSummary,
                  priorityTask: heroTask?.title || '',
                  focusedMinutesToday: settings.focusedMinutesToday,
                  remainingBudget: remainingPeriodEgp,
                  dailySafeAllowance: dailySafeAllowanceEgp,
                }}
                userMemory={combinedMemoryText}
                onAppendChatTurns={handleAppendChatTurns}
                onApplyAgentResponse={handleApplyAgentResponse}
                onAddRoadmap={handleAddRoadmap}
                onDeleteRoadmap={handleDeleteRoadmap}
                onCompleteCheckpoint={handleCompleteRoadmapCheckpoint}
                onStartCheckpointFocus={handleStartCheckpointFocus}
                onSendLectureToTasks={handleSendLectureToTasks}
                onOpenLiveVoice={() => {
                  setAgentAutoMic(true);
                  setAgentOpen(true);
                }}
                isDistillingChat={isDistillingChat}
                distilledSessionsCount={memory.distilledSessionsCount || 0}
                onDistillAndClearChat={handleDistillAndClearChat}
                onOpenMemoryVault={() => {
                  setCoachTab('memory');
                  setCoachOpen(true);
                }}
              />
            )}

            {/* =====================================================
                BUTTON 1: المهام والتقويم (TASKS & CALENDAR — VIVID BLUE)
               ===================================================== */}
            {activeTab === 'tasks_calendar' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Segmented Toggle: المهام | التقويم */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl grip-inset">
                    <button
                      type="button"
                      onClick={() => setSubView('tasks')}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        subView === 'tasks'
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'المهام' : 'Tasks'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubView('calendar')}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        subView === 'calendar'
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'التقويم' : 'Calendar'}</span>
                    </button>
                  </div>

                  {subView === 'tasks' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setChunkerTarget(null);
                        setChunkerOpen(true);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#1B1B27] hover:bg-[#242434] border border-[#60A5FA]/35 text-xs font-semibold text-[#60A5FA] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'إضافة / تقسيم مهمة' : 'Add & Chunk Task'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingBlock((p) => !p)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#1B1B27] hover:bg-[#242434] border border-white/[0.06] text-xs font-semibold text-[#60A5FA] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'إضافة ميعاد للتقويم' : 'Add to Calendar'}</span>
                    </button>
                  )}
                </div>

                {/* SUB-VIEW A: CLEAN TASKS LIST (Full-page scroll without drag hijacking) */}
                {subView === 'tasks' && (
                  <div className="space-y-3">
                    {/* 1-Line Instant Quick Task Add (zero modal friction for ADHD capture) */}
                    <form
                      onSubmit={handleQuickAddTask}
                      className="flex items-center gap-2 p-2 rounded-2xl grip-inset"
                    >
                      <input
                        type="text"
                        value={quickTaskTitle}
                        onChange={(e) => setQuickTaskTitle(e.target.value)}
                        placeholder={
                          lang === 'ar'
                            ? 'أضف مهمة سريعة في ثانية (مثال: مراجعة محاضرة 3)...'
                            : 'Quick-add a task in 1 second (e.g. Review Lecture 3)...'
                        }
                        className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!quickTaskTitle.trim()}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إضافة' : 'Add'}</span>
                      </button>
                    </form>

                    <div className="space-y-3">
                      {tasks.map((task) => {
                        const isHero = heroTask?.id === task.id;
                        return (
                          <div
                            key={task.id}
                            className="grip-inset rounded-2xl p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                    <span className="text-[#60A5FA] font-semibold">
                                      {task.subject}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono-tabular text-slate-300">
                                      {formatDurationLabel(task.estimatedMinutes, lang)}
                                    </span>
                                    {task.snoozeCount > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#FF7043] font-mono-tabular">
                                          {lang === 'ar'
                                            ? `تأجيلات: ${task.snoozeCount}`
                                            : `Snoozes: ${task.snoozeCount}`}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <h3
                                    className={`text-sm sm:text-base font-semibold leading-snug ${
                                      task.completed
                                        ? 'line-through text-slate-500'
                                        : 'text-white'
                                    }`}
                                  >
                                    <BionicText
                                      text={task.title}
                                      enabled={bionic && !task.completed}
                                    />
                                  </h3>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {!task.completed && !isHero && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setTasks((prev) => [
                                        { ...task, isPriority: true },
                                        ...prev
                                          .filter((x) => x.id !== task.id)
                                          .map((x) => ({ ...x, isPriority: false })),
                                      ])
                                    }
                                    title={lang === 'ar' ? 'تثبيت كأولوية' : 'Set as Priority'}
                                    aria-label="Pin as priority"
                                    className="min-h-[38px] min-w-[38px] rounded-xl bg-[#13131C] text-slate-400 hover:text-[#60A5FA] flex items-center justify-center cursor-pointer"
                                  >
                                    <Pin className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChunkerTarget(task);
                                    setChunkerOpen(true);
                                  }}
                                  aria-label="Re-chunk task"
                                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#13131C] text-[#60A5FA] flex items-center justify-center cursor-pointer"
                                >
                                  <Scissors className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    gripStorage.removeTaskWhy(task.id);
                                    setTasks((prev) => prev.filter((x) => x.id !== task.id));
                                  }}
                                  aria-label="Delete task"
                                  className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="divide-y divide-white/[0.05]">
                              {task.microSteps.map((st) => (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => handleToggleMicroStep(task.id, st.id)}
                                  className="w-full min-h-[44px] py-2 flex items-center justify-between gap-3 text-start cursor-pointer group"
                                >
                                  <div className="flex items-start gap-3 min-w-0">
                                    <span
                                      className={`w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                        st.done
                                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                          : 'border-[#60A5FA]/60 group-hover:border-[#60A5FA]'
                                      }`}
                                    >
                                      {st.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                    </span>
                                    <span
                                      className={`text-xs sm:text-sm leading-relaxed ${
                                        st.done
                                          ? 'line-through text-slate-500'
                                          : 'text-slate-200'
                                      }`}
                                    >
                                      <BionicText
                                        text={st.text}
                                        enabled={bionic && !st.done}
                                      />
                                    </span>
                                  </div>
                                  <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                                    {st.minutes} {lang === 'ar' ? 'د' : 'm'}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* SUB-VIEW B: INTERACTIVE CALENDAR WITH YOUR TASKS & SCHEDULE INSIDE */}
                {subView === 'calendar' && (
                  <div className="space-y-5">
                    {/* Week pager — later weeks show the dates a recurring block fills */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setWeekOffset((w) => Math.max(-8, w - 1))}
                        aria-label={lang === 'ar' ? 'الأسبوع السابق' : 'Previous week'}
                        className="min-h-[38px] min-w-[38px] rounded-xl grip-inset text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setWeekOffset(0)}
                        className="min-h-[34px] px-3 rounded-xl grip-inset text-xs font-semibold text-slate-300 cursor-pointer"
                      >
                        {weekOffset === 0
                          ? lang === 'ar'
                            ? 'الأسبوع ده'
                            : 'This week'
                          : lang === 'ar'
                            ? 'ارجع للأسبوع ده'
                            : 'Back to this week'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWeekOffset((w) => Math.min(8, w + 1))}
                        aria-label={lang === 'ar' ? 'الأسبوع التالي' : 'Next week'}
                        className="min-h-[38px] min-w-[38px] rounded-xl grip-inset text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>

                    {/* 7-Day Interactive Date Strip */}
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                      {weekDays.map((day) => {
                        const isSelected = selectedDateKey === day.dateKey;
                        const countOnDay = blocks.filter((b) =>
                          day.isToday
                            ? !b.dateKey || b.dateKey === day.dateKey
                            : b.dateKey === day.dateKey
                        ).length;
                        return (
                          <button
                            key={day.dateKey}
                            type="button"
                            onClick={() => setSelectedDateKey(day.dateKey)}
                            className={`min-h-[62px] py-2 px-1 rounded-2xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#2563EB] text-white'
                                : 'grip-inset text-slate-300 hover:border-[#60A5FA]/50'
                            }`}
                          >
                            <span className="text-[11px] opacity-80">{day.dayLabel}</span>
                            <span className="font-mono-tabular text-sm font-bold">
                              {day.dayNum}
                            </span>
                            <span className="text-[10px] opacity-75 font-mono-tabular">
                              {day.isToday
                                ? lang === 'ar'
                                  ? 'اليوم'
                                  : 'Today'
                                : countOnDay > 0
                                  ? `${countOnDay}`
                                  : '·'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {addingBlock && (
                      <form
                        onSubmit={handleAddBlock}
                        className="grip-inset rounded-2xl p-4 space-y-3"
                      >
                        <input
                          type="text"
                          value={newBlockTitle}
                          onChange={(e) => setNewBlockTitle(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'مثلاً: محاضرة أناتومي الساعة 6 الصبح'
                              : 'e.g. 6 AM Anatomy lecture'
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#13131C] border border-white/[0.07] text-sm text-white placeholder:text-slate-500 outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <input
                            type="time"
                            value={newBlockTime}
                            onChange={(e) => setNewBlockTime(e.target.value)}
                            className="min-h-[42px] px-3 rounded-xl bg-[#13131C] border border-white/[0.07] font-mono-tabular text-[#60A5FA] outline-none"
                          />
                          <select
                            value={newBlockPrep}
                            onChange={(e) => setNewBlockPrep(Number(e.target.value))}
                            className="min-h-[42px] px-3 rounded-xl bg-[#13131C] border border-white/[0.07] text-slate-200 outline-none"
                          >
                            <option value={10}>
                              {lang === 'ar' ? 'تنبيه قبلها بـ 10 د' : 'Alert 10m before'}
                            </option>
                            <option value={15}>
                              {lang === 'ar' ? 'تنبيه قبلها بـ 15 د' : 'Alert 15m before'}
                            </option>
                            <option value={30}>
                              {lang === 'ar' ? 'تنبيه قبلها بـ 30 د' : 'Alert 30m before'}
                            </option>
                          </select>
                          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newBlockIsFirst}
                              onChange={(e) => setNewBlockIsFirst(e.target.checked)}
                              className="accent-[#60A5FA]"
                            />
                            <span>
                              {lang === 'ar'
                                ? 'أول محاضرة (منبه صحوة)'
                                : 'First lecture wake-up'}
                            </span>
                          </label>
                          <button
                            type="submit"
                            className="ms-auto min-h-[42px] px-5 rounded-xl bg-[#60A5FA] text-[#0B0B10] font-bold cursor-pointer"
                          >
                            {lang === 'ar' ? 'حفظ' : 'Save'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Scheduled Blocks on Selected Day */}
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold text-[#60A5FA]">
                        {lang === 'ar' ? 'مواعيد ومحاضرات اليوم المختار' : 'Scheduled Blocks'}
                      </h3>

                      {blocksForSelectedDay.length > 0 ? (
                        <div className="grip-inset rounded-2xl divide-y divide-white/[0.05]">
                          {blocksForSelectedDay.map((blk) => (
                            <div
                              key={blk.id}
                              className="p-3.5 sm:p-4 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono-tabular text-sm font-bold text-[#60A5FA] w-14 shrink-0">
                                  {blk.startTime}
                                </span>
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-sm font-medium text-white truncate">
                                    <BionicText text={blk.title} enabled={bionic} />
                                  </p>
                                  <p className="text-xs text-slate-400">
                                    <span className="font-mono-tabular">
                                      {blk.durationMin} {lang === 'ar' ? 'د' : 'm'}
                                    </span>
                                    {' · '}
                                    <span>
                                      {blk.isFirstLecture
                                        ? lang === 'ar'
                                          ? `منبه صحوة قبلها بـ ${blk.prepMinutesBefore || 30} د`
                                          : `Wake-up alarm ${blk.prepMinutesBefore || 30}m before`
                                        : lang === 'ar'
                                          ? `تجهيز قبلها بـ ${blk.prepMinutesBefore || 15} د`
                                          : `Prep alert ${blk.prepMinutesBefore || 15}m before`}
                                    </span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setActiveWakeUpBlock(blk)}
                                  aria-label="Preview alarm"
                                  className="min-h-[38px] px-3 rounded-xl bg-[#13131C] hover:bg-[#242434] text-[#60A5FA] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <AlarmClock className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">
                                    {lang === 'ar' ? 'المنبه' : 'Alarm'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBlocks((prev) => prev.filter((x) => x.id !== blk.id))
                                  }
                                  aria-label="Delete block"
                                  className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="grip-inset rounded-2xl p-4 text-xs text-slate-400">
                          {lang === 'ar'
                            ? 'مفيش مواعيد مسجلة في اليوم ده لسه — اضغط "إضافة ميعاد للتقويم" أو كلم جريب بصوتك.'
                            : 'No blocks scheduled for this day yet.'}
                        </div>
                      )}
                    </div>

                    {/* Tasks Integrated Directly Inside Calendar View */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-[#60A5FA]">
                          {lang === 'ar' ? 'مهامك المرتبطة بالجدول' : 'Your Tasks on This Schedule'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setSubView('tasks')}
                          className="text-xs font-semibold text-[#60A5FA] hover:underline cursor-pointer"
                        >
                          {lang === 'ar' ? 'تعديل المهام' : 'Manage Tasks'}
                        </button>
                      </div>

                      <div className="grip-inset rounded-2xl divide-y divide-white/[0.05]">
                        {tasks.map((tk) => {
                          const doneCount = tk.microSteps.filter((s) => s.done).length;
                          const nextStep = tk.microSteps.find((s) => !s.done);
                          return (
                            <div
                              key={tk.id}
                              className="p-3.5 flex items-center justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (nextStep) {
                                    handleToggleMicroStep(tk.id, nextStep.id);
                                  }
                                }}
                                className="flex items-start gap-3 min-w-0 text-start cursor-pointer flex-1"
                              >
                                <span
                                  className={`w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 ${
                                    tk.completed
                                      ? 'bg-[#10B981] border-[#10B981] text-[#0B0C10]'
                                      : 'border-[#60A5FA]/60'
                                  }`}
                                >
                                  {tk.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                                <div className="min-w-0">
                                  <p
                                    className={`text-sm font-medium truncate ${
                                      tk.completed ? 'line-through text-slate-500' : 'text-white'
                                    }`}
                                  >
                                    {tk.title}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono-tabular">
                                    {tk.subject} · {doneCount}/{tk.microSteps.length}{' '}
                                    {lang === 'ar' ? 'خطوات' : 'steps'}
                                  </p>
                                </div>
                              </button>
                              <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                                {formatDurationLabel(tk.estimatedMinutes, lang)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* =====================================================
                BUTTON 2: الميزانية (BUDGET & EXPENSES)
               ===================================================== */}
            {activeTab === 'budget' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {lang === 'ar' ? `${budget.label} والنقاط` : 'Budget & Points'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {lang === 'ar'
                        ? `ميزانية ${budget.periodDays} أيام · الأرقام تُحسب كنقاط هادية${
                            learnedHomeCurrency
                              ? ` · عملتك من الشات: ${learnedHomeCurrency} (تحويل تلقائي لأي عملة)`
                              : ' · اذكر عملتك في الشات للتحويل التلقائي'
                          }`
                        : `${budget.periodDays}-day budget · Country-neutral points${
                            learnedHomeCurrency
                              ? ` · Learned currency: ${learnedHomeCurrency} (auto-FX active)`
                              : ' · Mention any currency in chat for auto-FX'
                          }`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setBudget((prev) => ({
                          ...prev,
                          displayAsPoints: !(prev.displayAsPoints ?? currencyCode === 'PTS'),
                        }))
                      }
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        displayAsPoints
                          ? 'bg-[#00D86B]/20 border-[#00D86B]/55 text-[#1EFF8E]'
                          : 'bg-[#1A1D2B] border-white/10 text-slate-300'
                      }`}
                    >
                      {displayAsPoints
                        ? lang === 'ar'
                          ? 'عرض: نقاط'
                          : 'View: Points'
                        : lang === 'ar'
                          ? `عرض: ${formatCurrencyUnit(learnedHomeCurrency || currencyCode, lang, false)}`
                          : `View: ${formatCurrencyUnit(learnedHomeCurrency || currencyCode, lang, false)}`}
                    </button>
                    <select
                      aria-label={lang === 'ar' ? 'اختيار العملة أو النقاط' : 'Select points or currency'}
                      value={learnedHomeCurrency || currencyCode}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setBudget((prev) => ({
                          ...prev,
                          currency: val,
                          homeCurrency: val === 'PTS' ? undefined : val,
                          displayAsPoints: val === 'PTS' ? true : prev.displayAsPoints,
                        }));
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-[#1A1D2B] border border-[#00D86B]/45 text-xs font-bold text-[#1EFF8E] outline-none cursor-pointer"
                    >
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} ({lang === 'ar' ? c.ar : c.en})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setAddingExpense((p) => !p)}
                      className={`min-h-[40px] px-4 rounded-xl hover:brightness-105 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all ${
                        isLight
                          ? 'bg-gradient-to-r from-[#00C853] to-[#00A846] text-white shadow-[0_8px_22px_rgba(0,184,86,0.34)]'
                          : 'bg-gradient-to-r from-[#1EFF8E] to-[#00C45E] text-[#06150D] shadow-[0_8px_20px_rgba(0,216,107,0.38)]'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'سجّل مصروف' : 'Log Expense'}</span>
                    </button>
                  </div>
                </div>

                <div
                  className={`grid gap-3 ${
                    pointsSummary.windfallReservePoints > 0
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : 'grid-cols-2'
                  }`}
                >
                  <div className="grip-inset rounded-2xl p-4 space-y-0.5 border border-[#00D86B]/25">
                    <p className="text-xs text-slate-300">
                      {lang === 'ar' ? 'المتبقي من المصروف الأساسي' : 'Base Allowance Left'}
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-[#1EFF8E]">
                      {Math.max(0, remainingPeriodEgp)}{' '}
                      <span className="text-xs font-normal">{currencyUnit}</span>
                    </p>
                  </div>
                  <div className="grip-inset rounded-2xl p-4 space-y-0.5">
                    <p className="text-xs text-slate-300">
                      {lang === 'ar' ? 'المسموح يومياً بأمان' : 'Safe Daily Pace'}
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-white">
                      {dailySafeAllowanceEgp}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        {currencyUnit}/{lang === 'ar' ? 'يوم' : 'd'}
                      </span>
                    </p>
                  </div>
                  {pointsSummary.windfallReservePoints > 0 && (
                    <div className="grip-inset rounded-2xl p-4 space-y-0.5 border border-white/10">
                      <p className="text-xs text-slate-300">
                        {lang === 'ar' ? 'رصيد الدخل المفاجئ (احتياطي)' : 'Windfall Reserve'}
                      </p>
                      <p className="font-mono-tabular text-2xl font-extrabold text-white">
                        +{pointsSummary.windfallReservePoints}{' '}
                        <span className="text-xs font-normal text-slate-400">{currencyUnit}</span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Windfall Reserve Audit Trail (isolated from daily pace unless user chooses to spread it) */}
                {pointsSummary.windfallEntries.length > 0 && (
                  <div className="grip-inset rounded-2xl p-4 space-y-2.5 border border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-white">
                        {lang === 'ar'
                          ? 'سجل الدخل المفاجئ والتحويلات التلقائية'
                          : 'Windfall & Auto-FX Audit Log'}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        {lang === 'ar'
                          ? 'محمي من تضخيم الصرف اليومي'
                          : 'Isolated from daily spend pace'}
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.05]">
                      {pointsSummary.windfallEntries.map((wf) => {
                        const hasFx = wf.fxRate !== 1 && wf.originalCurrency !== wf.targetCurrency;
                        const isEditing = editingRateEntryId === wf.id;
                        return (
                          <div key={wf.id} className="py-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-xs font-semibold text-white">
                                  {wf.title}
                                  <span className="font-mono-tabular text-[#1EFF8E] ms-2">
                                    +{wf.convertedPoints} {currencyUnit}
                                  </span>
                                </p>
                                {hasFx && (
                                  <p className="text-[11px] text-slate-400 font-mono-tabular">
                                    {wf.originalAmount}{' '}
                                    {getCurrencyDisplayName(wf.originalCurrency, lang)} ×{' '}
                                    {wf.fxRate} = {wf.convertedPoints} {currencyUnit}
                                    {wf.rateSource !== 'none' &&
                                      ` · ${formatRateSourceLabel(wf.rateSource, lang)}`}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {hasFx && !isEditing && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRateEntryId(wf.id);
                                      setEditingRateValue(String(wf.fxRate));
                                    }}
                                    className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-300 cursor-pointer"
                                  >
                                    {lang === 'ar' ? 'تعديل السعر' : 'Edit rate'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLedger((prev) =>
                                      prev.map((item) =>
                                        item.id === wf.id
                                          ? toggleWindfallAbsorbIntoDaily(item)
                                          : item
                                      )
                                    )
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-200 cursor-pointer"
                                >
                                  {wf.absorbIntoDaily
                                    ? lang === 'ar'
                                      ? 'إرجاع للاحتياطي'
                                      : 'Keep in reserve'
                                    : lang === 'ar'
                                      ? 'ضمّ للمسموح اليومي'
                                      : 'Spread into daily'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLedger((prev) => prev.filter((item) => item.id !== wf.id))
                                  }
                                  aria-label="Delete windfall"
                                  className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {isEditing && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const nextRate = parseFloat(editingRateValue);
                                  if (!Number.isNaN(nextRate) && nextRate > 0) {
                                    setLedger((prev) =>
                                      prev.map((item) =>
                                        item.id === wf.id
                                          ? recalculateLedgerEntryRate(item, nextRate)
                                          : item
                                      )
                                    );
                                  }
                                  setEditingRateEntryId(null);
                                }}
                                className="flex items-center gap-2 pt-1"
                              >
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  value={editingRateValue}
                                  onChange={(e) => setEditingRateValue(e.target.value)}
                                  className="w-28 min-h-[36px] px-2.5 rounded-lg bg-[#13141B] border border-white/15 font-mono-tabular text-xs text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  className="min-h-[36px] px-3 rounded-lg bg-[#10B981] text-[#0B0C10] text-xs font-bold cursor-pointer"
                                >
                                  {lang === 'ar' ? 'حفظ السعر' : 'Save rate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRateEntryId(null)}
                                  className="min-h-[36px] px-2.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                                >
                                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-300 font-mono-tabular">
                    <span>
                      {lang === 'ar'
                        ? `صرفت النهاردة: ${spentTodayEgp} ${currencyUnit}`
                        : `Today: ${spentTodayEgp} ${currencyUnit}`}
                    </span>
                    <span>
                      {totalSpentEgp} /{' '}
                      {pointsSummary.baseAllowancePoints + pointsSummary.absorbedWindfallPoints}{' '}
                      {currencyUnit}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-200/85 dark:bg-[#1A1D2B] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${periodSpentRatio}%`,
                        backgroundImage:
                          remainingPeriodEgp < 0
                            ? 'linear-gradient(90deg, #FF7B29, #FF3D00)'
                            : isLight
                              ? 'linear-gradient(90deg, #00B85C, #00DF70)'
                              : 'linear-gradient(90deg, #00C45E, #1EFF8E)',
                      }}
                    />
                  </div>
                </div>

                {budget.aiAdvice && (
                  <div className="p-3.5 rounded-2xl grip-inset text-xs text-slate-200 leading-relaxed flex items-start gap-3">
                    <GripoMascot mood="lightbulb" accent="green" size={28} animate={false} className="shrink-0" />
                    <p>
                      <BionicText text={budget.aiAdvice} enabled={bionic} />
                    </p>
                  </div>
                )}

                {pendingExpense && (
                  <div className="p-4 rounded-2xl grip-inset border border-[#EAB308]/40 space-y-3">
                    <div className="flex items-start gap-3">
                      <GripoMascot mood="confused" accent="green" size={38} animate={false} className="shrink-0" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-white">
                          {lang === 'ar'
                            ? 'أنت متأكد إنك هتشتري ده؟'
                            : 'Are you sure you want to buy this?'}
                        </p>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {lang === 'ar'
                            ? `"${pendingExpense.title}" بـ ${pendingExpense.amountEgp} ${currencyUnit} هياخد ${Math.round(
                                (pendingExpense.amountEgp / Math.max(1, dailySafeAllowanceEgp)) * 100
                              )}% من مسموحك اليومي (${dailySafeAllowanceEgp} ${currencyUnit}).`
                            : `"${pendingExpense.title}" (${pendingExpense.amountEgp} ${currencyUnit}) uses ${Math.round(
                                (pendingExpense.amountEgp / Math.max(1, dailySafeAllowanceEgp)) * 100
                              )}% of today's safe allowance.`}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPendingExpense(null);
                          setGripoMood('celebrating');
                          setGripoBubble(
                            lang === 'ar'
                              ? `وفّرت ${pendingExpense.amountEgp} ${currencyUnit} يا بطل!`
                              : `Nice! Saved ${pendingExpense.amountEgp} ${currencyUnit}!`
                          );
                          setWins((prev) => [
                            {
                              id: `win-sav-${Date.now()}`,
                              title:
                                lang === 'ar'
                                  ? `تراجعت عن شراء "${pendingExpense.title}" ووفرت ${pendingExpense.amountEgp} ${currencyUnit}`
                                  : `Skipped impulse buy "${pendingExpense.title}" (+${pendingExpense.amountEgp} ${currencyUnit} saved)`,
                              category: 'budget',
                              timestamp: new Date().toISOString(),
                            },
                            ...prev,
                          ]);
                        }}
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#10B981] text-[#0B0C10] text-xs font-bold cursor-pointer"
                      >
                        {lang === 'ar' ? 'لا بلاش، وفّرها' : 'Skip & Save It'}
                      </button>
                      <button
                        type="button"
                        onClick={() => commitExpense(pendingExpense)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#13141B] border border-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'ar' ? 'أيوة اشتريتها' : 'Yes, Log It'}
                      </button>
                    </div>
                  </div>
                )}

                {addingExpense && !pendingExpense && (
                  <form
                    onSubmit={handleRequestExpenseSubmit}
                    className="grip-inset rounded-2xl p-4 space-y-2.5"
                  >
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={newExpenseTitle}
                        onChange={(e) => setNewExpenseTitle(e.target.value)}
                        placeholder={lang === 'ar' ? 'صرفت في إيه؟' : 'What did you buy?'}
                        className="col-span-2 min-h-[42px] px-3 rounded-xl bg-[#13141B] border border-white/[0.07] text-xs text-white placeholder:text-slate-500 outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        value={newExpenseAmount}
                        onChange={(e) => setNewExpenseAmount(e.target.value)}
                        placeholder={currencyUnit}
                        className="min-h-[42px] px-3 rounded-xl bg-[#13141B] border border-white/[0.07] font-mono-tabular text-xs text-[#34D399] placeholder:text-slate-500 outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={newExpenseTag}
                        onChange={(e) => setNewExpenseTag(e.target.value as ExpenseTag)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#13141B] border border-white/[0.07] text-xs text-slate-300 outline-none"
                      >
                        <option value="coffee">{lang === 'ar' ? 'قهوة' : 'Coffee'}</option>
                        <option value="food">{lang === 'ar' ? 'أكل' : 'Food'}</option>
                        <option value="impulse">{lang === 'ar' ? 'شراء سريع' : 'Impulse'}</option>
                        <option value="transport">{lang === 'ar' ? 'مواصلات' : 'Transport'}</option>
                        <option value="study">{lang === 'ar' ? 'دراسة' : 'Study'}</option>
                      </select>
                      <button
                        type="submit"
                        className="min-h-[40px] px-5 rounded-xl bg-[#10B981] text-[#0B0C10] text-xs font-bold cursor-pointer"
                      >
                        {lang === 'ar' ? 'تسجيل' : 'Save'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="divide-y divide-white/[0.05]">
                  {pointsSummary.expenseEntries.map((ex) => {
                    const hasFx = ex.fxRate !== 1 && ex.originalCurrency !== ex.targetCurrency;
                    const isEditing = editingRateEntryId === ex.id;
                    return (
                      <div key={ex.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm text-slate-200 truncate">
                              {ex.title}
                            </p>
                            {hasFx && (
                              <p className="text-[11px] text-slate-400 font-mono-tabular">
                                {ex.originalAmount}{' '}
                                {getCurrencyDisplayName(ex.originalCurrency, lang)} × {ex.fxRate} ={' '}
                                {ex.convertedPoints} {currencyUnit}
                                {ex.rateSource !== 'none' &&
                                  ` · ${formatRateSourceLabel(ex.rateSource, lang)}`}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {hasFx && !isEditing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRateEntryId(ex.id);
                                  setEditingRateValue(String(ex.fxRate));
                                }}
                                className="min-h-[32px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-300 cursor-pointer"
                              >
                                {lang === 'ar' ? 'تعديل السعر' : 'Edit rate'}
                              </button>
                            )}
                            <span className="font-mono-tabular text-sm font-semibold text-[#34D399]">
                              {ex.convertedPoints} {currencyUnit}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setLedger((prev) => prev.filter((x) => x.id !== ex.id));
                                setExpenses((prev) => prev.filter((x) => x.id !== ex.id));
                              }}
                              aria-label="Delete expense"
                              className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const nextRate = parseFloat(editingRateValue);
                              if (!Number.isNaN(nextRate) && nextRate > 0) {
                                setLedger((prev) => {
                                  const exists = prev.some((i) => i.id === ex.id);
                                  if (exists) {
                                    return prev.map((item) =>
                                      item.id === ex.id
                                        ? recalculateLedgerEntryRate(item, nextRate)
                                        : item
                                    );
                                  }
                                  return [...prev, recalculateLedgerEntryRate(ex, nextRate)];
                                });
                              }
                              setEditingRateEntryId(null);
                            }}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editingRateValue}
                              onChange={(e) => setEditingRateValue(e.target.value)}
                              className="w-28 min-h-[36px] px-2.5 rounded-lg bg-[#13141B] border border-white/15 font-mono-tabular text-xs text-white outline-none"
                            />
                            <button
                              type="submit"
                              className="min-h-[36px] px-3 rounded-lg bg-[#10B981] text-[#0B0C10] text-xs font-bold cursor-pointer"
                            >
                              {lang === 'ar' ? 'حفظ السعر' : 'Save rate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRateEntryId(null)}
                              className="min-h-[36px] px-2.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* =====================================================
                BUTTON 3: الهمة (MOMENTUM — FIERY VIVID ORANGE)
               ===================================================== */}
            {activeTab === 'momentum' && (
              <div className="space-y-6">
                {/* Header & Growth Verdict */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#FF5500]" />
                      <span>
                        {lang === 'ar' ? 'همّتك وتطوّرك اليومي' : 'Your Momentum & Daily Growth'}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-300">
                      {earlierAvgMin === 0
                        ? settings.focusedMinutesToday > 0
                          ? lang === 'ar'
                            ? `بداية قوية! سجّلت ${settings.focusedMinutesToday} دقيقة تركيز حقيقي النهاردة.`
                            : `Strong start! ${settings.focusedMinutesToday}m of real focus logged today.`
                          : lang === 'ar'
                            ? 'ابدأ أول خطوة تركيز النهاردة عشان جريب يبدأ يرسم منحنى تطورك الحقيقي.'
                            : 'Complete your first focus step today to begin tracking your real 7-day curve.'
                        : growthDeltaPct >= 0
                          ? lang === 'ar'
                            ? `مقدار تطورك: تركيزك النهاردة أعلى بـ ${growthDeltaPct}% عن متوسط أيامك السابقة — ماشي في اتجاه ممتاز.`
                            : `Growth check: Today's focus is +${growthDeltaPct}% above your recent daily average.`
                          : lang === 'ar'
                            ? `لسه بتسخّن النهاردة (${settings.focusedMinutesToday} د تركيز) — خطوة صغيرة واحدة ترفع منحنى همّتك.`
                            : `Warming up today (${settings.focusedMinutesToday}m focused) — one small step lifts your curve.`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#FF5500]/18 border border-[#FF5500]/45 hover:bg-[#FF5500]/25 text-xs font-bold text-[#FF7B29] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar' ? 'عزل السكرول في الإعدادات' : 'Scroll Guard in Settings'}
                    </span>
                  </button>
                </div>

                {/* 4 Live Momentum & Distraction KPIs */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="grip-inset rounded-2xl p-4 space-y-1.5 border border-[#FF5500]/25">
                    <p className="text-[11px] text-slate-300">
                      {lang === 'ar' ? 'مذاكرة وتركيز اليوم' : 'Focused Study Today'}
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-[#FF7B29]">
                      {settings.focusedMinutesToday}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        {lang === 'ar' ? 'د' : 'm'}
                      </span>
                    </p>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FF3D00] to-[#FF8A2B] transition-all duration-300"
                        style={{ width: `${studyGoalPct}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-300 font-mono-tabular">
                      {lang === 'ar'
                        ? `${studyGoalPct}% من هدفك (${dailyStudyGoalMin} د)`
                        : `${studyGoalPct}% of ${dailyStudyGoalMin}m goal`}
                    </p>
                  </div>

                  <div className="grip-inset rounded-2xl p-4 space-y-1.5 border border-[#00D86B]/25">
                    <p className="text-[11px] text-slate-300">
                      {lang === 'ar' ? 'المهام والخطوات المنجزة' : 'Tasks & Steps Done'}
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-[#1EFF8E]">
                      {completedStepsCount}
                      <span className="text-sm font-normal text-slate-400">
                        /{totalStepsCount}
                      </span>
                    </p>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#00C45E] to-[#1EFF8E] transition-all duration-300"
                        style={{ width: `${stepsProgressPct}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-300 font-mono-tabular">
                      {lang === 'ar'
                        ? `${completedTasksCount} مهام كاملة · ${settings.completedFirstTryToday} بدون تأجيل`
                        : `${completedTasksCount} full tasks · ${settings.completedFirstTryToday} first-try`}
                    </p>
                  </div>

                  <div className="grip-inset rounded-2xl p-4 space-y-1.5">
                    <p className="text-[11px] text-slate-300">
                      {lang === 'ar' ? 'التشتت والسكرول' : 'Distraction & Scroll'}
                    </p>
                    <p className="text-lg font-extrabold text-[#FF7B29]">
                      {distractionLevel === 'low'
                        ? lang === 'ar'
                          ? 'تشتت منخفض ✓'
                          : 'Low Distraction ✓'
                        : distractionLevel === 'medium'
                          ? lang === 'ar'
                            ? 'تشتت متوسط'
                            : 'Moderate'
                          : lang === 'ar'
                            ? 'محتاج تركيز أهدى'
                            : 'High Distraction'}
                    </p>
                    <p className="text-[11px] text-slate-300 font-mono-tabular">
                      {lang === 'ar'
                        ? `${settings.totalSnoozesToday} تأجيل · وفّرت ~${estimatedScrollSavedMin} د عن السكرول`
                        : `${settings.totalSnoozesToday} snoozes · ~${estimatedScrollSavedMin}m saved from scroll`}
                    </p>
                  </div>

                  <div className="grip-inset rounded-2xl p-4 space-y-1.5 border border-[#FFCC00]/25">
                    <p className="text-[11px] text-slate-300">
                      {lang === 'ar' ? 'أيام الالتزام (Streak)' : 'Mindset Streak'}
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-[#FFE033]">
                      {streakInfo.streakDays}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        {lang === 'ar' ? 'يوم' : 'days'}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#1EFF8E] font-mono-tabular">
                      {lang === 'ar'
                        ? `سماح راحة محفوظ: ${Math.max(
                            0,
                            (settings.maxGraceDays ?? 2) - streakInfo.graceDaysUsed
                          )}/${settings.maxGraceDays ?? 2}`
                        : `Grace days left: ${Math.max(
                            0,
                            (settings.maxGraceDays ?? 2) - streakInfo.graceDaysUsed
                          )}/${settings.maxGraceDays ?? 2}`}
                    </p>
                  </div>
                </div>

                {/* Personal Habits + 90-Day Grid + Behavioral Patterns */}
                <Suspense fallback={null}>
                  <HabitsPatternsPanel
                    habits={habits}
                    lang={lang}
                    bionicReading={bionic}
                    onToggleHabitDate={handleToggleHabitDate}
                    onAddHabit={handleAddHabit}
                    onUpdateHabitPreserveHistory={handleUpdateHabitPreserveHistory}
                    onDeleteHabit={handleDeleteHabit}
                  />
                </Suspense>

                {/* Weekly Study & Momentum Growth Chart (Blazing Flame Orange Bars) */}
                <div className="grip-inset rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-white">
                      {lang === 'ar'
                        ? 'مؤشر المذاكرة وتطوّر الهمّة خلال الأسبوع (بالدقائق)'
                        : 'Weekly Study Focus Growth (Minutes)'}
                    </h3>
                    <span className="text-[11px] text-slate-300 font-mono-tabular">
                      {lang === 'ar'
                        ? `متوسط الأيام السابقة: ${earlierAvgMin} د`
                        : `Weekly avg: ${earlierAvgMin}m`}
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
                    {weeklyMomentumBars.map((day) => {
                      const maxVal = Math.max(
                        60,
                        ...weeklyMomentumBars.map((d) => d.mins)
                      );
                      const heightPct =
                        day.mins === 0 ? 4 : Math.max(12, Math.round((day.mins / maxVal) * 100));
                      return (
                        <div
                          key={day.key}
                          className="h-full flex flex-col items-center justify-end gap-1.5"
                        >
                          <span className="font-mono-tabular text-[10px] text-slate-300">
                            {day.mins}
                          </span>
                          <div className="w-full max-w-[36px] flex-1 flex items-end">
                            <div
                              className={`w-full rounded-t-lg transition-all duration-300 ${
                                day.isToday
                                  ? 'bg-gradient-to-t from-[#FF3D00] to-[#FF8A2B] shadow-[0_0_16px_rgba(255,85,0,0.42)]'
                                  : isLight
                                    ? 'bg-[#FF7B29]/55'
                                    : 'bg-[#FF5500]/45'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span
                            className={`text-[11px] whitespace-nowrap ${
                              day.isToday ? 'font-extrabold text-[#FF7B29]' : 'text-slate-300'
                            }`}
                          >
                            {day.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Personalized Improvement & Anti-Distraction Insight */}
                <div className="p-4 rounded-2xl grip-inset border border-[#F97316]/35 space-y-3">
                  <div className="flex items-start gap-3">
                    <Sparkles className="w-4 h-4 text-[#F97316] mt-0.5 shrink-0" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-white">
                        {lang === 'ar'
                          ? 'إزاي نرفع همّتك ونقلل التشتت أكتر؟'
                          : 'How to boost momentum & cut distraction:'}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <BionicText
                          text={
                            settings.totalSnoozesToday >= 3
                              ? lang === 'ar'
                                ? `لاحظت إنك أجلت ${settings.totalSnoozesToday} مرات النهاردة — ده مش كسل، غالباً المهمة الحالية كبيرة شوية على دماغك. جرّب تقسّمها لخطوة مدتها 5 دقايق بس، وتأكد إن عزل السكرولينج شغال في الإعدادات.`
                                : `You snoozed ${settings.totalSnoozesToday} times today — shrink your next step to 5 minutes and make sure Scroll Isolation is enabled in Settings.`
                              : settings.focusedMinutesToday >= 45
                                ? lang === 'ar'
                                  ? `أداء ممتاز! حققت ${settings.focusedMinutesToday} دقيقة تركيز فعلي ووفّرت حوالي ${estimatedScrollSavedMin} دقيقة بعيد عن السكرول الرخيص. حافظ على نفس الإيقاع وخد راحة 5 دقايق بعيد عن الموبايل.`
                                  : `Great rhythm! ${settings.focusedMinutesToday} focused minutes logged and ~${estimatedScrollSavedMin}m saved from scrolling. Take a 5-min phone-free break.`
                                : lang === 'ar'
                                  ? `لو عندك تشتت أو أفكار كتير (${intentions.length} فكرة محفوظة)، ارميها في "الأفكار" وابدأ خطوة واحدة بس من أولويتك — الدوبامين بعد التعب هيفرق في مودك جداً.`
                                  : `Park noisy thoughts in Ideas (${intentions.length} saved) and finish just one tiny step from your top priority to trigger real earned momentum.`
                          }
                          enabled={bionic}
                        />
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2.5 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? 'عقلية الاستمرارية: لو قطعت يوم أو يومين الـ Streak يفضل محفوظ وترجع تكمل.'
                          : 'Mindset continuity: miss up to 2 days freely without losing your streak.'}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Deep Personal Growth Coach Tools */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCoachTab('memory');
                      setCoachOpen(true);
                    }}
                    className="grip-inset rounded-2xl p-3.5 text-start flex items-center gap-3 cursor-pointer"
                  >
                    <Brain className="w-4 h-4 text-[#FB923C] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {lang === 'ar' ? 'ذاكرة الـ AI' : 'AI Memory'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {memory.rawMemories
                          ? lang === 'ar'
                            ? 'مفعّلة ✓'
                            : 'Active ✓'
                          : lang === 'ar'
                            ? 'ارفع ذاكرتك'
                            : 'Import memory'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCoachTab('reset');
                      setCoachOpen(true);
                    }}
                    className="grip-inset rounded-2xl p-3.5 text-start flex items-center gap-3 cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-[#F97316] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {lang === 'ar' ? 'إعادة ضبط حياتك' : '1-Day Reset'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {lang === 'ar' ? 'بروتوكول Dan Koe' : 'Dan Koe protocol'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCoachTab('mirror');
                      setCoachOpen(true);
                    }}
                    className="grip-inset rounded-2xl p-3.5 text-start flex items-center gap-3 cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {lang === 'ar' ? 'المرآة الذكية' : 'Strategic Mirror'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {lang === 'ar' ? 'تحليل من 5 أجزاء' : '5-part analysis'}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Recent Earned Wins Log */}
                {wins.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-400">
                      {lang === 'ar' ? 'سجل إنجازاتك الأخيرة' : 'Recent Earned Wins'}
                    </h3>
                    <div className="divide-y divide-white/[0.05]">
                      {wins.slice(0, 6).map((win) => (
                        <div
                          key={win.id}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <p className="text-xs sm:text-sm text-slate-200 leading-snug">
                            <BionicText text={win.title} enabled={bionic} />
                          </p>
                          {win.minutesFocused ? (
                            <span className="font-mono-tabular text-xs font-semibold text-[#FB923C] shrink-0">
                              +{win.minutesFocused}
                              {lang === 'ar' ? 'د' : 'm'}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* =====================================================
                BUTTON 4: الأفكار (IDEAS — RADIANT SUNSHINE YELLOW)
               ===================================================== */}
            {activeTab === 'ideas' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#FFE033]">
                      {lang === 'ar' ? 'الأفكار والنوايا السريعة' : 'Ideas & Brain Dump'}
                    </h2>
                    <p className="text-xs text-slate-300">
                      {lang === 'ar'
                        ? 'أي فكرة تخطر على بالك ارميها هنا أو من الإشعار اللي فوق فوراً، وجريب هيفكرك بيها في أقرب وقت.'
                        : 'Capture fleeting thoughts here or from the top notification bar so Grip reminds you soon.'}
                    </p>
                  </div>
                  {!(settings.quickIdeaNotifEnabled ?? true) && (
                    <button
                      type="button"
                      onClick={() => updateSettings({ quickIdeaNotifEnabled: true })}
                      className="min-h-[36px] px-3 rounded-xl bg-[#FFCC00]/22 border border-[#FFCC00]/55 text-xs font-bold text-[#FFE033] cursor-pointer"
                    >
                      {lang === 'ar' ? 'إظهار إشعار الفكرة فوق' : 'Show Top Idea Bar'}
                    </button>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newIntentionText.trim()) return;
                    handleCaptureIntention(newIntentionText.trim(), 'manual', 15);
                    setNewIntentionText('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newIntentionText}
                    onChange={(e) => setNewIntentionText(e.target.value)}
                    placeholder={
                      lang === 'ar'
                        ? 'جاي في دماغي فكرة... اكتبها وارتاح'
                        : 'Drop an idea or fleeting thought here...'
                    }
                    className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#1A1D2B] border border-[#FFCC00]/45 focus:border-[#FFE033] text-xs sm:text-sm text-white placeholder:text-slate-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newIntentionText.trim()}
                    className={`min-h-[46px] px-5 rounded-xl hover:brightness-105 disabled:opacity-40 text-[#1A1100] text-xs font-extrabold cursor-pointer whitespace-nowrap transition-all ${
                      isLight
                        ? 'bg-gradient-to-r from-[#FFD400] to-[#FFA200] shadow-[0_8px_22px_rgba(245,158,11,0.34)]'
                        : 'bg-gradient-to-r from-[#FFE033] to-[#FFB300] shadow-[0_8px_22px_rgba(255,204,0,0.38)]'
                    }`}
                  >
                    {lang === 'ar' ? 'حفظ وفكّرني' : 'Save & Remind'}
                  </button>
                </form>

                {intentions.length > 0 ? (
                  <div className="divide-y divide-white/[0.06]">
                    {intentions.map((item) => (
                      <div
                        key={item.id}
                        className="py-3.5 flex items-start justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                            <BionicText text={item.text} enabled={bionic} />
                          </p>
                          {item.remindAt && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FFE033]">
                              <Clock className="w-3 h-3" />
                              <span>
                                {lang === 'ar' ? 'تذكير قريب مفعّل' : 'Reminder scheduled'}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTasks((prev) => [
                                {
                                  id: `task-${Date.now()}`,
                                  title: item.text,
                                  subject: lang === 'ar' ? 'من الأفكار' : 'From Ideas',
                                  estimatedMinutes: 30,
                                  isPriority: false,
                                  completed: false,
                                  snoozeCount: 0,
                                  createdAt: new Date().toISOString(),
                                  microSteps: buildLocalMicroSteps(item.text, lang).slice(0, 2),
                                },
                                ...prev,
                              ]);
                              setIntentions((prev) => prev.filter((x) => x.id !== item.id));
                              setActiveTab('tasks_calendar');
                              setSubView('tasks');
                            }}
                            title={lang === 'ar' ? 'حوّلها لمهمة' : 'Promote to Task'}
                            aria-label="Promote idea to task"
                            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#FFCC00]/22 text-[#FFE033] flex items-center justify-center cursor-pointer"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setIntentions((prev) => prev.filter((x) => x.id !== item.id))
                            }
                            aria-label="Delete idea"
                            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grip-inset rounded-2xl p-6 text-center text-xs text-slate-400">
                    {lang === 'ar'
                      ? 'دماغك رايقة دلوقتي! أي فكرة تجيلك اكتبها فوق أو اضغط على الإشعار السريع.'
                      : 'Mind clear! Drop any idea above or tap the quick-capture bar.'}
                  </div>
                )}
              </div>
            )}
          </section>
      </main>

      {/* FLOATING TRANSLUCENT GRIPO COMPANION (hidden on Chat home since Grip orb & Live button are right there!) */}
      {!agentOpen && activeTab !== 'chat' && (
        <FloatingGripo
          mood={gripoMood}
          lang={lang}
          bubbleText={gripoBubble}
          onDismissBubble={() => setGripoBubble(null)}
          onShortTap={() => {
            setAgentAutoMic(true);
            setAgentOpen(true);
          }}
          onLongPressTalk={() => {
            setAgentAutoMic(true);
            setAgentOpen(true);
          }}
        />
      )}

      {/* EARNED DOPAMINE CELEBRATION TOAST */}
      <AnimatePresence>
        {celebrationToast && (
          <motion.div
            key={celebrationToast.id}
            initial={{ opacity: 0, y: 40, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            className="fixed top-18 inset-x-4 sm:inset-x-auto sm:start-1/2 sm:-translate-x-1/2 z-50 max-w-md mx-auto rounded-2xl bg-[#13131C] border border-[#34D399]/45 shadow-[0_14px_36px_rgba(15,23,42,0.12)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] px-4 py-3 flex items-center gap-3"
          >
            <GripoMascot mood={celebrationToast.mood} size={42} />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#34D399] truncate">
                {celebrationToast.title}
              </p>
              <p className="text-xs text-slate-200 truncate">{celebrationToast.subtitle}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* NON-INTRUSIVE OFFLINE MODE INDICATOR */}
      <OfflineIndicator lang={lang} />

      {/* LAZY-LOADED SECONDARY MODALS & OVERLAYS (Zero cold-start JS cost until opened) */}
      <AppErrorBoundary lang={lang} scope="panel" sectionName={lang === 'ar' ? 'النوافذ المساعدة' : 'Modals'}>
        <Suspense fallback={null}>
          {agentOpen && (
            <GripoAgentSheet
              isOpen={agentOpen}
              autoStartMic={agentAutoMic}
              lang={lang}
              aiEngine={effectiveAiEngine}
              onDeviceModelId={settings.onDeviceModelId}
              currency={currencyCode}
              orbAccent={currentTabTheme.orbAccent}
              bionicReading={bionic}
              chatHistory={chatHistory}
              contextSummary={contextSummary}
              userMemory={combinedMemoryText}
              onOpenCoachHub={() => {
                setCoachTab(combinedMemoryText ? 'reset' : 'memory');
                setCoachOpen(true);
              }}
              onClose={() => {
                setAgentOpen(false);
                setAgentAutoMic(false);
              }}
              onApplyAgentResponse={handleApplyAgentResponse}
            />
          )}

          {coachOpen && (
            <MemoryAndCoachModal
              isOpen={coachOpen}
              initialTab={coachTab}
              lang={lang}
              aiEngine={effectiveAiEngine}
              bionicReading={bionic}
              memory={memory}
              resetChat={resetChat}
              blueprint={blueprint}
              mirrorReport={mirrorReport}
              behavioralContext={{
                ...contextSummary,
                totalSnoozesToday: settings.totalSnoozesToday,
                completedFirstTryToday: settings.completedFirstTryToday,
                focusedMinutesToday: settings.focusedMinutesToday,
                adhdChallenges: settings.adhdChallenges,
                recentWins: wins.slice(0, 6).map((w) => w.title),
              }}
              onClose={() => setCoachOpen(false)}
              onSaveMemory={handleSaveMemory}
              onSaveConsciousness={handleSaveConsciousness}
              onUpdateResetState={(chat, nextBlueprint) => {
                setResetChat(chat);
                setBlueprint(nextBlueprint);
              }}
              onSaveMirrorReport={(report) => setMirrorReport(report)}
              onConvertLeversToTasks={handleConvertLeversToTasks}
            />
          )}

          {shortGuardOpen && (
            <ShortFormGuardModal
              isOpen={shortGuardOpen}
              lang={lang}
              bionicReading={bionic}
              config={settings.shortFormGuard}
              onUpdateConfig={(updates) =>
                updateSettings({
                  shortFormGuard: { ...settings.shortFormGuard, ...updates },
                })
              }
              onTriggeredShortsExit={handleTriggerScrollGuardExit}
              onClose={() => setShortGuardOpen(false)}
            />
          )}

          {enforcementOpen && (
            <EnforcementPopup
              isOpen={enforcementOpen}
              task={heroTask}
              blueprint={blueprint}
              lang={lang}
              bionicReading={bionic}
              autoPauseOnCalls={settings.shortFormGuard.autoPauseOnCalls}
              onSnoozeCompleted={handleSnoozeCompleted}
              onMarkDoneCompleted={handleMarkDoneFromPopup}
              onStartFocusNow={() => {
                setEnforcementOpen(false);
                setFreeWindowSecondsLeft(null);
                setFocusOpen(true);
              }}
              onCaptureIntention={(text) => handleCaptureIntention(text, 'popup')}
              onPauseForIncomingCall={() => {
                setEnforcementOpen(false);
                setActiveCallPausedPopup(true);
                setGripoMood('sleeping');
                setGripoBubble(
                  lang === 'ar'
                    ? 'مكالمة أو ميتينج Zoom جاري — اختفيت عشان ما أزعجكش، وراجعلك أول ما تقفل!'
                    : 'Call/Zoom detected — hiding quietly until you hang up!'
                );
              }}
            />
          )}

          {activeWakeUpBlock && (
            <WakeUpAlarmModal
              block={activeWakeUpBlock}
              lang={lang}
              bionicReading={bionic}
              onAwakeAndReady={() => {
                setActiveWakeUpBlock(null);
                setGripoMood('happy');
                setGripoBubble(
                  lang === 'ar' ? 'صباح الفل! يلا يوم جامد إن شاء الله.' : 'Good morning! You got this.'
                );
              }}
              onClose={() => setActiveWakeUpBlock(null)}
            />
          )}

          {chunkerOpen && (
            <AcademicChunkerModal
              isOpen={chunkerOpen}
              lang={lang}
              aiEngine={effectiveAiEngine}
              targetTask={chunkerTarget}
              onClose={() => {
                setChunkerOpen(false);
                setChunkerTarget(null);
              }}
              onSaveTask={handleSaveChunkedTask}
            />
          )}

          {focusOpen && heroTask && (
            <FocusSessionOverlay
              task={heroTask}
              activeStep={heroNextStep}
              focusSpanMin={settings.focusSpanMin}
              lang={lang}
              bionicReading={bionic}
              onCompleteStep={(mins) => {
                if (heroNextStep) {
                  handleToggleMicroStep(heroTask.id, heroNextStep.id, mins);
                }
                setFocusOpen(false);
              }}
              onCaptureIntention={(text) => handleCaptureIntention(text, 'manual')}
              onExitCalmly={() => setFocusOpen(false)}
            />
          )}

          {settingsOpen && (
            <SettingsModal
              isOpen={settingsOpen}
              settings={settings}
              budget={budget}
              hasMemories={Boolean(combinedMemoryText.trim())}
              user={authUser}
              isDeveloper={isDeveloper}
              isOwner={isOwner}
              authLoading={authLoading}
              tasks={tasks}
              blocks={blocks}
              expenses={expenses}
              onSignInGoogle={handleSignInGoogle}
              onSignOutGoogle={handleSignOutGoogle}
              onClose={() => setSettingsOpen(false)}
              onUpdateSettings={updateSettings}
              onUpdateBudget={(bUpdates) => {
                setBudget((prev) => {
                  const next = { ...prev, ...bUpdates };
                  if (
                    typeof bUpdates.totalEgp === 'number' ||
                    typeof bUpdates.periodDays === 'number'
                  ) {
                    const nowIso = new Date().toISOString();
                    const allowanceEntry = createLedgerEntry({
                      id: `allw-set-${Date.now()}`,
                      kind: 'allowance',
                      title: next.label || (lang === 'ar' ? 'تحديث الميزانية' : 'Updated Budget'),
                      originalAmount: next.totalEgp,
                      originalCurrency: next.homeCurrency || next.currency || 'PTS',
                      targetCurrency: next.homeCurrency || next.currency || 'PTS',
                      fxRate: 1,
                      rateSource: 'none',
                      rateTimestamp: nowIso,
                      periodDays: next.periodDays,
                      createdAt: nowIso,
                    });
                    setLedger((prevLedger) => [...prevLedger, allowanceEntry]);
                  }
                  return next;
                });
              }}
              onUpdateDeveloperAiEngine={handleUpdateDeveloperAiEngine}
              onOpenCoachHub={(tab = 'memory') => {
                setCoachTab(tab);
                setCoachOpen(true);
              }}
              onOpenShortGuard={() => setShortGuardOpen(true)}
              onReplayOnboarding={() => {
                setSettingsOpen(false);
                updateSettings({ hasCompletedOnboarding: false });
              }}
              onResetDemoData={handleResetDemoData}
              onBackupRestored={() => {
                setSettings(gripStorage.loadSettings());
                setTasks(gripStorage.loadTasks());
                setBlocks(gripStorage.loadBlocks());
                setBudget(gripStorage.loadBudget());
                setExpenses(gripStorage.loadExpenses());
                setLedger(gripStorage.loadLedger());
                setIntentions(gripStorage.loadIntentions());
                setWins(gripStorage.loadWins());
                setChatHistory(gripStorage.loadChat());
                setMemory(gripStorage.loadMemory());
                setResetChat(gripStorage.loadResetChat());
                setBlueprint(gripStorage.loadBlueprint());
                setMirrorReport(gripStorage.loadMirror());
                setRoadmaps(gripStorage.loadRoadmaps());
                setHabits(gripStorage.loadHabits());
                triggerCelebration(
                  lang === 'ar' ? 'تم استعادة النسخة الاحتياطية ✓' : 'Backup Restored ✓',
                  lang === 'ar'
                    ? 'تم تحميل جميع بياناتك المحفوظة بنجاح.'
                    : 'All saved workspace records reloaded.',
                  'celebrating'
                );
              }}
            />
          )}
        </Suspense>
      </AppErrorBoundary>
    </div>
  );
}
