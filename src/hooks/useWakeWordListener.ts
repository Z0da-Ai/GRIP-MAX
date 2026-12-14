import { useCallback, useEffect, useRef, useState } from 'react';
import { AppLang } from '../types/grip';

interface SpeechRecEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal?: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: SpeechRecEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type WakeWordStatus = 'off' | 'armed' | 'listening' | 'unsupported' | 'denied';

/** Normalize Arabic letters/diacritics & English casing for reliable wake-phrase matching */
function normalizeSpoken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches natural spoken variations of "أهلاً جريب" / "Hi Grip"
 * (including common browser Speech-to-Text phonetic transcriptions)
 */
export function matchesGripWakeWord(transcript: string): boolean {
  const norm = normalizeSpoken(transcript);
  if (!norm) return false;

  // English / mixed wake phrases
  if (
    /\b(hi|hey|hello|ok|okay|yo|ahlan)\s+(grip|gripo|grape|greep|crib|grit|greb|grab)\b/i.test(
      norm
    )
  ) {
    return true;
  }

  // Arabic greeting + Grip (handles Egyptian/Gulf/Levantine STT phonetic variants: جريب/قريب/غريب/كريب/جرب)
  if (
    /(اهلا|اهلين|هاي|هلو|مرحبا|الو|يا|ازيك|سلام)\s+(يا\s+)?(جريب|جريبو|قريب|غريب|كريب|غريبو|قريبو|جرب|grip|gripo)/i.test(
      norm
    )
  ) {
    return true;
  }

  // Direct clear "جريب" / "جريبو" invocation when short phrase
  if (/^(جريب|جريبو|يا جريب|اهلا جريب|هاي جريب)$/.test(norm)) {
    return true;
  }

  return false;
}

/** Play a subtle, warm two-note wake chime so the user hears Grip wake up immediately */
function playWakeChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 (warm ascending fifth)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.24);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 550);
  } catch {
    // ignore audio errors
  }
}

interface UseWakeWordOptions {
  enabled: boolean;
  paused: boolean;
  lang: AppLang;
  onWakeDetected: () => void;
}

/**
 * Lightweight background Wake-Word listener ("أهلاً جريب" / "Hi Grip"):
 * - Automatically pauses whenever Gemini Live call is open so there is zero mic conflict
 * - Automatically resumes once the Live call ends
 * - Arms gracefully on first user interaction if browser blocks auto-mic start
 */
export function useWakeWordListener({
  enabled,
  paused,
  lang,
  onWakeDetected,
}: UseWakeWordOptions) {
  const [status, setStatus] = useState<WakeWordStatus>(() => {
    if (typeof window === 'undefined') return 'off';
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    if (!win.SpeechRecognition && !win.webkitSpeechRecognition) return 'unsupported';
    return enabled ? 'armed' : 'off';
  });

  const recRef = useRef<SpeechRecInstance | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const activeRef = useRef(false);
  const deniedRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const enabledRef = useRef(enabled);
  const pausedRef = useRef(paused);
  const langRef = useRef(lang);
  const onWakeRef = useRef(onWakeDetected);

  enabledRef.current = enabled;
  pausedRef.current = paused;
  langRef.current = lang;
  onWakeRef.current = onWakeDetected;

  const stopListener = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    activeRef.current = false;
    if (recRef.current) {
      try {
        recRef.current.onstart = null;
        recRef.current.onend = null;
        recRef.current.onerror = null;
        recRef.current.onresult = null;
        recRef.current.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
  }, []);

  const canListenNow = useCallback(() => {
    if (!enabledRef.current || pausedRef.current || deniedRef.current) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    // Web Speech API requires network speech servers in Chromium/Safari; avoid tight offline error loops
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    return true;
  }, []);

  const startListener = useCallback(
    (forceRetryDenied = false) => {
      if (forceRetryDenied) {
        deniedRef.current = false;
        consecutiveErrorsRef.current = 0;
      }
      if (!canListenNow() || activeRef.current) return;
      if (typeof window === 'undefined') return;

      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecInstance;
        webkitSpeechRecognition?: new () => SpeechRecInstance;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) {
        setStatus('unsupported');
        return;
      }

      stopListener();

      const rec = new SpeechRec();
      // ar-EG understands both Arabic dialects ("أهلاً جريب") AND common English ("Hi Grip")
      rec.lang = langRef.current === 'ar' ? 'ar-EG' : 'en-US';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onstart = () => {
        activeRef.current = true;
        consecutiveErrorsRef.current = 0;
        setStatus('listening');
      };

      rec.onresult = (ev: SpeechRecEvent) => {
        if (Date.now() < cooldownUntilRef.current) return;
        let combined = '';
        for (let i = Math.max(0, ev.resultIndex); i < ev.results.length; i += 1) {
          combined += ` ${ev.results[i][0].transcript}`;
        }
        if (matchesGripWakeWord(combined)) {
          cooldownUntilRef.current = Date.now() + 2800;
          stopListener();
          playWakeChime();
          setStatus('armed');
          onWakeRef.current();
        }
      };

      rec.onerror = (ev: { error?: string }) => {
        activeRef.current = false;
        const errCode = ev?.error || '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          deniedRef.current = true;
          stopListener();
          setStatus('denied');
          return;
        }
        // Exponential backoff prevents mobile battery drain & network retry storms
        consecutiveErrorsRef.current = Math.min(consecutiveErrorsRef.current + 1, 5);
        const backoffMs = Math.min(15_000, 900 * Math.pow(2, consecutiveErrorsRef.current - 1));
        if (canListenNow()) {
          setStatus('armed');
          restartTimerRef.current = window.setTimeout(() => {
            startListener(false);
          }, backoffMs);
        }
      };

      rec.onend = () => {
        activeRef.current = false;
        if (canListenNow()) {
          const delayMs = consecutiveErrorsRef.current > 0 ? 1800 : 500;
          restartTimerRef.current = window.setTimeout(() => {
            startListener(false);
          }, delayMs);
        } else if (!enabledRef.current) {
          setStatus('off');
        } else if (!deniedRef.current) {
          setStatus('armed');
        }
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        activeRef.current = false;
        setStatus('armed');
      }
    },
    [canListenNow, stopListener]
  );

  useEffect(() => {
    if (!enabled) {
      deniedRef.current = false;
      stopListener();
      setStatus((prev) => (prev === 'unsupported' ? 'unsupported' : 'off'));
      return;
    }

    if (paused) {
      stopListener();
      setStatus((prev) =>
        prev === 'unsupported' || prev === 'denied' ? prev : 'armed'
      );
      return;
    }

    startListener(false);

    const handleUserGesture = () => {
      // Never re-prompt on background gestures once the user denied mic permission
      if (canListenNow() && !activeRef.current) {
        startListener(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopListener();
        if (!deniedRef.current) setStatus('armed');
      } else if (canListenNow() && !activeRef.current) {
        startListener(false);
      }
    };

    const handleOnline = () => {
      if (canListenNow() && !activeRef.current) {
        consecutiveErrorsRef.current = 0;
        startListener(false);
      }
    };

    const handleOffline = () => {
      stopListener();
      if (!deniedRef.current) setStatus('armed');
    };

    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('keydown', handleUserGesture, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('pointerdown', handleUserGesture);
      window.removeEventListener('keydown', handleUserGesture);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      stopListener();
    };
  }, [enabled, paused, lang, canListenNow, startListener, stopListener]);

  const armNow = useCallback(() => {
    startListener(true);
  }, [startListener]);

  return {
    status,
    armNow,
  };
}
