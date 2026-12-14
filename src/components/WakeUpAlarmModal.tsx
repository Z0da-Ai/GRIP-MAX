import React, { useEffect, useState } from 'react';
import { AppLang, CalendarBlock } from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { AlarmClock, Check, Sun, Volume2, VolumeX, X } from 'lucide-react';

interface WakeUpAlarmModalProps {
  block: CalendarBlock | null;
  lang: AppLang;
  bionicReading: boolean;
  onAwakeAndReady: () => void;
  onClose: () => void;
}

function playSoftAlarmChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const tones = [440, 554.37, 659.25];
    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  } catch {
    // Web Audio may be blocked until user interaction
  }
}

export const WakeUpAlarmModal: React.FC<WakeUpAlarmModalProps> = ({
  block,
  lang,
  bionicReading,
  onAwakeAndReady,
  onClose,
}) => {
  const [awakeStep, setAwakeStep] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!block || muted || awakeStep) return;
    playSoftAlarmChime();
    const id = window.setInterval(playSoftAlarmChime, 3800);
    return () => window.clearInterval(id);
  }, [block, muted, awakeStep]);

  if (!block) return null;

  const prepMins = block.prepMinutesBefore || 30;
  const isRtl = lang === 'ar';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B0B10]/98 backdrop-blur-md flex items-center justify-center p-5"
    >
      <div className="w-full max-w-md grip-card rounded-3xl p-6 text-center space-y-6">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#60A5FA] flex items-center gap-1.5">
            <AlarmClock className="w-4 h-4" />
            <span>
              {block.isFirstLecture
                ? lang === 'ar'
                  ? 'منبه أول محاضرة'
                  : 'First Lecture Wake-Up'
                : lang === 'ar'
                  ? 'تجهيز قبل الميعاد'
                  : 'Pre-Session Prep'}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute alarm chime' : 'Mute alarm chime'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#1B1B27] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#60A5FA]" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alarm"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#1B1B27] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center">
          <GripoMascot mood={awakeStep ? 'happy' : 'sleeping'} size={118} />
        </div>

        <div className="space-y-2">
          <p className="font-mono-tabular text-4xl font-bold text-white">
            {block.startTime}
          </p>
          <h2 className="text-lg font-bold text-white">
            <BionicText text={block.title} enabled={bionicReading} />
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            <BionicText
              text={
                lang === 'ar'
                  ? `صباح الفل يا بطل! ميعادك بعد ${prepMins} دقيقة. قوم اغسل وشك واجهز بهدوء من غير جري ولا توتر.`
                  : `Good morning! Your session starts in ${prepMins} minutes. Stand up, splash some water, and get ready calmly.`
              }
              enabled={bionicReading}
            />
          </p>
          <p className="text-[11px] text-slate-500">
            {lang === 'ar'
              ? 'ملاحظة: منبه الويب يرن تلقائياً طالما تطبيق جريب مفتوح في المتصفح.'
              : 'Note: Browser wake-up alarms chime automatically while Grip is open.'}
          </p>
        </div>

        <div className="space-y-2.5 pt-2">
          {!awakeStep ? (
            <button
              type="button"
              onClick={() => setAwakeStep(true)}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-[#60A5FA] hover:bg-[#3B82F6] text-[#0B0B10] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Sun className="w-5 h-5" />
              <span>{lang === 'ar' ? 'صحيت وقايم أجهز' : "I'm Up & Getting Ready"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAwakeStep(false);
                onAwakeAndReady();
              }}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-[#34D399] hover:bg-[#10B981] text-[#0B0B10] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Check className="w-5 h-5 stroke-[2.5]" />
              <span>{lang === 'ar' ? 'جاهز لليوم — ادخل لوحة التحكم' : 'Ready for Today'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
