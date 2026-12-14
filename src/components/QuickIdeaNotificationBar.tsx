import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppLang } from '../types/grip';
import { Bell, Check, Clock, Lightbulb, Mic, MicOff, Send, X } from 'lucide-react';

interface QuickIdeaNotificationBarProps {
  lang: AppLang;
  visible: boolean;
  onCaptureIdeaWithReminder: (text: string, remindInMinutes: number) => void;
  onHideBar: () => void;
}

interface SpeechRecLite {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  start: () => void;
  stop: () => void;
}

/**
 * Persistent Top Quick-Idea Notification Bar (Lockscreen / Status-Shade Concept):
 * - Always reachable from the top without digging into menus or waiting for pop-ups.
 * - One tap opens instant voice/text capture ("عندي فكرة كذا كذا") + sets an automatic reminder ("فكّرني بيها في أقرب وقت").
 * - Optionally hooks into real OS/Browser Notifications so reminders pop up outside the tab too!
 */
export const QuickIdeaNotificationBar: React.FC<QuickIdeaNotificationBarProps> = ({
  lang,
  visible,
  onCaptureIdeaWithReminder,
  onHideBar,
}) => {
  const isRtl = lang === 'ar';
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState('');
  const [remindMinutes, setRemindMinutes] = useState<number>(15);
  const [isListening, setIsListening] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const recRef = useRef<SpeechRecLite | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  if (!visible) return null;

  const requestSystemNotification = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        new Notification(lang === 'ar' ? 'جريب · فكرة سريعة' : 'Grip · Quick Idea', {
          body:
            lang === 'ar'
              ? 'إشعار الأفكار السريعة شغّال! هفكرك بأفكارك في أقرب وقت حتى لو قافل التطبيق.'
              : 'Quick Idea reminders enabled! I will ping you as soon as you are free.',
        });
      }
    } catch {
      // ignore browser blocks
    }
  };

  const toggleVoice = () => {
    if (isListening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLite;
      webkitSpeechRecognition?: new () => SpeechRecLite;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = lang === 'ar' ? 'ar-EG' : 'en-US';
    rec.continuous = false;
    rec.interimResults = true;
    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    rec.onresult = (ev) => {
      let out = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        out += ev.results[i][0].transcript;
      }
      setText(out.trim());
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSave = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    if (isListening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }
    onCaptureIdeaWithReminder(cleaned, remindMinutes);
    setText('');
    setExpanded(false);
    setSavedBanner(
      lang === 'ar'
        ? `اتحفظت في الأفكار وهفكرك بيها بعد ${remindMinutes} دقيقة ✓`
        : `Saved to Ideas — reminding you in ${remindMinutes}m ✓`
    );
    window.setTimeout(() => setSavedBanner(null), 3200);
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-2.5">
      <div className="rounded-2xl bg-white dark:bg-[#13141E]/95 border border-[#F5B700]/45 dark:border-[#FFCC00]/30 shadow-[0_8px_26px_rgba(245,183,0,0.14)] dark:shadow-[0_8px_28px_rgba(255,204,0,0.10)] overflow-hidden transition-all">
        {/* Compact Persistent Notification Strip */}
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded((p) => !p)}
            className="flex-1 flex items-center gap-2.5 text-start min-w-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FFD426] to-[#F59E0B] text-[#1C1302] shadow-[0_4px_14px_rgba(245,158,11,0.35)] flex items-center justify-center shrink-0">
              <Lightbulb className="w-4 h-4 stroke-[2.5]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {savedBanner ||
                  (lang === 'ar'
                    ? 'إشعار فكرة سريعة · اضغط وسجّل فكرتك من بره في ثانية'
                    : 'Quick Idea Notification · Tap to capture & remind soon')}
              </p>
              {!expanded && !savedBanner && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {lang === 'ar'
                    ? 'سجّلها بصوتك أو كتابة وجريب يفكرك بيها في أقرب وقت'
                    : 'Speak or type a fleeting thought — Grip pings you soon'}
                </p>
              )}
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                if (!isListening) toggleVoice();
              }}
              aria-label={lang === 'ar' ? 'تسجيل فكرة بالصوت' : 'Voice capture idea'}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all ${
                isListening
                  ? 'bg-gradient-to-r from-[#FF701F] to-[#FF3D00] text-white shadow-[0_6px_18px_rgba(255,61,0,0.40)]'
                  : 'bg-gradient-to-r from-[#FFD426] to-[#F59E0B] hover:brightness-105 text-[#1C1302] shadow-[0_6px_16px_rgba(245,158,11,0.34)]'
              }`}
            >
              {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {isListening
                  ? lang === 'ar'
                    ? 'بسمعك...'
                    : 'Listening...'
                  : lang === 'ar'
                    ? 'عندي فكرة'
                    : 'I have an idea'}
              </span>
            </button>

            <button
              type="button"
              onClick={onHideBar}
              aria-label="Hide notification strip"
              className="min-h-[34px] min-w-[34px] rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Instant Inline Voice/Text Capture + "Remind Me Soon" Selector */}
        <AnimatePresence>
          {expanded && (
            <motion.form
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              onSubmit={handleSave}
              className="px-3.5 pb-3 pt-2 border-t border-slate-200 dark:border-white/[0.06] space-y-2.5 overflow-hidden"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  autoFocus
                  placeholder={
                    lang === 'ar'
                      ? 'قول أو اكتب: عندي فكرة كذا كذا...'
                      : 'Speak or type: I have an idea...'
                  }
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#1A1C26] border border-[#F59E0B]/40 focus:border-[#F59E0B] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none"
                />
                <button
                  type="submit"
                  disabled={!text.trim()}
                  className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#FFD426] to-[#F59E0B] hover:brightness-105 disabled:opacity-40 text-[#1C1302] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-[0_6px_16px_rgba(245,158,11,0.32)]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'احفظ وفكّرني' : 'Save & Remind'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-[#D97706] dark:text-[#FFE033]" />
                    <span>{lang === 'ar' ? 'فكّرني بيها:' : 'Remind me:'}</span>
                  </span>
                  {[
                    { m: 5, ar: 'أقرب وقت (5 د)', en: 'Soon (5m)' },
                    { m: 15, ar: 'بعد 15 د', en: 'In 15m' },
                    { m: 60, ar: 'بعد ساعة', en: 'In 1h' },
                  ].map((opt) => (
                    <button
                      key={opt.m}
                      type="button"
                      onClick={() => setRemindMinutes(opt.m)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                        remindMinutes === opt.m
                          ? 'bg-[#FFCC00] text-[#1C1302]'
                          : 'bg-slate-100 dark:bg-[#1A1C26] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? opt.ar : opt.en}
                    </button>
                  ))}
                </div>

                {notifPerm !== 'unsupported' && notifPerm !== 'granted' && (
                  <button
                    type="button"
                    onClick={requestSystemNotification}
                    className="text-[#B87800] dark:text-[#FFE033] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar'
                        ? 'فعّل إشعارات النظام للتذكير من بره'
                        : 'Enable OS notifications'}
                    </span>
                  </button>
                )}

                {notifPerm === 'granted' && (
                  <span className="text-[#00994C] dark:text-[#1EFF8E] font-bold flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'إشعارات النظام مفعّلة' : 'OS Alerts Active'}</span>
                  </span>
                )}
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
