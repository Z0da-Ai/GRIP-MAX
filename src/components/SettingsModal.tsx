import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AiEngineMode,
  AppLang,
  AppTheme,
  BudgetPlan,
  CalendarBlock,
  ExpenseEntry,
  GripSettings,
  StudyTask,
  SUPPORTED_CURRENCIES,
} from '../types/grip';
import { downloadFineTuneJsonl } from '../services/openSourceTraining';
import { gripStorage } from '../services/gripStorage';
import {
  DEFAULT_ON_DEVICE_MODEL_ID,
  getLoadedOnDeviceModelId,
  isOnDevicePackCached,
  isWebGpuSupported,
  loadOnDeviceModelPack,
  ON_DEVICE_AI_PACKS,
} from '../services/onDeviceAi';
import { PWAInstallButton } from './PWAInstallButton';
import { OwnerAdminConsole } from './OwnerAdminConsole';
import {
  Bell,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  Download,
  Eye,
  HardDrive,
  Languages,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  Moon,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  settings: GripSettings;
  budget: BudgetPlan;
  hasMemories: boolean;
  user: User | null;
  isDeveloper: boolean;
  isOwner: boolean;
  authLoading: boolean;
  tasks: StudyTask[];
  blocks: CalendarBlock[];
  expenses: ExpenseEntry[];
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onClose: () => void;
  onUpdateSettings: (updates: Partial<GripSettings>) => void;
  onUpdateBudget: (updates: Partial<BudgetPlan>) => void;
  onUpdateDeveloperAiEngine: (engine: AiEngineMode) => void;
  onOpenCoachHub: (tab?: 'memory' | 'reset' | 'mirror') => void;
  onOpenShortGuard: () => void;
  onReplayOnboarding: () => void;
  onResetDemoData: () => void;
  onBackupRestored?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  budget,
  hasMemories,
  user,
  isDeveloper,
  isOwner,
  authLoading,
  tasks,
  blocks,
  expenses,
  onSignInGoogle,
  onSignOutGoogle,
  onClose,
  onUpdateSettings,
  onUpdateBudget,
  onUpdateDeveloperAiEngine,
  onOpenCoachHub,
  onOpenShortGuard,
  onReplayOnboarding,
  onResetDemoData,
  onBackupRestored,
}) => {
  const [exportedCount, setExportedCount] = useState<number | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [serverHealth, setServerHealth] = useState<{
    aiConfigured?: boolean;
    openSourceConfigured?: boolean;
    openSourceModel?: string;
  } | null>(null);
  const [selectedPackId, setSelectedPackId] = useState<string>(
    settings.onDeviceModelId || DEFAULT_ON_DEVICE_MODEL_ID
  );
  const [cachedPacks, setCachedPacks] = useState<Record<string, boolean>>({});
  const [downloadingPack, setDownloadingPack] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStatusText, setDownloadStatusText] = useState('');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [loadedOnDeviceId, setLoadedOnDeviceId] = useState<string | null>(() =>
    getLoadedOnDeviceModelId()
  );

  useEffect(() => {
    if (!isOpen) return;
    setLoadedOnDeviceId(getLoadedOnDeviceModelId());
    void Promise.all(
      ON_DEVICE_AI_PACKS.map(async (p) => [p.id, await isOnDevicePackCached(p.id)] as const)
    ).then((entries) => {
      const map: Record<string, boolean> = {};
      for (const [id, ok] of entries) map[id] = ok;
      setCachedPacks(map);
    });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isDeveloper) return;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setServerHealth(d))
      .catch(() => setServerHealth(null));
  }, [isOpen, isDeveloper]);

  if (!isOpen) return null;

  const lang = settings.lang;
  const isRtl = lang === 'ar';
  const ArrowIcon = isRtl ? ChevronLeft : ChevronRight;
  const currentCurrency = (budget.currency || 'PTS').toUpperCase();
  const webGpuAvailable = isWebGpuSupported();
  const isOnDeviceActive = settings.aiEngine === 'ondevice';

  const handleDownloadAndActivatePack = async (packId: string) => {
    setDownloadError(null);
    setDownloadingPack(true);
    setDownloadProgress(0);
    setSelectedPackId(packId);
    try {
      await loadOnDeviceModelPack(packId, (rep) => {
        setDownloadProgress(Math.round((rep.progress || 0) * 100));
        setDownloadStatusText(rep.text || '');
      });
      setLoadedOnDeviceId(packId);
      setCachedPacks((prev) => ({ ...prev, [packId]: true }));
      onUpdateSettings({ aiEngine: 'ondevice', onDeviceModelId: packId });
    } catch (err: unknown) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذّر تحميل الحزمة على الجهاز.'
            : 'Could not download on-device AI pack.'
      );
    } finally {
      setDownloadingPack(false);
    }
  };

  const handleExportDataset = () => {
    const count = downloadFineTuneJsonl({
      tasks,
      blocks,
      expenses,
      currency: currentCurrency,
    });
    setExportedCount(count);
    window.setTimeout(() => setExportedCount(null), 3500);
  };

  const handleExportFullBackup = () => {
    try {
      setBackupError(null);
      const json = gripStorage.exportFullBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `grip-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setBackupMessage(
        lang === 'ar'
          ? 'تم تحميل النسخة الاحتياطية الكاملة (JSON) ✓'
          : 'Full JSON backup downloaded ✓'
      );
      window.setTimeout(() => setBackupMessage(null), 3500);
    } catch {
      setBackupError(
        lang === 'ar' ? 'تعذّر إنشاء ملف النسخة الاحتياطية.' : 'Failed to create backup file.'
      );
    }
  };

  const handleImportFullBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError(null);
    setBackupMessage(null);
    try {
      const text = await file.text();
      const result = gripStorage.importFullBackupJson(text);
      if (!result.ok) {
        setBackupError(
          result.error ||
            (lang === 'ar'
              ? 'ملف النسخة الاحتياطية غير صالح — تأكد إنه ملف JSON من جريب.'
              : 'Invalid backup file — please select a valid Grip JSON backup.')
        );
        return;
      }
      setBackupMessage(
        lang === 'ar'
          ? `تم استعادة ${result.restoredCount} عنصر بنجاح ✓`
          : `Restored ${result.restoredCount} saved records ✓`
      );
      onBackupRestored?.();
    } catch {
      setBackupError(
        lang === 'ar'
          ? 'ملف النسخة الاحتياطية غير صالح — تأكد إنه ملف JSON من جريب.'
          : 'Invalid backup file — please select a valid Grip JSON backup.'
      );
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#13131C] border-t sm:border border-white/[0.08] shadow-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between border-b border-white/[0.06]">
          <h2 className="text-base font-bold text-white">
            {lang === 'ar' ? 'الإعدادات وأدوات جريب' : 'Settings & Grip Tools'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1B1B27] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* In-App Offline PWA Install Action (always shows guided steps if native prompt unavailable) */}
          <PWAInstallButton lang={lang} showFallbackGuide />

          {/* Google Account Sign-In Card */}
          <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.07] space-y-3">
            {user ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'G')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-white truncate">
                        {user.displayName || (lang === 'ar' ? 'حساب جوجل' : 'Google Account')}
                      </p>
                      {isDeveloper && (
                        <span className="px-2 py-0.5 rounded-md bg-[#2563EB]/25 border border-[#60A5FA]/40 text-[10px] font-bold text-[#60A5FA] shrink-0">
                          {lang === 'ar' ? 'مطور' : 'DEV'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onSignOutGoogle}
                  className="min-h-[36px] px-3 rounded-xl bg-[#13131C] hover:bg-[#242434] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'خروج' : 'Sign Out'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <p className="text-xs font-bold text-white">
                    {lang === 'ar' ? 'تسجيل الدخول بحساب جوجل' : 'Sign in with Google'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {lang === 'ar'
                      ? 'احفظ تفضيلاتك وعملتك وإعداداتك على حسابك في أي وقت.'
                      : 'Sync your preferences, currency, and profile securely.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={onSignInGoogle}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 dark:border-transparent shadow-sm text-slate-900 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {authLoading
                      ? lang === 'ar'
                        ? 'جاري تسجيل الدخول...'
                        : 'Signing in...'
                      : lang === 'ar'
                        ? 'تسجيل الدخول بحساب Google'
                        : 'Continue with Google'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Core Gripo User Tools */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-400">
              {lang === 'ar' ? 'أدوات جريب' : 'Grip Tools'}
            </p>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCoachHub(hasMemories ? 'reset' : 'memory');
              }}
              className="w-full p-3.5 rounded-2xl bg-[#1B1B27] hover:bg-[#242434] border border-white/[0.06] flex items-center justify-between gap-3 text-start cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#2563EB]/20 text-[#60A5FA] flex items-center justify-center shrink-0">
                  <Brain className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {lang === 'ar'
                      ? 'مركز التغيير والذاكرة (Dan Koe · المرآة)'
                      : 'Deep Coach & AI Memory Vault'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {hasMemories
                      ? lang === 'ar'
                        ? 'ذاكرتك محفوظة ✓ · افتح الجلسة أو التحليل'
                        : 'Memories loaded ✓ · Open coach or mirror'
                      : lang === 'ar'
                        ? 'ارفع ذاكرتك من Gemini / ChatGPT / Claude'
                        : 'Import memories from Gemini, ChatGPT, Claude'}
                  </p>
                </div>
              </div>
              <ArrowIcon className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Quick-Idea Persistent Top Notification Bar Toggle */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.06] flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-[#FFD600] shrink-0" />
                  <span className="truncate">
                    {lang === 'ar'
                      ? 'إشعار الأفكار السريعة الدائم فوق'
                      : 'Persistent Quick-Idea Notification'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400">
                  {lang === 'ar'
                    ? 'سجّل فكرتك بضغطة واحدة من فوق وجريب يفكرك بيها في أقرب وقت'
                    : 'Capture thoughts in 1 tap from the top bar & get reminded soon'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    quickIdeaNotifEnabled: !(settings.quickIdeaNotifEnabled ?? true),
                  })
                }
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  (settings.quickIdeaNotifEnabled ?? true)
                    ? 'bg-[#FFD600] text-[#0B0B10]'
                    : 'bg-[#13131C] text-slate-400 border border-white/10'
                }`}
              >
                {(settings.quickIdeaNotifEnabled ?? true)
                  ? lang === 'ar'
                    ? 'مفعّل'
                    : 'On'
                  : lang === 'ar'
                    ? 'متوقف'
                    : 'Off'}
              </button>
            </div>

            {/* Hands-Free Wake Word Toggle ("أهلاً جريب" / "Hi Grip") */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.06] flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-[#60A5FA] shrink-0" />
                  <span className="truncate">
                    {lang === 'ar'
                      ? 'نداء التشغيل الفوري («أهلاً جريب» / Hi Grip)'
                      : 'Hands-Free Wake Word (“Hi Grip” / «أهلاً جريب»)'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400">
                  {lang === 'ar'
                    ? 'قول "أهلاً جريب" أو "Hi Grip" والتطبيق مفتوح لبدء محادثة صوتية (يتطلب إنترنت وصلاحية ميكروفون)'
                    : 'Say "Hi Grip" while the app is open to start live voice (requires mic permission & internet)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    wakeWordEnabled: !(settings.wakeWordEnabled ?? false),
                  })
                }
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  (settings.wakeWordEnabled ?? false)
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#13131C] text-slate-400 border border-white/10'
                }`}
              >
                {(settings.wakeWordEnabled ?? false)
                  ? lang === 'ar'
                    ? 'مفعّل'
                    : 'On'
                  : lang === 'ar'
                    ? 'متوقف'
                    : 'Off'}
              </button>
            </div>

            {/* AI Engine Mode Selector (Gemini Cloud Hybrid / On-Device WebGPU / Instant Offline) */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-[#60A5FA]/30 space-y-2.5">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#60A5FA] shrink-0" />
                <span>{lang === 'ar' ? 'محرك الذكاء الاصطناعي' : 'AI Intelligence Mode'}</span>
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    {
                      id: 'gemini' as AiEngineMode,
                      title:
                        lang === 'ar'
                          ? 'ذكي هجين — Gemini + أوفلاين تلقائي (موصى به)'
                          : 'Hybrid Gemini Cloud + Auto Offline (Recommended)',
                      sub:
                        lang === 'ar'
                          ? 'تخطيط وتقسيم مهام ذكي وتحقق من الإنجاز ومحادثة أونلاين، مع استمرار العمل أوفلاين تلقائياً'
                          : 'Smart task planning, step chunking & completion check-ins online, with seamless offline fallback',
                    },
                    {
                      id: 'ondevice' as AiEngineMode,
                      title:
                        lang === 'ar'
                          ? 'حزمة على الجهاز (WebGPU محلي)'
                          : 'On-Device Neural Pack (Local WebGPU)',
                      sub:
                        lang === 'ar'
                          ? 'يشغّل نموذجاً محلياً على كارت الشاشة لو محمّل (مناسب للأجهزة القوية)'
                          : 'Runs downloaded local model on device GPU (best on high-RAM devices)',
                    },
                    {
                      id: 'offline' as AiEngineMode,
                      title:
                        lang === 'ar' ? 'الوضع الخفيف أوفلاين فقط' : 'Instant Offline-Only Mode',
                      sub:
                        lang === 'ar'
                          ? 'صفر إنترنت وصفر استهلاك رام — قواعد ذكية سريعة للمهام والميزانية'
                          : 'Zero network & zero RAM overhead — fast local dialect parser for tasks & budget',
                    },
                  ] as const
                ).map((mode) => {
                  const active = (settings.aiEngine || 'gemini') === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateSettings({ aiEngine: mode.id })}
                      className={`w-full p-2.5 rounded-xl border text-start transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2563EB]/20 border-[#60A5FA]/55 text-white'
                          : 'bg-[#13131C] border-white/[0.06] text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{mode.title}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{mode.sub}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full Backup & Restore (JSON) */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.07] space-y-2.5">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-[#00E676] shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'النسخ الاحتياطي والاستعادة الكاملة (JSON)'
                      : 'Full Local Backup & Restore (JSON)'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {lang === 'ar'
                    ? 'صدّر أو استعد مهامك وميزانيتك ونيّاتك وخرائط المذاكرة في ملف واحد.'
                    : 'Export or restore all tasks, ledger, study roadmaps, Why-Lock notes, and FX cache.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportFullBackup}
                  className="min-h-[40px] px-3 rounded-xl bg-[#13131C] hover:bg-[#242434] border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#00E676]" />
                  <span>{lang === 'ar' ? 'تصدير نسخة' : 'Export JSON'}</span>
                </button>
                <label className="min-h-[40px] px-3 rounded-xl bg-[#13131C] hover:bg-[#242434] border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>{lang === 'ar' ? 'استعادة نسخة' : 'Restore JSON'}</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleImportFullBackup(e)}
                    className="hidden"
                  />
                </label>
              </div>
              {backupMessage && (
                <p className="text-[11px] font-semibold text-[#00E676]">{backupMessage}</p>
              )}
              {backupError && (
                <p className="text-[11px] font-semibold text-[#FF7B29]">{backupError}</p>
              )}
            </div>

            {/* Standalone On-Device AI Pack (Optional Local Model on Device GPU) */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-[#00D86B]/30 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#00E676]/15 text-[#00E676] flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {lang === 'ar'
                        ? 'حزمة WebGPU المحلية (اختياري للأجهزة القوية)'
                        : 'Optional On-Device WebGPU Pack'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {lang === 'ar'
                        ? 'تنزيل نموذج محلي على كارت الشاشة — يُنصح بها على الكمبيوتر أو موبايل برامات عالية'
                        : 'Downloads a local model to GPU cache — recommended on desktop or high-RAM phones'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {ON_DEVICE_AI_PACKS.map((pack) => {
                  const isSelected = selectedPackId === pack.id;
                  const isCached = Boolean(cachedPacks[pack.id]);
                  const isLoaded = loadedOnDeviceId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={downloadingPack}
                      onClick={() => setSelectedPackId(pack.id)}
                      className={`w-full p-2.5 rounded-xl border text-start transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#00E676]/15 border-[#00E676]/50'
                          : 'bg-[#13131C] border-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {lang === 'ar' ? pack.nameAr : pack.nameEn}
                        </span>
                        <span className="text-[10px] font-mono-tabular font-bold text-[#00E676] shrink-0">
                          {isLoaded
                            ? lang === 'ar'
                              ? 'جاهز ✓'
                              : 'Loaded ✓'
                            : isCached
                              ? lang === 'ar'
                                ? 'محمّل ✓'
                                : 'Cached ✓'
                              : pack.sizeLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {lang === 'ar' ? pack.descAr : pack.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>

              {downloadingPack && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                    <span className="text-[#00E676] font-bold flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        {lang === 'ar' ? 'جاري تحميل الحزمة على جهازك...' : 'Downloading pack...'}
                      </span>
                    </span>
                    <span className="text-white font-bold">{downloadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#00E676] transition-all duration-200"
                      style={{ width: `${Math.max(4, downloadProgress)}%` }}
                    />
                  </div>
                  {downloadStatusText && (
                    <p className="text-[10px] text-slate-400 truncate">{downloadStatusText}</p>
                  )}
                </div>
              )}

              {downloadError && (
                <p className="text-[11px] font-semibold text-[#FF7B29]">{downloadError}</p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingPack || !webGpuAvailable}
                  onClick={() => void handleDownloadAndActivatePack(selectedPackId)}
                  className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#00E676] hover:brightness-105 disabled:opacity-50 text-[#0B0B10] text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  {downloadingPack ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isOnDeviceActive && loadedOnDeviceId === selectedPackId
                      ? lang === 'ar'
                        ? 'شغال مستقل على جهازك ✓'
                        : 'Running On-Device ✓'
                      : cachedPacks[selectedPackId]
                        ? lang === 'ar'
                          ? 'تشغيل الحزمة المحمّلة على جهازي'
                          : 'Activate Cached On-Device Pack'
                        : lang === 'ar'
                          ? 'تحميل وتشغيل الحزمة على جهازي'
                          : 'Download & Run On-Device'}
                  </span>
                </button>

                {isOnDeviceActive && loadedOnDeviceId && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ aiEngine: 'offline' })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#13131C] border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    {lang === 'ar' ? 'الوضع الخفيف السريع' : 'Lightweight Instant Mode'}
                  </button>
                )}
              </div>

              {!webGpuAvailable && (
                <p className="text-[11px] text-slate-400">
                  {lang === 'ar'
                    ? 'متصفحك الحالي مش مفعّل WebGPU — افتح جريب من Chrome أو Edge الحديث لتنزيل الحزمة على الجهاز.'
                    : 'Your browser does not expose WebGPU — open Grip in modern Chrome or Edge to run the local AI pack.'}
                </p>
              )}
            </div>

            {/* عزل السكرولينج وحماية الدوبامين */}
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.06] space-y-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#00E676]/15 text-[#00E676] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {lang === 'ar'
                        ? 'تفضيلات عزل السكرولينج (إعدادات الموبايل)'
                        : 'Scroll Isolation Preferences (Native Roadmap)'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {lang === 'ar'
                        ? 'ملاحظة شفافة: نسخة الويب (PWA) لا تستطيع قفل تطبيقات خارجية مثل TikTok أو Reels تلقائياً — هذه التفضيلات محفوظة لنسخة Android Native ومُحاكي التدريب بالداخل.'
                        : 'Web PWA note: browsers cannot block external apps like TikTok/Reels. Preferences here sync for the native Android companion & in-app preview.'}
                    </p>
                  </div>
                </div>

              <div className="space-y-1.5">
                {[
                  {
                    key: 'guardYoutubeShorts' as const,
                    label: lang === 'ar' ? 'عزل YouTube Shorts' : 'Isolate YouTube Shorts',
                  },
                  {
                    key: 'guardInstagramReels' as const,
                    label:
                      lang === 'ar'
                        ? 'عزل Instagram Reels (الشات مفتوح)'
                        : 'Isolate Instagram Reels (DMs open)',
                  },
                  {
                    key: 'guardTiktok' as const,
                    label: lang === 'ar' ? 'عزل سكرول TikTok' : 'Isolate TikTok Scroll',
                  },
                  {
                    key: 'autoPauseOnCalls' as const,
                    label:
                      lang === 'ar'
                        ? 'إخفاء البوب-أب وقت المكالمات و Zoom'
                        : 'Auto-hide during Calls & Zoom',
                  },
                ].map((item) => {
                  const active = Boolean(settings.shortFormGuard[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          shortFormGuard: {
                            ...settings.shortFormGuard,
                            [item.key]: !active,
                          },
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#13131C] border border-white/[0.05] flex items-center justify-between gap-2 text-start cursor-pointer"
                    >
                      <span className="text-xs text-slate-200 truncate">{item.label}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                          active
                            ? 'bg-[#00E676] text-[#0B0B10]'
                            : 'bg-[#1B1B27] text-slate-500'
                        }`}
                      >
                        {active
                          ? lang === 'ar'
                            ? 'مفعّل'
                            : 'On'
                          : lang === 'ar'
                            ? 'متوقف'
                            : 'Off'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isDeveloper && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenShortGuard();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#00E676]/15 hover:bg-[#00E676]/25 border border-[#00E676]/30 text-xs font-semibold text-[#00E676] flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>
                    {lang === 'ar'
                      ? 'جرّب عزل السكرولينج عملياً الآن (للمطور)'
                      : 'Test Scroll Isolation Live (Dev)'}
                  </span>
                  <ArrowIcon className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Appearance Theme Toggle */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              {settings.theme === 'dark' ? (
                <Moon className="w-4 h-4 text-[#60A5FA]" />
              ) : (
                <Sun className="w-4 h-4 text-[#FFD600]" />
              )}
              <span>{lang === 'ar' ? 'المظهر (Dark / Light Mode)' : 'Appearance Theme'}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['dark', 'light'] as AppTheme[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: mode })}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    settings.theme === mode
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#1B1B27] text-slate-400'
                  }`}
                >
                  {mode === 'dark' ? (
                    <Moon className="w-4 h-4 shrink-0" />
                  ) : (
                    <Sun className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {mode === 'dark'
                      ? lang === 'ar'
                        ? 'الوضع الليلي (Dark)'
                        : 'Dark Mode'
                      : lang === 'ar'
                        ? 'الوضع النهاري (Light)'
                        : 'Light Mode'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Bionic Reading Toggle */}
          <div className="p-4 rounded-2xl bg-[#1B1B27] flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[#60A5FA]" />
                <span>
                  {lang === 'ar' ? 'نمط القراءة Bionic (اختياري)' : 'Bionic Reading (Optional)'}
                </span>
              </p>
              <p className="text-[11px] text-slate-400">
                {lang === 'ar'
                  ? 'تغميق أول نص الكلمة — شغّله أو اقفله حسب راحة عينك'
                  : 'Bold first half of words — turn on or off for eye comfort'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ bionicReading: !settings.bionicReading })}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                settings.bionicReading
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#13131C] text-slate-400 border border-white/10'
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

          {/* Language Toggle */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Languages className="w-4 h-4 text-[#60A5FA]" />
              <span>{lang === 'ar' ? 'اللغة' : 'Language'}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['ar', 'en'] as AppLang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onUpdateSettings({ lang: code })}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    lang === code
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#1B1B27] text-slate-400'
                  }`}
                >
                  {code === 'ar' ? 'العربية' : 'English (LTR)'}
                </button>
              ))}
            </div>
          </div>

          {/* Global Budget Currency, Amount, Period Days & Focus Span */}
          <div className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.06] space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="set-currency" className="text-xs font-semibold text-slate-300 block">
                {lang === 'ar' ? 'العملة العالمية للميزانية' : 'Global Budget Currency'}
              </label>
              <select
                id="set-currency"
                value={currentCurrency}
                onChange={(e) => onUpdateBudget({ currency: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#13131C] border border-white/[0.08] text-xs font-semibold text-[#00E676] outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {lang === 'ar' ? c.labelAr : c.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <label htmlFor="set-budget" className="text-[11px] text-slate-400 block truncate">
                  {lang === 'ar' ? `المبلغ (${currentCurrency})` : `Amount (${currentCurrency})`}
                </label>
                <input
                  id="set-budget"
                  type="number"
                  min={0}
                  step={10}
                  value={budget.totalEgp}
                  onChange={(e) =>
                    onUpdateBudget({ totalEgp: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#13131C] border border-white/[0.08] font-mono-tabular font-bold text-xs text-[#00E676] outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-days" className="text-[11px] text-slate-400 block truncate">
                  {lang === 'ar' ? 'عدد الأيام' : 'Days'}
                </label>
                <input
                  id="set-days"
                  type="number"
                  min={1}
                  max={365}
                  value={budget.periodDays}
                  onChange={(e) =>
                    onUpdateBudget({ periodDays: Math.max(1, Number(e.target.value)) })
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#13131C] border border-white/[0.08] font-mono-tabular font-bold text-xs text-white outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="set-span" className="text-[11px] text-slate-400 block truncate">
                  {lang === 'ar' ? 'التركيز (د)' : 'Focus (m)'}
                </label>
                <input
                  id="set-span"
                  type="number"
                  min={10}
                  max={60}
                  step={5}
                  value={settings.focusSpanMin}
                  onChange={(e) =>
                    onUpdateSettings({ focusSpanMin: Math.max(10, Number(e.target.value)) })
                  }
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#13131C] border border-white/[0.08] font-mono-tabular font-bold text-xs text-[#60A5FA] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Mindset-First 2-Day Streak Grace Info */}
          <div className="p-4 rounded-2xl bg-[#1B1B27] border border-[#00E676]/25 space-y-1.5">
            <p className="text-xs font-bold text-[#00E676] flex items-center gap-1.5">
              <Shield className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'حماية الـ Streak (سماح يومين راحة)'
                  : '2-Day Mindset Streak Grace'}
              </span>
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {lang === 'ar'
                ? 'إحنا بنبني عقلية مش مجرد أرقام: لو كسرت يوم أو يومين براحتك، الـ Streak بتاعك بيفضل زي ما هو وتقدر ترجع تكمل في أي وقت.'
                : 'We build mindset, not fragile streaks: miss 1 or 2 days freely and your streak stays fully protected when you return.'}
            </p>
          </div>

          {/* Owner-only delegated admin management; backend independently enforces Owner authorization. */}
          {isOwner && <OwnerAdminConsole lang={lang} />}

          {/* Admin-only panel; visibility comes from backend-verified membership permissions. */}
          {isDeveloper && (
            <div className="pt-3 border-t border-[#60A5FA]/25 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#60A5FA] flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'أدوات المطور فقط (Developer Console)'
                      : 'Developer-Only Controls'}
                  </span>
                </p>
              </div>

              {/* AI Engine Switcher (Standalone On-Device vs Self-Hosted Open-Source vs Lightweight Instant) */}
              <div className="p-4 rounded-2xl bg-[#1B1B27] border border-[#60A5FA]/25 space-y-3">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-[#60A5FA]" />
                  <span>
                    {lang === 'ar' ? 'محرك جريب المستقل (AI Engine)' : 'Standalone AI Engine Router'}
                  </span>
                </p>

                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      {
                        id: 'gemini' as AiEngineMode,
                        title:
                          lang === 'ar'
                            ? 'Gemini السحابي + أوفلاين هجين (افتراضي)'
                            : 'Gemini Cloud + Offline Hybrid (Default)',
                        sub: serverHealth?.aiConfigured
                          ? lang === 'ar'
                            ? 'متصل بمحرك Gemini على السيرفر ✓'
                            : 'Connected to server-side Gemini ✓'
                          : lang === 'ar'
                            ? 'يستخدم السيرفر أونلاين مع رجوع تلقائي للمحرك المحلي'
                            : 'Uses server-side Gemini online with automatic local fallback',
                      },
                      {
                        id: 'ondevice' as AiEngineMode,
                        title:
                          lang === 'ar'
                            ? 'حزمة WebGPU المحلية على الجهاز'
                            : 'On-Device WebGPU Local Pack',
                        sub:
                          lang === 'ar'
                            ? 'يستخدم الحزمة العصبية WebGPU لو محمّلة + أوفلاين'
                            : 'Uses WebGPU neural pack when cached + offline fallback',
                      },
                      {
                        id: 'opensource' as AiEngineMode,
                        title:
                          lang === 'ar'
                            ? `Open-Source Self-Hosted (${serverHealth?.openSourceModel || 'gemma3:4b'})`
                            : `Open-Source Self-Hosted (${serverHealth?.openSourceModel || 'gemma3:4b'})`,
                        sub: serverHealth?.openSourceConfigured
                          ? lang === 'ar'
                            ? 'متصل بسيرفر الموديل المفتوح المصدر ✓'
                            : 'Connected to Open-Source server ✓'
                          : lang === 'ar'
                            ? 'اربط OPENSOURCE_LLM_URL لتشغيل سيرفر خاص (مع رجوع تلقائي للمحرك المحلي)'
                            : 'Set OPENSOURCE_LLM_URL for a self-hosted server (auto-falls back locally)',
                      },
                      {
                        id: 'offline' as AiEngineMode,
                        title:
                          lang === 'ar' ? 'الوضع الخفيف السريع (بدون نت)' : 'Lightweight Instant Offline',
                        sub:
                          lang === 'ar'
                            ? 'رد فوري بلهجتك بدون تحميل موديل أو نت — مثالي للأجهزة الضعيفة'
                            : 'Instant dialect replies with zero download & zero network needed',
                      },
                    ] as const
                  ).map((eng) => {
                    const active = (settings.aiEngine || 'gemini') === eng.id;
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => onUpdateDeveloperAiEngine(eng.id)}
                        className={`w-full p-2.5 rounded-xl border text-start transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2563EB]/20 border-[#60A5FA]/50 text-[#1D4ED8] dark:text-white'
                            : 'bg-[#13131C] border-white/[0.05] text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{eng.title}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{eng.sub}</p>
                      </button>
                    );
                  })}
                </div>

                {/* 1-Click Fine-Tuning Dataset JSONL Export */}
                <button
                  type="button"
                  onClick={handleExportDataset}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {exportedCount !== null ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {lang === 'ar'
                          ? `تم تحميل ملف التدريب (${exportedCount} مثال JSONL) ✓`
                          : `Downloaded Training Dataset (${exportedCount} JSONL examples) ✓`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>
                        {lang === 'ar'
                          ? 'تحميل ملف تدريب الموديل المفتوح المصدر (JSONL)'
                          : 'Export Open-Source Fine-Tuning Dataset (JSONL)'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={onReplayOnboarding}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#1B1B27] hover:bg-[#242434] border border-[#60A5FA]/25 text-[#60A5FA] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {lang === 'ar' ? 'إعادة تشغيل شاشة البداية (للاختبار)' : 'Replay Onboarding (Dev)'}
                </span>
              </button>

              <button
                type="button"
                onClick={onResetDemoData}
                className="w-full min-h-[42px] px-4 rounded-2xl hover:bg-[#1B1B27] text-slate-400 hover:text-slate-200 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ar' ? 'استعادة البيانات التجريبية (للمطور)' : 'Restore Starter Demo Data'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
