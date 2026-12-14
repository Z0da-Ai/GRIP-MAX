import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppLang, GripoMood } from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { X } from 'lucide-react';

interface FloatingGripoProps {
  mood: GripoMood;
  lang: AppLang;
  /** External contextual note (e.g., Scroll Guard caught Shorts/Reels, or task finished) */
  bubbleText: string | null;
  onDismissBubble: () => void;
  onShortTap: () => void;
  onLongPressTalk: () => void;
}

const FIRST_TIP_STORAGE_KEY = 'gripo_orb_first_tip_dismissed_v2';

const PERIODIC_THOUGHTS_AR = [
  'بتفكر في إيه دلوقتي؟ اضغط مطوّلاً واحكيلي',
  'لو حسيت نفسك بتسكرول شورتس أو ريلز.. أنا هنا أرجعك',
  'خطوة واحدة صغيرة دلوقتي أريح من ألف خطة بعدين',
  'خد نفس عميق.. ركّز في حاجة واحدة بس على مهلك',
  'جالك فكرة فجأة؟ اضغط مطوّلاً واحفظها في الأفكار',
];

const PERIODIC_THOUGHTS_EN = [
  'What is on your mind? Hold to talk to me',
  'Caught yourself scrolling Shorts or Reels? I have your back',
  'One tiny step right now beats a huge plan later',
  'Take a slow breath — just one calm thing at a time',
  'Random idea popped up? Hold to park it safely',
];

/**
 * Floating translucent Gripo companion:
 * - Soft, light, eye-friendly pastel orb with balanced translucency (~62% resting, ~95% on hover/hold)
 *   so content behind it stays visible while you still notice Gripo effortlessly.
 * - Zero permanent text or sound/timer icons.
 * - First-time onboarding tip with an X dismiss button (shown once only).
 * - Occasional gentle auto-fading thought notes (~every 48s for 6s) or instant contextual alerts (like Scroll Guard).
 * - While holding (Long-Press to Talk), a clean translucent voice note pops up right above the orb and disappears when done.
 */
export const FloatingGripo: React.FC<FloatingGripoProps> = ({
  mood,
  lang,
  bubbleText,
  onDismissBubble,
  onShortTap,
  onLongPressTalk,
}) => {
  const isRtl = lang === 'ar';

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 20, y: 520 };
    return {
      x: isRtl ? 16 : Math.max(16, window.innerWidth - 88),
      y: Math.max(120, window.innerHeight - 156),
    };
  });

  const [isDragging, setIsDragging] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  // First-time tip (only shown once until dismissed via X)
  const [showFirstTip, setShowFirstTip] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FIRST_TIP_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  // Periodic gentle auto-fading thought note
  const [periodicNote, setPeriodicNote] = useState<string | null>(null);
  const thoughtIndexRef = useRef(0);

  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  // Keep inside viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      setPos((prev) => ({
        x: Math.min(Math.max(14, prev.x), Math.max(14, window.innerWidth - 84)),
        y: Math.min(Math.max(76, prev.y), Math.max(76, window.innerHeight - 116)),
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Auto-hide external contextual bubble after 6 seconds so it never clutters the screen permanently
  useEffect(() => {
    if (!bubbleText) return;
    const id = window.setTimeout(() => {
      onDismissBubble();
    }, 6200);
    return () => window.clearTimeout(id);
  }, [bubbleText, onDismissBubble]);

  // Occasional gentle thought note every ~48s (only after first tip is dismissed and no external note active)
  useEffect(() => {
    if (showFirstTip) return;
    let hideTimeout: number | null = null;
    const interval = window.setInterval(() => {
      const pool = lang === 'ar' ? PERIODIC_THOUGHTS_AR : PERIODIC_THOUGHTS_EN;
      const nextText = pool[thoughtIndexRef.current % pool.length];
      thoughtIndexRef.current += 1;
      setPeriodicNote(nextText);
      hideTimeout = window.setTimeout(() => {
        setPeriodicNote(null);
      }, 5800);
    }, 48000);

    return () => {
      window.clearInterval(interval);
      if (hideTimeout !== null) window.clearTimeout(hideTimeout);
    };
  }, [lang, showFirstTip]);

  const dismissFirstTip = () => {
    setShowFirstTip(false);
    try {
      localStorage.setItem(FIRST_TIP_STORAGE_KEY, '1');
    } catch {
      // ignore storage failure
    }
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
  };

  useEffect(() => () => clearHoldTimer(), []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    longPressFiredRef.current = false;
    setIsHolding(true);

    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };

    holdTimerRef.current = window.setTimeout(() => {
      if (dragStartRef.current && !dragStartRef.current.moved) {
        longPressFiredRef.current = true;
        setIsHolding(false);
        if (showFirstTip) dismissFirstTip();
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(24);
          } catch {
            // ignore
          }
        }
        onLongPressTalk();
      }
    }, 340);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.pointerX;
    const dy = e.clientY - start.pointerY;

    if (Math.hypot(dx, dy) > 8) {
      start.moved = true;
      setIsDragging(true);
      clearHoldTimer();
      const nextX = Math.min(
        Math.max(10, start.originX + dx),
        window.innerWidth - 82
      );
      const nextY = Math.min(
        Math.max(72, start.originY + dy),
        window.innerHeight - 104
      );
      setPos({ x: nextX, y: nextY });
    }
  };

  const handlePointerUp = () => {
    clearHoldTimer();
    const start = dragStartRef.current;
    dragStartRef.current = null;

    if (start?.moved) {
      setIsDragging(false);
      const snapToLeft = pos.x + 34 < window.innerWidth / 2;
      setPos((prev) => ({
        x: snapToLeft ? 14 : Math.max(14, window.innerWidth - 82),
        y: prev.y,
      }));
      return;
    }

    if (!longPressFiredRef.current) {
      onShortTap();
    }
  };

  const isOnLeftHalf =
    typeof window !== 'undefined' ? pos.x + 34 < window.innerWidth / 2 : true;

  // Priority of transient translucent note:
  // 1) Active Long-Press voice note ("سمعاك... اتكلم دلوقتي")
  // 2) Contextual alert (Scroll Guard exit / celebration / impulse check)
  // 3) First-time onboarding tip (dismissable once via X)
  // 4) Occasional gentle periodic thought (auto-fades)
  const activeNote: { text: string; closable: boolean; onClose?: () => void; isVoice?: boolean } | null =
    isHolding
      ? {
          text:
            lang === 'ar'
              ? 'خليك ضاغط ثانية... هسمعك دلوقتي'
              : 'Keep holding a moment... listening',
          closable: false,
          isVoice: true,
        }
      : bubbleText
        ? {
            text: bubbleText,
            closable: true,
            onClose: onDismissBubble,
          }
        : showFirstTip
          ? {
              text:
                lang === 'ar'
                  ? 'اضغط عليّا مطوّلاً عشان تتكلم معايا، واسحبني لأي مكان يناسبك'
                  : 'Press and hold me to talk, or drag me anywhere on screen',
              closable: true,
              onClose: dismissFirstTip,
            }
          : periodicNote
            ? {
                text: periodicNote,
                closable: true,
                onClose: () => setPeriodicNote(null),
              }
            : null;

  return (
    <div
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: isDragging
          ? 'none'
          : 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="fixed top-0 left-0 z-40 pointer-events-none"
    >
      <div className="relative pointer-events-auto">
        {/* Soft, Translucent Auto-Hiding Note (never blocks screen permanently) */}
        <AnimatePresence>
          {activeNote && !isDragging && (
            <motion.div
              key={activeNote.text}
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              dir={isRtl ? 'rtl' : 'ltr'}
              className={`absolute bottom-[74px] w-60 px-3.5 py-2.5 rounded-2xl gripo-floating-note backdrop-blur-xl ${
                isOnLeftHalf ? 'left-0' : 'right-0'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium leading-relaxed gripo-floating-note-text">
                  {activeNote.text}
                </p>
                {activeNote.closable && activeNote.onClose && (
                  <button
                    type="button"
                    onClick={activeNote.onClose}
                    aria-label="Dismiss note"
                    className="gripo-floating-note-close shrink-0 p-0.5 rounded-md cursor-pointer transition-opacity"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Translucent, Calm Pastel Floating Orb (see-through at rest, crisp on interaction) */}
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          style={{
            touchAction: 'none',
            opacity: isHolding || isDragging ? 0.98 : isHovered ? 0.88 : 0.64,
          }}
          aria-label={
            lang === 'ar'
              ? 'جريب — اضغط مطوّلاً للتكلم أو اسحب للتحريك'
              : 'Grip — hold to talk or drag to move'
          }
          className={`relative w-[62px] h-[62px] rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-slate-400 transition-all duration-200 ${
            isHolding ? 'scale-110' : 'hover:scale-105'
          }`}
        >
          <GripoMascot
            mood={isHolding ? 'listening' : mood}
            accent="neutral"
            size={56}
            animate={!isDragging}
            translucent={true}
            className="relative z-10"
          />
        </button>
      </div>
    </div>
  );
};
