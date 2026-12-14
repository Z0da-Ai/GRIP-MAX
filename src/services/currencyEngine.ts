import { AppLang, FxRateSource, SUPPORTED_CURRENCIES } from '../types/grip';

const FX_CACHE_KEY = 'grip_fx_usd_rates_v2';
const FX_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/** Accurate offline fallback rates (units per 1 USD) so conversion works 100% online & offline */
export const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  EGP: 49.5,
  EUR: 0.92,
  GBP: 0.79,
  SAR: 3.75,
  AED: 3.67,
  KWD: 0.307,
  QAR: 3.64,
  JOD: 0.709,
  MAD: 9.95,
  BHD: 0.376,
  OMR: 0.385,
  TRY: 34.8,
  CAD: 1.4,
  AUD: 1.54,
  INR: 84.5,
  DZD: 134,
  TND: 3.12,
  IQD: 1310,
  LBP: 89500,
};

export interface FxRateSnapshot {
  rates: Record<string, number>;
  source: Exclude<FxRateSource, 'manual' | 'none'>;
  timestamp: string;
}

interface CachedFxPayload {
  updatedAt: number;
  rates: Record<string, number>;
}

let memorySnapshot: FxRateSnapshot | null = null;
let inflightFetch: Promise<FxRateSnapshot> | null = null;

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function getOfflineFallbackSnapshot(): FxRateSnapshot {
  return {
    rates: { ...FALLBACK_USD_RATES },
    source: 'offline',
    timestamp: new Date().toISOString(),
  };
}

export function readCachedRateSnapshot(): FxRateSnapshot {
  if (memorySnapshot) return memorySnapshot;
  const ls = safeLocalStorage();
  if (ls) {
    try {
      const raw = ls.getItem(FX_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedFxPayload;
        if (parsed?.rates && typeof parsed.rates.EGP === 'number') {
          memorySnapshot = {
            rates: { ...FALLBACK_USD_RATES, ...parsed.rates },
            source: 'cached',
            timestamp: new Date(parsed.updatedAt || Date.now()).toISOString(),
          };
          return memorySnapshot;
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }
  return getOfflineFallbackSnapshot();
}

/** Stale-while-revalidate live FX snapshot with explicit provenance ('live' | 'cached' | 'offline') */
export async function getExchangeRateSnapshot(): Promise<FxRateSnapshot> {
  const cached = readCachedRateSnapshot();
  const ls = safeLocalStorage();

  if (ls) {
    try {
      const raw = ls.getItem(FX_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedFxPayload;
        if (Date.now() - parsed.updatedAt < FX_TTL_MS) {
          return cached;
        }
      }
    } catch {
      // ignore
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cached;
  }

  if (typeof fetch === 'undefined') {
    return cached;
  }

  if (!inflightFetch) {
    inflightFetch = (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3200);
        const res = await fetch('https://open.er-api.com/v6/latest/USD', {
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { rates?: Record<string, number> };
          if (json?.rates && typeof json.rates.EGP === 'number') {
            const nowMs = Date.now();
            const merged = { ...FALLBACK_USD_RATES, ...json.rates };
            const snap: FxRateSnapshot = {
              rates: merged,
              source: 'live',
              timestamp: new Date(nowMs).toISOString(),
            };
            memorySnapshot = snap;
            if (ls) {
              try {
                ls.setItem(
                  FX_CACHE_KEY,
                  JSON.stringify({ updatedAt: nowMs, rates: merged } satisfies CachedFxPayload)
                );
              } catch {
                // ignore quota error
              }
            }
            return snap;
          }
        }
      } catch {
        // offline or blocked: return cached/offline snapshot transparently
      } finally {
        inflightFetch = null;
      }
      return cached;
    })();
  }

  return inflightFetch;
}

/** Backwards-compatible rates map getter */
export async function getExchangeRates(): Promise<Record<string, number>> {
  const snap = await getExchangeRateSnapshot();
  return snap.rates;
}

export interface FxConversionResult {
  originalAmount: number;
  converted: number;
  rate: number;
  usedConversion: boolean;
  rateSource: FxRateSource;
  rateTimestamp: string;
}

/**
 * Deterministic conversion guaranteeing strict reconciliation:
 * converted === Math.round(originalAmount * rate)
 */
export function convertCurrencyAmount(
  amount: number,
  fromCode: string,
  toCode: string,
  snapshotOrRates?: FxRateSnapshot | Record<string, number>
): FxConversionResult {
  const from = (fromCode || '').toUpperCase();
  const to = (toCode || '').toUpperCase();

  let snap: FxRateSnapshot;
  if (snapshotOrRates && 'rates' in snapshotOrRates && 'source' in snapshotOrRates) {
    snap = snapshotOrRates as FxRateSnapshot;
  } else if (snapshotOrRates) {
    snap = {
      rates: snapshotOrRates as Record<string, number>,
      source: 'cached',
      timestamp: new Date().toISOString(),
    };
  } else {
    snap = readCachedRateSnapshot();
  }

  if (!from || !to || from === to || from === 'PTS' || to === 'PTS') {
    return {
      originalAmount: amount,
      converted: Math.round(amount),
      rate: 1,
      usedConversion: false,
      rateSource: 'none',
      rateTimestamp: snap.timestamp,
    };
  }

  const fromPerUsd = snap.rates[from];
  const toPerUsd = snap.rates[to];
  if (!fromPerUsd || !toPerUsd) {
    return {
      originalAmount: amount,
      converted: Math.round(amount),
      rate: 1,
      usedConversion: false,
      rateSource: 'none',
      rateTimestamp: snap.timestamp,
    };
  }

  const exactRate = toPerUsd / fromPerUsd;
  const roundedRate = Math.round(exactRate * 100) / 100;
  // Strict reconciliation invariant: convertedPoints === Math.round(originalAmount * fxRate)
  const converted = Math.round(amount * roundedRate);
  return {
    originalAmount: amount,
    converted,
    rate: roundedRate,
    usedConversion: true,
    rateSource: snap.source,
    rateTimestamp: snap.timestamp,
  };
}

/**
 * Normalizes messy bilingual/dialectal input before parsing:
 * - Eastern Arabic digits (٠-٩) -> Western (0-9)
 * - Strips thousands commas inside numbers (e.g. 1,500 -> 1500)
 * - Converts common Egyptian / Arabic spoken number phrases ("مية", "ميتين", "ألفين", "نص ألف", "خمسين")
 */
export function normalizeMessyFinanceText(rawText: string): string {
  let out = rawText
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .trim();

  // Compound & single Arabic spoken numbers (longest patterns first!)
  const spokenReplacements: Array<[RegExp, string]> = [
    [/(?:^|(?<=[\s،,.]))(?:نص|نصف)\s*(?:ألف|الف)(?=$|[\s،,.])/gi, '500'],
    [/(?:^|(?<=[\s،,.]))(?:ألف|الف)\s*ونص(?=$|[\s،,.])/gi, '1500'],
    [/(?:^|(?<=[\s،,.]))(?:ألفين|الفين)(?=$|[\s،,.])/gi, '2000'],
    [/(?:^|(?<=[\s،,.]))(?:تلت|ثلاث|تلات)\s*(?:آلاف|الاف)(?=$|[\s،,.])/gi, '3000'],
    [/(?:^|(?<=[\s،,.]))(?:أربع|اربع)\s*(?:آلاف|الاف)(?=$|[\s،,.])/gi, '4000'],
    [/(?:^|(?<=[\s،,.]))(?:خمس)\s*(?:آلاف|الاف)(?=$|[\s،,.])/gi, '5000'],
    [/(?:^|(?<=[\s،,.]))(?:ألف|الف)(?=$|[\s،,.])/gi, '1000'],
    [/(?:^|(?<=[\s،,.]))(?:تسعمية|تسعمئة|تسعمائة)(?=$|[\s،,.])/gi, '900'],
    [/(?:^|(?<=[\s،,.]))(?:تمنمية|ثمانمئة|ثمانمائة)(?=$|[\s،,.])/gi, '800'],
    [/(?:^|(?<=[\s،,.]))(?:سبعمية|سبعمئة|سبعمائة)(?=$|[\s،,.])/gi, '700'],
    [/(?:^|(?<=[\s،,.]))(?:ستمية|ستمئة|ستمائة)(?=$|[\s،,.])/gi, '600'],
    [/(?:^|(?<=[\s،,.]))(?:خمسمية|خمسمئة|خمسمائة)(?=$|[\s،,.])/gi, '500'],
    [/(?:^|(?<=[\s،,.]))(?:ربعمية|أربعمئة|أربعمائة|اربعمية)(?=$|[\s،,.])/gi, '400'],
    [/(?:^|(?<=[\s،,.]))(?:تلتمية|ثلاثمئة|ثلاثمائة|تلاتمية)(?=$|[\s،,.])/gi, '300'],
    [/(?:^|(?<=[\s،,.]))(?:ميتين|مائتين|مئتين)(?=$|[\s،,.])/gi, '200'],
    [/(?:^|(?<=[\s،,.]))(?:مية|مئة|مائة|ميه)(?=$|[\s،,.])/gi, '100'],
    [/(?:^|(?<=[\s،,.]))(?:خمسين|خمسون)(?=$|[\s،,.])/gi, '50'],
    [/(?:^|(?<=[\s،,.]))(?:أربعين|اربعين|أربعون)(?=$|[\s،,.])/gi, '40'],
    [/(?:^|(?<=[\s،,.]))(?:تلاتين|ثلاثين|ثلاثون)(?=$|[\s،,.])/gi, '30'],
    [/(?:^|(?<=[\s،,.]))(?:عشرين|عشرون)(?=$|[\s،,.])/gi, '20'],
    [/(?:^|(?<=[\s،,.]))(?:عشرة|عشره)(?=$|[\s،,.])/gi, '10'],
    [/(?:^|(?<=[\s،,.]))أسبوعين(?=$|[\s،,.])/gi, '14 يوم'],
    [/(?:^|(?<=[\s،,.]))اسبوعين(?=$|[\s،,.])/gi, '14 يوم'],
    [/(?:^|(?<=[\s،,.]))(?:أسبوع|اسبوع)(?=$|[\s،,.])/gi, '7 أيام'],
  ];

  for (const [pattern, replacement] of spokenReplacements) {
    out = out.replace(pattern, replacement);
  }

  return out;
}

export interface CurrencyMention {
  code: string;
  index: number;
  raw: string;
}

const CURRENCY_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  {
    code: 'EGP',
    regex:
      /(?:بالمصري|بالمصرى|المصري|المصرى|مصري|مصرى|جنيه\s*مصري|جنيهات|جنيه|ج\.?م\.?|\begp\b|\bl\.?e\.?\b)/gi,
  },
  { code: 'USD', regex: /(?:\$|دولار(?:ات)?|دولار\s*أمريكي|\busd\b|\bbucks?\b|\bdollars?\b)/gi },
  { code: 'EUR', regex: /(?:€|يورو|\beur(?:o|os)?\b)/gi },
  { code: 'GBP', regex: /(?:£|إسترليني|استرليني|جنيه\s*(?:إ|ا)سترليني|\bgbp\b|\bpounds?\b)/gi },
  { code: 'SAR', regex: /(?:ريال\s*سعودي|بالسعودي|سعودي|ر\.س|\bsar\b)/gi },
  { code: 'AED', regex: /(?:درهم\s*(?:إ|ا)ماراتي|بال(?:إ|ا)ماراتي|د\.إ|\baed\b)/gi },
  { code: 'KWD', regex: /(?:دينار\s*كويتي|بالكويتي|د\.ك|\bkwd\b)/gi },
  { code: 'QAR', regex: /(?:ريال\s*قطري|بالقطري|ر\.ق|\bqar\b)/gi },
  { code: 'JOD', regex: /(?:دينار\s*(?:أ|ا)ردني|بال(?:أ|ا)ردني|د\.أ|\bjod\b)/gi },
  { code: 'MAD', regex: /(?:درهم\s*مغربي|بالمغربي|د\.م|\bmad\b)/gi },
  { code: 'TRY', regex: /(?:ليرة\s*تركي(?:ة|ه)?|بالتركي|\btry\b)/gi },
  // Generic Arab currency words fallback
  { code: 'SAR', regex: /(?:ريال(?:ات)?)/gi },
  { code: 'AED', regex: /(?:درهم|دراهم)/gi },
];

/** Extracts all currency mentions in order of appearance */
export function extractAllCurrencyMentions(text: string): CurrencyMention[] {
  const found: CurrencyMention[] = [];
  for (const { code, regex } of CURRENCY_PATTERNS) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = found.some(
        (existing) =>
          (start >= existing.index && start < existing.index + existing.raw.length) ||
          (existing.index >= start && existing.index < end)
      );
      if (!overlaps) {
        found.push({ code, index: start, raw: m[0] });
      }
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/** Detects if the user explicitly declared their home/dealing currency in chat */
export function detectDeclaredHomeCurrency(text: string): string | null {
  const declarePattern =
    /(?:(?:ب|أ|ا)?تعامل\s*ب?|(?:ب|أ|ا)?ستخدم|عملتي|عملتى|حسابي\s*ب?|حسابى\s*ب?|في\s*مصر|من\s*مصر|i\s+use\s+|my\s+currency\s+is|i\s+deal\s+in|deal\s+in|live\s+in\s+egypt)/i;

  const match = declarePattern.exec(text);
  if (!match) return null;

  const anchorIdx = match.index;
  const mentions = extractAllCurrencyMentions(text);
  if (mentions.length === 0) return null;

  // Prefer the currency mention right after or closest to the declaration phrase (within 32 chars)
  let closest: CurrencyMention | null = null;
  let bestDist = 40;
  for (const item of mentions) {
    const d = Math.abs(item.index - anchorIdx);
    if (d < bestDist) {
      closest = item;
      bestDist = d;
    }
  }
  return closest?.code || null;
}

/** Detects the currency tightly attached to a specific number match (e.g., "100 دولار" or "$100") */
export function detectCurrencyNearNumber(
  text: string,
  numIndex: number,
  numLength: number
): string | null {
  // Prefer a currency immediately after the number (0..18 chars) or immediately before (-6..0 chars like "$100")
  const afterSlice = text.slice(numIndex + numLength, Math.min(text.length, numIndex + numLength + 20));
  const afterMentions = extractAllCurrencyMentions(afterSlice);
  if (afterMentions.length > 0 && afterMentions[0].index <= 12) {
    return afterMentions[0].code;
  }

  const beforeStart = Math.max(0, numIndex - 8);
  const beforeSlice = text.slice(beforeStart, numIndex);
  const beforeMentions = extractAllCurrencyMentions(beforeSlice);
  if (beforeMentions.length > 0) {
    return beforeMentions[beforeMentions.length - 1].code;
  }

  return null;
}

/** Detects pure conversion questions (e.g. "100 دولار بكام مصري؟" / "convert 50 EUR to EGP") */
export function detectDirectFxQuery(
  normalizedText: string,
  defaultHomeCurrency?: string
): { amount: number; fromCode: string; toCode: string } | null {
  const isQuestion =
    /(?:بكام|بكآم|كام\s*(?:بالمصري|مصري|جنيه|ريال|درهم|دولار|يورو)?|يساو(?:ي|ى)|يعمل(?:وا|و)?\s*كام|(?:^|\s)حو[لّ]\s+\d|convert|how\s+much\s+is|to\s+(?:egp|usd|eur|sar|aed|gbp))/i.test(
      normalizedText
    );
  const isActionSpendOrIncome =
    /(?:صرفت|دفعت|اشتريت|جالي|جالى|جاتلي|جاتلى|اتحولي|اتحولى|حولولي|حولولى|وصلني|وصلنى|كسبت|قبضت|استلمت|دخل\s*مفاج|مصروفي|مصروفى|ميزانيتي|راتبي|spent|paid|bought|received|earned|got\s+paid|bonus|windfall|allowance|budget)/i.test(
      normalizedText
    );

  if (!isQuestion || isActionSpendOrIncome) return null;

  const numMatch = /(\d+(?:\.\d+)?)/.exec(normalizedText);
  if (!numMatch) return null;

  const amount = parseFloat(numMatch[1]);
  const fromCode = detectCurrencyNearNumber(normalizedText, numMatch.index, numMatch[1].length);
  if (!fromCode) return null;

  const mentions = extractAllCurrencyMentions(normalizedText);
  const otherMention = mentions.find((m) => m.code !== fromCode);
  const toCode = otherMention?.code || defaultHomeCurrency;
  if (!toCode || toCode === fromCode || toCode === 'PTS') return null;

  return { amount, fromCode, toCode };
}

export function getCurrencyDisplayName(code: string, lang: AppLang): string {
  const upper = (code || 'PTS').toUpperCase();
  if (upper === 'PTS') return lang === 'ar' ? 'نقطة' : 'pts';
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === upper);
  if (found) return lang === 'ar' ? found.ar : found.en;
  return upper;
}

export function formatRateSourceLabel(source: FxRateSource, lang: AppLang): string {
  switch (source) {
    case 'live':
      return lang === 'ar' ? 'سعر صرف مباشر' : 'live rate';
    case 'cached':
      return lang === 'ar' ? 'سعر صرف محفوظ' : 'cached rate';
    case 'offline':
      return lang === 'ar' ? 'سعر تقديري أوفلاين' : 'offline estimate';
    case 'manual':
      return lang === 'ar' ? 'سعر معدّل يدوياً' : 'manual rate';
    default:
      return '';
  }
}
