import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AppLang, ShortFormGuardConfig } from '../types/grip';
import { GripoMascot } from './GripoMascot';
import { BionicText } from './BionicText';
import { Check, PhoneCall, ShieldCheck, Tv, X, Zap } from 'lucide-react';

interface ShortFormGuardModalProps {
  isOpen: boolean;
  lang: AppLang;
  bionicReading: boolean;
  config: ShortFormGuardConfig;
  onUpdateConfig: (updates: Partial<ShortFormGuardConfig>) => void;
  onTriggeredShortsExit: (platform: string) => void;
  onClose: () => void;
}

export const ShortFormGuardModal: React.FC<ShortFormGuardModalProps> = ({
  isOpen,
  lang,
  bionicReading,
  config,
  onUpdateConfig,
  onTriggeredShortsExit,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [simState, setSimState] = useState<'idle' | 'youtube_ok' | 'shorts_caught'>('idle');
  const [caughtApp, setCaughtApp] = useState('YouTube Shorts');

  if (!isOpen) return null;

  const triggerExitDemo = (platform: string) => {
    setCaughtApp(platform);
    setSimState('shorts_caught');
    onTriggeredShortsExit(platform);
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 340, damping: 24 }}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#13131C] border-t sm:border border-white/[0.08] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <GripoMascot mood={simState === 'shorts_caught' ? 'stern' : 'happy'} size={44} />
            <div>
              <h2 className="text-base font-bold text-white">
                {lang === 'ar'
                  ? 'تفضيلات ومُحاكي عزل السكرولينج'
                  : 'Scroll Isolation Simulator & Native Rules'}
              </h2>
              <p className="text-xs text-[#C4B5FD]">
                {lang === 'ar'
                  ? 'تفضيلات محفوظة لنسخة Android Native + محاكي تفاعلي هنا'
                  : 'Preferences for future Native Android layer + interactive preview'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#1B1B27] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Granular Feed Rules */}
          <div className="space-y-2.5">
            {/* Always allowed: YouTube full videos */}
            <div className="p-3.5 rounded-2xl bg-[#1B1B27] border border-[#34D399]/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Tv className="w-4 h-4 text-[#34D399] shrink-0" />
                <div>
                  <p className="text-xs font-bold text-white">
                    {lang === 'ar' ? 'يوتيوب للمحاضرات والشرح' : 'YouTube Full Lectures'}
                  </p>
                  <p className="text-[11px] text-[#34D399]">
                    {lang === 'ar' ? 'مفتوح عادي دايماً بدون إزعاج' : 'Always allowed freely'}
                  </p>
                </div>
              </div>
              <Check className="w-4 h-4 text-[#34D399]" />
            </div>

            {[
              {
                key: 'guardYoutubeShorts' as const,
                title: 'YouTube Shorts',
                sub:
                  lang === 'ar'
                    ? 'يطلعك من الشورتس فوراً أول ما تبدأ سكرول'
                    : 'Auto-exits the moment you enter Shorts feed',
              },
              {
                key: 'guardInstagramReels' as const,
                title: 'Instagram Reels',
                sub:
                  lang === 'ar'
                    ? 'الرسايل مفتوحة · الريلز خروج تلقائي'
                    : 'DMs stay open · Reels auto-exit',
              },
              {
                key: 'guardTiktok' as const,
                title: 'TikTok For You',
                sub:
                  lang === 'ar'
                    ? 'قطع الدوبامين الرخيص والرجوع لدوبامين الإنجاز'
                    : 'Stops cheap-dopamine scroll loops',
              },
              {
                key: 'autoPauseOnCalls' as const,
                title:
                  lang === 'ar'
                    ? 'إخفاء البوب-أب تلقائياً وقت المكالمات و Zoom'
                    : 'Auto-Hide Pop-Up during Calls & Zoom',
                sub:
                  lang === 'ar'
                    ? 'يختفي أول ما تيجي مكالمة أو ميتينج، ويرجع لوحده أول ما تقفل'
                    : 'Hides during calls/meetings and restores automatically after',
              },
            ].map((item) => {
              const active = Boolean(config[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onUpdateConfig({ [item.key]: !active })}
                  className="w-full p-3.5 rounded-2xl bg-[#1B1B27] border border-white/[0.06] flex items-center justify-between gap-3 text-start cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-white flex items-center gap-1.5">
                      {item.key === 'autoPauseOnCalls' && (
                        <PhoneCall className="w-3.5 h-3.5 text-[#60A5FA]" />
                      )}
                      <span>{item.title}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">{item.sub}</p>
                  </div>
                  <span
                    className={`min-h-[30px] px-3 rounded-lg text-[11px] font-bold flex items-center shrink-0 ${
                      active
                        ? 'bg-[#6D28D9] text-white'
                        : 'bg-[#13131C] text-slate-500 border border-white/10'
                    }`}
                  >
                    {active
                      ? lang === 'ar'
                        ? 'مفعّل'
                        : 'On'
                      : lang === 'ar'
                        ? 'متوقف'
                        : 'Off'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Interactive Simulation: YouTube Lecture OK vs Shorts Instant Exit */}
          <div className="p-4 rounded-2xl bg-[#0B0B10] border border-white/[0.07] space-y-3">
            <p className="text-xs font-bold text-[#C4B5FD] flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'مُحاكي تفاعلي فقط (المتصفح لا يتحكم في تطبيقات خارجية):'
                  : 'Interactive Prototype Only (Web browsers cannot close external apps):'}
              </span>
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSimState('youtube_ok')}
                className="min-h-[42px] px-3 rounded-xl bg-[#1B1B27] hover:bg-[#242434] text-xs font-semibold text-[#34D399] cursor-pointer"
              >
                {lang === 'ar' ? 'فتح محاضرة يوتيوب' : 'YouTube Lecture'}
              </button>
              <button
                type="button"
                onClick={() => setSimState('youtube_ok')}
                className="min-h-[42px] px-3 rounded-xl bg-[#1B1B27] hover:bg-[#242434] text-xs font-semibold text-[#34D399] cursor-pointer"
              >
                {lang === 'ar' ? 'شات إنستجرام' : 'Instagram DMs'}
              </button>
              <button
                type="button"
                onClick={() => triggerExitDemo('YouTube Shorts')}
                className="min-h-[42px] px-3 rounded-xl bg-[#6D28D9]/25 hover:bg-[#6D28D9]/40 border border-[#C4B5FD]/30 text-xs font-semibold text-[#C4B5FD] cursor-pointer"
              >
                YouTube Shorts
              </button>
              <button
                type="button"
                onClick={() => triggerExitDemo('Instagram Reels')}
                className="min-h-[42px] px-3 rounded-xl bg-[#6D28D9]/25 hover:bg-[#6D28D9]/40 border border-[#C4B5FD]/30 text-xs font-semibold text-[#C4B5FD] cursor-pointer"
              >
                Instagram Reels
              </button>
              <button
                type="button"
                onClick={() => triggerExitDemo('TikTok')}
                className="min-h-[42px] px-3 rounded-xl bg-[#6D28D9]/25 hover:bg-[#6D28D9]/40 border border-[#C4B5FD]/30 text-xs font-semibold text-[#C4B5FD] cursor-pointer"
              >
                TikTok
              </button>
            </div>

            {simState === 'youtube_ok' && (
              <div className="p-3.5 rounded-xl bg-[#13131C] border border-[#34D399]/30 flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-[#34D399] shrink-0" />
                <p className="text-xs text-slate-200 leading-relaxed">
                  <BionicText
                    text="ممتاز! يوتيوب شغال عادي للمحاضرة — جريب مش هيضايقك طالما بتتفرج على فيديو طويل ومفيد."
                    enabled={bionicReading}
                  />
                </p>
              </div>
            )}

            {simState === 'shorts_caught' && (
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                className="p-4 rounded-xl bg-[#13131C] border border-[#8B5CF6]/45 flex items-center gap-3"
              >
                <GripoMascot mood="stern" size={54} />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white">
                    {lang === 'ar'
                      ? `تم الخروج من ${caughtApp} فوراً!`
                      : `Auto-exited ${caughtApp}!`}
                  </p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    <BionicText
                      text="بلاش دوبامين رخيص يسرق نص ساعة من عمرك! المذاكرة أريح بكتير والدوبامين بعد التعب طعمه أحلى."
                      enabled={bionicReading}
                    />
                  </p>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
