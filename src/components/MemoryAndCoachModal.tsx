import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AiEngineMode,
  AppLang,
  buildCombinedGripMemory,
  ChatTurn,
  GripoMood,
  LifeResetBlueprint,
  MirrorAnalysisReport,
  UNIVERSAL_MEMORY_EXPORT_PROMPT,
  UserMemoryVault,
} from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { runStandaloneLifeReset, runStandaloneMirrorAnalysis } from '../services/gripLocalBrain';
import {
  Brain,
  Check,
  Compass,
  Copy,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';

type CoachTab = 'memory' | 'reset' | 'mirror';

interface MemoryAndCoachModalProps {
  isOpen: boolean;
  initialTab?: CoachTab;
  lang: AppLang;
  aiEngine: AiEngineMode;
  bionicReading: boolean;
  memory: UserMemoryVault;
  resetChat: ChatTurn[];
  blueprint: LifeResetBlueprint;
  mirrorReport: MirrorAnalysisReport | null;
  behavioralContext: Record<string, unknown>;
  onClose: () => void;
  onSaveMemory: (rawMemories: string) => void;
  onSaveConsciousness?: (consciousnessSummary: string) => void;
  onUpdateResetState: (chat: ChatTurn[], blueprint: LifeResetBlueprint) => void;
  onSaveMirrorReport: (report: MirrorAnalysisReport) => void;
  onConvertLeversToTasks: (levers: string[]) => void;
}

export const MemoryAndCoachModal: React.FC<MemoryAndCoachModalProps> = ({
  isOpen,
  initialTab = 'memory',
  lang,
  aiEngine,
  bionicReading,
  memory,
  resetChat,
  blueprint,
  mirrorReport,
  behavioralContext,
  onClose,
  onSaveMemory,
  onSaveConsciousness,
  onUpdateResetState,
  onSaveMirrorReport,
  onConvertLeversToTasks,
}) => {
  const isRtl = lang === 'ar';
  const [tab, setTab] = useState<CoachTab>(initialTab);

  // Memory Vault state
  const [memoryDraft, setMemoryDraft] = useState(memory.rawMemories);
  const [consciousnessDraft, setConsciousnessDraft] = useState(memory.consciousnessSummary || '');
  const [consciousnessSavedFlash, setConsciousnessSavedFlash] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [memorySavedFlash, setMemorySavedFlash] = useState(false);
  const memFileInputRef = useRef<HTMLInputElement | null>(null);

  // Dan Koe Reset Coach state
  const [resetInput, setResetInput] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMood, setResetMood] = useState<GripoMood>('reading');
  const [resetError, setResetError] = useState<string | null>(null);
  const resetEndRef = useRef<HTMLDivElement | null>(null);

  // 5-Part Strategic Mirror state
  const [mirrorLoading, setMirrorLoading] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [mirrorExtraAnswers, setMirrorExtraAnswers] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setMemoryDraft(memory.rawMemories);
      setConsciousnessDraft(memory.consciousnessSummary || '');
    }
  }, [isOpen, initialTab, memory.rawMemories, memory.consciousnessSummary]);

  useEffect(() => {
    resetEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [resetChat, tab]);

  if (!isOpen) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(UNIVERSAL_MEMORY_EXPORT_PROMPT);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2400);
    } catch {
      // Fallback selection
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2400);
    }
  };

  const handleMemoryFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      setMemoryDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n---\n${text.trim()}` : text.trim()));
    } catch {
      // ignore
    }
  };

  const handleSaveMemoryClick = () => {
    onSaveMemory(memoryDraft.trim());
    setMemorySavedFlash(true);
    window.setTimeout(() => setMemorySavedFlash(false), 2400);
  };

  const runResetTurn = async (options: { isStart?: boolean; message?: string }) => {
    const userMsg = (options.message || '').trim();
    if (!options.isStart && !userMsg) return;

    setResetError(null);
    setResetLoading(true);

    const nextHistory: ChatTurn[] = options.isStart
      ? []
      : [
          ...resetChat,
          {
            id: `ru-${Date.now()}`,
            role: 'user',
            text: userMsg,
            timestamp: new Date().toISOString(),
          },
        ];

    if (!options.isStart) {
      setResetInput('');
      onUpdateResetState(nextHistory, blueprint);
    }

    try {
      const data = await runStandaloneLifeReset({
        isStart: Boolean(options.isStart),
        userMessage: userMsg,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        userMemory: buildCombinedGripMemory(memory),
        currentStage: options.isStart ? 1 : blueprint.stage,
        lang,
        aiEngine,
      });

      const nextStage =
        data.stage === 2 ? 2 : data.stage === 3 ? 3 : options.isStart ? 1 : blueprint.stage;

      const updatedBlueprint: LifeResetBlueprint = {
        stage: nextStage,
        antiVision: data.blueprintUpdate?.antiVision || blueprint.antiVision,
        vision: data.blueprintUpdate?.vision || blueprint.vision,
        oneYearGoal: data.blueprintUpdate?.oneYearGoal || blueprint.oneYearGoal,
        oneMonthProject: data.blueprintUpdate?.oneMonthProject || blueprint.oneMonthProject,
        dailyLevers:
          data.blueprintUpdate?.dailyLevers && data.blueprintUpdate.dailyLevers.length > 0
            ? data.blueprintUpdate.dailyLevers
            : blueprint.dailyLevers,
        constraints:
          data.blueprintUpdate?.constraints && data.blueprintUpdate.constraints.length > 0
            ? data.blueprintUpdate.constraints
            : blueprint.constraints,
      };

      const updatedChat: ChatTurn[] = [
        ...nextHistory,
        {
          id: `rg-${Date.now()}`,
          role: 'gripo',
          text: data.reply,
          mood: data.mood || 'reading',
          timestamp: new Date().toISOString(),
        },
      ];

      setResetMood(data.mood || 'reading');
      onUpdateResetState(updatedChat, updatedBlueprint);
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : 'حدث خطأ أثناء تشغيل جلسة التغيير.');
    } finally {
      setResetLoading(false);
    }
  };

  const runMirrorAnalysis = async () => {
    setMirrorError(null);
    setMirrorLoading(true);
    try {
      const reportData = await runStandaloneMirrorAnalysis({
        userMemory: buildCombinedGripMemory(memory),
        extraAnswers: mirrorExtraAnswers.trim(),
        context: behavioralContext,
        lang,
        aiEngine,
      });

      onSaveMirrorReport({
        ...reportData,
        generatedAt: new Date().toISOString(),
      });
      setMirrorExtraAnswers('');
    } catch (err: unknown) {
      setMirrorError(err instanceof Error ? err.message : 'فشل التحليل.');
    } finally {
      setMirrorLoading(false);
    }
  };

  const hasBlueprintData = Boolean(
    blueprint.antiVision ||
      blueprint.vision ||
      blueprint.oneYearGoal ||
      blueprint.oneMonthProject ||
      blueprint.dailyLevers.length > 0
  );

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="w-full max-w-3xl rounded-t-3xl sm:rounded-3xl bg-[#13131C] border-t sm:border border-white/[0.08] shadow-2xl h-[92vh] sm:h-[86vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <GripoMascot
              mood={tab === 'reset' ? resetMood : tab === 'mirror' ? 'lightbulb' : 'excited'}
              size={46}
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">
                {lang === 'ar'
                  ? 'مركز التغيير العميق وذاكرة جريب'
                  : 'Grip Deep Coach & AI Memory Vault'}
              </h2>
              <p className="text-xs text-[#C4B5FD] truncate">
                {lang === 'ar'
                  ? 'ارفع ذاكرتك من كل حسابات الـ AI + جلسة Dan Koe + المرآة الذكية'
                  : 'Import AI Memories · Dan Koe 1-Day Reset · 5-Part Strategic Mirror'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close coach hub"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1B1B27] text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Segmented Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-white/[0.05] flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            {
              key: 'memory' as CoachTab,
              icon: Brain,
              label: lang === 'ar' ? '1. رفع الذاكرة (Upload Memories)' : '1. Upload Memories',
            },
            {
              key: 'reset' as CoachTab,
              icon: Compass,
              label: lang === 'ar' ? '2. إعادة ضبط حياتك (Dan Koe)' : '2. Life Reset (Dan Koe)',
            },
            {
              key: 'mirror' as CoachTab,
              icon: UserCheck,
              label: lang === 'ar' ? '3. المرآة الذكية (5 أجزاء)' : '3. Strategic Mirror (5 Parts)',
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6D28D9] text-white'
                    : 'bg-[#1B1B27] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: GRIP LIVING CONSCIOUSNESS + UPLOAD MEMORIES FROM ALL AI ACCOUNTS */}
        {tab === 'memory' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Section A: Grip's Auto-Distilled Living Consciousness */}
            <div className="p-4 rounded-2xl bg-[#6D28D9]/12 border border-[#8B5CF6]/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                  <p className="text-sm font-bold text-white">
                    {lang === 'ar'
                      ? 'وعي جريب الحي (الذاكرة التلقائية من محادثاتك)'
                      : "Grip's Living Consciousness (Auto-Distilled)"}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#C4B5FD] font-mono-tabular">
                  {lang === 'ar'
                    ? `${memory.distilledSessionsCount || 0} جلسة ملخّصة`
                    : `${memory.distilledSessionsCount || 0} distilled session(s)`}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <BionicText
                  text={
                    lang === 'ar'
                      ? 'جريب لا يخزّن الشات الخام للأبد. قبل ما أي محادثة تتحذف تلقائياً (أو لما تضغط «تلخيص وحذف الشات»)، جريب بيلخّص أهم أنماطك وأهدافك ومحفزاتك هنا عشان يبني وعي شريك حقيقي فاهمك.'
                      : 'Grip does not hoard raw chat logs forever. Before chats auto-delete (or when you tap "Distill & Clear"), Grip synthesizes your patterns, goals, and triggers into this living partner memory.'
                  }
                  enabled={bionicReading}
                />
              </p>
              <textarea
                rows={4}
                value={consciousnessDraft}
                onChange={(e) => setConsciousnessDraft(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'هيتكوّن هنا تلقائياً ملخص مفصّل لوعي جريب عنك بعد أول جلسة شات تخلصها...'
                    : 'Grip’s detailed living partner profile will build here automatically after your first distilled chat session...'
                }
                className="w-full p-3.5 rounded-xl bg-[#0B0B10] border border-white/[0.08] focus:border-[#8B5CF6] text-xs text-slate-200 placeholder:text-slate-500 outline-none leading-relaxed"
              />
              {onSaveConsciousness && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    {memory.lastDistilledAt
                      ? lang === 'ar'
                        ? `آخر تحديث للوعي: ${new Date(memory.lastDistilledAt).toLocaleDateString('ar-EG')}`
                        : `Last distilled: ${new Date(memory.lastDistilledAt).toLocaleDateString('en-US')}`
                      : lang === 'ar'
                        ? 'يُحدّث تلقائياً قبل حذف كل شات'
                        : 'Updates automatically before chat deletion'}
                  </span>
                  <div className="flex items-center gap-2">
                    {consciousnessDraft.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setConsciousnessDraft('');
                          onSaveConsciousness('');
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-300 cursor-pointer"
                      >
                        {lang === 'ar' ? 'تصفير الوعي' : 'Clear'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onSaveConsciousness(consciousnessDraft.trim());
                        setConsciousnessSavedFlash(true);
                        window.setTimeout(() => setConsciousnessSavedFlash(false), 2200);
                      }}
                      className="min-h-[34px] px-3.5 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {consciousnessSavedFlash
                          ? lang === 'ar'
                            ? 'تم التحديث ✓'
                            : 'Updated ✓'
                          : lang === 'ar'
                            ? 'حفظ تعديل الوعي'
                            : 'Save Consciousness'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Section B: Universal AI Memory Import (Gemini / ChatGPT / Claude / Grok / Kimi) */}
            <div className="grip-inset rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">
                  {lang === 'ar'
                    ? 'استيراد ذاكرتك من أي AI تاني: انسخ البرومبت ده وابعته لحساباتك (Gemini / ChatGPT / Claude / Grok / Kimi)'
                    : 'Import from any AI: Copy this prompt & send it to Gemini, ChatGPT, Claude, Grok, or Kimi'}
                </p>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="min-h-[40px] px-4 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedPrompt
                      ? lang === 'ar'
                        ? 'تم النسخ ✓'
                        : 'Copied ✓'
                      : lang === 'ar'
                        ? 'نسخ برومبت استخراج الذاكرة'
                        : 'Copy Memory Prompt'}
                  </span>
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-[#0B0B10] border border-white/[0.06] text-xs text-slate-300 whitespace-pre-wrap leading-relaxed font-sans max-h-44 overflow-y-auto">
                {UNIVERSAL_MEMORY_EXPORT_PROMPT}
              </pre>
              <p className="text-xs text-slate-400 leading-relaxed">
                <BionicText
                  text={
                    lang === 'ar'
                      ? 'جمّع ردود كل شات وحساب عندك في Note واحدة على موبايلك، وبعدين اعملها Paste هنا أو ارفع ملف الـ Note، وجريب هيفهمك كأنه عارفك من سنين!'
                      : 'Collect the replies from every AI account into one Note, then paste or upload it below so Grip knows your entire profile instantly.'
                  }
                  enabled={bionicReading}
                />
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="memory-paste-box" className="text-sm font-bold text-white">
                  {lang === 'ar'
                    ? 'الخطوة الثانية: الصق الـ Note أو ارفع ملف الذاكرة (Upload Memories)'
                    : 'Step 2: Paste your combined Note or upload a file'}
                </label>
                <button
                  type="button"
                  onClick={() => memFileInputRef.current?.click()}
                  className="min-h-[38px] px-3 rounded-xl bg-[#1B1B27] hover:bg-[#242434] text-xs font-semibold text-[#C4B5FD] flex items-center gap-1.5 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'ارفع ملف .txt / .md' : 'Upload .txt / .md'}</span>
                </button>
                <input
                  ref={memFileInputRef}
                  type="file"
                  accept=".txt,.md,.text,text/plain"
                  onChange={handleMemoryFileUpload}
                  className="hidden"
                />
              </div>

              <textarea
                id="memory-paste-box"
                rows={7}
                value={memoryDraft}
                onChange={(e) => setMemoryDraft(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'الصق هنا كل الذاكرة اللي نسختها من Gemini / ChatGPT / Claude / Grok...'
                    : 'Paste your combined AI memories from Gemini, ChatGPT, Claude, Grok...'
                }
                className="w-full p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.08] focus:border-[#8B5CF6] text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-400 font-mono-tabular">
                  {memoryDraft.trim().length > 0
                    ? lang === 'ar'
                      ? `${memoryDraft.trim().length} حرف جاهز في ذاكرة جريب`
                      : `${memoryDraft.trim().length} chars in memory vault`
                    : lang === 'ar'
                      ? 'الذاكرة فاضية لسه'
                      : 'No memories imported yet'}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveMemoryClick}
                    className="min-h-[46px] px-5 rounded-2xl bg-[#34D399] hover:bg-[#10B981] text-[#0B0B10] text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {memorySavedFlash
                        ? lang === 'ar'
                          ? 'تم حفظ الذاكرة في دماغ جريب ✓'
                          : 'Saved to Grip Brain ✓'
                        : lang === 'ar'
                          ? 'حفظ الذاكرة في جريب'
                          : 'Save Memories'}
                    </span>
                  </button>
                  {memoryDraft.trim().length > 20 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveMemory(memoryDraft.trim());
                        setTab('mirror');
                      }}
                      className="min-h-[46px] px-4 rounded-2xl bg-[#6D28D9] text-white text-xs font-semibold cursor-pointer"
                    >
                      {lang === 'ar' ? 'حلّل شخصيتي الآن ←' : 'Analyze Me Now →'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DAN KOE 3-STAGE LIFE RESET COACH */}
        {tab === 'reset' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Stage Progress Bar */}
            <div className="px-5 py-2.5 bg-[#0B0B10]/50 border-b border-white/[0.05] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {[
                  { s: 1, label: '1. الواقع والـ Anti-Vision' },
                  { s: 2, label: '2. كسر الطيار الآلي' },
                  { s: 3, label: '3. الهوية الجديدة (6 مكونات)' },
                ].map((st) => (
                  <span
                    key={st.s}
                    className={`whitespace-nowrap font-semibold ${
                      blueprint.stage === st.s
                        ? 'text-[#C4B5FD]'
                        : blueprint.stage > st.s
                          ? 'text-[#34D399]'
                          : 'text-slate-500'
                    }`}
                  >
                    {st.label}
                  </span>
                ))}
              </div>
              {resetChat.length > 0 && (
                <button
                  type="button"
                  onClick={() => runResetTurn({ isStart: true })}
                  className="text-slate-400 hover:text-white flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'بدء من جديد' : 'Restart'}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {resetChat.length === 0 ? (
                <div className="my-auto py-8 flex flex-col items-center text-center space-y-5 max-w-md mx-auto">
                  <GripoMascot mood="reading" size={112} />
                  <div className="space-y-2">
                    <h3 className="text-xl font-bold text-white">
                      {lang === 'ar'
                        ? 'جلسة إعادة ضبط حياتك في يوم واحد (Dan Koe)'
                        : '1-Day Life Reset Protocol (Dan Koe)'}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      <BionicText
                        text="جلسة صريحة وعميقة بدون مجاملات سطحية: هنكشف الرؤية المضادة (Anti-Vision)، ونفهم أنت بتهرب من إيه لما بتسوّف، ونبني خطة هويتك الجديدة من 6 مكونات عملية. جريب هيسألك سؤال أو اتنين بس في كل مرة."
                        enabled={bionicReading}
                      />
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={resetLoading}
                    onClick={() => runResetTurn({ isStart: true })}
                    className="min-h-[52px] px-7 rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
                  >
                    {resetLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>{lang === 'ar' ? 'أنا جاهز للتغيير — ابدأ الجلسة' : "I'm Ready — Start Session"}</span>
                  </button>
                </div>
              ) : (
                <>
                  {resetChat.map((turn) => (
                    <div
                      key={turn.id}
                      className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          turn.role === 'user'
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-[#1B1B27] border border-white/[0.06] text-slate-100'
                        }`}
                      >
                        <BionicText
                          text={turn.text}
                          enabled={bionicReading && turn.role === 'gripo'}
                        />
                      </div>
                    </div>
                  ))}

                  {/* Live 6-Component Blueprint Summary if unlocked */}
                  {hasBlueprintData && (
                    <div className="p-4 rounded-2xl bg-[#0B0B10] border border-[#8B5CF6]/35 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#C4B5FD]">
                          خريطة هويتك الجديدة (6 مكونات Dan Koe)
                        </p>
                        {blueprint.dailyLevers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onConvertLeversToTasks(blueprint.dailyLevers)}
                            className="min-h-[34px] px-3 rounded-xl bg-[#34D399] text-[#0B0B10] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>أضف الرافعات كمهام يومية</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        {blueprint.antiVision && (
                          <div className="p-3 rounded-xl bg-[#13131C]">
                            <p className="text-[#FB923C] font-semibold mb-1">الرؤية المضادة (Anti-Vision)</p>
                            <p className="text-slate-200">{blueprint.antiVision}</p>
                          </div>
                        )}
                        {blueprint.vision && (
                          <div className="p-3 rounded-xl bg-[#13131C]">
                            <p className="text-[#34D399] font-semibold mb-1">الرؤية المثالية (Vision)</p>
                            <p className="text-slate-200">{blueprint.vision}</p>
                          </div>
                        )}
                        {blueprint.oneYearGoal && (
                          <div className="p-3 rounded-xl bg-[#13131C]">
                            <p className="text-[#60A5FA] font-semibold mb-1">هدف السنة</p>
                            <p className="text-slate-200">{blueprint.oneYearGoal}</p>
                          </div>
                        )}
                        {blueprint.oneMonthProject && (
                          <div className="p-3 rounded-xl bg-[#13131C]">
                            <p className="text-[#C4B5FD] font-semibold mb-1">مشروع الشهر</p>
                            <p className="text-slate-200">{blueprint.oneMonthProject}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {resetLoading && (
                    <div className="flex items-center gap-2 text-xs text-[#C4B5FD]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جريب بيحلل إجابتك بعمق...</span>
                    </div>
                  )}

                  {resetError && (
                    <p className="text-xs text-[#FACC15] p-3 rounded-xl bg-[#1B1B27]">{resetError}</p>
                  )}

                  <div ref={resetEndRef} />
                </>
              )}
            </div>

            {resetChat.length > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runResetTurn({ message: resetInput });
                }}
                className="p-4 border-t border-white/[0.06] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={resetInput}
                  onChange={(e) => setResetInput(e.target.value)}
                  placeholder="جاوب بصراحة تامة هنا..."
                  className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#1B1B27] border border-white/[0.08] focus:border-[#8B5CF6] text-sm text-white placeholder:text-slate-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={resetLoading || !resetInput.trim()}
                  className="min-h-[48px] min-w-[48px] rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] disabled:opacity-35 text-white flex items-center justify-center cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        )}

        {/* TAB 3: 5-PART STRATEGIC MIRROR ANALYSIS */}
        {tab === 'mirror' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {!mirrorReport ? (
              <div className="py-10 flex flex-col items-center text-center space-y-5 max-w-md mx-auto">
                <GripoMascot mood="lightbulb" size={112} />
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-white">
                    المرآة الذكية — تحليل شخصيتك بصراحة تامة (5 أجزاء)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    <BionicText
                      text={
                        memory.rawMemories
                          ? 'جريب قرأ ذاكرتك المرفوعة + سلوكياتك في التطبيق (المذاكرة، التسويف، المصاريف) وجاهز يديك تحليل متفصل عليك بدون مجاملات فارغة.'
                          : 'ارفع ذاكرتك في التبويب الأول عشان التحليل يكون أدق 100%، أو ابدأ التحليل دلوقتي بناءً على بياناتك الحالية.'
                      }
                      enabled={bionicReading}
                    />
                  </p>
                </div>

                {mirrorError && (
                  <p className="text-xs text-[#FACC15] p-3 rounded-xl bg-[#1B1B27] w-full">
                    {mirrorError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={mirrorLoading}
                  onClick={runMirrorAnalysis}
                  className="min-h-[52px] px-7 rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
                >
                  {mirrorLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserCheck className="w-4 h-4" />
                  )}
                  <span>{mirrorLoading ? 'جاري التحليل الصريح...' : 'اعمل تحليل المرآة الذكية الآن'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#C4B5FD]">تحليلك الشخصي الصريح (5 أجزاء)</h3>
                  <button
                    type="button"
                    disabled={mirrorLoading}
                    onClick={runMirrorAnalysis}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#1B1B27] text-xs font-semibold text-[#C4B5FD] flex items-center gap-1.5 cursor-pointer"
                  >
                    {mirrorLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>تحديث التحليل</span>
                  </button>
                </div>

                {[
                  {
                    title: '1. نقاط قوتك الحقيقية (My Unfair Advantages)',
                    color: '#34D399',
                    body: mirrorReport.unfairAdvantages,
                  },
                  {
                    title: '2. نقاط ضعفك والنقاط العمياء (Blind Spots & Energy Leaks)',
                    color: '#FB923C',
                    body: mirrorReport.blindSpots,
                  },
                  {
                    title: '3. أهم 3 مشاكل محتاجة علاج فوري (الجذور مش الأعراض)',
                    color: '#FACC15',
                    body: mirrorReport.rootIssues,
                  },
                  {
                    title: '4. خطة عملية للعلاج والحماية من التشتت',
                    color: '#8B5CF6',
                    body: mirrorReport.actionPlan,
                  },
                  {
                    title: '5. خريطة توازن حياتك بدون احتراق (Burnout)',
                    color: '#60A5FA',
                    body: mirrorReport.lifeBalanceMap,
                  },
                ].map((sec) => (
                  <div
                    key={sec.title}
                    className="p-4 rounded-2xl bg-[#1B1B27] border border-white/[0.06] space-y-2"
                  >
                    <h4 className="text-xs sm:text-sm font-bold" style={{ color: sec.color }}>
                      {sec.title}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      <BionicText text={sec.body} enabled={bionicReading} />
                    </p>
                  </div>
                ))}

                {/* 3 Deep Follow-Up Questions to sharpen to 100% */}
                {mirrorReport.deepQuestions?.length > 0 && (
                  <div className="p-4 rounded-2xl bg-[#0B0B10] border border-[#C4B5FD]/30 space-y-3">
                    <h4 className="text-xs sm:text-sm font-bold text-[#C4B5FD]">
                      3 أسئلة عميقة تخلي التحليل أدق بنسبة 100%:
                    </h4>
                    <ol className="space-y-2 list-decimal list-inside text-xs sm:text-sm text-slate-200">
                      {mirrorReport.deepQuestions.map((q, i) => (
                        <li key={i} className="leading-relaxed">
                          <BionicText text={q} enabled={bionicReading} />
                        </li>
                      ))}
                    </ol>
                    <textarea
                      rows={3}
                      value={mirrorExtraAnswers}
                      onChange={(e) => setMirrorExtraAnswers(e.target.value)}
                      placeholder="جاوب على الـ 3 أسئلة هنا واضغط تحديث التحليل لدقة 100%..."
                      className="w-full p-3.5 rounded-xl bg-[#1B1B27] border border-white/[0.08] text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
                    />
                    <button
                      type="button"
                      disabled={mirrorLoading || !mirrorExtraAnswers.trim()}
                      onClick={runMirrorAnalysis}
                      className="min-h-[44px] px-5 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      {mirrorLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>تعميق التحليل بإجاباتي</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
