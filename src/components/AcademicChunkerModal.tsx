import React, { useEffect, useState } from 'react';
import { AiEngineMode, AppLang, formatDurationLabel, MicroStep, StudyTask } from '../types/grip';
import { buildLocalMicroSteps } from '../services/gripStorage';
import { runStandaloneChunker } from '../services/gripLocalBrain';
import { GripoMascot } from './GripoMascot';
import { Check, Loader2, Plus, RotateCcw, Trash2, WifiOff, X } from 'lucide-react';

interface AcademicChunkerModalProps {
  isOpen: boolean;
  lang: AppLang;
  aiEngine: AiEngineMode;
  targetTask?: StudyTask | null;
  onClose: () => void;
  onSaveTask: (payload: {
    targetTaskId?: string;
    title: string;
    subject: string;
    estimatedMinutes: number;
    steps: MicroStep[];
  }) => void;
}

export const AcademicChunkerModal: React.FC<AcademicChunkerModalProps> = ({
  isOpen,
  lang,
  aiEngine,
  targetTask = null,
  onClose,
  onSaveTask,
}) => {
  const isRtl = lang === 'ar';

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(isRtl ? 'مذاكرة / مهمة' : 'Focus');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(60);
  const [notes, setNotes] = useState('');
  const [steps, setSteps] = useState<MicroStep[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(targetTask?.title ?? '');
      setSubject(targetTask?.subject ?? (isRtl ? 'مذاكرة / مهمة' : 'Focus'));
      setEstimatedMinutes(targetTask?.estimatedMinutes ?? 60);
      setNotes('');
      setSteps([]);
      setErrorMsg(null);
    }
  }, [isOpen, targetTask, isRtl]);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    const cleanTitle = title.trim();
    const cleanNotes = notes.trim();
    if (!cleanTitle && !cleanNotes) return;

    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const standalone = await runStandaloneChunker({
        title: cleanTitle,
        notes: cleanNotes,
        lang,
        aiEngine,
      });
      if (standalone.suggestedTitle && !cleanTitle) setTitle(standalone.suggestedTitle);
      setSubject(standalone.subject);
      setEstimatedMinutes(standalone.estimatedMinutes);
      setSteps(standalone.steps);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Chunking failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLocalSteps = () => {
    const baseTitle = title.trim() || notes.trim().slice(0, 48) || 'Study Lecture';
    if (!title.trim()) setTitle(baseTitle);
    setErrorMsg(null);
    setSteps(buildLocalMicroSteps(baseTitle, lang));
  };

  const handleSave = () => {
    if (steps.length === 0) return;
    onSaveTask({
      targetTaskId: targetTask?.id,
      title: title.trim() || 'Study Lecture',
      subject: subject.trim() || 'Study',
      estimatedMinutes,
      steps,
    });
    onClose();
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-3xl bg-[#13131C] border-t sm:border border-white/[0.08] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <GripoMascot mood="reading" size={42} animate={false} />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">
                {lang === 'ar'
                  ? 'حساب ساعات المادة وتفتيتها لخطوات صغيرة'
                  : 'Estimate Hours & Break Into Micro-Steps'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {lang === 'ar'
                  ? 'جريب يحسبلك المحاضرة بتخلص في كام ساعة ويقسمها < 20 دقيقة'
                  : 'Grip estimates total time and splits into <20m physical steps'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1B1B27] text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="space-y-1.5">
            <label htmlFor="chunk-title" className="text-xs font-semibold text-slate-300 block">
              {lang === 'ar' ? 'اسم المحاضرة أو المادة' : 'Lecture or Subject Title'}
            </label>
            <input
              id="chunk-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'مثلاً: محاضرة Brachial Plexus أو فصل الفارما'
                  : 'e.g. Brachial Plexus Lecture 3'
              }
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#1B1B27] border border-white/[0.07] focus:border-[#8B5CF6] text-sm text-white placeholder:text-slate-500 outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="chunk-notes" className="text-xs font-semibold text-slate-300 block">
              {lang === 'ar' ? 'تفاصيل أو فقرة من المحاضرة (اختياري)' : 'Syllabus or notes (optional)'}
            </label>
            <textarea
              id="chunk-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'الصق عناوين المحاضرة هنا عشان جريب يحسبلك وقتها بدقة...'
                  : 'Paste lecture topics here so Grip estimates study hours accurately...'
              }
              className="w-full p-4 rounded-xl bg-[#1B1B27] border border-white/[0.07] focus:border-[#8B5CF6] text-sm text-white placeholder:text-slate-500 outline-none resize-none"
            />
          </div>

          {errorMsg && (
            <div className="p-4 rounded-2xl bg-[#1B1B27] border border-[#FACC15]/30 space-y-2.5">
              <p className="text-xs text-[#FACC15]">{errorMsg}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#6D28D9] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLocalSteps}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#13131C] border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <WifiOff className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  <span>{lang === 'ar' ? 'تقسيم محلي أوفلاين' : 'Local Offline Steps'}</span>
                </button>
              </div>
            </div>
          )}

          {steps.length === 0 ? (
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={isGenerating || (!title.trim() && !notes.trim())}
                onClick={handleGenerate}
                className="flex-1 min-h-[48px] px-5 rounded-2xl bg-gradient-to-r from-[#3B82FF] to-[#1D4ED8] hover:brightness-110 disabled:opacity-40 text-white font-bold text-sm shadow-[0_8px_22px_rgba(37,99,255,0.4)] flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                {isGenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isGenerating
                    ? lang === 'ar'
                      ? 'جريب بيحسب الساعات...'
                      : 'Estimating hours...'
                    : lang === 'ar'
                      ? 'احسب الساعات وقسّمها بـ جريب'
                      : 'Estimate Hours & Chunk'}
                </span>
              </button>
              <button
                type="button"
                disabled={isGenerating || (!title.trim() && !notes.trim())}
                onClick={handleLocalSteps}
                className="min-h-[48px] px-4 rounded-2xl bg-[#1B1B27] text-slate-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {lang === 'ar' ? 'خطوات محلية' : 'Local Steps'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="font-semibold text-[#C4B5FD]">
                  {subject} ·{' '}
                  <span className="font-mono-tabular">
                    {lang === 'ar'
                      ? `بتخلص في ${formatDurationLabel(estimatedMinutes, 'ar')}`
                      : `Est. ${formatDurationLabel(estimatedMinutes, 'en')}`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSteps((prev) => [
                      ...prev,
                      {
                        id: `ms-${Date.now()}`,
                        text: lang === 'ar' ? 'خطوة مراجعة سريعة' : 'Quick review step',
                        minutes: 10,
                        done: false,
                      },
                    ])
                  }
                  className="text-[#C4B5FD] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'خطوة' : 'Step'}</span>
                </button>
              </div>

              <div className="space-y-2">
                {steps.map((st, idx) => (
                  <div
                    key={st.id}
                    className="p-3 rounded-xl bg-[#1B1B27] border border-white/[0.06] flex items-center gap-2.5"
                  >
                    <span className="font-mono-tabular text-xs font-semibold text-[#8B5CF6] w-5 text-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={st.text}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((item) =>
                            item.id === st.id ? { ...item, text: e.target.value } : item
                          )
                        )
                      }
                      className="flex-1 bg-transparent text-xs text-slate-100 outline-none min-w-0"
                    />
                    <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                      {st.minutes} {lang === 'ar' ? 'د' : 'm'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((prev) => prev.filter((item) => item.id !== st.id))
                      }
                      aria-label="Remove step"
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSave}
                className="w-full min-h-[50px] px-5 rounded-2xl bg-[#6D28D9] hover:bg-[#7C3AED] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>{lang === 'ar' ? 'حفظ في خطة الدراسة' : 'Save to Study Plan'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
