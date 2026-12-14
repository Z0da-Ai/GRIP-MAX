import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AiEngineMode,
  AppLang,
  ChatTurn,
  GripoAgentResponse,
  GripoMood,
} from '../types/grip';
import {
  detectSpokenDialect,
  runStandaloneGripAgent,
  runStandaloneScheduleParser,
} from '../services/gripLocalBrain';
import { getLoadedOnDeviceModelId } from '../services/onDeviceAi';
import { GripoMascot, OrbAccent } from './GripoMascot';
import { BionicText } from './BionicText';
import {
  ArrowUpFromLine,
  Captions,
  Cpu,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface GripoAgentSheetProps {
  isOpen: boolean;
  autoStartMic: boolean;
  lang: AppLang;
  aiEngine: AiEngineMode;
  onDeviceModelId?: string;
  currency: string;
  orbAccent: OrbAccent;
  bionicReading: boolean;
  chatHistory: ChatTurn[];
  contextSummary: Record<string, unknown>;
  userMemory?: string;
  onOpenCoachHub?: () => void;
  onClose: () => void;
  onApplyAgentResponse: (
    userText: string,
    agentData: GripoAgentResponse
  ) => void;
}

interface SpeechRecInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

/** Pick the most natural installed device voice for Arabic or English */
function pickBestDeviceVoice(isArabic: boolean): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  if (isArabic) {
    return (
      voices.find((v) => /ar[-_](EG|SA|AE|LB|JO)/i.test(v.lang)) ||
      voices.find((v) => /^ar/i.test(v.lang)) ||
      null
    );
  }
  return (
    voices.find((v) => /en[-_](US|GB)/i.test(v.lang) && /natural|google|samantha|aria|jenny/i.test(v.name)) ||
    voices.find((v) => /en[-_](US|GB)/i.test(v.lang)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    null
  );
}

/**
 * 100% Independent Standalone Grip Live Talking Assistant (Online & Offline — ZERO Gemini):
 * - Continuous hands-free voice loop: listen -> auto-detect language & dialect -> think locally -> speak back -> auto-resume listening!
 * - Uses downloaded WebGPU Neural Pack (Qwen2.5) if loaded/cached on device, or Grip's built-in multi-dialect cognitive brain instantaneously!
 * - Instant barge-in interruption + live captions + file schedule parsing on-device.
 */
export const GripoAgentSheet: React.FC<GripoAgentSheetProps> = ({
  isOpen,
  autoStartMic,
  lang,
  aiEngine,
  onDeviceModelId,
  currency,
  orbAccent,
  bionicReading,
  chatHistory,
  contextSummary,
  userMemory,
  onOpenCoachHub,
  onClose,
  onApplyAgentResponse,
}) => {
  const isRtl = lang === 'ar';
  const accentPrimary =
    orbAccent === 'blue'
      ? '#2563FF'
      : orbAccent === 'green'
        ? '#00C25B'
        : orbAccent === 'orange'
          ? '#FF5500'
          : orbAccent === 'yellow'
            ? '#F5B700'
            : '#2563FF';
  const accentTextOnSolid = orbAccent === 'yellow' ? '#1A1100' : '#FFFFFF';

  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [showTranscriptPanel, setShowTranscriptPanel] = useState(false);
  const [micSupported, setMicSupported] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMood, setActiveMood] = useState<GripoMood>('happy');
  const [liveCaption, setLiveCaption] = useState<string | null>(null);
  const [detectedDialectLabel, setDetectedDialectLabel] = useState<string>('');

  const recRef = useRef<SpeechRecInstance | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const latestTranscriptRef = useRef('');
  const continuousLiveRef = useRef(true);
  const speakerEnabledRef = useRef(true);
  const isOpenRef = useRef(isOpen);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  isOpenRef.current = isOpen;
  speakerEnabledRef.current = speakerEnabled;

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    setMicSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    // Pre-warm device voices list
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  useEffect(() => {
    if (showTranscriptPanel) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory, showTranscriptPanel]);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setIsSpeaking(false);
  };

  const stopMic = (disableAutoContinue = false) => {
    if (disableAutoContinue) {
      continuousLiveRef.current = false;
    }
    clearSilenceTimer();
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
    setIsListening(false);
  };

  const speakReplyAndResume = (text: string, autoListenAfter: boolean) => {
    const cleanSpoken = text.replace(/[*#_`~]/g, '').trim();
    if (
      !cleanSpoken ||
      !speakerEnabledRef.current ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      if (autoListenAfter && continuousLiveRef.current && isOpenRef.current) {
        window.setTimeout(() => {
          if (isOpenRef.current && continuousLiveRef.current) {
            startMic();
          }
        }, 350);
      }
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const isArabicReply = /[\u0600-\u06FF]/.test(cleanSpoken);
      const utter = new SpeechSynthesisUtterance(cleanSpoken);
      utter.lang = isArabicReply ? 'ar-EG' : 'en-US';
      const voice = pickBestDeviceVoice(isArabicReply);
      if (voice) utter.voice = voice;
      utter.rate = 1.04;
      utter.onstart = () => setIsSpeaking(true);
      utter.onend = () => {
        setIsSpeaking(false);
        if (autoListenAfter && continuousLiveRef.current && isOpenRef.current) {
          window.setTimeout(() => {
            if (isOpenRef.current && continuousLiveRef.current) {
              startMic();
            }
          }, 260);
        }
      };
      utter.onerror = () => {
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
    }
  };

  const sendMessage = async (overrideText?: string, fromVoiceTurn = false) => {
    const text = (overrideText ?? input).trim();
    if (!text) return;
    stopMic(false);
    stopSpeaking();
    setErrorMsg(null);
    latestTranscriptRef.current = '';

    // Auto-detect language & dialect cleanly
    const dialect = detectSpokenDialect(text);
    setDetectedDialectLabel(
      dialect === 'egyptian'
        ? 'مصري'
        : dialect === 'gulf'
          ? 'خليجي'
          : dialect === 'levantine'
            ? 'شامي'
            : dialect === 'arabic'
              ? 'عربي'
              : 'English'
    );

    setIsSending(true);
    setActiveMood('reading');
    setLiveCaption(
      dialect === 'english' ? 'Grip is thinking on-device...' : 'جريب المستقل بيفكر على جهازك...'
    );

    try {
      const data = await runStandaloneGripAgent({
        message: text,
        lang,
        currency,
        aiEngine,
        modelId: onDeviceModelId,
        contextSummary,
        userMemory,
        history: chatHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        onProgress: (rep) => {
          const pct = Math.round((rep.progress || 0) * 100);
          if (pct < 100) {
            setLiveCaption(
              lang === 'ar'
                ? `جاري تشغيل الحزمة المستقلة (${pct}%)...`
                : `Warming up on-device pack (${pct}%)...`
            );
          }
        },
      });

      onApplyAgentResponse(text, data);
      setActiveMood(data.mood || 'happy');
      setLiveCaption(data.reply);
      setInput('');
      speakReplyAndResume(data.reply, fromVoiceTurn);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Local AI error');
      setActiveMood('confused');
    } finally {
      setIsSending(false);
    }
  };

  const startMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicSupported(false);
      setShowTranscriptPanel(true);
      setLiveCaption(
        lang === 'ar'
          ? 'جريب المستقل شغال أونلاين وأوفلاين — اكتب رسالتك هنا.'
          : 'Standalone Grip works online & offline — type your message below.'
      );
      return;
    }

    stopSpeaking();
    stopMic(false);
    continuousLiveRef.current = true;
    setErrorMsg(null);
    latestTranscriptRef.current = '';

    const rec = new SpeechRec();
    // ar-EG naturally hears Egyptian, Gulf, Levantine, MSA AND common English!
    rec.lang = lang === 'ar' ? 'ar-EG' : 'en-US';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onstart = () => {
      setIsListening(true);
      setActiveMood('listening');
      setLiveCaption(
        lang === 'ar'
          ? 'سامعك لايف... اتكلم بأي لهجة أو إنجليزي'
          : 'Listening live... speak naturally'
      );
    };

    rec.onend = () => {
      setIsListening(false);
      clearSilenceTimer();
      const captured = latestTranscriptRef.current.trim();
      latestTranscriptRef.current = '';
      if (captured) {
        void sendMessage(captured, true);
      } else {
        setActiveMood('happy');
      }
    };

    rec.onerror = (ev) => {
      setIsListening(false);
      clearSilenceTimer();
      const code = ev?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        continuousLiveRef.current = false;
        setErrorMsg(
          lang === 'ar'
            ? 'اسمح للمايك من المتصفح عشان تتكلم لايف مع جريب المستقل.'
            : 'Allow microphone permission in your browser to talk live with Grip.'
        );
      }
      setActiveMood('happy');
    };

    rec.onresult = (ev) => {
      let transcript = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        transcript += ev.results[i][0].transcript;
      }
      const cleaned = transcript.trim();
      latestTranscriptRef.current = cleaned;
      setInput(cleaned);
      setLiveCaption(cleaned || (lang === 'ar' ? 'سامعك...' : 'Listening...'));

      // Snappy 1.2s natural silence detection for true live back-and-forth flow
      clearSilenceTimer();
      if (cleaned) {
        silenceTimerRef.current = window.setTimeout(() => {
          try {
            rec.stop();
          } catch {
            // ignore
          }
        }, 1200);
      }
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      continuousLiveRef.current = true;
      if (autoStartMic && micSupported) {
        setShowTranscriptPanel(false);
        startMic();
      } else {
        setLiveCaption(
          lang === 'ar'
            ? 'جريب المستقل جاهز (أونلاين وأوفلاين) — اضغط المايك أو الدائرة واتكلم'
            : 'Standalone Grip ready (online & offline) — tap the orb or mic to talk'
        );
      }
    } else {
      stopMic(true);
      stopSpeaking();
      setShowTranscriptPanel(false);
      setLiveCaption(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, autoStartMic]);

  useEffect(
    () => () => {
      stopMic(true);
      stopSpeaking();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setErrorMsg(null);
    setUploadingFileName(file.name);
    setActiveMood('reading');
    setLiveCaption(
      lang === 'ar'
        ? `بقرأ "${file.name}" محلياً على جهازك...`
        : `Reading "${file.name}" locally on your device...`
    );

    try {
      const textContent = file.type.startsWith('text/') || /\.(txt|csv|md)$/i.test(file.name)
        ? await file.text()
        : `${file.name}\n${input.trim()}`;

      const parsed = runStandaloneScheduleParser({
        textContent,
        fileName: file.name,
        lang,
      });

      onApplyAgentResponse(
        lang === 'ar' ? `رفعت ملف الجدول: ${file.name}` : `Uploaded schedule: ${file.name}`,
        {
          reply: parsed.reply,
          mood: 'celebrating',
          spendingAdvice: '',
          tasks: parsed.tasks,
          calendarBlocks: parsed.calendarBlocks,
          budgetUpdate: { hasUpdate: false, totalEgp: 0, periodDays: 7, label: '' },
          expenses: [],
          intentions: [],
        }
      );
      setActiveMood('celebrating');
      setLiveCaption(parsed.reply);
      speakReplyAndResume(parsed.reply, false);
      setInput('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read file');
      setActiveMood('confused');
    } finally {
      setUploadingFileName(null);
    }
  };

  if (!isOpen) return null;

  const neuralPackLoaded = Boolean(getLoadedOnDeviceModelId());
  const orbMood: GripoMood =
    isListening || isSpeaking ? 'listening' : isSending ? 'reading' : activeMood;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="fixed inset-0 z-50 pointer-events-none">
      {/* Subtle bottom gradient veil so controls pop effortlessly while keeping your app visible */}
      <div
        className="fixed inset-x-0 bottom-0 h-56 pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(15, 23, 42, 0.24) 0%, rgba(15, 23, 42, 0.08) 55%, transparent 100%)',
        }}
      />

      {/* TOP-RIGHT MINIMAL FLOATING CONTROLS (Captions/Chat + Speaker Toggle) */}
      <div className="fixed top-4 right-4 z-50 flex items-center gap-2.5 pointer-events-auto">
        <button
          type="button"
          onClick={() => setShowTranscriptPanel((p) => !p)}
          aria-label={lang === 'ar' ? 'إظهار المحادثة والكتابة' : 'Toggle live transcript and chat'}
          title={lang === 'ar' ? 'المحادثة والكتابة' : 'Transcript & Chat'}
          style={
            showTranscriptPanel
              ? { backgroundColor: accentPrimary, color: accentTextOnSolid, borderColor: accentPrimary }
              : undefined
          }
          className={`w-12 h-12 rounded-full flex items-center justify-center backdrop-blur-xl shadow-lg border transition-all cursor-pointer ${
            showTranscriptPanel
              ? ''
              : 'bg-white/92 text-slate-800 border-slate-200/80 hover:bg-white'
          }`}
        >
          <Captions className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !speakerEnabled;
            if (!next) stopSpeaking();
            setSpeakerEnabled(next);
          }}
          aria-label={speakerEnabled ? 'Mute voice output' : 'Unmute voice output'}
          title={lang === 'ar' ? 'صوت جريب' : 'Grip voice audio'}
          className={`w-12 h-12 rounded-full flex items-center justify-center backdrop-blur-xl shadow-lg border transition-all cursor-pointer ${
            speakerEnabled
              ? 'bg-white/92 text-slate-800 border-slate-200/80 hover:bg-white'
              : 'bg-slate-200/90 text-slate-500 border-slate-300/70'
          }`}
        >
          {speakerEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </div>

      {/* OPTIONAL FROSTED TRANSCRIPT & CHAT PANEL */}
      <AnimatePresence>
        {showTranscriptPanel && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed bottom-28 inset-x-4 sm:inset-x-auto sm:start-1/2 sm:-translate-x-1/2 z-50 w-auto sm:w-full sm:max-w-lg max-h-[54vh] rounded-3xl grip-card backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden pointer-events-auto"
          >
            <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Cpu className="w-3.5 h-3.5 text-[#00A854] dark:text-[#1EFF8E] shrink-0" />
                <span className="font-bold text-[#00994C] dark:text-[#1EFF8E]">
                  {neuralPackLoaded
                    ? lang === 'ar'
                      ? 'حزمة جريب المستقلة على جهازك'
                      : 'On-Device Neural Pack Active'
                    : lang === 'ar'
                      ? 'مساعد جريب المستقل (أونلاين وأوفلاين)'
                      : 'Standalone Grip AI (Online & Offline)'}
                </span>
                {detectedDialectLabel && (
                  <span className="text-[11px] text-slate-400">· {detectedDialectLabel}</span>
                )}
              </div>

              {onOpenCoachHub && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCoachHub();
                  }}
                  className="text-xs font-semibold text-[#2563FF] dark:text-[#5CA0FF] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'مركز التغيير والذاكرة' : 'Deep Coach'}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {chatHistory.slice(-12).map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-[#2563FF] text-white'
                        : 'grip-inset text-slate-100'
                    }`}
                  >
                    <BionicText
                      text={turn.text}
                      enabled={bionicReading && turn.role === 'gripo'}
                    />
                  </div>
                </div>
              ))}
              <div ref={scrollEndRef} />
            </div>

            {/* Clean Text Input Bar */}
            <div className="p-3 border-t border-white/[0.07] flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  lang === 'ar'
                    ? 'اتكلم لايف أو اكتب لجريب المستقل هنا...'
                    : 'Speak live or type to standalone Grip...'
                }
                className="flex-1 min-h-[42px] px-3.5 rounded-xl grip-inset text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
              />
              <button
                type="button"
                disabled={isSending || !input.trim()}
                onClick={() => void sendMessage()}
                aria-label="Send"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#2563FF] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FLOATING LIVE CAPTION */}
      <AnimatePresence>
        {!showTranscriptPanel && (liveCaption || errorMsg || isSending || uploadingFileName) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-28 inset-x-5 sm:inset-x-auto sm:start-1/2 sm:-translate-x-1/2 z-50 max-w-md mx-auto pointer-events-auto"
          >
            <div className="px-4 py-3 rounded-2xl gripo-floating-note backdrop-blur-xl text-center space-y-2">
              {(isSending || uploadingFileName) && !errorMsg && (
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#2563FF] dark:text-[#5CA0FF]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{liveCaption}</span>
                </div>
              )}

              {!isSending && !uploadingFileName && liveCaption && !errorMsg && (
                <p className="text-xs sm:text-sm font-medium leading-relaxed gripo-floating-note-text">
                  <BionicText text={liveCaption} enabled={bionicReading} />
                </p>
              )}

              {errorMsg && (
                <p className="text-xs font-semibold text-[#E64500] dark:text-[#FF7B29]">
                  {errorMsg}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BOTTOM 5-ELEMENT FLOATING LIVE DOCK */}
      <motion.div
        initial={{ opacity: 0, y: 26 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="fixed bottom-5 inset-x-0 z-50 flex items-center justify-center px-4 pointer-events-none"
      >
        <div
          dir="ltr"
          className="flex items-center justify-center gap-3 sm:gap-4 pointer-events-auto"
        >
          {/* 1. [ + ] Open Transcript & Typing Panel */}
          <button
            type="button"
            onClick={() => setShowTranscriptPanel((p) => !p)}
            aria-label={lang === 'ar' ? 'إضافة أو كتابة' : 'Add or type'}
            className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white/92 hover:bg-white text-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.14)] border border-slate-200/80 backdrop-blur-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>

          {/* 2. [ Upload ] Local On-Device Schedule File Upload */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label={lang === 'ar' ? 'رفع جدول أو ملف' : 'Upload schedule or file'}
            className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white/92 hover:bg-white text-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.14)] border border-slate-200/80 backdrop-blur-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <ArrowUpFromLine className="w-5 h-5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv,.md,text/plain"
            onChange={handleFileUpload}
            className="hidden"
          />

          {/* 3. CENTERPIECE: Luminous Voice-Reactive Pearl Pill Orb */}
          <button
            type="button"
            onClick={() => {
              if (isSpeaking) {
                // Instant barge-in: interrupt Grip and listen immediately
                stopSpeaking();
                startMic();
              } else if (isListening) {
                stopMic(true);
              } else if (input.trim()) {
                void sendMessage(undefined, false);
              } else {
                startMic();
              }
            }}
            aria-label={
              isListening
                ? lang === 'ar'
                  ? 'إيقاف الاستماع'
                  : 'Stop listening'
                : lang === 'ar'
                  ? 'ابدأ الكلام اللايف مع جريب المستقل'
                  : 'Start live talking with standalone Grip'
            }
            className="relative flex items-center justify-center cursor-pointer focus:outline-none"
          >
            {(isListening || isSpeaking) && (
              <span
                className="absolute inset-0 rounded-full pointer-events-none animate-pulse"
                style={{
                  transform: 'scale(1.14)',
                  boxShadow: `0 0 26px ${accentPrimary}88`,
                }}
              />
            )}
            <GripoMascot mood={orbMood} accent={orbAccent} size={62} shape="pill" animate={true} />
          </button>

          {/* 4. [ Mic ] Live Voice Toggle */}
          <button
            type="button"
            disabled={!micSupported}
            onClick={() => (isListening ? stopMic(true) : startMic())}
            aria-label={isListening ? 'Mute microphone' : 'Start microphone'}
            style={
              isListening
                ? { backgroundColor: accentPrimary, color: accentTextOnSolid, borderColor: accentPrimary }
                : undefined
            }
            className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full shadow-[0_8px_24px_rgba(15,23,42,0.14)] border backdrop-blur-xl flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-40 ${
              isListening
                ? ''
                : 'bg-white/92 hover:bg-white text-slate-800 border-slate-200/80'
            }`}
          >
            {isListening ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          {/* 5. [ X ] Close Live Talking */}
          <button
            type="button"
            onClick={() => {
              stopMic(true);
              stopSpeaking();
              onClose();
            }}
            aria-label={lang === 'ar' ? 'إغلاق المكالمة اللايف' : 'Close live talking'}
            className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-white/92 hover:bg-white text-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.14)] border border-slate-200/80 backdrop-blur-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
