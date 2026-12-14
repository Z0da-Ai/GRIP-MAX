import React, { useEffect, useRef, useState } from 'react';
import {
  AiEngineMode,
  AppLang,
  ChatTurn,
  CourseCheckpoint,
  GripoAgentResponse,
  LectureAnalysis,
  MedicalCourseRoadmap,
} from '../types/grip';
import { runStandaloneGripAgent } from '../services/gripLocalBrain';
import {
  analyzeMedicalCourseFiles,
  formatMinutesAsHoursLabel,
} from '../services/medicalCoursePlanner';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { CourseRoadmapCard } from './CourseRoadmapCard';
import {
  ArrowUp,
  AudioLines,
  BookOpen,
  Brain,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type WorkspaceTabId = 'chat' | 'tasks_calendar' | 'budget' | 'momentum' | 'ideas';

interface GripChatWorkspaceProps {
  lang: AppLang;
  isLight: boolean;
  userName?: string | null;
  aiEngine: AiEngineMode;
  onDeviceModelId?: string;
  currency: string;
  bionicReading: boolean;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  chatHistory: ChatTurn[];
  roadmaps: MedicalCourseRoadmap[];
  contextSummary: Record<string, unknown>;
  userMemory: string;
  onAppendChatTurns: (turns: ChatTurn[]) => void;
  onApplyAgentResponse: (userText: string, data: GripoAgentResponse) => void;
  onAddRoadmap: (roadmap: MedicalCourseRoadmap) => void;
  onDeleteRoadmap: (roadmapId: string) => void;
  onCompleteCheckpoint: (
    roadmapId: string,
    lectureId: string,
    checkpointId: string,
    recallAnswer: string,
    pacing: 'faster' | 'as_expected' | 'harder'
  ) => void;
  onStartCheckpointFocus: (lecture: LectureAnalysis, checkpoint: CourseCheckpoint) => void;
  onSendLectureToTasks: (lecture: LectureAnalysis) => void;
  onOpenLiveVoice: () => void;
  isDistillingChat?: boolean;
  distilledSessionsCount?: number;
  onDistillAndClearChat: () => Promise<void> | void;
  onOpenMemoryVault: () => void;
}

export const GripChatWorkspace: React.FC<GripChatWorkspaceProps> = ({
  lang,
  isLight,
  userName,
  aiEngine,
  onDeviceModelId,
  currency,
  bionicReading,
  activeTab,
  onSelectTab,
  chatHistory,
  roadmaps,
  contextSummary,
  userMemory,
  onAppendChatTurns,
  onApplyAgentResponse,
  onAddRoadmap,
  onDeleteRoadmap,
  onCompleteCheckpoint,
  onStartCheckpointFocus,
  onSendLectureToTasks,
  onOpenLiveVoice,
  isDistillingChat = false,
  distilledSessionsCount = 0,
  onDistillAndClearChat,
  onOpenMemoryVault,
}) => {
  const isAr = lang === 'ar';
  const [draft, setDraft] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string | null>(null);
  const [isDictating, setIsDictating] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const visibleMessages = chatHistory;
  const isEmptyHeroState = visibleMessages.length === 0 && !selectedRoadmapId && !isBusy;

  useEffect(() => {
    if (!isEmptyHeroState) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [visibleMessages.length, isBusy, isEmptyHeroState]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const firstName = (userName || '').trim().split(/\s+/)[0] || '';
  const greetingText = isAr
    ? firstName
      ? `إيه المود النهاردة، ${firstName}؟`
      : 'إيه المود النهاردة؟'
    : firstName
      ? `What’s the vibe, ${firstName}?`
      : 'What’s the vibe today?';

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;
    setPendingFiles((prev) => [...prev, ...picked]);
  };

  const toggleDictation = () => {
    if (isDictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsDictating(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onOpenLiveVoice();
      return;
    }

    try {
      const rec = new Rec();
      rec.lang = isAr ? 'ar-EG' : 'en-US';
      rec.continuous = false;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        let text = '';
        for (let i = 0; i < ev.results.length; i++) {
          text += ev.results[i][0]?.transcript || '';
        }
        if (text.trim()) setDraft(text.trim());
      };
      rec.onerror = () => setIsDictating(false);
      rec.onend = () => setIsDictating(false);
      recognitionRef.current = rec;
      setIsDictating(true);
      rec.start();
    } catch {
      setIsDictating(false);
    }
  };

  const handleAnalyzeUploadedLectures = async (files: File[], customNote: string) => {
    setIsBusy(true);
    setStatusLabel(
      isAr
        ? `جريب بيفحص ${files.length} ملف محاضرات ويبني خريطة التنفيذ والوقت (7 مراحل)...`
        : `Analyzing ${files.length} lecture file(s) to build your 7-phase execution roadmap...`
    );

    const fileNames = files.map((f) => f.name);
    const nowIso = new Date().toISOString();

    try {
      const roadmap = await analyzeMedicalCourseFiles(files, lang, customNote || undefined);
      onAddRoadmap(roadmap);

      const totalHoursLabel = formatMinutesAsHoursLabel(
        roadmap.totals.totalEstimatedMinutes,
        lang
      );

      const userTurn: ChatTurn = {
        id: `u-course-${Date.now()}`,
        role: 'user',
        text:
          customNote.trim() ||
          (isAr
            ? `رفعتلك ${files.length} ملف محاضرات عشان تحللهم وتجهزلي خريطة التنفيذ والوقت قبل ما أبدأ.`
            : `Uploaded ${files.length} lecture file(s) to build my pre-study execution & time roadmap.`),
        attachments: fileNames,
        timestamp: nowIso,
      };

      const gripoTurn: ChatTurn = {
        id: `g-course-${Date.now() + 1}`,
        role: 'gripo',
        mood: 'reading',
        roadmapId: roadmap.id,
        text: isAr
          ? `جهّزتلك خريطة التنفيذ والوقت قبل ما تبدأ المذاكرة! الإجمالي: ${roadmap.totals.totalLectures} محاضرة · ${roadmap.totals.totalSlides} شريحة/صفحة · مقسّمين إلى ${roadmap.totals.totalCheckpoints} محطة (Checkpoints) بوقت فعلي مقدّر بـ ${totalHoursLabel}. اضغط «ابدأ التركيز» على أي محطة لفتح مؤقت الجلسة فوراً، أو «أضف للمهام» لإدراجها في جدولك.`
          : `Built your pre-study execution roadmap! Total: ${roadmap.totals.totalLectures} lecture(s) · ${roadmap.totals.totalSlides} slides/pages · chunked into ${roadmap.totals.totalCheckpoints} checkpoints (~${totalHoursLabel} total). Tap "Start Focus" on any checkpoint to launch your focus timer, or "Add to Tasks" to schedule it.`,
        timestamp: new Date().toISOString(),
      };

      onAppendChatTurns([userTurn, gripoTurn]);
      setPendingFiles([]);
      setDraft('');
    } catch {
      onAppendChatTurns([
        {
          id: `g-err-${Date.now()}`,
          role: 'gripo',
          mood: 'confused',
          text: isAr
            ? 'حصلت مشكلة بسيطة في قراءة الملف — جرب ترفع ملف PDF أو PPTX أو DOCX أو TXT تاني.'
            : 'Could not read that file — please try uploading a PDF, PPTX, DOCX, or TXT lecture.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsBusy(false);
      setStatusLabel(null);
    }
  };

  const handleSend = async (e?: React.FormEvent, presetText?: string) => {
    if (e) e.preventDefault();
    const rawText = (presetText ?? draft).trim();

    // Uploaded lecture files ALWAYS trigger the 7-Phase Medical Course Planner BEFORE teaching!
    if (pendingFiles.length > 0 && !presetText) {
      await handleAnalyzeUploadedLectures(pendingFiles, rawText);
      return;
    }

    if (!rawText || isBusy) return;
    setDraft('');
    setIsBusy(true);
    setStatusLabel(isAr ? 'جريب بيفكر...' : 'Grip is thinking...');

    const effectiveText = rawText;

    try {
      const data = await runStandaloneGripAgent({
        message: effectiveText,
        lang,
        currency,
        aiEngine,
        modelId: onDeviceModelId,
        contextSummary,
        userMemory,
        history: chatHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      });
      onApplyAgentResponse(rawText, data);
    } finally {
      setIsBusy(false);
      setStatusLabel(null);
    }
  };


  const activePinnedRoadmap = selectedRoadmapId
    ? roadmaps.find((r) => r.id === selectedRoadmapId) || null
    : null;

  const hasTypedOrAttached = Boolean(draft.trim() || pendingFiles.length > 0);

  return (
    <div
      style={{
        backgroundImage: isLight
          ? 'radial-gradient(95% 50% at 50% 100%, rgba(148, 163, 184, 0.22) 0%, rgba(226, 232, 240, 0.08) 48%, rgba(255, 255, 255, 0) 80%)'
          : 'radial-gradient(95% 48% at 50% 100%, rgba(148, 163, 184, 0.14) 0%, rgba(71, 85, 105, 0.05) 48%, rgba(15, 23, 42, 0) 80%)',
      }}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* Subtle Ephemeral Chat + Living Consciousness Strip */}
      <div className="shrink-0 px-1 sm:px-2 pt-2 pb-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenMemoryVault}
          title={
            isAr
              ? 'عرض وعي جريب المتراكم واستيراد الذاكرة'
              : "View Grip's Living Consciousness & Imported Memories"
          }
          className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors truncate ${
            isLight
              ? 'text-slate-600 hover:bg-slate-100'
              : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
          }`}
        >
          <Brain className="w-3.5 h-3.5 shrink-0 text-[#8B5CF6]" />
          <span className="truncate">
            {isAr
              ? distilledSessionsCount > 0
                ? `شات مؤقت · وعي جريب (${distilledSessionsCount} جلسة ملخّصة)`
                : 'شات مؤقت · يُلخّص في وعي جريب ثم يُحذف'
              : distilledSessionsCount > 0
                ? `Ephemeral chat · Grip memory (${distilledSessionsCount} distilled)`
                : 'Ephemeral chat · auto-distilled then deleted'}
          </span>
        </button>

        {chatHistory.length > 0 && (
          <button
            type="button"
            disabled={isDistillingChat}
            onClick={() => {
              setSelectedRoadmapId(null);
              void onDistillAndClearChat();
            }}
            title={
              isAr
                ? 'تلخيص المحادثة بالتفصيل في وعي جريب ثم حذف الشات الخام'
                : 'Distill conversation into Grip Living Consciousness and delete raw chat'
            }
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-60 ${
              isLight
                ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                : 'bg-white/[0.08] text-slate-200 hover:bg-white/[0.14]'
            }`}
          >
            {isDistillingChat ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#A78BFA]" />
            )}
            <span>
              {isDistillingChat
                ? isAr
                  ? 'جاري التلخيص...'
                  : 'Distilling...'
                : isAr
                  ? 'تلخيص وحذف الشات'
                  : 'Distill & Clear'}
            </span>
          </button>
        )}
      </div>

      {/* Saved Course Roadmaps Minimal Silver Strip (with instant delete) */}
      {roadmaps.length > 0 && (
        <div className="px-4 sm:px-6 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {roadmaps.map((rm) => {
            const active = selectedRoadmapId === rm.id;
            return (
              <div
                key={rm.id}
                className={`inline-flex items-center rounded-full border transition-colors shrink-0 ${
                  active
                    ? isLight
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-200 border-slate-200 text-slate-900'
                    : isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                      : 'bg-white/[0.05] border-white/10 text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedRoadmapId(active ? null : rm.id)}
                  className="min-h-[30px] ps-3 pe-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3 h-3 inline me-1" />
                  {rm.courseTitle} ({rm.totals.totalCheckpoints})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedRoadmapId === rm.id) setSelectedRoadmapId(null);
                    onDeleteRoadmap(rm.id);
                  }}
                  aria-label={isAr ? 'حذف الخريطة' : 'Delete roadmap'}
                  title={isAr ? 'حذف الخريطة' : 'Delete roadmap'}
                  className="min-h-[30px] px-2 flex items-center justify-center opacity-65 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* CENTER CANVAS: Exact-viewport centered hero (zero scrollbar) OR scrollable thread when chatting */}
      <div
        className={`flex-1 min-h-0 px-1 sm:px-2 py-2 flex flex-col ${
          isEmptyHeroState ? 'overflow-hidden justify-center' : 'overflow-y-auto'
        }`}
      >
        {isEmptyHeroState ? (
          <div className="flex flex-col items-center justify-center text-center py-2 space-y-5 max-w-md mx-auto">
            {/* Pure Gleaming Silver-Chrome Pearl Orb */}
            <GripoMascot mood="happy" accent="neutral" size={64} />

            <div className="space-y-2">
              <h1
                className={`text-3xl sm:text-4xl font-semibold tracking-tight leading-tight ${
                  isLight ? 'text-slate-900' : 'text-slate-100'
                }`}
                style={{ textWrap: 'balance' }}
              >
                {greetingText}
              </h1>
              <p
                className={`text-xs sm:text-sm ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                {isAr
                  ? 'اسألني أي حاجة، نظّم مهامك ومصروفك، أو اضغط + لرفع محاضراتك.'
                  : 'Ask anything, organize your day & budget, or tap + to upload lectures.'}
              </p>
            </div>

            {/* Subtle, Restrained Silver-Gray Quick Prompts */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-200 text-slate-700'
                    : 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08] text-slate-300'
                }`}
              >
                {isAr ? '+ رفع محاضرات (خريطة 7 مراحل)' : '+ Upload Lectures (7-Phase Plan)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleSend(
                    undefined,
                    isAr
                      ? 'حاسس بضغط وتشتت ومش عارف أبدأ منين دلوقتي'
                      : 'I feel stuck and overwhelmed — help me start a 5-min step'
                  )
                }
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-200 text-slate-700'
                    : 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08] text-slate-300'
                }`}
              >
                {isAr ? 'ساعدني أبدأ بدون ضغط' : 'Help me start calmly'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleSend(
                    undefined,
                    isAr ? 'باقي كام في ميزانيتي النهاردة؟' : 'How much is left in my budget today?'
                  )
                }
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-200 text-slate-700'
                    : 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08] text-slate-300'
                }`}
              >
                {isAr ? 'وضع ميزانيتي' : 'Check my budget'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 max-w-3xl w-full mx-auto">
            {activePinnedRoadmap && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      isLight ? 'text-slate-700' : 'text-slate-300'
                    }`}
                  >
                    {isAr ? 'خريطة الكورس المحفوظة' : 'Saved Course Roadmap'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedRoadmapId(null)}
                    className="text-xs text-slate-500 hover:text-slate-300 cursor-pointer"
                  >
                    {isAr ? 'إغلاق ↑' : 'Close ↑'}
                  </button>
                </div>
                <CourseRoadmapCard
                  roadmap={activePinnedRoadmap}
                  lang={lang}
                  aiEngine={aiEngine}
                  onCompleteCheckpoint={onCompleteCheckpoint}
                  onStartCheckpointFocus={onStartCheckpointFocus}
                  onSendLectureToTasks={onSendLectureToTasks}
                />
              </div>
            )}

            {visibleMessages.map((turn) => {
              const linkedRoadmap = turn.roadmapId
                ? roadmaps.find((r) => r.id === turn.roadmapId) || null
                : null;

              return (
                <div
                  key={turn.id}
                  className={`flex flex-col gap-2.5 ${
                    turn.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? isLight
                          ? 'bg-slate-800 text-white font-medium'
                          : 'bg-slate-200 text-slate-900 font-semibold'
                        : isLight
                          ? 'bg-slate-100 border border-slate-200/80 text-slate-900'
                          : 'bg-[#191C24] border border-white/[0.08] text-slate-100'
                    }`}
                  >
                    {turn.attachments && turn.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {turn.attachments.map((name, i) => (
                          <span
                            key={i}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              turn.role === 'user'
                                ? isLight
                                  ? 'bg-slate-700 text-white keep-white'
                                  : 'bg-black/15 text-slate-900'
                                : 'bg-black/20'
                            }`}
                          >
                            <Paperclip className="w-3 h-3" />
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                    <BionicText
                      text={turn.text}
                      enabled={bionicReading && turn.role === 'gripo'}
                    />
                  </div>

                  {linkedRoadmap && (
                    <div className="w-full">
                      <CourseRoadmapCard
                        roadmap={linkedRoadmap}
                        lang={lang}
                        aiEngine={aiEngine}
                        onCompleteCheckpoint={onCompleteCheckpoint}
                        onStartCheckpointFocus={onStartCheckpointFocus}
                        onSendLectureToTasks={onSendLectureToTasks}
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {isBusy && (
              <div
                className={`flex items-center gap-2 text-xs px-2 ${
                  isLight ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{statusLabel || (isAr ? 'جريب يحلل...' : 'Analyzing...')}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* BOTTOM ANCHORED COMPOSER: Centered 4-Section Pills (no Chat button) + Input Bar */}
      <div className="shrink-0 px-1 sm:px-2 pb-4 pt-2 flex flex-col items-center gap-2.5">
        {/* Pending Lecture File Chips above composer */}
        {pendingFiles.length > 0 && (
          <div className="w-full max-w-2xl flex flex-wrap items-center justify-center gap-1.5">
            {pendingFiles.map((file, idx) => (
              <span
                key={`${file.name}-${idx}`}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-800 shadow-sm'
                    : 'bg-[#1D212B] border-white/15 text-slate-200'
                }`}
              >
                <BookOpen className="w-3 h-3 shrink-0" />
                <span className="max-w-[180px] truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                  aria-label="Remove file"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Centered 4-Section Switcher above Chat bar (Chat button removed since app opens directly on Chat) */}
        <nav
          aria-label={isAr ? 'أقسام جريب' : 'Grip sections'}
          className="flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-full max-w-full"
        >
          {(
            [
              { id: 'tasks_calendar' as const, ar: 'المهام', en: 'Tasks' },
              { id: 'budget' as const, ar: 'الميزانية', en: 'Budget' },
              { id: 'momentum' as const, ar: 'الهمة', en: 'Momentum' },
              { id: 'ideas' as const, ar: 'الأفكار', en: 'Ideas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[36px] px-3.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.08]'
              }`}
            >
              {isAr ? tab.ar : tab.en}
            </button>
          ))}
        </nav>

        {/* Floating Rounded-Full Pill Input Bar: [ + ] [ Ask Grip... ] [ Mic ] [ Live Wave / Send ] */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className={`w-full max-w-2xl min-h-[60px] px-2.5 sm:px-3 py-2 rounded-full flex items-center gap-1.5 sm:gap-2 border transition-all ${
            isLight
              ? 'bg-white border-slate-200/90 shadow-[0_12px_32px_rgba(15,23,42,0.10)]'
              : 'bg-[#1B1E26] border-white/[0.10] shadow-[0_12px_34px_rgba(0,0,0,0.48)]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.pptx,.docx,.txt,.md,.csv,application/pdf,text/plain"
            onChange={handleFilePick}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label={isAr ? 'إرفاق ملفات محاضرات' : 'Attach lecture files'}
            title={
              isAr
                ? 'ارفع ملفات محاضرات (PDF / PPTX / DOCX / TXT)'
                : 'Upload lectures (PDF / PPTX / DOCX / TXT)'
            }
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isLight
                ? 'text-slate-700 hover:bg-slate-100'
                : 'text-slate-200 hover:bg-white/[0.08]'
            }`}
          >
            <Plus className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              pendingFiles.length > 0
                ? isAr
                  ? 'اضغط إرسال لتحليل المحاضرات...'
                  : 'Send to build 7-phase roadmap...'
                : isAr
                  ? 'اسأل جريب...'
                  : 'Ask Grip...'
            }
            className={`flex-1 bg-transparent px-1 text-sm sm:text-base outline-none min-w-0 ${
              isLight
                ? 'text-slate-900 placeholder:text-slate-400'
                : 'text-slate-100 placeholder:text-slate-500'
            }`}
          />

          <button
            type="button"
            onClick={toggleDictation}
            aria-label={isAr ? 'إملاء صوتي' : 'Voice dictation'}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isDictating
                ? 'bg-red-500/20 text-red-400'
                : isLight
                  ? 'text-slate-700 hover:bg-slate-100'
                  : 'text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            {isDictating ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {hasTypedOrAttached ? (
            <button
              type="submit"
              disabled={isBusy}
              aria-label={isAr ? 'إرسال' : 'Send'}
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all disabled:opacity-40 ${
                isLight
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'bg-slate-200 hover:bg-white text-slate-900'
              }`}
            >
              {isBusy ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <ArrowUp className="w-5 h-5 stroke-[2.5]" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenLiveVoice}
              aria-label={isAr ? 'تشغيل المكالمة الصوتية اللايف' : 'Start Live Voice Call'}
              title={isAr ? 'مكالمة صوتية لايف مع جريب' : 'Talk Live with Grip'}
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isLight
                  ? 'bg-slate-200/85 hover:bg-slate-300/80 text-slate-800'
                  : 'bg-white/[0.12] hover:bg-white/[0.18] text-slate-100'
              }`}
            >
              <AudioLines className="w-5 h-5" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
