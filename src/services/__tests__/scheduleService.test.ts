import { describe, expect, it } from 'vitest';
import {
  addDaysToKey,
  buildScheduleKey,
  expandRecurrence,
  expandRecurrenceOnSave,
  findFreeSlots,
  findWeekdays,
  insertScheduleBlocks,
  isDuplicateBlock,
  nextWeekdayDateKey,
  parseScheduleExpression,
} from '../scheduleService';
import { CalendarBlock } from '../../types/grip';
import { parseAgentMessageLocally } from '../gripStorage';

// Sunday 6 December 2026. Next Sunday from that date is the same day.
const SUNDAY = new Date(2026, 11, 6, 10, 0, 0);

function block(overrides: Partial<CalendarBlock> = {}): CalendarBlock {
  return {
    id: 'blk-1',
    title: 'Pharma lecture',
    startTime: '06:00',
    durationMin: 90,
    category: 'lecture',
    completed: false,
    dateKey: '2026-12-06',
    ...overrides,
  };
}

describe('Weekday reading (Arabic and English)', () => {
  it('reads every Arabic weekday with the definite article', () => {
    expect(findWeekdays('الأحد')).toEqual([0]);
    expect(findWeekdays('الاثنين')).toEqual([1]);
    expect(findWeekdays('الاتنين')).toEqual([1]);
    expect(findWeekdays('الثلاثاء')).toEqual([2]);
    expect(findWeekdays('الأربعاء')).toEqual([3]);
    expect(findWeekdays('الخميس')).toEqual([4]);
    expect(findWeekdays('الجمعة')).toEqual([5]);
    expect(findWeekdays('السبت')).toEqual([6]);
  });

  it('reads English weekdays and short forms', () => {
    expect(findWeekdays('lecture on Wednesday')).toEqual([3]);
    expect(findWeekdays('see you fri')).toEqual([5]);
    expect(findWeekdays('every Sunday and Thursday')).toEqual([0, 4]);
  });

  it('returns no weekday when the text has none', () => {
    expect(findWeekdays('مذاكرة أناتومي')).toEqual([]);
    expect(findWeekdays('study session')).toEqual([]);
  });

  it('does not treat a bare ِArabic "أحد" (someone) as Sunday', () => {
    expect(findWeekdays('أحد قال لي')).toEqual([]);
  });

  it('gives the next matching date, and today when the day matches', () => {
    expect(nextWeekdayDateKey(0, SUNDAY)).toBe('2026-12-06');
    expect(nextWeekdayDateKey(3, SUNDAY)).toBe('2026-12-09');
    expect(nextWeekdayDateKey(6, SUNDAY)).toBe('2026-12-12');
  });
});

describe('Relative days and parts of the day', () => {
  it('reads اليوم / النهاردة / بكرة / بعد بكرة', () => {
    expect(parseScheduleExpression('مذاكرة النهاردة الساعة 5', 'ar', SUNDAY).dateKey).toBe('2026-12-06');
    expect(parseScheduleExpression('محاضرة بكرة الساعة 5', 'ar', SUNDAY).dateKey).toBe('2026-12-07');
    expect(parseScheduleExpression('محاضرة بعد بكرة الساعة 5', 'ar', SUNDAY).dateKey).toBe('2026-12-08');
    expect(parseScheduleExpression('exam tomorrow at 9', 'en', SUNDAY).dateKey).toBe('2026-12-07');
  });

  it('maps after-noon and night words to a default hour and flags ambiguity', () => {
    expect(parseScheduleExpression('سكشن ميكرو بعد الظهر', 'ar', SUNDAY).startTime).toBe('14:00');
    expect(parseScheduleExpression('سكشن ميكرو بعد الظهر', 'ar', SUNDAY).needsClarification).toBe(true);
    expect(parseScheduleExpression('محاضرة بالليل', 'ar', SUNDAY).startTime).toBe('20:00');
  });

  it('moves a 12-hour clock time to the right half of the day', () => {
    expect(parseScheduleExpression('محاضرة الساعة 8 بالليل', 'ar', SUNDAY).startTime).toBe('20:00');
    expect(parseScheduleExpression('محاضرة الساعة 12 الصبح', 'ar', SUNDAY).startTime).toBe('00:00');
  });
});

describe('One sentence becomes one schedule proposal', () => {
  it('"فارما أحد 6" is Sunday 06:00, subject Pharmacology, no question needed', () => {
    const parsed = parseScheduleExpression('فارما أحد 6', 'ar', SUNDAY);
    expect(parsed.weekday).toBe(0);
    expect(parsed.dateKey).toBe('2026-12-06');
    expect(parsed.startTime).toBe('06:00');
    expect(parsed.subject).toBe('Pharmacology');
    expect(parsed.category).toBe('lecture');
    expect(parsed.commitmentType).toBe('fixed');
    expect(parsed.needsClarification).toBe(false);
  });

  it('"الأربعاء سكشن ميكرو بعد الظهر" is Wednesday 14:00 and asks about the time', () => {
    const parsed = parseScheduleExpression('الأربعاء سكشن ميكرو بعد الظهر', 'ar', SUNDAY);
    expect(parsed.weekday).toBe(3);
    expect(parsed.dateKey).toBe('2026-12-09');
    expect(parsed.startTime).toBe('14:00');
    expect(parsed.subject).toBe('Microbiology');
    expect(parsed.category).toBe('lecture');
    expect(parsed.needsClarification).toBe(true);
    expect(parsed.clarificationReason).toBe('time_ambiguous');
  });

  it('does not silently use today when the weekday is missing', () => {
    const parsed = parseScheduleExpression('محاضرة الساعة 9', 'ar', SUNDAY);
    expect(parsed.weekday).toBeNull();
    expect(parsed.dateKey).toBeNull();
    expect(parsed.startTime).toBe('09:00');
    expect(parsed.needsClarification).toBe(true);
    expect(parsed.clarificationReason).toBe('weekday_missing');
  });

  it('asks for a time when the sentence has none', () => {
    const parsed = parseScheduleExpression('سكشن الأحد', 'ar', SUNDAY);
    expect(parsed.startTime).toBeNull();
    expect(parsed.clarificationReason).toBe('time_missing');
  });

  it('reads a weekly rule', () => {
    const parsed = parseScheduleExpression('محاضرة فارما كل أحد الساعة 8 الصبح', 'ar', SUNDAY);
    expect(parsed.recurrence).toEqual({ frequency: 'weekly', weekdays: [0] });
    expect(parsed.startTime).toBe('08:00');
  });

  it('reads the section group label', () => {
    expect(parseScheduleExpression('سكشن ميكرو جروب B الأربعاء الساعة 10', 'ar', SUNDAY).groupLabel).toBe('B');
    expect(parseScheduleExpression('micro lab group 2 Wednesday at 10', 'en', SUNDAY).groupLabel).toBe('2');
  });

  it('handles English weekday with a bare clock number', () => {
    const parsed = parseScheduleExpression('pharma lecture Sunday 6', 'en', SUNDAY);
    expect(parsed.startTime).toBe('06:00');
    expect(parsed.dateKey).toBe('2026-12-06');
    expect(parsed.subject).toBe('Pharmacology');
  });
});

describe('Chat parser uses the schedule model', () => {
  it('adds a dated block for "فارما أحد 6"', () => {
    const res = parseAgentMessageLocally('فارما أحد 6', 'ar', 'PTS');
    expect(res.calendarBlocks).toHaveLength(1);
    const draft = res.calendarBlocks[0];
    expect(draft.startTime).toBe('06:00');
    expect(draft.dateKey).toBe(nextWeekdayDateKey(0));
    expect(draft.category).toBe('lecture');
    expect(draft.commitmentType).toBe('fixed');
    expect(draft.source).toBe('chat');
    expect(draft.confidence).toBeGreaterThan(0);
    expect(res.tasks[0].subject).toBe('Pharmacology');
  });

  it('keeps the old time-only sentence working and marks it for clarification', () => {
    const res = parseAgentMessageLocally('عندي محاضرة أناتومي الساعة 8 الصبح', 'ar', 'PTS');
    expect(res.calendarBlocks).toHaveLength(1);
    expect(res.calendarBlocks[0].startTime).toBe('08:00');
    expect(res.calendarBlocks[0].dateKey).toBeUndefined();
    expect(res.calendarBlocks[0].needsClarification).toBe(true);
  });

  it('does not read an expense sentence as a schedule entry', () => {
    const res = parseAgentMessageLocally('صرفت 50 جنيه قهوة', 'ar', 'PTS');
    expect(res.calendarBlocks).toHaveLength(0);
  });
});

describe('Duplicate check', () => {
  it('builds the same key for the same day, time and title', () => {
    expect(buildScheduleKey({ title: 'فارما', startTime: '06:00', dateKey: '2026-12-06' })).toBe(
      buildScheduleKey({ title: ' فارما ', startTime: '06:00', dateKey: '2026-12-06' })
    );
  });

  it('keeps one block when the same insert runs twice', () => {
    const saved = insertScheduleBlocks([], [block(), { ...block(), id: 'blk-2' }]);
    expect(saved).toHaveLength(1);

    const again = insertScheduleBlocks(saved, [{ ...block(), id: 'blk-3' }]);
    expect(again).toHaveLength(1);
  });

  it('keeps blocks that differ by day, time or title', () => {
    const saved = insertScheduleBlocks(
      [],
      [
        block(),
        { ...block(), id: 'b2', dateKey: '2026-12-07' },
        { ...block(), id: 'b3', startTime: '07:00' },
        { ...block(), id: 'b4', title: 'Micro lecture' },
      ]
    );
    expect(saved).toHaveLength(4);
    expect(isDuplicateBlock(saved, { title: 'Micro lecture', startTime: '06:00', dateKey: '2026-12-06' })).toBe(
      true
    );
  });
});

describe('Weekly recurrence expansion', () => {
  it('generates the right dates for 4 weeks', () => {
    const base = block({ recurrence: { frequency: 'weekly', weekdays: [0] } });
    const expanded = expandRecurrence(base, 4);
    expect(expanded).toHaveLength(4);
    expect(expanded.map((b) => b.dateKey)).toEqual([
      '2026-12-06',
      '2026-12-13',
      '2026-12-20',
      '2026-12-27',
    ]);
  });

  it('expands two weekdays and stops at the until date', () => {
    const base = block({
      recurrence: { frequency: 'weekly', weekdays: [0, 3], until: '2026-12-16' },
    });
    const expanded = expandRecurrence(base, 4);
    expect(expanded.map((b) => b.dateKey)).toEqual([
      '2026-12-06',
      '2026-12-13',
      '2026-12-09',
      '2026-12-16',
    ]);
  });

  it('returns the base block when there is no rule', () => {
    expect(expandRecurrence(block(), 4)).toHaveLength(1);
  });

  it('does not create duplicates when expansions overlap', () => {
    const expanded = expandRecurrence(
      block({ recurrence: { frequency: 'weekly', weekdays: [0] } }),
      4
    );
    expect(insertScheduleBlocks([], expanded)).toHaveLength(4);
  });
});

describe('A recurring block fills the next weeks on save', () => {
  it('saves four Sunday dates from one weekly rule and keeps the rule on the first', () => {
    const base = block({ recurrence: { frequency: 'weekly', weekdays: [0] } });
    const saved = expandRecurrenceOnSave(base, 4);
    expect(saved.map((b) => b.dateKey)).toEqual([
      '2026-12-06',
      '2026-12-13',
      '2026-12-20',
      '2026-12-27',
    ]);
    expect(saved[0].recurrence).toEqual({ frequency: 'weekly', weekdays: [0] });
    expect(saved[0].source).toBeUndefined();
    expect(saved.slice(1).every((b) => b.source === 'recurrence')).toBe(true);
    expect(saved.slice(1).every((b) => b.recurrence === undefined)).toBe(true);
    expect(saved.every((b) => b.startTime === '06:00' && b.durationMin === 90)).toBe(true);
  });

  it('does not add the first date twice', () => {
    const base = block({ recurrence: { frequency: 'weekly', weekdays: [0, 3] } });
    const saved = expandRecurrenceOnSave(base, 4);
    expect(saved).toHaveLength(8);
    expect(new Set(saved.map((b) => `${b.dateKey}|${b.startTime}`)).size).toBe(8);
  });

  it('stops a saved series at the until date', () => {
    const base = block({
      recurrence: { frequency: 'weekly', weekdays: [0], until: '2026-12-16' },
    });
    expect(expandRecurrenceOnSave(base, 4).map((b) => b.dateKey)).toEqual([
      '2026-12-06',
      '2026-12-13',
    ]);
  });

  it('keeps one block when it is saved once and stays deduped on a second save', () => {
    const base = block({ recurrence: { frequency: 'weekly', weekdays: [0] } });
    const firstSave = insertScheduleBlocks([], expandRecurrenceOnSave(base, 4));
    expect(firstSave).toHaveLength(4);

    const secondSave = insertScheduleBlocks(
      firstSave,
      expandRecurrenceOnSave({ ...base, id: 'blk-again' }, 4)
    );
    expect(secondSave).toHaveLength(4);
  });

  it('does not expand a block without a rule', () => {
    const plain = block();
    expect(expandRecurrenceOnSave(plain, 4)).toEqual([plain]);
  });

  it('expands the chat draft of "فارما كل أحد 6" into the next four Sundays', () => {
    const res = parseAgentMessageLocally('فارما كل أحد 6', 'ar', 'PTS');
    const draft = res.calendarBlocks[0];
    expect(draft.recurrence).toEqual({ frequency: 'weekly', weekdays: [0] });
    expect(draft.startTime).toBe('06:00');

    const saved = expandRecurrenceOnSave(
      {
        ...block(),
        id: 'blk-pharma',
        title: draft.title,
        startTime: draft.startTime,
        durationMin: draft.durationMin,
        dateKey: draft.dateKey || nextWeekdayDateKey(0),
        recurrence: draft.recurrence,
      },
      4
    );
    expect(saved.map((b) => b.dateKey)).toEqual([
      nextWeekdayDateKey(0),
      addDaysToKey(nextWeekdayDateKey(0), 7),
      addDaysToKey(nextWeekdayDateKey(0), 14),
      addDaysToKey(nextWeekdayDateKey(0), 21),
    ]);
    expect(saved.every((b) => b.startTime === '06:00')).toBe(true);
  });
});

describe('Free slot search', () => {
  it('finds the gaps around fixed blocks', () => {
    const slots = findFreeSlots(
      [
        { startTime: '10:00', durationMin: 60, dateKey: '2026-12-06' },
        { startTime: '14:00', durationMin: 120, dateKey: '2026-12-06' },
      ],
      '2026-12-06',
      60,
      { dayStart: '08:00', dayEnd: '18:00' }
    );
    expect(slots).toEqual([
      { startTime: '08:00', endTime: '10:00' },
      { startTime: '11:00', endTime: '14:00' },
      { startTime: '16:00', endTime: '18:00' },
    ]);
  });

  it('ignores blocks on other days', () => {
    const slots = findFreeSlots(
      [{ startTime: '09:00', durationMin: 60, dateKey: '2026-12-07' }],
      '2026-12-06',
      60,
      { dayStart: '08:00', dayEnd: '10:00' }
    );
    expect(slots).toEqual([{ startTime: '08:00', endTime: '10:00' }]);
  });

  it('addDaysToKey crosses month boundaries', () => {
    expect(addDaysToKey('2026-12-30', 3)).toBe('2027-01-02');
  });
});
