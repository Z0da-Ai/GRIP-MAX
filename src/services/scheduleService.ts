import {
  CalendarBlock,
  CalendarBlockDraft,
  CommitmentType,
  RecurrenceRule,
} from '../types/grip';

/**
 * Deterministic, offline schedule helpers.
 *
 * Nothing here touches a network, a model or the UI state. The parser turns
 * text into a proposal; the helpers expand, compare and place blocks.
 */

const AR_WEEKDAYS: Array<{ weekday: number; pattern: RegExp }> = [
  { weekday: 0, pattern: /الاحد|الأحد|يوم\s+الاحد/g },
  // Bare "أحد" also means "someone", so it counts as Sunday only when it ends
  // the phrase or comes right before a clock time.
  {
    weekday: 0,
    pattern: /(?:^|[\s،,])(?:يوم\s+)?احد(?=$|\s+\d|\s+الساع|\s+بعد|\s+بليل|\s+الصبح|\s+بكره)/g,
  },
  { weekday: 1, pattern: /الاثنين|الاثنين|الاتنين|الإثنين|الاثنين/g },
  { weekday: 2, pattern: /الثلاثاء|التلاتاء|التلات|الثلاث/g },
  { weekday: 3, pattern: /الاربعاء|الأربعاء|الاربع|الأربع/g },
  { weekday: 4, pattern: /الخميس/g },
  { weekday: 5, pattern: /الجمعه|الجمعة/g },
  { weekday: 6, pattern: /السبت/g },
];

const EN_WEEKDAYS: Array<{ weekday: number; pattern: RegExp }> = [
  { weekday: 0, pattern: /\b(?:sunday|sun)\b/g },
  { weekday: 1, pattern: /\b(?:monday|mon)\b/g },
  { weekday: 2, pattern: /\b(?:tuesday|tues|tue)\b/g },
  { weekday: 3, pattern: /\b(?:wednesday|weds|wed)\b/g },
  { weekday: 4, pattern: /\b(?:thursday|thurs|thur|thu)\b/g },
  { weekday: 5, pattern: /\b(?:friday|fri)\b/g },
  { weekday: 6, pattern: /\b(?:saturday|sat)\b/g },
];

const SUBJECT_DICTIONARY: Array<{ subject: string; pattern: RegExp }> = [
  { subject: 'Pharmacology', pattern: /فارما|فارماكولوجي|pharma|pharmacolog/i },
  { subject: 'Microbiology', pattern: /ميكرو|micro/i },
  { subject: 'Anatomy', pattern: /اناتومي|أناتومي|anatomy/i },
  { subject: 'Pathology', pattern: /باثو|patho/i },
  { subject: 'Physiology', pattern: /فيسيو|فسيولوجي|physiolog/i },
  { subject: 'Biochemistry', pattern: /بيوكيم|كيمياء\s*حيويه|كيمياء\s*حيوية|biochem/i },
  { subject: 'Histology', pattern: /هيستو|histolog/i },
  { subject: 'Community Medicine', pattern: /كوميونيتي|community/i },
  { subject: 'Internal Medicine', pattern: /باطنه|باطنة|internal\s*medicine/i },
  { subject: 'Surgery', pattern: /جراحه|جراحة|surgery/i },
  { subject: 'Pediatrics', pattern: /اطفال|أطفال|pediatric/i },
  { subject: 'Obstetrics & Gynecology', pattern: /نساء\s*وتوليد|توليد|gyn|ob\/gyn|obgyn/i },
  { subject: 'Forensic Medicine', pattern: /طب\s*شرعي|forensic/i },
];

export const WEEKDAY_NAMES = {
  ar: ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
} as const;

/** Lowercases, removes diacritics and unifies Arabic letter variants. */
export function normalizeScheduleText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Returns every weekday found in the text, ordered by first appearance. */
export function findWeekdays(input: string): number[] {
  const text = normalizeScheduleText(input);
  const found: Array<{ weekday: number; index: number }> = [];
  for (const entry of [...AR_WEEKDAYS, ...EN_WEEKDAYS]) {
    const re = new RegExp(entry.pattern.source, 'g');
    let match = re.exec(text);
    while (match) {
      found.push({ weekday: entry.weekday, index: match.index });
      match = re.exec(text);
    }
  }
  return [...found]
    .sort((a, b) => a.index - b.index)
    .map((f) => f.weekday)
    .filter((day, i, all) => all.indexOf(day) === i);
}

/** Day offset from today for relative words (today = 0). */
export function detectDayOffset(input: string): number | null {
  const text = normalizeScheduleText(input);
  if (/بعد\s*(?:بكره|بكرة)|بعد\s*غد|day\s*after\s*tomorrow/.test(text)) return 2;
  if (/بكره|بكرة|غدا|غدا|غد|tomorrow/.test(text)) return 1;
  if (/النهارده|النهاردة|اليوم|today/.test(text)) return 0;
  return null;
}

/** Detects a part of day without a clock time ("بعد الظهر", "بالليل"). */
export function detectDayPeriod(
  input: string
): { period: 'morning' | 'afternoon' | 'evening' | 'night' | 'dawn'; defaultHour: number } | null {
  const text = normalizeScheduleText(input);
  if (/بعد\s*(?:الظهر|الضهر)|afternoon/.test(text)) return { period: 'afternoon', defaultHour: 14 };
  if (/بالليل|بليل|الليل|at\s*night|tonight|\bnight\b/.test(text)) return { period: 'night', defaultHour: 20 };
  if (/المغرب|sunset/.test(text)) return { period: 'evening', defaultHour: 18 };
  if (/العصر/.test(text)) return { period: 'afternoon', defaultHour: 16 };
  if (/الصبح|صباح|صبح|morning|\bam\b/.test(text)) return { period: 'morning', defaultHour: 8 };
  if (/الظهر|الضهر/.test(text)) return { period: 'afternoon', defaultHour: 13 };
  if (/المسا|مساء|evening|\bpm\b/.test(text)) return { period: 'evening', defaultHour: 19 };
  if (/الفجر|dawn/.test(text)) return { period: 'dawn', defaultHour: 5 };
  return null;
}

export function dateKeyFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateFromKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Next date (today included) that falls on the given weekday. */
export function nextWeekdayDateKey(weekday: number, from: Date = new Date()): string {
  const result = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const delta = (weekday - result.getDay() + 7) % 7;
  result.setDate(result.getDate() + delta);
  return dateKeyFromDate(result);
}

export function addDaysToKey(dateKey: string, days: number): string {
  const date = dateFromKey(dateKey);
  date.setDate(date.getDate() + days);
  return dateKeyFromDate(date);
}

export function toMinutes(time: string): number {
  const [h, m] = (time || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function toClock(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

export interface ParsedSchedule {
  /** All weekdays mentioned, in order. */
  weekdays: number[];
  weekday: number | null;
  dateKey: string | null;
  startTime: string | null;
  recurrence: RecurrenceRule | null;
  subject: string | null;
  groupLabel: string | null;
  location: string | null;
  category: 'lecture' | 'study' | 'personal' | 'rest';
  commitmentType: CommitmentType;
  needsClarification: boolean;
  clarificationReason?: 'time_ambiguous' | 'time_missing' | 'weekday_missing' | 'group_ambiguous';
}

const LECTURE_WORDS = /محاضره|محاضرة|lecture|سكشن|section|لاب|\blab\b|معمل|كلاس|class|عملي|practical/i;
const STUDY_WORDS = /اذاكر|أذاكر|مذاكره|مذاكرة|مراجعه|مراجعة|study|review|امتحان|exam|كويز|quiz|chapter|فصل/i;

function detectClock(
  text: string,
  hasDayHint: boolean
): { hour: number; minute: number } | null {
  const keyword = text.match(
    /(?:الساعه|الساعة|ساعه|ساعة|at|@)\s*(\d{1,2})(?::(\d{2}))?/
  );
  if (keyword) {
    const hour = parseInt(keyword[1], 10);
    const minute = keyword[2] ? parseInt(keyword[2], 10) : 0;
    if (hour <= 23 && minute <= 59) return { hour, minute };
  }
  if (!hasDayHint) return null;
  const bare = text.match(/(?:^|[^\d:])(\d{1,2})(?::(\d{2}))?(?![\d:])/);
  if (!bare) return null;
  const hour = parseInt(bare[1], 10);
  const minute = bare[2] ? parseInt(bare[2], 10) : 0;
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function detectSubject(text: string): string | null {
  const hit = SUBJECT_DICTIONARY.find((entry) => entry.pattern.test(text));
  return hit ? hit.subject : null;
}

function detectGroupLabel(text: string): string | null {
  const letter = text.match(/(?:جروب|مجموعه|مجموعة|سكشن|group|section)\s*([a-dA-D]|[1-9])\b/);
  if (letter) return letter[1].toUpperCase();
  const named = text.match(/(?:جروب|مجموعه|مجموعة|group)\s*([^\s،,.]+)/);
  return named ? named[1].slice(0, 12) : null;
}

function detectLocation(text: string): string | null {
  const match = text.match(/(?:في|فى|قاعه|قاعة|مدرج|معمل|in|room|hall)\s*([^\s،,.]{2,20})/);
  if (!match) return null;
  if (/الطريق|البين|الساعه|الساعة/.test(match[1])) return null;
  return match[1];
}

/**
 * Reads one sentence and returns a schedule proposal.
 * A missing weekday never falls back to today: it asks a question instead.
 */
export function parseScheduleExpression(
  input: string,
  lang: 'ar' | 'en' = 'ar',
  now: Date = new Date()
): ParsedSchedule {
  const text = normalizeScheduleText(input);
  const weekdays = findWeekdays(text);
  const weekday = weekdays.length > 0 ? weekdays[0] : null;
  const offset = detectDayOffset(text);
  const period = detectDayPeriod(text);
  const isRecurring = /كل\s+(?:يوم\s+)?(?:احد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|سبت)|اسبوعيا|weekly|every\s+(?:sun|mon|tue|wed|thu|fri|sat)/.test(
    text
  );

  const hasDayHint = weekday !== null || offset !== null || period !== null;
  const clock = detectClock(text, hasDayHint);

  let hour: number | null = null;
  let minute = 0;
  if (clock) {
    hour = clock.hour;
    minute = clock.minute;
    const eveningPeriod = period
      ? period.period === 'evening' || period.period === 'night' || period.period === 'afternoon'
      : /بليل|مساء|عصر|pm/i.test(text);
    const morningPeriod = period ? period.period === 'morning' || period.period === 'dawn' : /صبح|صباح|am/i.test(text);
    if (eveningPeriod && hour < 12) hour += 12;
    if (morningPeriod && hour === 12) hour = 0;
  } else if (period) {
    hour = period.defaultHour;
  }

  const startTime = hour === null ? null : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  let dateKey: string | null = null;
  if (weekday !== null) {
    dateKey = nextWeekdayDateKey(weekday, now);
  } else if (offset !== null) {
    dateKey = addDaysToKey(dateKeyFromDate(now), offset);
  }

  const subject = detectSubject(text);
  const category: ParsedSchedule['category'] = LECTURE_WORDS.test(text)
    ? 'lecture'
    : STUDY_WORDS.test(text)
      ? 'study'
      : subject && weekday !== null
        ? 'lecture'
        : 'personal';
  const commitmentType: CommitmentType = category === 'lecture' ? 'fixed' : 'flexible';

  let needsClarification = false;
  let clarificationReason: ParsedSchedule['clarificationReason'];
  if (startTime === null) {
    needsClarification = true;
    clarificationReason = 'time_missing';
  } else if (!clock && period) {
    needsClarification = true;
    clarificationReason = 'time_ambiguous';
  } else if (weekday === null && offset === null) {
    needsClarification = true;
    clarificationReason = 'weekday_missing';
  }

  return {
    weekdays,
    weekday,
    dateKey,
    startTime,
    recurrence:
      isRecurring && weekdays.length > 0
        ? { frequency: 'weekly', weekdays: [...weekdays] }
        : null,
    subject,
    groupLabel: detectGroupLabel(text),
    location: detectLocation(text),
    category,
    commitmentType,
    needsClarification,
    clarificationReason,
  };
}

/** Stable identity of a saved block: same day, same minute, same title. */
export function buildScheduleKey(block: {
  title: string;
  startTime: string;
  dateKey?: string;
}): string {
  const title = normalizeScheduleText(block.title).replace(/[^\p{L}\p{N} ]/gu, '').trim();
  return `${block.dateKey || ''}|${block.startTime || ''}|${title}`;
}

export function isDuplicateBlock(
  existing: Array<{ title: string; startTime: string; dateKey?: string }>,
  draft: { title: string; startTime: string; dateKey?: string }
): boolean {
  const key = buildScheduleKey(draft);
  return existing.some((block) => buildScheduleKey(block) === key);
}

/** Adds only the drafts that are not already present. First one wins. */
export function insertScheduleBlocks(
  existing: CalendarBlock[],
  drafts: CalendarBlock[]
): CalendarBlock[] {
  const result = [...existing];
  for (const draft of drafts) {
    if (!isDuplicateBlock(result, draft)) result.push(draft);
  }
  return result;
}

/** Expands a weekly rule into dated blocks, keeping the base block itself. */
export function expandRecurrence(
  block: CalendarBlock,
  weeks: number = 4
): CalendarBlock[] {
  if (!block.recurrence || block.recurrence.weekdays.length === 0) return [block];
  const total = Math.max(1, Math.min(52, Math.floor(weeks)));
  const generated: CalendarBlock[] = [];
  for (const weekday of block.recurrence.weekdays) {
    let dateKey = nextWeekdayDateKey(weekday, dateFromKey(block.dateKey));
    for (let i = 0; i < total; i += 1) {
      if (block.recurrence.until && dateKey > block.recurrence.until) break;
      generated.push({
        ...block,
        id: `${block.id}-r${i}-${weekday}`,
        dateKey,
        recurrence: undefined,
        source: block.source || 'recurrence',
      });
      dateKey = addDaysToKey(dateKey, 7);
    }
  }
  return generated;
}

/**
 * Turns one recurring block into its first weeks of real dates at save time.
 *
 * The base block stays first and keeps its rule, so the app can still tell
 * that the series repeats. Each later date is a plain copy. A repeated chat
 * message produces the same dates, so the insert check drops all of them.
 */
export function expandRecurrenceOnSave(
  block: CalendarBlock,
  weeks: number = 4
): CalendarBlock[] {
  if (!block.recurrence || block.recurrence.weekdays.length === 0) return [block];
  const total = Math.max(1, Math.min(52, Math.floor(weeks)));
  const anchorKey = block.dateKey || dateKeyFromDate(new Date());
  const seen = new Set<string>([`${anchorKey}|${block.startTime}`]);
  const occurrences: CalendarBlock[] = [block];

  for (const weekday of block.recurrence.weekdays) {
    let dateKey = nextWeekdayDateKey(weekday, dateFromKey(anchorKey));
    for (let i = 0; i < total; i += 1) {
      const key = `${dateKey}|${block.startTime}`;
      const insideRule = !block.recurrence.until || dateKey <= block.recurrence.until;
      if (insideRule && !seen.has(key)) {
        seen.add(key);
        occurrences.push({
          ...block,
          id: `${block.id}-r${i}-${weekday}`,
          dateKey,
          recurrence: undefined,
          source: 'recurrence',
        });
      }
      dateKey = addDaysToKey(dateKey, 7);
    }
  }

  return occurrences.sort((a, b) =>
    `${a.dateKey || ''}|${a.startTime}`.localeCompare(`${b.dateKey || ''}|${b.startTime}`)
  );
}

export interface FreeSlot {
  startTime: string;
  endTime: string;
}

/** Empty windows on one day, given the fixed blocks already saved. */
export function findFreeSlots(
  blocks: Array<{ startTime: string; durationMin: number; dateKey?: string }>,
  dateKey: string,
  durationMin: number,
  options: { dayStart?: string; dayEnd?: string } = {}
): FreeSlot[] {
  const dayStart = toMinutes(options.dayStart || '08:00');
  const dayEnd = toMinutes(options.dayEnd || '22:00');
  const busy = blocks
    .filter((block) => !block.dateKey || block.dateKey === dateKey)
    .map((block) => {
      const start = toMinutes(block.startTime);
      return { start, end: start + Math.max(1, block.durationMin) };
    })
    .sort((a, b) => a.start - b.start);

  const slots: FreeSlot[] = [];
  let cursor = dayStart;
  for (const span of busy) {
    if (span.start - cursor >= durationMin) {
      slots.push({ startTime: toClock(cursor), endTime: toClock(span.start) });
    }
    cursor = Math.max(cursor, span.end);
  }
  if (dayEnd - cursor >= durationMin) {
    slots.push({ startTime: toClock(cursor), endTime: toClock(dayEnd) });
  }
  return slots;
}

/** Turns a parsed sentence into the draft the rest of the app already handles. */
export function buildScheduleDraft(
  parsed: ParsedSchedule,
  title: string,
  durationMin: number
): CalendarBlockDraft | null {
  if (!parsed.startTime) return null;
  return {
    title: title.slice(0, 64),
    startTime: parsed.startTime,
    durationMin,
    category: parsed.category,
    isFirstLecture:
      parsed.category === 'lecture' && toMinutes(parsed.startTime) >= 300 && toMinutes(parsed.startTime) <= 540,
    prepMinutesBefore: parsed.category === 'lecture' ? 30 : 15,
    dateKey: parsed.dateKey || undefined,
    recurrence: parsed.recurrence || undefined,
    location: parsed.location || undefined,
    groupLabel: parsed.groupLabel || undefined,
    commitmentType: parsed.commitmentType,
    source: 'chat',
    confidence: parsed.needsClarification ? 0.6 : 0.9,
    needsClarification: parsed.needsClarification,
    clarificationReason: parsed.clarificationReason,
  };
}
