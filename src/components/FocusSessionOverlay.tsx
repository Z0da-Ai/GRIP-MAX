import React, { useEffect, useRef, useState } from 'react';
import { AppLang, formatDurationLabel, MicroStep, StudyTask } from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { Check, Lightbulb, Pause, Play, Send } from 'lucide-react';

interface FocusSessionOverlayProps {
  task: StudyTask;
  activeStep: MicroStep | null;
  focusSpanMin: number;
  lang: AppLang;
  bionicReading: boolean;
  onCompleteStep: (minutesFocused: number) => void;
  onCaptureIntention: (text: string) => void;
  onExitCalmly: () => void;
}

export const FocusSessionOverlay: React.FC<FocusSessionOverlayProps> = ({
  task,
  activeStep,
  focusSpanMin,
  lang,
  bionicReading,
  onCompleteStep,
  onCaptureIntention,
  onExitCalmly,
}) => {
  const sessionMinutes = activeStep
    ? Math.min(focusSpanMin, Math.max(3, activeStep.minutes))
    : Math.min(25, focusSpanMin || 15);
  const totalSeconds = sessionMinutes * 60;

  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [isPaused, setIsPaused] = useState(false);
  const [holdPercent, setHoldPercent] = useState(0);
  const [intentionText, setIntentionText] = useState('');
  const [intentionSaved, setIntentionSaved] = useState(false);

  const holdIntervalRef = useRef<number | null>(null);
  const endTimeRef = useRef<number | null>(null);
  const hasChimedfRef = useRef(false);

  const playGentleChime = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t = ctx.currentTime + idx * 0.16;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.12, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    } catch {
      // ignore audio context restrictions
    }
  };

  useEffect(() => {
    setSecondsLeft(totalSeconds);
    hasChimedfRef.current = false;
    endTimeRef.current = Date.now() + totalSeconds * 1000;
  }, [totalSeconds, activeStep?.id]);

  useEffect(() => {
    if (isPaused) {
      endTimeRef.current = null;
      return;
    }
    if (secondsLeft <= 0) return;

    endTimeRef.current = Date.now() + secondsLeft * 1000;

    const tick = () => {
      if (!endTimeRef.current) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !hasChimedfRef.current) {
        hasChimedfRef.current = true;
        playGentleChime();
      }
    };

    const id = window.setInterval(tick, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused]);

  const stopHold = () => {
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldPercent(0);
  };

  useEffect(() => () => stopHold(), []);

  const startHold = () => {
    stopHold();
    const startMs = Date.now();
    holdIntervalRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startMs) / 4000) * 100);
      setHoldPercent(pct);
      if (pct >= 100) {
        stopHold();
        onExitCalmly();
      }
    }, 35);
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const progressRatio = totalSeconds > 0 ? (totalSeconds - secondsLeft) / totalSeconds : 0;
  const radius = 94;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  const elapsedMinutes = Math.max(
    1,
    Math.round((totalSeconds - secondsLeft) / 60) || sessionMinutes
  );

  const handleSaveIntention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!intentionText.trim()) return;
    onCaptureIntention(intentionText.trim());
    setIntentionText('');
    setIntentionSaved(true);
    window.setTimeout(() => setIntentionSaved(false), 2000);
  };

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B0B10] text-slate-100 flex flex-col justify-between p-5 sm:p-6 select-none overflow-y-auto"
    >
      {/* Top Bar + Quick Intention Parking */}
      <header className="max-w-md w-full mx-auto space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GripoMascot mood="reading" size={34} animate={false} />
            <span className="text-sm font-semibold text-[#C4B5FD]">
              {lang === 'ar' ? 'جلسة مذاكرة مع جريب' : 'Studying with Grip'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#13131C] border border-white/[0.07] text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>
              {isPaused
                ? lang === 'ar'
                  ? 'كمّل'
                  : 'Resume'
                : lang === 'ar'
                  ? 'استراحة'
                  : 'Pause'}
            </span>
          </button>
        </div>

        {/* Quick Intention Capture while studying */}
        <form
          onSubmit={handleSaveIntention}
          className="flex items-center gap-2 p-2 rounded-xl bg-[#13131C] border border-white/[0.06]"
        >
          <Lightbulb className="w-4 h-4 text-[#FACC15] shrink-0 ms-1.5" />
          <input
            type="text"
            value={intentionText}
            onChange={(e) => setIntentionText(e.target.value)}
            placeholder={
              intentionSaved
                ? lang === 'ar'
                  ? 'اتحفظت في النوايا ✓ كمّل مذاكرة'
                  : 'Parked in Intentions ✓ keep going'
                : lang === 'ar'
                  ? 'فكرة شتتتك؟ ارميها هنا وما تفكرش فيها...'
                  : 'Random thought? Park it here and keep focusing...'
            }
            className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 outline-none select-text"
          />
          <button
            type="submit"
            disabled={!intentionText.trim()}
            aria-label="Park intention"
            className="min-h-[34px] min-w-[34px] rounded-lg bg-[#FACC15] disabled:opacity-30 text-[#0B0B10] flex items-center justify-center cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </header>

      {/* Center Single-Step Focus Timer */}
      <main className="max-w-md w-full mx-auto my-auto py-6 flex flex-col items-center text-center gap-5">
        <div className="space-y-1">
          <p className="text-xs text-[#8B5CF6] font-medium">
            {task.subject} · {formatDurationLabel(task.estimatedMinutes, lang)}
          </p>
          <h1
            className="text-xl sm:text-2xl font-bold text-white leading-snug"
            style={{ textWrap: 'balance' }}
          >
            <BionicText text={task.title} enabled={bionicReading} />
          </h1>
        </div>

        <div className="relative w-52 h-52 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 212 212" aria-hidden="true">
            <circle
              cx="106"
              cy="106"
              r={radius}
              stroke="var(--grip-elevated)"
              strokeWidth="10"
              fill="var(--grip-surface)"
            />
            <circle
              cx="106"
              cy="106"
              r={radius}
              stroke="#8B5CF6"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 400ms ease-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-5">
            <span className="font-mono-tabular text-5xl font-bold text-white tracking-tight">
              {mm}:{ss}
            </span>
            <span className="text-xs text-slate-400 mt-1.5">
              {lang === 'ar' ? 'خطوة واحدة بس' : 'Just one step'}
            </span>
          </div>
        </div>

        {activeStep && (
          <div className="w-full grip-card rounded-2xl p-4 text-start space-y-1">
            <p className="text-xs text-slate-400">
              {lang === 'ar' ? 'الخطوة اللي شغالين عليها دلوقتي:' : 'Current micro-step:'}
            </p>
            <p className="text-sm font-medium text-white leading-relaxed">
              <BionicText text={activeStep.text} enabled={bionicReading} />
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => onCompleteStep(elapsedMinutes)}
          className="w-full min-h-[52px] px-6 rounded-2xl bg-[#FB923C] hover:bg-[#F97316] text-[#0B0B10] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Check className="w-5 h-5 stroke-[2.5]" />
          <span>{lang === 'ar' ? 'خلصت الخطوة دي!' : 'Finished This Step!'}</span>
        </button>
      </main>

      {/* Calm Hold-to-Exit */}
      <footer className="max-w-md w-full mx-auto pb-1">
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          style={{ touchAction: 'none' }}
          className="relative w-full min-h-[46px] px-4 rounded-2xl bg-[#13131C] border border-white/[0.08] text-slate-300 text-xs font-semibold overflow-hidden flex items-center justify-center cursor-pointer"
        >
          <span
            className="absolute inset-y-0 start-0 bg-[#6D28D9]/45 transition-[width] duration-75"
            style={{ width: `${holdPercent}%` }}
            aria-hidden="true"
          />
          <span className="relative z-10">
            {lang === 'ar' ? 'اضغط مطوّلاً 4 ثواني للخروج' : 'Hold 4s calmly to exit'}
          </span>
        </button>
      </footer>
    </div>
  );
};
