import React, { useEffect, useRef } from 'react';
import { AppLang, formatDurationLabel, MicroStep, StudyTask } from '../types/grip';
import { BionicText } from './BionicText';
import { Bell, BellRing, Play, X } from 'lucide-react';

interface PriorityNotificationButtonProps {
  lang: AppLang;
  isLight: boolean;
  bionic: boolean;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  heroTask: StudyTask | null;
  heroNextStep: MicroStep | null;
  onStartFocus: () => void;
  onOpenEnforcement: () => void;
  onAddTask: () => void;
}

/**
 * Compact Header Priority Notification ("أولويتك دلوقتي / Your Single Priority Now"):
 * - Zero vertical space stolen from workspace tabs.
 * - Salience gradient for ADHD object permanence:
 *   • Clear: calm neutral Bell icon, no badge.
 *   • Active on-track: restrained charcoal/silver badge ("1").
 *   • Snoozed / overdue: escalated high-contrast amber-orange BellRing + snooze count + explicit text state.
 * - Accessible: closes on Escape or outside click, returns focus cleanly to trigger, RTL & LTR safe.
 */
export const PriorityNotificationButton: React.FC<PriorityNotificationButtonProps> = ({
  lang,
  isLight,
  bionic,
  open,
  onOpenChange,
  heroTask,
  heroNextStep,
  onStartFocus,
  onOpenEnforcement,
  onAddTask,
}) => {
  const isAr = lang === 'ar';
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const salience: 'clear' | 'active' | 'urgent' = !heroTask
    ? 'clear'
    : heroTask.snoozeCount > 0
      ? 'urgent'
      : 'active';

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);

  const closeAndReturnFocus = () => {
    onOpenChange(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          heroTask
            ? isAr
              ? `أولويتك دلوقتي: ${heroTask.title}${
                  heroTask.snoozeCount > 0 ? ` — مؤجلة ${heroTask.snoozeCount} مرة` : ''
                }`
              : `Single priority now: ${heroTask.title}${
                  heroTask.snoozeCount > 0 ? ` — snoozed ${heroTask.snoozeCount} times` : ''
                }`
            : isAr
              ? 'أولويتك دلوقتي: لا توجد مهام معلقة'
              : 'Single priority now: all clear'
        }
        title={
          heroTask
            ? `${isAr ? 'أولويتك دلوقتي:' : 'Priority now:'} ${heroTask.title}`
            : isAr
              ? 'لا توجد أولويات معلقة'
              : 'All clear'
        }
        className={`relative min-h-[40px] min-w-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 ${
          open
            ? isLight
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-200 text-slate-900 border-slate-200'
            : salience === 'urgent'
              ? isLight
                ? 'bg-[#FFF4EB] hover:bg-[#FFE8D6] border-[#FF5500]/45 text-[#C2410C]'
                : 'bg-[#2A1710] hover:bg-[#381E14] border-[#FF7B29]/50 text-[#FF9B54]'
              : isLight
                ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-800'
                : 'bg-[#13131C] hover:bg-[#1B1B27] border-white/[0.08] text-slate-200'
        }`}
      >
        {salience === 'clear' ? (
          <Bell className="w-4 h-4 shrink-0 opacity-75" />
        ) : (
          <BellRing className="w-4 h-4 shrink-0" />
        )}

        {heroTask && (
          <span
            className={`absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold font-mono-tabular flex items-center justify-center keep-white ${
              salience === 'urgent'
                ? 'bg-[#EA580C] text-white'
                : isLight
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-200 text-slate-900'
            }`}
          >
            {salience === 'urgent' ? heroTask.snoozeCount : 1}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label={isAr ? 'أولويتك دلوقتي' : 'Your Single Priority Now'}
            className={`fixed sm:absolute top-16 sm:top-12 start-4 end-4 sm:start-auto sm:end-0 sm:w-[372px] z-50 rounded-2xl p-4 space-y-3.5 border transition-all ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900 shadow-[0_18px_48px_rgba(15,23,42,0.18)]'
                : 'bg-[#141720] border-white/12 text-slate-100 shadow-[0_20px_54px_rgba(0,0,0,0.68)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className={`font-extrabold ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  {isAr ? 'أولويتك دلوقتي' : 'Your Single Priority Now'}
                </span>
                {salience === 'urgent' && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="font-bold text-[#EA580C] dark:text-[#FF9B54]">
                      {isAr ? 'محتاجة تبدأ' : 'Needs start'}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={closeAndReturnFocus}
                aria-label={isAr ? 'إغلاق إشعار الأولوية' : 'Close priority notification'}
                className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center cursor-pointer ${
                  isLight
                    ? 'text-slate-500 hover:bg-slate-100'
                    : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {heroTask ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span>{heroTask.subject}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono-tabular">
                      {formatDurationLabel(heroTask.estimatedMinutes, lang)}
                    </span>
                    {heroTask.snoozeCount > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#EA580C] dark:text-[#FF9B54] font-semibold font-mono-tabular">
                          {isAr
                            ? `أجلتها ${heroTask.snoozeCount} مرة`
                            : `Snoozed ${heroTask.snoozeCount}x`}
                        </span>
                      </>
                    )}
                  </p>
                  <p
                    className={`text-sm font-bold leading-snug ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    <BionicText text={heroTask.title} enabled={bionic} />
                  </p>
                </div>

                {heroNextStep && (
                  <div
                    className={`rounded-xl p-3 space-y-1 border ${
                      isLight
                        ? 'bg-slate-50 border-slate-200/80'
                        : 'bg-white/[0.04] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{isAr ? 'أول خطوة صغيرة بس:' : 'Just this tiny step:'}</span>
                      <span className="font-mono-tabular font-bold">
                        {heroNextStep.minutes} {isAr ? 'د' : 'm'}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">
                      <BionicText text={heroNextStep.text} enabled={bionic} />
                    </p>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onStartFocus();
                    }}
                    className={`w-full min-h-[44px] px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-slate-900 hover:bg-slate-800 text-white keep-white'
                        : 'bg-slate-100 hover:bg-white text-slate-900'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>{isAr ? 'ابدأ التركيز دلوقتي' : 'Start Focus Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenEnforcement();
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-200'
                    }`}
                  >
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {isAr ? 'تذكير النية / تأكيد الإنجاز' : 'Why-Lock / Verify Done'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                  {isAr
                    ? 'عاش! مفيش مهام معلقة دلوقتي. تقدر تضيف مهمة جديدة أو تكلم جريب.'
                    : 'All clear! No pending priority right now. Add a new task whenever you are ready.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onAddTask();
                  }}
                  className={`w-full min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer ${
                    isLight
                      ? 'bg-slate-900 hover:bg-slate-800 text-white keep-white'
                      : 'bg-slate-100 hover:bg-white text-slate-900'
                  }`}
                >
                  {isAr ? 'أضف مهمة جديدة' : 'Add Task'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
