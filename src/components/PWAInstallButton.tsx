import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { AppLang } from '../types/grip';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  lang: AppLang;
  compact?: boolean;
  showFallbackGuide?: boolean;
}

/**
 * In-app PWA install trigger with automatic standalone suppression,
 * guided iOS Safari instructions, and optional universal install guide modal
 * when running inside a preview iframe or unsupported desktop browser.
 */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  compact = false,
  showFallbackGuide = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const isAr = lang === 'ar';

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-100 transition hover:bg-zinc-800 cursor-pointer ${
          compact
            ? 'min-h-[38px] px-2.5 text-xs font-semibold'
            : 'min-h-[44px] w-full px-4 py-2.5 text-sm font-semibold'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{isAr ? 'تثبيت جريب أوفلاين' : 'Install Grip App'}</span>
      </button>
    );
  }

  if (!isIOS && !showFallbackGuide) {
    return null;
  }

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 transition hover:bg-zinc-800 cursor-pointer ${
          compact
            ? 'min-h-[38px] px-2.5 text-xs font-medium'
            : 'min-h-[44px] w-full px-4 py-2.5 text-sm font-semibold'
        }`}
      >
        {isIOS ? <Share className="h-4 w-4 shrink-0" /> : <Smartphone className="h-4 w-4 shrink-0" />}
        <span>
          {isIOS
            ? isAr
              ? 'تثبيت على iOS'
              : 'Install on iOS'
            : isAr
              ? 'تثبيت جريب كتطبيق على موبايلك أو جهازك'
              : 'Install Grip on Phone or Desktop'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-100 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold">
                {isAr ? 'تثبيت جريب كتطبيق (PWA)' : 'Install Grip App (PWA)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-zinc-300">
              <div className="rounded-xl border border-white/[0.07] bg-zinc-900/80 p-3 space-y-1">
                <p className="font-bold text-white">
                  {isAr ? 'أندرويد (Chrome)' : 'Android (Chrome)'}
                </p>
                <p>
                  {isAr
                    ? '1. افتح رابط التطبيق في متصفح Chrome.\n2. اضغط قائمة الـ 3 نقط (⋮) بالأعلى ← اختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".'
                    : '1. Open the app URL in Chrome.\n2. Tap the 3-dot menu (⋮) -> "Install app" or "Add to Home screen".'}
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-zinc-900/80 p-3 space-y-1">
                <p className="font-bold text-white">
                  {isAr ? 'آيفون / آيباد (Safari)' : 'iPhone / iPad (Safari)'}
                </p>
                <p>
                  {isAr
                    ? '1. افتح الرابط في Safari واضغط زر المشاركة (Share) بالأسفل.\n2. اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                    : '1. Open the URL in Safari and tap Share.\n2. Tap "Add to Home Screen".'}
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-zinc-900/80 p-3 space-y-1">
                <p className="font-bold text-white">
                  {isAr ? 'كمبيوتر (Chrome / Edge)' : 'Desktop (Chrome / Edge)'}
                </p>
                <p>
                  {isAr
                    ? 'افتح الرابط في تاب مستقل واضغط أيقونة التثبيت في شريط العنوان بالأعلى.'
                    : 'Open the URL in a standalone browser tab and click the Install icon in the address bar.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCurrentUrl()}
                className="flex-1 min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-100 flex items-center justify-center gap-1.5 hover:bg-zinc-800 cursor-pointer"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>
                  {copiedUrl
                    ? isAr
                      ? 'تم نسخ الرابط ✓'
                      : 'Link Copied ✓'
                    : isAr
                      ? 'نسخ رابط التطبيق'
                      : 'Copy App Link'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[42px] px-4 rounded-xl bg-zinc-100 text-xs font-bold text-zinc-950 transition hover:bg-white cursor-pointer"
              >
                {isAr ? 'فهمت' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * Non-intrusive offline indicator pill that appears only when connectivity drops,
 * reassuring the user that Grip continues saving locally offline.
 */
export const OfflineIndicator: React.FC<{ lang: AppLang }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  const isAr = lang === 'ar';

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed bottom-20 start-3 z-[75] flex items-center gap-2 rounded-xl border border-amber-500/40 bg-zinc-950/95 px-3 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md md:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
      <span>
        {isAr
          ? 'وضع أوفلاين — جريب شغال وحفظك محلي بأمان'
          : 'Offline Mode — Grip works locally with cached data'}
      </span>
    </div>
  );
};
