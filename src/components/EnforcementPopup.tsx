import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AppLang,
  formatDurationLabel,
  getSnoozeHoldSeconds,
  LifeResetBlueprint,
  StudyTask,
} from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { gripStorage } from '../services/gripStorage';
import {
  Check,
  Clock,
  Compass,
  Heart,
  Lightbulb,
  PhoneIncoming,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface EnforcementPopupProps {
  isOpen: boolean;
  task: StudyTask | null;
  blueprint?: LifeResetBlueprint;
  lang: AppLang;
  bionicReading: boolean;
  autoPauseOnCalls: boolean;
  onSnoozeCompleted: (taskId: string) => void;
  onMarkDoneCompleted: (taskId: string) => void;
  onStartFocusNow: () => void;
  onCaptureIntention: (text: string) => void;
  onPauseForIncomingCall: () => void;
}

type PromptStyle = 'goal_anchor' | 'mindflow_compassion';

interface AdaptivePrompt {
  style: PromptStyle;
  tag: string;
  headline: string;
  supportLine: string;
}

function buildAdaptivePromptsAr(params: {
  title: string;
  dur: string;
  vision?: string;
  project?: string;
  whyNote?: string;
}): AdaptivePrompt[] {
  const { title, dur, vision, project, whyNote } = params;
  const anchorText = whyNote || vision || project;

  return [
    {
      style: 'goal_anchor',
      tag: 'تذكير بالهدف والنية',
      headline: anchorText
        ? `خطوة «${title}» مش مهمة منفصلة — دي طوبة مباشرة في طريقك نحو: «${anchorText.slice(0, 95)}».`
        : `افتكر بهدوء: أنت حطيت «${title}» في يومك عشان تقرّب للنسخة اللي نفسك تشوفها من نفسك.`,
      supportLine: `مش مطلوب تخلص الـ ${dur} كلهم دلوقتي — 5 دقايق بس بتوصلّك بطعم الإنجاز وتثبّت المسار.`,
    },
    {
      style: 'mindflow_compassion',
      tag: 'دعم نفسي وتخفيف الضغط',
      headline: `لو حاسس بتقل أو شلل قبل «${title}» — ده طبيعي جداً في الـ ADHD ومش معناه كسل أبداً.`,
      supportLine:
        'عقلك بس بيكبّر البداية عشان خايف ما تخلصش بشكل مثالي. تعال نفتحها 3 دقايق بس بدون أي توقعات، ولك كامل الحرية تقف بعدها.',
    },
    {
      style: 'goal_anchor',
      tag: 'إحساسك آخر اليوم',
      headline: `تخيل نفسك بليل وأنت بتقفل يومك مرتاح لأنك ما هربتش من «${title}» وبدأت ولو بأول سطر.`,
      supportLine: anchorText
        ? `كل خطوة صغيرة النهاردة بتقوّي هويتك الجديدة («${anchorText.slice(0, 75)}») قصاد أي تشتت.`
        : 'الدوبامين اللي بيجي بعد تعب حقيقي أريح بكتير من راحة التأجيل المؤقتة.',
    },
    {
      style: 'mindflow_compassion',
      tag: 'مساحة أمان بدون لوم',
      headline: `مش لازم تبقى في أحسن مزاج ولا 100% طاقة عشان تبدأ «${title}». طاقة 20% كفاية جداً دلوقتي.`,
      supportLine:
        'افصل قيمتك كإنسان عن سرعة إنجازك — إحنا هنا بنبني خطوات حنينة وثابتة مع بعض، مش بنحاسبك.',
    },
  ];
}

function buildAdaptivePromptsEn(params: {
  title: string;
  dur: string;
  vision?: string;
  project?: string;
  whyNote?: string;
}): AdaptivePrompt[] {
  const { title, dur, vision, project, whyNote } = params;
  const anchorText = whyNote || vision || project;

  return [
    {
      style: 'goal_anchor',
      tag: 'Goal & Identity Anchor',
      headline: anchorText
        ? `"${title}" isn’t an isolated chore — it’s a direct brick toward: "${anchorText.slice(0, 95)}".`
        : `Pause calmly: you added "${title}" to move closer to the person you want to become.`,
      supportLine: `You don't have to finish all ${dur} right now — 5 gentle minutes keeps your promise alive.`,
    },
    {
      style: 'mindflow_compassion',
      tag: 'Zero-Shame ADHD Support',
      headline: `Feeling frozen or heavy before starting "${title}"? That’s an ADHD nervous-system stall — not laziness.`,
      supportLine:
        'Your brain is inflating the starting line to protect you from perfectionism. Let’s try just 3 pressure-free minutes — you have permission to stop after.',
    },
    {
      style: 'goal_anchor',
      tag: 'Peace Tonight',
      headline: `Picture closing tonight knowing you didn’t ghost "${title}" and took at least the very first tiny step.`,
      supportLine: anchorText
        ? `Every small rep reinforces your vision ("${anchorText.slice(0, 75)}") over cheap distractions.`
        : 'Earned relief beats 3 minutes of scrolling escape every single time.',
    },
    {
      style: 'mindflow_compassion',
      tag: 'Compassionate Permission',
      headline: `You don’t need 100% energy or perfect focus to touch "${title}". 20% energy is more than enough.`,
      supportLine:
        'Your worth is separate from your speed. Take a slow breath — start tiny, and I’ll stay right beside you.',
    },
  ];
}

export const EnforcementPopup: React.FC<EnforcementPopupProps> = ({
  isOpen,
  task,
  blueprint,
  lang,
  bionicReading,
  autoPauseOnCalls,
  onSnoozeCompleted,
  onMarkDoneCompleted,
  onStartFocusNow,
  onCaptureIntention,
  onPauseForIncomingCall,
}) => {
  const isRtl = lang === 'ar';

  const [intentionDraft, setIntentionDraft] = useState('');
  const [intentionSavedFlash, setIntentionSavedFlash] = useState(false);

  const [whyNoteDraft, setWhyNoteDraft] = useState('');
  const [savedWhyNote, setSavedWhyNote] = useState('');
  const [promptOffset, setPromptOffset] = useState(0);
  const [preferredStyle, setPreferredStyle] = useState<PromptStyle | 'auto'>('auto');

  const [snoozePct, setSnoozePct] = useState(0);
  const [snoozeRemainingSec, setSnoozeRemainingSec] = useState<number | null>(null);
  const snoozeIntervalRef = useRef<number | null>(null);

  const [donePct, setDonePct] = useState(0);
  const [doneRemainingSec, setDoneRemainingSec] = useState<number | null>(null);
  const doneIntervalRef = useRef<number | null>(null);

  const stopSnoozeHold = () => {
    if (snoozeIntervalRef.current !== null) {
      window.clearInterval(snoozeIntervalRef.current);
      snoozeIntervalRef.current = null;
    }
    setSnoozePct(0);
    setSnoozeRemainingSec(null);
  };

  const stopDoneHold = () => {
    if (doneIntervalRef.current !== null) {
      window.clearInterval(doneIntervalRef.current);
      doneIntervalRef.current = null;
    }
    setDonePct(0);
    setDoneRemainingSec(null);
  };

  useEffect(() => {
    if (isOpen && task) {
      setPromptOffset((prev) => prev + 1);
      setPreferredStyle('auto');
      setSavedWhyNote(gripStorage.loadTaskWhy(task.id));
      setWhyNoteDraft('');
    } else {
      stopSnoozeHold();
      stopDoneHold();
    }
    return () => {
      stopSnoozeHold();
      stopDoneHold();
    };
  }, [isOpen, task]);

  if (!isOpen || !task) return null;

  const requiredSnoozeSec = getSnoozeHoldSeconds(task.snoozeCount);
  const tierIndex = task.snoozeCount < 3 ? 1 : task.snoozeCount < 6 ? 2 : 3;
  const attemptInTier = (task.snoozeCount % 3) + 1;
  const durLabel = formatDurationLabel(task.estimatedMinutes, lang);
  const nextMicroStep = task.microSteps.find((s) => !s.done) || null;

  const allPrompts =
    lang === 'ar'
      ? buildAdaptivePromptsAr({
          title: task.title,
          dur: durLabel,
          vision: blueprint?.vision,
          project: blueprint?.oneMonthProject,
          whyNote: savedWhyNote,
        })
      : buildAdaptivePromptsEn({
          title: task.title,
          dur: durLabel,
          vision: blueprint?.vision,
          project: blueprint?.oneMonthProject,
          whyNote: savedWhyNote,
        });

  const filteredPool =
    preferredStyle === 'auto'
      ? allPrompts
      : allPrompts.filter((p) => p.style === preferredStyle);

  const promptIdx = (task.snoozeCount + promptOffset) % filteredPool.length;
  const activePrompt = filteredPool[promptIdx];
  const isCompassion = activePrompt.style === 'mindflow_compassion';
  const hasPersonalVision = Boolean(blueprint?.vision?.trim() || blueprint?.antiVision?.trim());

  const startSnoozeHold = () => {
    stopSnoozeHold();
    const startMs = Date.now();
    const durationMs = requiredSnoozeSec * 1000;
    setSnoozeRemainingSec(requiredSnoozeSec);

    snoozeIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startMs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setSnoozePct(pct);
      setSnoozeRemainingSec(Math.max(0, Math.ceil((durationMs - elapsed) / 1000)));
      if (pct >= 100) {
        stopSnoozeHold();
        onSnoozeCompleted(task.id);
      }
    }, 40);
  };

  const startDoneHold = () => {
    stopDoneHold();
    const startMs = Date.now();
    const durationMs = 300_000;
    setDoneRemainingSec(300);

    doneIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startMs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setDonePct(pct);
      setDoneRemainingSec(Math.max(0, Math.ceil((durationMs - elapsed) / 1000)));
      if (pct >= 100) {
        stopDoneHold();
        onMarkDoneCompleted(task.id);
      }
    }, 100);
  };

  const handleSaveIntention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!intentionDraft.trim()) return;
    onCaptureIntention(intentionDraft.trim());
    setIntentionDraft('');
    setIntentionSavedFlash(true);
    window.setTimeout(() => setIntentionSavedFlash(false), 2400);
  };

  const handleSaveWhyNote = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = whyNoteDraft.trim();
    if (!clean) return;
    setSavedWhyNote(clean);
    setWhyNoteDraft('');
    gripStorage.saveTaskWhy(task.id, clean);
  };

  const handleSwitchTone = () => {
    const nextStyle: PromptStyle = isCompassion ? 'goal_anchor' : 'mindflow_compassion';
    setPreferredStyle(nextStyle);
    setPromptOffset((p) => p + 1);
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B0B10]/98 backdrop-blur-md text-slate-100 flex flex-col justify-between p-4 sm:p-6 overflow-y-auto select-none"
    >
      {/* TOP BAR: QUICK IDEA PARK + INCOMING CALL / ZOOM AUTO-PAUSE */}
      <div className="max-w-lg w-full mx-auto space-y-2.5">
        {autoPauseOnCalls && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onPauseForIncomingCall}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#13131C] hover:bg-[#1B1B27] border border-[#60A5FA]/35 text-[#60A5FA] text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <PhoneIncoming className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'إخفاء مؤقت (عندي مكالمة / Zoom)'
                  : 'Pause Pop-Up (Call / Zoom)'}
              </span>
            </button>
          </div>
        )}

        <form
          onSubmit={handleSaveIntention}
          className="p-3 rounded-2xl bg-[#13131C] border border-[#FACC15]/25 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[#FACC15]">
            <span className="flex items-center gap-1.5 font-semibold">
              <Lightbulb className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'جالك فكرة شاغلاك؟ فرّغها هنا عشان دماغك تفضى وتبدأ'
                  : 'Distracting thought? Park it here so your mind can focus'}
              </span>
            </span>
            {intentionSavedFlash && (
              <span className="text-[#34D399] font-semibold whitespace-nowrap">
                {lang === 'ar' ? 'اتحفظت ✓' : 'Saved ✓'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={intentionDraft}
              onChange={(e) => setIntentionDraft(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'مثلاً: عايز أبعت الـ PDF لصاحبي بعد ما أخلص...'
                  : 'e.g. Send that PDF on WhatsApp right after...'
              }
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#1B1B27] border border-white/[0.06] focus:border-[#FACC15]/60 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none select-text"
            />
            <button
              type="submit"
              disabled={!intentionDraft.trim()}
              aria-label="Save intention"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#FACC15] disabled:opacity-35 text-[#0B0B10] flex items-center justify-center cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>

      {/* CENTER: ADAPTIVE MINDFUL SUPPORT CARD (GOAL ANCHOR / ZERO-SHAME SUPPORT) + TASK */}
      <div className="max-w-lg w-full mx-auto my-auto py-4 flex flex-col items-center text-center space-y-4">
        <GripoMascot
          mood={isCompassion ? 'happy' : task.snoozeCount >= 2 ? 'peeking' : 'lightbulb'}
          accent={isCompassion ? 'green' : 'orange'}
          size={92}
        />

        <div className="space-y-1.5">
          <p className="text-xs font-bold text-[#C4B5FD]">
            {lang === 'ar'
              ? `معاك خطوة بخطوة · ${task.subject} · ${durLabel}`
              : `With you step by step · ${task.subject} · ${durLabel}`}
          </p>
          <h1
            className="text-xl sm:text-2xl font-bold text-white leading-snug"
            style={{ textWrap: 'balance' }}
          >
            <BionicText text={task.title} enabled={bionicReading} />
          </h1>
        </div>

        {/* ADAPTIVE SUPPORTIVE CARD — rotates calmly between Goal Anchor & Mindflow-style Support */}
        <motion.div
          key={`${activePrompt.style}-${promptIdx}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`w-full rounded-2xl p-4 sm:p-5 text-start space-y-3 bg-gradient-to-br border ${
            isCompassion
              ? 'from-[#10211D] via-[#131826] to-[#111420] border-[#34D399]/40 shadow-[0_12px_36px_rgba(52,211,153,0.14)]'
              : 'from-[#1B162D] via-[#151828] to-[#111521] border-[#8B5CF6]/45 shadow-[0_12px_36px_rgba(139,92,246,0.16)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                isCompassion ? 'text-[#34D399]' : 'text-[#C4B5FD]'
              }`}
            >
              {isCompassion ? (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Heart className="w-3.5 h-3.5 fill-current shrink-0" />
              )}
              <span>{activePrompt.tag}</span>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSwitchTone}
                className="min-h-[30px] px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>
                  {isCompassion
                    ? lang === 'ar'
                      ? 'ذكّرني بالهدف'
                      : 'Goal anchor'
                    : lang === 'ar'
                      ? 'دعم نفسي أهدى'
                      : 'Calm support'}
                </span>
              </button>
            </div>
          </div>

          <p className="text-sm sm:text-base font-bold text-white leading-relaxed">
            <BionicText text={activePrompt.headline} enabled={bionicReading} />
          </p>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            <BionicText text={activePrompt.supportLine} enabled={bionicReading} />
          </p>

          {/* Saved Personal "Why" Anchor for THIS Task */}
          {savedWhyNote ? (
            <div className="p-3 rounded-xl bg-[#00D86B]/12 border border-[#00D86B]/35 space-y-1">
              <p className="text-[11px] font-bold text-[#1EFF8E] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'ar' ? 'النية اللي كتبتها لنفسك للمهمة دي:' : 'Your personal WHY for this task:'}
                </span>
              </p>
              <p className="text-xs sm:text-sm text-white font-semibold leading-relaxed">
                «{savedWhyNote}»
              </p>
            </div>
          ) : (
            <form onSubmit={handleSaveWhyNote} className="pt-1 flex items-center gap-2">
              <input
                type="text"
                value={whyNoteDraft}
                onChange={(e) => setWhyNoteDraft(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'اكتب في سطر واحد: أنا عايز أخلص دي عشان...'
                    : 'Write 1 line: I want to finish this because...'
                }
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#0B0B10]/80 border border-white/10 focus:border-[#8B5CF6]/60 text-xs text-white placeholder:text-slate-500 outline-none select-text"
              />
              <button
                type="submit"
                disabled={!whyNoteDraft.trim()}
                className="min-h-[38px] px-3 rounded-xl bg-[#6D28D9] disabled:opacity-35 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {lang === 'ar' ? 'ثبّت نيّتي' : 'Pin Why'}
              </button>
            </form>
          )}

          {/* Vision / Anti-Vision Reminder */}
          {hasPersonalVision && (
            <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5 text-xs">
              {blueprint?.vision && (
                <p className="text-[#5CA0FF] leading-relaxed flex items-start gap-1.5">
                  <Compass className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    <strong>{lang === 'ar' ? 'رؤيتك لنفسك: ' : 'Your Vision: '}</strong>
                    <span className="text-slate-200">{blueprint.vision}</span>
                  </span>
                </p>
              )}
              {blueprint?.antiVision && (
                <p className="text-[#FB923C] leading-relaxed">
                  <strong>{lang === 'ar' ? 'اللي رافض ترجعله: ' : 'Refusing to return to: '}</strong>
                  <span className="text-slate-300">{blueprint.antiVision}</span>
                </p>
              )}
            </div>
          )}

          {nextMicroStep && (
            <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#1EFF8E] font-bold">
                {lang === 'ar' ? 'ابدأ بالخطوة الصغيرة دي بس: ' : 'Start with just this tiny step: '}
                <span className="text-white font-semibold">{nextMicroStep.text}</span>
              </span>
              <span className="font-mono-tabular text-slate-300 font-bold shrink-0">
                {nextMicroStep.minutes} {lang === 'ar' ? 'د' : 'm'}
              </span>
            </div>
          )}
        </motion.div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={onStartFocusNow}
          className="w-full min-h-[54px] px-6 rounded-2xl bg-gradient-to-r from-[#3B82FF] to-[#1D4ED8] hover:brightness-110 text-white font-extrabold text-sm shadow-[0_12px_30px_rgba(37,99,255,0.45)] flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>
            {lang === 'ar'
              ? 'يلا نبدأ بأول 5 دقايق بهدوء دلوقتي'
              : 'Start First 5 Gentle Mins Now'}
          </span>
        </motion.button>
      </div>

      {/* BOTTOM PROGRESSIVE HOLD CONTROLS */}
      <div className="max-w-lg w-full mx-auto space-y-3 pb-2">
        <div className="space-y-1">
          <button
            type="button"
            onPointerDown={startDoneHold}
            onPointerUp={stopDoneHold}
            onPointerLeave={stopDoneHold}
            onPointerCancel={stopDoneHold}
            style={{ touchAction: 'none' }}
            className="relative w-full min-h-[50px] px-4 rounded-2xl bg-[#13131C] border border-[#34D399]/35 text-[#34D399] text-xs sm:text-sm font-semibold overflow-hidden flex items-center justify-center gap-2 cursor-pointer"
          >
            <span
              className="absolute inset-y-0 start-0 bg-[#34D399]/30 transition-[width] duration-100"
              style={{ width: `${donePct}%` }}
              aria-hidden="true"
            />
            <Check className="w-4 h-4 relative z-10 shrink-0" />
            <span className="relative z-10 font-mono-tabular">
              {doneRemainingSec !== null
                ? (() => {
                    const mm = String(Math.floor(doneRemainingSec / 60)).padStart(2, '0');
                    const ss = String(doneRemainingSec % 60).padStart(2, '0');
                    return lang === 'ar'
                      ? `كمّل ضغط لتأكيد الإنجاز... باقي ${mm}:${ss}`
                      : `Keep holding to confirm... ${mm}:${ss}`;
                  })()
                : lang === 'ar'
                  ? 'أنا خلصتها بالفعل (اضغط مطوّلاً 5 دقايق)'
                  : 'I have done it (Hold 5 mins)'}
            </span>
          </button>
          <p className="text-[11px] text-slate-400 text-center">
            {lang === 'ar'
              ? 'الضغط 5 دقايق عشان ما تقفلش المهمة باندفاع قبل ما تخلص'
              : '5-minute hold prevents impulse dismissal unless genuinely completed'}
          </p>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onPointerDown={startSnoozeHold}
            onPointerUp={stopSnoozeHold}
            onPointerLeave={stopSnoozeHold}
            onPointerCancel={stopSnoozeHold}
            style={{ touchAction: 'none' }}
            className="relative w-full min-h-[50px] px-4 rounded-2xl bg-[#13131C] border border-white/10 text-slate-300 text-xs sm:text-sm font-semibold overflow-hidden flex items-center justify-center gap-2 cursor-pointer"
          >
            <span
              className="absolute inset-y-0 start-0 bg-[#FF5500]/55 transition-[width] duration-75"
              style={{ width: `${snoozePct}%` }}
              aria-hidden="true"
            />
            <Clock className="w-4 h-4 relative z-10 text-[#FF9B54]" />
            <span className="relative z-10">
              {snoozeRemainingSec !== null
                ? lang === 'ar'
                  ? `كمّل ضغط للتأجيل... باقي ${snoozeRemainingSec} ثانية`
                  : `Keep holding to snooze... ${snoozeRemainingSec}s`
                : lang === 'ar'
                  ? `أجّلها 3 دقايق (اضغط مطوّلاً ${requiredSnoozeSec} ثانية)`
                  : `Remind me later — 3 min window (Hold ${requiredSnoozeSec}s)`}
            </span>
          </button>

          <p className="text-[11px] text-slate-400 text-center font-mono-tabular">
            {lang === 'ar'
              ? `مستوى الاحتكاك ${tierIndex} (المحاولة ${attemptInTier}/3 · 10ث ← 20ث ← 30ث) · عدد التأجيلات: ${task.snoozeCount}`
              : `Friction tier ${tierIndex} (Try ${attemptInTier}/3 · 10s → 20s → 30s) · Snoozes: ${task.snoozeCount}`}
          </p>
        </div>
      </div>
    </motion.div>
  );
};
