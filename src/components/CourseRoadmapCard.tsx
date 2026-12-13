import React, { useState } from 'react';
import {
  AiEngineMode,
  AppLang,
  CourseCheckpoint,
  LectureAnalysis,
  MedicalCourseRoadmap,
  MedicalDifficulty,
} from '../types/grip';
import {
  formatMinutesAsHoursLabel,
  RecallVerificationResult,
  verifyCheckpointRecall,
} from '../services/medicalCoursePlanner';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  ListPlus,
  Loader2,
  Play,
  Sparkles,
  Target,
} from 'lucide-react';

interface CourseRoadmapCardProps {
  roadmap: MedicalCourseRoadmap;
  lang: AppLang;
  aiEngine?: AiEngineMode;
  onCompleteCheckpoint: (
    roadmapId: string,
    lectureId: string,
    checkpointId: string,
    recallAnswer: string,
    pacing: 'faster' | 'as_expected' | 'harder'
  ) => void;
  onStartCheckpointFocus: (lecture: LectureAnalysis, checkpoint: CourseCheckpoint) => void;
  onSendLectureToTasks: (lecture: LectureAnalysis) => void;
}

const DIFFICULTY_STYLES: Record<MedicalDifficulty, { labelAr: string; color: string; bg: string }> = {
  Easy: { labelAr: 'سهل', color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)' },
  Moderate: { labelAr: 'متوسط', color: '#3B82F6', bg: 'rgba(59, 130, 246, 0.14)' },
  Hard: { labelAr: 'صعب', color: '#F97316', bg: 'rgba(249, 115, 22, 0.16)' },
  'Very Hard': { labelAr: 'مكثف جداً', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.16)' },
};

export const CourseRoadmapCard: React.FC<CourseRoadmapCardProps> = ({
  roadmap,
  lang,
  aiEngine = 'gemini',
  onCompleteCheckpoint,
  onStartCheckpointFocus,
  onSendLectureToTasks,
}) => {
  const isAr = lang === 'ar';
  const [expandedLectureId, setExpandedLectureId] = useState<string | null>(
    roadmap.lectures[0]?.id ?? null
  );
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);
  const [recallDraft, setRecallDraft] = useState('');
  const [isGradingRecall, setIsGradingRecall] = useState(false);
  const [recallResult, setRecallResult] = useState<RecallVerificationResult | null>(null);
  const [pacingChoice, setPacingChoice] = useState<'faster' | 'as_expected' | 'harder'>('as_expected');
  const [syncedLectureIds, setSyncedLectureIds] = useState<Record<string, boolean>>({});

  // Phase 6: Overall Progress Math (100% consistent)
  const totalCheckpoints = roadmap.totals.totalCheckpoints;
  const completedCheckpoints = roadmap.lectures.reduce(
    (sum, l) => sum + l.checkpoints.filter((c) => c.completed).length,
    0
  );
  const remainingCheckpoints = Math.max(0, totalCheckpoints - completedCheckpoints);
  const remainingMinutes = roadmap.lectures.reduce(
    (sum, l) =>
      sum + l.checkpoints.filter((c) => !c.completed).reduce((s, c) => s + c.estimatedMinutes, 0),
    0
  );
  const completionPct =
    totalCheckpoints > 0 ? Math.round((completedCheckpoints / totalCheckpoints) * 100) : 0;

  // Find current active checkpoint across the course
  let currentCheckpointTitle = '';
  for (const lec of roadmap.lectures) {
    const firstPending = lec.checkpoints.find((c) => !c.completed);
    if (firstPending) {
      currentCheckpointTitle = `${lec.lectureName} · #${firstPending.number} ${firstPending.title}`;
      break;
    }
  }

  const submitMasteryCheck = async (lectureId: string, checkpoint: CourseCheckpoint) => {
    if (!recallDraft.trim() || isGradingRecall) return;
    setIsGradingRecall(true);
    setRecallResult(null);
    try {
      const result = await verifyCheckpointRecall(checkpoint, recallDraft.trim(), lang, aiEngine);
      setRecallResult(result);
      if (result.passed) {
        onCompleteCheckpoint(roadmap.id, lectureId, checkpoint.id, recallDraft.trim(), pacingChoice);
        setVerifyingKey(null);
        setRecallDraft('');
        setPacingChoice('as_expected');
      }
    } finally {
      setIsGradingRecall(false);
    }
  };

  return (
    <div className="rounded-2xl bg-[#151820] border border-slate-400/25 overflow-hidden text-start space-y-4 p-4 sm:p-5">
      {/* Header & Phase 6 Live Progress Tracker */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-slate-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAr
                  ? 'خريطة المذاكرة الطبية الكاملة (تحليل 7 مراحل قبل الشرح)'
                  : 'Complete Medical Course Roadmap (7-Phase Pre-Teaching Analysis)'}
              </span>
            </p>
            <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
              {roadmap.courseTitle}
            </h3>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-mono-tabular font-extrabold text-slate-200">
            {completionPct}% {isAr ? 'مكتمل' : 'Done'}
          </span>
        </div>

        {/* Phase 6 Course Progress Bar & Remaining Time */}
        <div className="p-3 rounded-xl bg-[#1C202B] border border-white/[0.07] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-slate-200">
              {isAr
                ? `المنجز: ${completedCheckpoints}/${totalCheckpoints} محطات · المتبقي: ${remainingCheckpoints}`
                : `Completed: ${completedCheckpoints}/${totalCheckpoints} checkpoints · Remaining: ${remainingCheckpoints}`}
            </span>
            <span className="font-mono-tabular font-bold text-slate-300">
              {isAr
                ? `الوقت المتبقي المقدر: ${formatMinutesAsHoursLabel(remainingMinutes, 'ar')}`
                : `Est. Remaining: ${formatMinutesAsHoursLabel(remainingMinutes, 'en')}`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-slate-300 to-slate-500 transition-all duration-300"
              style={{ width: `${Math.max(3, completionPct)}%` }}
            />
          </div>
          {currentCheckpointTitle && (
            <p className="text-[11px] text-slate-400 truncate">
              <strong className="text-slate-200">
                {isAr ? 'المحطة الحالية: ' : 'Current Checkpoint: '}
              </strong>
              {currentCheckpointTitle}
            </p>
          )}
        </div>
      </div>

      {/* Phase 4: Consistent Summary Table (Lecture | Slides | Checkpoints | Estimated Time | Difficulty) */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-slate-300">
          {isAr ? 'جدول ملخص الكورس (المرحلة 4)' : 'Course Summary Table (Phase 4)'}
        </p>
        <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#181E32] text-slate-300 border-b border-white/[0.08]">
                <th className="py-2.5 px-3 text-start font-bold">
                  {isAr ? 'المحاضرة' : 'Lecture'}
                </th>
                <th className="py-2.5 px-2.5 text-center font-bold">
                  {isAr ? 'الشرائح' : 'Slides'}
                </th>
                <th className="py-2.5 px-2.5 text-center font-bold">
                  {isAr ? 'المحطات' : 'Checkpoints'}
                </th>
                <th className="py-2.5 px-2.5 text-center font-bold">
                  {isAr ? 'الوقت المقدر' : 'Est. Time'}
                </th>
                <th className="py-2.5 px-2.5 text-center font-bold">
                  {isAr ? 'الصعوبة' : 'Difficulty'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {roadmap.lectures.map((lec) => {
                const dStyle = DIFFICULTY_STYLES[lec.difficulty];
                return (
                  <tr
                    key={lec.id}
                    onClick={() =>
                      setExpandedLectureId((prev) => (prev === lec.id ? null : lec.id))
                    }
                    className="hover:bg-white/[0.03] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3 font-semibold text-white max-w-[180px] truncate">
                      {lec.lectureName}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono-tabular text-slate-300">
                      {lec.slidesCount}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono-tabular text-slate-300">
                      {lec.checkpoints.length}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono-tabular font-bold text-slate-200">
                      {formatMinutesAsHoursLabel(lec.estimatedTotalMinutes, lang)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <span
                        className="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold"
                        style={{ color: dStyle.color, backgroundColor: dStyle.bg }}
                      >
                        {isAr ? dStyle.labelAr : lec.difficulty}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Phase 4 Mathematically Consistent Totals Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {[
            {
              label: isAr ? 'إجمالي المحاضرات' : 'Total Lectures',
              val: String(roadmap.totals.totalLectures),
            },
            {
              label: isAr ? 'إجمالي الشرائح/الصفحات' : 'Total Slides/Pages',
              val: String(roadmap.totals.totalSlides),
            },
            {
              label: isAr ? 'إجمالي المحطات' : 'Total Checkpoints',
              val: String(roadmap.totals.totalCheckpoints),
            },
            {
              label: isAr ? 'إجمالي ساعات الفهم' : 'Total Learning Time',
              val: formatMinutesAsHoursLabel(roadmap.totals.totalEstimatedMinutes, lang),
            },
            {
              label: isAr ? 'متوسط وقت المحاضرة' : 'Avg / Lecture',
              val: formatMinutesAsHoursLabel(roadmap.totals.avgMinutesPerLecture, lang),
            },
            {
              label: isAr ? 'متوسط وقت المحطة' : 'Avg / Checkpoint',
              val: formatMinutesAsHoursLabel(roadmap.totals.avgMinutesPerCheckpoint, lang),
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="p-2.5 rounded-xl bg-[#151A2B] border border-white/[0.05] text-center"
            >
              <p className="text-[10px] text-slate-400">{stat.label}</p>
              <p className="text-xs sm:text-sm font-mono-tabular font-extrabold text-white mt-0.5">
                {stat.val}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Per-Lecture Detailed Breakdown & Phase 3/6/7 Checkpoints */}
      <div className="space-y-3">
        {roadmap.lectures.map((lec) => {
          const isOpen = expandedLectureId === lec.id;
          const lecDone = lec.checkpoints.filter((c) => c.completed).length;
          const lecPct =
            lec.checkpoints.length > 0
              ? Math.round((lecDone / lec.checkpoints.length) * 100)
              : 0;
          const dStyle = DIFFICULTY_STYLES[lec.difficulty];

          return (
            <div
              key={lec.id}
              className="rounded-2xl bg-[#151A2B] border border-white/[0.08] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedLectureId(isOpen ? null : lec.id)}
                className="w-full p-3.5 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-white truncate">
                      {lec.lectureName}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                      style={{ color: dStyle.color, backgroundColor: dStyle.bg }}
                    >
                      {isAr ? dStyle.labelAr : lec.difficulty}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-semibold text-slate-300">
                      {isAr
                        ? lec.priority === 'High'
                          ? 'أولوية عالية'
                          : lec.priority === 'Medium'
                            ? 'أولوية متوسطة'
                            : 'أولوية عادية'
                        : `${lec.priority} Priority`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-mono-tabular">
                    {isAr
                      ? `${lec.slidesCount} شريحة · ${lec.checkpoints.length} محطات · ${formatMinutesAsHoursLabel(lec.estimatedTotalMinutes, 'ar')} · إنجاز ${lecPct}%`
                      : `${lec.slidesCount} slides · ${lec.checkpoints.length} checkpoints · ${formatMinutesAsHoursLabel(lec.estimatedTotalMinutes, 'en')} · ${lecPct}% done`}
                  </p>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-3.5 pb-4 pt-1 border-t border-white/[0.06] space-y-3.5">
                  {/* Phase 1 & 5 Justification */}
                  <div className="p-3 rounded-xl bg-[#151820] border border-white/[0.06] space-y-2 text-xs">
                    <p className="font-bold text-slate-200">
                      {isAr
                        ? 'سبب تقدير الوقت بناءً على المحتوى (المرحلة 1 و 5):'
                        : 'Content-Based Estimation Rationale (Phases 1 & 5):'}
                    </p>
                    <p className="text-slate-300 leading-relaxed">{lec.reasonForEstimate}</p>

                    {/* 7 Factors A–G compact pills */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 text-[10px]">
                      {[
                        { label: isAr ? 'صعوبة المفاهيم' : 'Conceptual', score: lec.factors.conceptualDifficulty },
                        { label: isAr ? 'كثافة الشرائح' : 'Density', score: lec.factors.contentDensity },
                        { label: isAr ? 'الآليات والمسارات' : 'Mechanisms', score: lec.factors.mechanismComplexity },
                        { label: isAr ? 'عبء الحفظ' : 'Memorization', score: lec.factors.memorizationBurden },
                        { label: isAr ? 'التطبيق السريري' : 'Clinical', score: lec.factors.clinicalApplication },
                        { label: isAr ? 'الاسترجاع النشط' : 'Active Recall', score: lec.factors.activeRecallLoad },
                        { label: isAr ? 'الربط بمواد سابقة' : 'Integration', score: lec.factors.integrationDifficulty },
                      ].map((f) => (
                        <div
                          key={f.label}
                          className="px-2 py-1 rounded-lg bg-[#1C202B] flex items-center justify-between gap-1"
                        >
                          <span className="text-slate-400 truncate">{f.label}</span>
                          <span className="font-mono-tabular font-bold text-slate-200">
                            {f.score}/5
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Phase 2 Learning Time Breakdown + Separate Break Advice */}
                    <p className="text-[11px] text-slate-400 pt-1">
                      <strong className="text-slate-200">
                        {isAr ? 'توزيع وقت التعلّم الفعلي: ' : 'Real Study Time Split: '}
                      </strong>
                      {isAr
                        ? `شرح وفهم ${lec.timeBreakdown.explanationMin}د · آليات ${lec.timeBreakdown.mechanismsMin}د · رسومات ${lec.timeBreakdown.diagramsMin}د · إكلينيكي ${lec.timeBreakdown.clinicalMin}د · نقاط مربكة ${lec.timeBreakdown.confusingMin}د · استرجاع وMCQs ${lec.timeBreakdown.recallPracticeMin}د · تثبيت ${lec.timeBreakdown.consolidationMin}د`
                        : `Explain ${lec.timeBreakdown.explanationMin}m · Mechanisms ${lec.timeBreakdown.mechanismsMin}m · Diagrams ${lec.timeBreakdown.diagramsMin}m · Clinical ${lec.timeBreakdown.clinicalMin}m · Clarify ${lec.timeBreakdown.confusingMin}m · Recall/MCQs ${lec.timeBreakdown.recallPracticeMin}m · Review ${lec.timeBreakdown.consolidationMin}m`}
                    </p>
                    <p className="text-[11px] text-[#34D399]">{lec.suggestedBreakPlan}</p>
                  </div>

                  {/* Action bar: Sync Lecture Checkpoints to Grip Tasks */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-slate-300" />
                      <span>
                        {isAr
                          ? `محطات المذاكرة المنطقية (${lec.checkpoints.length} Checkpoints)`
                          : `Logical Study Checkpoints (${lec.checkpoints.length})`}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSendLectureToTasks(lec);
                        setSyncedLectureIds((prev) => ({ ...prev, [lec.id]: true }));
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-slate-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {syncedLectureIds[lec.id] ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <ListPlus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {syncedLectureIds[lec.id]
                          ? isAr
                            ? 'أُضيفت لقسم المهام ✓'
                            : 'Added to Tasks ✓'
                          : isAr
                            ? 'أضف المحطات لمهامي'
                            : 'Send to My Tasks'}
                      </span>
                    </button>
                  </div>

                  {/* Phase 3 & Phase 6 Checkpoints List */}
                  <div className="space-y-2.5">
                    {lec.checkpoints.map((cp) => {
                      const cpStyle = DIFFICULTY_STYLES[cp.difficulty];
                      const key = `${lec.id}:${cp.id}`;
                      const isVerifying = verifyingKey === key;

                      return (
                        <div
                          key={cp.id}
                          className={`p-3.5 rounded-xl border space-y-2 transition-colors ${
                            cp.completed
                              ? 'bg-[#00D86B]/10 border-[#00D86B]/35'
                              : 'bg-[#151820] border-white/[0.07]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                                {cp.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                                ) : (
                                  <span className="w-5 h-5 rounded-md bg-white/[0.10] text-slate-200 text-[11px] font-mono-tabular font-extrabold flex items-center justify-center shrink-0">
                                    {cp.number}
                                  </span>
                                )}
                                <span className={cp.completed ? 'line-through text-slate-300' : ''}>
                                  {cp.title}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-400 font-mono-tabular">
                                {cp.slidesRange} ·{' '}
                                <span className="text-slate-200 font-bold">
                                  <Clock className="w-3 h-3 inline me-0.5" />
                                  {cp.estimatedMinutes} {isAr ? 'د' : 'm'}
                                </span>{' '}
                                ·{' '}
                                <span style={{ color: cpStyle.color }}>
                                  {isAr ? cpStyle.labelAr : cp.difficulty}
                                </span>
                              </p>
                            </div>

                            {!cp.completed && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onStartCheckpointFocus(lec, cp)}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-[#2563EB]/25 hover:bg-[#2563EB]/35 border border-[#60A5FA]/40 text-[#93C5FD] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>{isAr ? 'ابدأ التركيز' : 'Start Focus'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVerifyingKey(isVerifying ? null : key);
                                    setRecallDraft('');
                                  }}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-[#10B981]/20 hover:bg-[#10B981]/30 border border-[#10B981]/40 text-[#34D399] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Target className="w-3 h-3" />
                                  <span>{isAr ? 'تأكيد الفهم' : 'Verify Mastery'}</span>
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-300 space-y-1">
                            <p>
                              <strong className="text-slate-400">
                                {isAr ? 'المواضيع: ' : 'Topics: '}
                              </strong>
                              {cp.topics.join(' · ')}
                            </p>
                            <p>
                              <strong className="text-slate-400">
                                {isAr ? 'ناتج التعلم: ' : 'Outcome: '}
                              </strong>
                              {cp.learningOutcome}
                            </p>
                          </div>

                          {/* Phase 6 & 7: Active Recall Mastery Verification Gate */}
                          {isVerifying && !cp.completed && (
                            <div className="mt-2 p-3 rounded-xl bg-[#1C202B] border border-[#10B981]/40 space-y-2.5">
                              <p className="text-[11px] font-bold text-[#34D399] flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isAr
                                    ? 'اختبار الاسترجاع النشط (المرحلة 6 — لا تُغلق المحطة قبل إثبات الفهم):'
                                    : 'Phase 6 Active Recall Gate (Complete only after proving understanding):'}
                                </span>
                              </p>
                              <ul className="space-y-1 text-[11px] text-slate-200 list-disc list-inside">
                                {cp.recallQuestions.map((q, idx) => (
                                  <li key={idx}>{q}</li>
                                ))}
                              </ul>
                              <textarea
                                rows={2}
                                value={recallDraft}
                                onChange={(e) => setRecallDraft(e.target.value)}
                                placeholder={
                                  isAr
                                    ? 'اكتب إجابتك/ملخص فهمك من الذاكرة بدون النظر للشرائح...'
                                    : 'Write your closed-book recall answer here...'
                                }
                                className="w-full p-2.5 rounded-lg bg-[#151820] border border-white/10 focus:border-[#10B981] text-xs text-white placeholder:text-slate-500 outline-none"
                              />
                              <div className="space-y-1.5">
                                <p className="text-[10px] text-slate-400">
                                  {isAr
                                    ? 'تعديل الوقت التلقائي للباقي (المرحلة 7):'
                                    : 'Adaptive Pace Recalibration (Phase 7):'}
                                </p>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(
                                    [
                                      { id: 'faster', ar: 'أسرع (-15%)', en: 'Faster (-15%)' },
                                      { id: 'as_expected', ar: 'الوقت مناسب', en: 'On Target' },
                                      { id: 'harder', ar: 'أصعب (+20%)', en: 'Harder (+20%)' },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => setPacingChoice(opt.id)}
                                      className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                        pacingChoice === opt.id
                                          ? 'bg-slate-200 border-slate-200 text-slate-900'
                                          : 'bg-[#151820] border-white/10 text-slate-400'
                                      }`}
                                    >
                                      {isAr ? opt.ar : opt.en}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!recallDraft.trim() || isGradingRecall}
                                onClick={() => void submitMasteryCheck(lec.id, cp)}
                                className="w-full min-h-[38px] rounded-xl bg-[#10B981] hover:brightness-110 disabled:opacity-40 text-[#06150D] text-xs font-extrabold cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                {isGradingRecall ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>{isAr ? 'جاري تقييم الفهم...' : 'Verifying mastery...'}</span>
                                  </>
                                ) : (
                                  <span>
                                    {isAr
                                      ? 'تقييم وإثبات الفهم وإغلاق المحطة ✓'
                                      : 'Grade & Confirm Mastery ✓'}
                                  </span>
                                )}
                              </button>

                              {recallResult && !recallResult.passed && (
                                <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200 space-y-1">
                                  <p className="font-bold">
                                    {isAr
                                      ? `درجة الاسترجاع: ${recallResult.score}% — محتاج توضيح أكتر قبل الإغلاق`
                                      : `Recall Score: ${recallResult.score}% — needs a bit more detail to pass`}
                                  </p>
                                  <p className="text-slate-200">{recallResult.feedback}</p>
                                  {recallResult.missingPoints.length > 0 && (
                                    <p className="text-amber-300">
                                      {isAr ? 'نقاط ناقصة: ' : 'Missing points: '}
                                      {recallResult.missingPoints.join(' · ')}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
