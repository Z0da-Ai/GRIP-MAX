import React, { useMemo, useState } from 'react';
import {
  AppLang,
  HabitFrequency,
  HabitItem,
} from '../types/grip';
import { getTodayKey } from '../services/gripStorage';
import { BionicText } from './BionicText';
import {
  AlertTriangle,
  ArrowUpCircle,
  BarChart3,
  CalendarDays,
  Check,
  Flame,
  History,
  Link2,
  Pencil,
  Plus,
  Repeat,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface HabitsPatternsPanelProps {
  habits: HabitItem[];
  lang: AppLang;
  bionicReading: boolean;
  onToggleHabitDate: (habitId: string, dateKey: string) => void;
  onAddHabit: (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => void;
  onUpdateHabitPreserveHistory: (
    habitId: string,
    updates: {
      title: string;
      frequency: HabitFrequency;
      attachedTo: string;
      replaces: string;
    },
    levelUpNote?: string
  ) => void;
  onDeleteHabit: (habitId: string) => void;
}

function addDaysToKey(baseKey: string, offsetDays: number): string {
  const [y, m, d] = baseKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getWeekdayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  // 0 = Sun .. 6 = Sat
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function computeHabitStreak(habit: HabitItem, todayKey: string): number {
  const doneSet = new Set(habit.completedDates);
  if (doneSet.size === 0) return 0;

  if (habit.frequency === 'weekly') {
    let streakWeeks = 0;
    for (let w = 0; w < 52; w++) {
      const weekStart = addDaysToKey(todayKey, -(w * 7 + 6));
      let weekHasCheck = false;
      for (let d = 0; d < 7; d++) {
        if (doneSet.has(addDaysToKey(weekStart, d))) {
          weekHasCheck = true;
          break;
        }
      }
      if (weekHasCheck) {
        streakWeeks++;
      } else if (w === 0) {
        // Current week still in progress; allow checking previous week streak
        continue;
      } else {
        break;
      }
    }
    return streakWeeks;
  }

  // Daily streak (checks today or yesterday if today not yet ticked)
  let streak = 0;
  const startOffset = doneSet.has(todayKey) ? 0 : -1;
  for (let i = startOffset; i > -365; i--) {
    const key = addDaysToKey(todayKey, i);
    if (doneSet.has(key)) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

function buildHabitWindowStart(habit: HabitItem, todayKey: string): string {
  const createdKey = habit.createdAt ? habit.createdAt.slice(0, 10) : todayKey;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(createdKey)) return todayKey;
  // Keep today inside the 90-day window
  const minWindowStart = addDaysToKey(todayKey, -75);
  return createdKey < minWindowStart ? minWindowStart : createdKey > todayKey ? todayKey : createdKey;
}

const WEEKDAY_ORDER = [6, 0, 1, 2, 3, 4, 5]; // Sat -> Fri
const WEEKDAY_LABELS = {
  ar: { 6: 'السبت', 0: 'الأحد', 1: 'الاثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة' } as Record<number, string>,
  en: { 6: 'Sat', 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri' } as Record<number, string>,
};

export const HabitsPatternsPanel: React.FC<HabitsPatternsPanelProps> = ({
  habits,
  lang,
  bionicReading,
  onToggleHabitDate,
  onAddHabit,
  onUpdateHabitPreserveHistory,
  onDeleteHabit,
}) => {
  const todayKey = getTodayKey();
  const [view, setView] = useState<'habits' | 'patterns'>('habits');

  // Quick Add Form
  const [addingOpen, setAddingOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newFreq, setNewFreq] = useState<HabitFrequency>('daily');
  const [newAttached, setNewAttached] = useState('');
  const [newReplaces, setNewReplaces] = useState('');

  // Edit / Level-Up Modal-Inline State (never erases history!)
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editFreq, setEditFreq] = useState<HabitFrequency>('daily');
  const [editAttached, setEditAttached] = useState('');
  const [editReplaces, setEditReplaces] = useState('');
  const [editNote, setEditNote] = useState('');

  const dailyHabits = habits.filter((h) => h.frequency === 'daily');
  const todayDoneCount = habits.filter((h) => h.completedDates.includes(todayKey)).length;
  const todayPct = habits.length > 0 ? Math.round((todayDoneCount / habits.length) * 100) : 0;

  const totalCheckIns = useMemo(
    () => habits.reduce((sum, h) => sum + h.completedDates.length, 0),
    [habits]
  );

  // Journey encouraging bar message
  const encouragingMessage = useMemo(() => {
    if (habits.length === 0) {
      return lang === 'ar'
        ? 'أضف أول عادة صغيرة مربوطة بروتينك اليومي عشان نبدأ السلسلة'
        : 'Add your first small habit anchored to your routine to begin';
    }
    if (todayDoneCount === 0) {
      return lang === 'ar'
        ? 'بداية هادية: اختار عادة واحدة بس النهاردة واكسر بيها جمود البداية'
        : 'Calm start: tap just one tiny habit today to spark momentum';
    }
    if (todayPct < 100) {
      return lang === 'ar'
        ? `ممتاز! أنجزت ${todayDoneCount} من ${habits.length} عادات النهاردة — كل علامة بتثبّت هويتك الجديدة`
        : `Great rhythm! ${todayDoneCount}/${habits.length} habits checked today — every tick strengthens your identity`;
    }
    return lang === 'ar'
      ? 'يوم كامل الإنجاز! حققت 100% من عاداتك النهاردة بدون ضغط'
      : '100% Day! Every single habit completed today';
  }, [habits.length, todayDoneCount, todayPct, lang]);

  // Real Patterns Analytics
  const patternAnalytics = useMemo(() => {
    const scoredHabits = habits.map((h) => {
      const startKey = buildHabitWindowStart(h, todayKey);
      const elapsedDays = Math.max(
        1,
        Math.round(
          (Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${startKey}T00:00:00Z`)) /
            86_400_000
        ) + 1
      );
      const denominator =
        h.frequency === 'weekly' ? Math.max(1, Math.ceil(elapsedDays / 7)) : Math.max(1, elapsedDays);
      const uniqueDates = new Set(h.completedDates);
      const validDoneCount = Array.from(uniqueDates).filter((d) => d <= todayKey).length;
      const ratePct = Math.min(100, Math.round((validDoneCount / denominator) * 100));
      const streak = computeHabitStreak(h, todayKey);
      return { habit: h, ratePct, streak, validDoneCount, startKey };
    });

    const sortedByConsistency = [...scoredHabits].sort((a, b) => b.ratePct - a.ratePct);
    const protectedHabits = sortedByConsistency.filter((x) => x.ratePct >= 50).slice(0, 3);
    const droppedHabits = [...sortedByConsistency]
      .reverse()
      .filter((x) => x.ratePct < 70)
      .slice(0, 3);

    // Per-weekday drop analysis (last 28 days up to today)
    const weekdayStats = WEEKDAY_ORDER.map((wd) => ({
      wd,
      label: WEEKDAY_LABELS[lang][wd],
      expected: 0,
      done: 0,
      slippedHabitCounts: new Map<string, number>(),
    }));
    const wdMap = new Map(weekdayStats.map((s) => [s.wd, s]));

    for (let offset = 0; offset < 28; offset++) {
      const dayKey = addDaysToKey(todayKey, -offset);
      const wd = getWeekdayIndex(dayKey);
      const bucket = wdMap.get(wd);
      if (!bucket) continue;

      for (const h of dailyHabits) {
        const createdKey = h.createdAt ? h.createdAt.slice(0, 10) : todayKey;
        if (dayKey < createdKey) continue;
        bucket.expected++;
        if (h.completedDates.includes(dayKey)) {
          bucket.done++;
        } else {
          bucket.slippedHabitCounts.set(
            h.title,
            (bucket.slippedHabitCounts.get(h.title) || 0) + 1
          );
        }
      }
    }

    const weekdayBars = weekdayStats.map((b) => {
      const pct = b.expected > 0 ? Math.round((b.done / b.expected) * 100) : 100;
      const slippedHabits = Array.from(b.slippedHabitCounts.entries())
        .sort((a, b2) => b2[1] - a[1])
        .slice(0, 2)
        .map(([title]) => title);
      return {
        wd: b.wd,
        label: b.label,
        pct,
        expected: b.expected,
        slippedHabits,
      };
    });

    const activeBars = weekdayBars.filter((b) => b.expected > 0);
    const minWeekdayPct =
      activeBars.length > 0 ? Math.min(...activeBars.map((b) => b.pct)) : 100;
    const weakestDays = activeBars.filter(
      (b) => b.pct === minWeekdayPct && b.pct < 80
    );

    // Bounce-back rate: % of missed days on daily habits where user checked in the VERY NEXT day
    let missedOpportunities = 0;
    let bouncedBack = 0;
    for (const h of dailyHabits) {
      const doneSet = new Set(h.completedDates);
      const createdKey = h.createdAt ? h.createdAt.slice(0, 10) : todayKey;
      for (let offset = 1; offset < 28; offset++) {
        const dayKey = addDaysToKey(todayKey, -offset);
        if (dayKey < createdKey) break;
        if (!doneSet.has(dayKey)) {
          missedOpportunities++;
          const nextDayKey = addDaysToKey(dayKey, 1);
          if (doneSet.has(nextDayKey)) {
            bouncedBack++;
          }
        }
      }
    }
    const bounceBackPct =
      missedOpportunities > 0 ? Math.round((bouncedBack / missedOpportunities) * 100) : 100;

    // 2-3 friendly suggestions grounded in real check-ins
    const suggestions: string[] = [];
    if (weakestDays.length > 0) {
      const d0 = weakestDays[0];
      const slippedName = d0.slippedHabits[0] || habits[0]?.title || '';
      suggestions.push(
        lang === 'ar'
          ? `بتفوتك «${slippedName}» غالباً يوم ${d0.label}. جرّب في اليوم ده تربطها بمحطة أسهل أو تقللها لـ 5 دقايق فقط.`
          : `You tend to drop "${slippedName}" on ${d0.label}. Try shrinking it to 5 minutes or pairing it with an easier anchor that day.`
      );
    }
    const streakHero = sortedByConsistency.find((x) => x.streak >= 14);
    if (streakHero) {
      suggestions.push(
        lang === 'ar'
          ? `عاش! ثبتّ على «${streakHero.habit.title}» لمدة ${streakHero.streak} يوم متواصل — جاهز ترفع مستواها شوية (Level Up)؟`
          : `Impressive! You protected "${streakHero.habit.title}" for ${streakHero.streak} days straight — ready to level it up?`
      );
    }
    if (missedOpportunities > 0) {
      suggestions.push(
        bounceBackPct >= 60
          ? lang === 'ar'
            ? `قوة رجوعك ممتازة (${bounceBackPct}%): حتى لما يفوتك يوم، بترجع تاني يوم من غير ما تسيب العادة — استمر على العقلية دي!`
            : `Strong bounce-back (${bounceBackPct}%): even when you miss a day, you return the very next day instead of quitting.`
          : lang === 'ar'
            ? `معدل رجوعك تاني يوم ${bounceBackPct}% — القاعدة الذهبية للـ ADHD: «ممنوع تفوّت يومين ورا بعض»، لو فات يوم ارجع بنص المدة بس تاني يوم.`
            : `Your next-day bounce-back is ${bounceBackPct}% — ADHD rule: never miss twice; return the next day at half difficulty.`
      );
    }
    if (suggestions.length < 2 && droppedHabits.length > 0) {
      const weakestH = droppedHabits[0];
      suggestions.push(
        lang === 'ar'
          ? `عادة «${weakestH.habit.title}» بتقع كتير (${weakestH.ratePct}%) — تأكد إن المرسى بتاعها («${weakestH.habit.attachedTo}») واضح وبيحصل فعلاً كل يوم.`
          : `"${weakestH.habit.title}" is slipping (${weakestH.ratePct}%) — check if its anchor ("${weakestH.habit.attachedTo}") reliably happens daily.`
      );
    }

    return {
      protectedHabits,
      droppedHabits,
      weekdayBars,
      minWeekdayPct,
      weakestDaySet: new Set(weakestDays.map((w) => w.wd)),
      bounceBackPct,
      missedOpportunities,
      suggestions: suggestions.slice(0, 3),
    };
  }, [habits, dailyHabits, todayKey, lang]);

  const handleSubmitNewHabit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddHabit({
      title: newTitle.trim(),
      frequency: newFreq,
      attachedTo:
        newAttached.trim() ||
        (lang === 'ar' ? 'بعد أول صلاة أو قهوة الصبح' : 'After morning coffee'),
      replaces:
        newReplaces.trim() ||
        (lang === 'ar' ? 'بدل السكرول العشوائي' : 'Replaces mindless scrolling'),
    });
    setNewTitle('');
    setNewAttached('');
    setNewReplaces('');
    setAddingOpen(false);
  };

  const openEditor = (habit: HabitItem) => {
    setEditingHabitId(habit.id);
    setEditTitle(habit.title);
    setEditFreq(habit.frequency);
    setEditAttached(habit.attachedTo);
    setEditReplaces(habit.replaces);
    setEditNote('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHabitId || !editTitle.trim()) return;
    onUpdateHabitPreserveHistory(
      editingHabitId,
      {
        title: editTitle.trim(),
        frequency: editFreq,
        attachedTo: editAttached.trim(),
        replaces: editReplaces.trim(),
      },
      editNote.trim() || undefined
    );
    setEditingHabitId(null);
  };

  return (
    <div className="grip-inset rounded-2xl p-4 sm:p-5 space-y-5 border border-[#FF5500]/25">
      {/* Header + Top View Switcher (My Habits | My Patterns) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D0E15] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setView('habits')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              view === 'habits'
                ? 'bg-[#FF5500] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'عاداتي وشبكة الـ 90 يوم' : 'My Habits (90d)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setView('patterns')}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              view === 'patterns'
                ? 'bg-[#FF5500] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'أنماطي' : 'My Patterns'}</span>
          </button>
        </div>

        {view === 'habits' && (
          <button
            type="button"
            onClick={() => setAddingOpen((p) => !p)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#FF5500]/18 hover:bg-[#FF5500]/28 border border-[#FF5500]/45 text-xs font-bold text-[#FF9B54] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'عادة جديدة' : 'Add Habit'}</span>
          </button>
        )}
      </div>

      {/* =========================================
          VIEW 1: MY HABITS + 90-DAY GRID
         ========================================= */}
      {view === 'habits' && (
        <div className="space-y-4">
          {/* Very Top Progress Bar + Encouraging Message */}
          <div className="p-3.5 rounded-2xl bg-[#10121C] border border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-white">{encouragingMessage}</span>
              <span className="font-mono-tabular font-extrabold text-[#FF9B54] shrink-0">
                {todayPct}%
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FF5500] via-[#FF8A2B] to-[#34D399] transition-all duration-300"
                style={{ width: `${todayPct}%` }}
              />
            </div>
          </div>

          {/* Add New Habit Inline Form */}
          {addingOpen && (
            <form
              onSubmit={handleSubmitNewHabit}
              className="p-4 rounded-2xl bg-[#11131D] border border-[#FF7B29]/35 space-y-3"
            >
              {habits.length >= 4 && (
                <div className="p-2.5 rounded-xl bg-[#FACC15]/10 border border-[#FACC15]/30 flex items-start gap-2 text-[11px] text-[#FDE047]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? `عندك ${habits.length} عادات بالفعل! خلي العادة الجديدة صغيرة جداً (5 دقايق) عشان ما تتقلش على نفسك.`
                      : `You already have ${habits.length} active habits — keep any new one tiny (5 mins) to stay realistic.`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={
                    lang === 'ar' ? 'اسم العادة (مثلاً: قراءة 5 صفحات)...' : 'Habit (e.g. Read 5 pages)...'
                  }
                  className="sm:col-span-2 min-h-[42px] px-3 rounded-xl bg-[#181A27] border border-white/10 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
                />
                <select
                  value={newFreq}
                  onChange={(e) => setNewFreq(e.target.value as HabitFrequency)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#181A27] border border-white/10 text-xs font-bold text-[#FF9B54] outline-none"
                >
                  <option value="daily">{lang === 'ar' ? 'يومي (Daily)' : 'Daily'}</option>
                  <option value="weekly">{lang === 'ar' ? 'أسبوعي (Weekly)' : 'Weekly'}</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newAttached}
                  onChange={(e) => setNewAttached(e.target.value)}
                  placeholder={
                    lang === 'ar' ? 'مربوطة بـ (مثلاً: بعد صلاة العصر)' : 'Attached to (e.g. after coffee)'
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#181A27] border border-white/10 text-xs text-white placeholder:text-slate-500 outline-none"
                />
                <input
                  type="text"
                  value={newReplaces}
                  onChange={(e) => setNewReplaces(e.target.value)}
                  placeholder={
                    lang === 'ar' ? 'تستبدل (مثلاً: بدل سكرول Reels)' : 'Replaces (e.g. Reels loop)'
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#181A27] border border-white/10 text-xs text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddingOpen(false)}
                  className="min-h-[38px] px-3 rounded-xl text-xs text-slate-400 cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!newTitle.trim()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#FF5500] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'ar' ? 'حفظ العادة' : 'Save Habit'}
                </button>
              </div>
            </form>
          )}

          {/* Habit Rows with Big Phone Today Button + 90-Day Clickable Grid */}
          {habits.length === 0 ? (
            <div className="p-5 rounded-2xl bg-[#10121C] border border-dashed border-white/10 text-center space-y-2">
              <p className="text-xs sm:text-sm text-slate-300">
                {lang === 'ar'
                  ? 'لسه ما ضفتش عادات هنا. اضغط «عادة جديدة» واربطها بحاجة بتعملها كل يوم.'
                  : 'No habits added yet. Click "Add Habit" and stack it onto an existing daily anchor.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {habits.map((habit) => {
                const isDoneToday = habit.completedDates.includes(todayKey);
                const streak = computeHabitStreak(habit, todayKey);
                const doneSet = new Set(habit.completedDates);
                const windowStart = buildHabitWindowStart(habit, todayKey);
                const isEditing = editingHabitId === habit.id;

                const gridBoxes =
                  habit.frequency === 'weekly'
                    ? Array.from({ length: 13 }, (_, wIdx) => {
                        const weekStart = addDaysToKey(windowStart, wIdx * 7);
                        const weekEnd = addDaysToKey(weekStart, 6);
                        const isCurrentWeek = todayKey >= weekStart && todayKey <= weekEnd;
                        let tickedKey: string | null = null;
                        for (let d = 0; d < 7; d++) {
                          const candidate = addDaysToKey(weekStart, d);
                          if (doneSet.has(candidate)) {
                            tickedKey = candidate;
                            break;
                          }
                        }
                        return {
                          key: tickedKey || (isCurrentWeek ? todayKey : weekStart),
                          done: Boolean(tickedKey),
                          isToday: isCurrentWeek,
                          label: `W${wIdx + 1}`,
                        };
                      })
                    : Array.from({ length: 90 }, (_, dIdx) => {
                        const dayKey = addDaysToKey(windowStart, dIdx);
                        return {
                          key: dayKey,
                          done: doneSet.has(dayKey),
                          isToday: dayKey === todayKey,
                          label: dayKey,
                        };
                      });

                return (
                  <div
                    key={habit.id}
                    className="p-3.5 sm:p-4 rounded-2xl bg-[#10121C] border border-white/[0.07] space-y-3"
                  >
                    {/* Top Row: Big Phone-Friendly Today Tick Button + Metadata + Actions */}
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleHabitDate(habit.id, todayKey)}
                        className={`flex-1 min-h-[52px] px-3.5 py-2.5 rounded-xl border text-start flex items-center gap-3 transition-all cursor-pointer ${
                          isDoneToday
                            ? 'bg-[#34D399]/18 border-[#34D399]/55 text-white'
                            : 'bg-[#171A27] border-white/10 hover:border-[#FF7B29]/55 text-slate-100'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isDoneToday
                              ? 'bg-[#34D399] border-[#34D399] text-[#07150F]'
                              : 'border-[#FF7B29]/70'
                          }`}
                        >
                          {isDoneToday && <Check className="w-4 h-4 stroke-[3]" />}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-bold leading-snug ${
                                isDoneToday ? 'line-through text-slate-300' : 'text-white'
                              }`}
                            >
                              <BionicText text={habit.title} enabled={bionicReading} />
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                              {habit.frequency === 'weekly'
                                ? lang === 'ar'
                                  ? 'أسبوعي'
                                  : 'Weekly'
                                : lang === 'ar'
                                  ? 'يومي'
                                  : 'Daily'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                            <span className="flex items-center gap-1 text-[#34D399]">
                              <Link2 className="w-3 h-3 shrink-0" />
                              <span>{habit.attachedTo}</span>
                            </span>
                            <span className="flex items-center gap-1 text-[#FB923C]">
                              <Repeat className="w-3 h-3 shrink-0" />
                              <span>{habit.replaces}</span>
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 text-xs font-mono-tabular font-extrabold text-[#FFE033]">
                          <Flame className="w-3.5 h-3.5 text-[#FF5500]" />
                          <span>
                            {streak}
                            {habit.frequency === 'weekly'
                              ? lang === 'ar'
                                ? ' أ'
                                : 'w'
                              : lang === 'ar'
                                ? ' ي'
                                : 'd'}
                          </span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingHabitId(null) : openEditor(habit))}
                            title={
                              lang === 'ar'
                                ? 'تعديل / رفع المستوى (يحفظ السجل القديم)'
                                : 'Edit / Level Up (Preserves History)'
                            }
                            aria-label="Edit habit preserving history"
                            className="min-h-[32px] min-w-[32px] rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteHabit(habit.id)}
                            aria-label="Delete habit"
                            className="min-h-[32px] min-w-[32px] rounded-lg text-slate-500 hover:text-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Level-Up / Edit Drawer (Explicit History Preservation) */}
                    {isEditing && (
                      <form
                        onSubmit={handleSaveEdit}
                        className="p-3 rounded-xl bg-[#161926] border border-[#34D399]/35 space-y-2.5"
                      >
                        <p className="text-[11px] font-bold text-[#34D399] flex items-center gap-1.5">
                          <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lang === 'ar'
                              ? `تعديل أو رفع مستوى العادة — سجلّك (${habit.completedDates.length} تسجيل) هيفضل محفوظ 100%`
                              : `Edit / Level Up — all ${habit.completedDates.length} past check-ins remain untouched`}
                          </span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="sm:col-span-2 min-h-[38px] px-3 rounded-lg bg-[#0D0F18] border border-white/10 text-xs text-white outline-none"
                          />
                          <select
                            value={editFreq}
                            onChange={(e) => setEditFreq(e.target.value as HabitFrequency)}
                            className="min-h-[38px] px-3 rounded-lg bg-[#0D0F18] border border-white/10 text-xs text-[#FF9B54] font-bold outline-none"
                          >
                            <option value="daily">{lang === 'ar' ? 'يومي' : 'Daily'}</option>
                            <option value="weekly">{lang === 'ar' ? 'أسبوعي' : 'Weekly'}</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editAttached}
                            onChange={(e) => setEditAttached(e.target.value)}
                            placeholder={lang === 'ar' ? 'مربوطة بـ' : 'Attached to'}
                            className="min-h-[36px] px-3 rounded-lg bg-[#0D0F18] border border-white/10 text-xs text-white outline-none"
                          />
                          <input
                            type="text"
                            value={editReplaces}
                            onChange={(e) => setEditReplaces(e.target.value)}
                            placeholder={lang === 'ar' ? 'تستبدل' : 'Replaces'}
                            className="min-h-[36px] px-3 rounded-lg bg-[#0D0F18] border border-white/10 text-xs text-white outline-none"
                          />
                        </div>
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder={
                            lang === 'ar'
                              ? 'ملاحظة تطور اختيارية (مثلاً: رفعتها من 10 لـ 20 صفحة)'
                              : 'Optional milestone note (e.g. leveled up 10 → 20 pages)'
                          }
                          className="w-full min-h-[36px] px-3 rounded-lg bg-[#0D0F18] border border-white/10 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingHabitId(null)}
                            className="min-h-[34px] px-3 rounded-lg text-xs text-slate-400 cursor-pointer"
                          >
                            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                          </button>
                          <button
                            type="submit"
                            className="min-h-[34px] px-3.5 rounded-lg bg-[#34D399] text-[#07150F] text-xs font-bold cursor-pointer"
                          >
                            {lang === 'ar' ? 'حفظ مع بقاء السجل' : 'Save & Keep History'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* History Milestone Notes if leveled up */}
                    {habit.historyNotes && habit.historyNotes.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#34D399]/90">
                        <History className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {habit.historyNotes[habit.historyNotes.length - 1].note}
                        </span>
                      </div>
                    )}

                    {/* 90-Day Interactive Grid (or 13-week boxes for weekly habits) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>
                          {habit.frequency === 'weekly'
                            ? lang === 'ar'
                              ? 'شبكة 13 أسبوع (3 شهور — اضغط أي مربع لتسجيله)'
                              : '13-week (3-month) grid — tap any box to toggle'
                            : lang === 'ar'
                              ? 'شبكة الـ 90 يوم (3 شهور — اضغط أي يوم لتسجيله)'
                              : '90-day (3-month) grid — tap any day to toggle'}
                        </span>
                        <span className="font-mono-tabular text-slate-300">
                          {habit.completedDates.length} {lang === 'ar' ? 'إنجاز' : 'done'}
                        </span>
                      </div>

                      <div
                        className={
                          habit.frequency === 'weekly'
                            ? 'grid grid-cols-13 gap-1.5'
                            : 'grid grid-cols-15 sm:grid-cols-18 gap-1'
                        }
                      >
                        {gridBoxes.map((box, idx) => (
                          <button
                            key={`${box.key}-${idx}`}
                            type="button"
                            title={box.label}
                            aria-label={`${habit.title} ${box.label}`}
                            onClick={() => onToggleHabitDate(habit.id, box.key)}
                            className={`aspect-square rounded-[4px] transition-all cursor-pointer ${
                              box.done
                                ? 'bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.4)]'
                                : box.isToday
                                  ? 'bg-[#FF5500]/30 border border-[#FF7B29]'
                                  : 'bg-white/[0.07] hover:bg-white/[0.16]'
                            } ${box.isToday && box.done ? 'ring-2 ring-white/80' : ''}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================
          VIEW 2: MY PATTERNS (BEHAVIORAL INSIGHTS)
         ========================================= */}
      {view === 'patterns' && (
        <div className="space-y-4">
          {totalCheckIns < 4 ? (
            <div className="p-5 rounded-2xl bg-[#10121C] border border-[#FF7B29]/30 space-y-4">
              <div className="space-y-1.5">
                <p className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FF9B54]" />
                  <span>
                    {lang === 'ar'
                      ? 'لسه بنجمع إشارات يومك الحقيقية'
                      : 'Gathering your first check-in signals'}
                  </span>
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {lang === 'ar'
                    ? `سجّلت ${totalCheckIns} إنجازات لحد دلوقتي. أول ما تكمل 4 تسجيلات على الأقل في «عاداتي»، الصفحة دي هترسم لك أنماطك الحقيقية تلقائياً:`
                    : `You have ${totalCheckIns} check-in(s) so far. Once you hit 4 check-ins in My Habits, this tab unlocks your real live patterns:`}
                </p>
              </div>

              {/* Clean Kind Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 opacity-80">
                <div className="p-3 rounded-xl bg-[#161926] border border-white/[0.06] space-y-1">
                  <p className="text-[11px] font-bold text-[#34D399]">
                    {lang === 'ar' ? 'العادات اللي بتحميها vs اللي بتسقط' : 'Protected vs Dropped Habits'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {lang === 'ar'
                      ? 'هتعرف أي عادة ثابتة في يومك وأي عادة محتاجة مرسى أسهل'
                      : 'Spot which habits stick effortlessly and which need an easier anchor'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#161926] border border-white/[0.06] space-y-1">
                  <p className="text-[11px] font-bold text-[#EF4444]">
                    {lang === 'ar' ? 'أضعف أيام الأسبوع + معدل الرجوع' : 'Weakest Weekdays + Bounce-Back'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {lang === 'ar'
                      ? 'تحديد الأيام اللي بيقع فيها التزامك بالأحمر ونسبة رجوعك تاني يوم'
                      : 'Weakest days highlighted in red plus your next-day bounce-back rate'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Top Row: Habits I Protect vs Habits I Drop + Bounce-Back Rate */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#10121C] border border-[#34D399]/30 space-y-2">
                  <p className="text-xs font-extrabold text-[#34D399] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{lang === 'ar' ? 'عادات بتحميها' : 'Habits I Protect'}</span>
                  </p>
                  {patternAnalytics.protectedHabits.length > 0 ? (
                    <div className="space-y-1.5">
                      {patternAnalytics.protectedHabits.map((item) => (
                        <div
                          key={item.habit.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-200 truncate">{item.habit.title}</span>
                          <span className="font-mono-tabular font-bold text-[#34D399] shrink-0">
                            {item.ratePct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      {lang === 'ar' ? 'كمّل تسجيل كام يوم عشان تثبت عادة فوق 50%.' : 'Keep checking in to lock your first >50% habit.'}
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-[#10121C] border border-[#EF4444]/30 space-y-2">
                  <p className="text-xs font-extrabold text-[#F87171] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{lang === 'ar' ? 'عادات بتسقط منك' : 'Habits I Drop'}</span>
                  </p>
                  {patternAnalytics.droppedHabits.length > 0 ? (
                    <div className="space-y-1.5">
                      {patternAnalytics.droppedHabits.map((item) => (
                        <div
                          key={item.habit.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-200 truncate">{item.habit.title}</span>
                          <span className="font-mono-tabular font-bold text-[#F87171] shrink-0">
                            {item.ratePct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#34D399]">
                      {lang === 'ar' ? 'ممتاز! كل عاداتك فوق 70% التزام.' : 'Awesome — every habit is >70% consistent!'}
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-[#10121C] border border-[#60A5FA]/30 space-y-1.5">
                  <p className="text-xs font-extrabold text-[#60A5FA]">
                    {lang === 'ar' ? 'سرعة الرجوع بعد الانقطاع' : 'Bounce-Back Rate'}
                  </p>
                  <p className="font-mono-tabular text-2xl font-extrabold text-white">
                    {patternAnalytics.bounceBackPct}%
                  </p>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {patternAnalytics.missedOpportunities > 0
                      ? lang === 'ar'
                        ? 'نسبة الأيام اللي رجعت فيها تاني يوم مباشرة بعد ما فاتك يوم'
                        : 'How often you bounce back the very next day after a miss'
                      : lang === 'ar'
                        ? 'محافظ على استمرارية كاملة لحد دلوقتي!'
                        : 'Zero missed days so far!'}
                  </p>
                </div>
              </div>

              {/* When I Drop Them: 7-Day Weekday Bars (Weakest Days in RED + Slipped Habits Under Them) */}
              <div className="p-4 rounded-2xl bg-[#10121C] border border-white/[0.07] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-white">
                    {lang === 'ar'
                      ? 'إمتى العادات بتقع؟ (الأيام الأضعف بالأحمر)'
                      : 'When I Drop Them (Weakest Days in Red)'}
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    {lang === 'ar' ? 'آخر 4 أسابيع' : 'Last 4 weeks'}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5 items-end">
                  {patternAnalytics.weekdayBars.map((bar) => {
                    const isWeak = patternAnalytics.weakestDaySet.has(bar.wd);
                    const heightPct = Math.max(10, bar.pct);
                    return (
                      <div key={bar.wd} className="flex flex-col items-center gap-1.5">
                        <span
                          className={`font-mono-tabular text-[10px] font-bold ${
                            isWeak ? 'text-[#F87171]' : 'text-slate-300'
                          }`}
                        >
                          {bar.pct}%
                        </span>
                        <div className="w-full h-24 flex items-end justify-center">
                          <div
                            className={`w-full max-w-[30px] rounded-t-lg transition-all ${
                              isWeak
                                ? 'bg-gradient-to-t from-[#DC2626] to-[#F87171] shadow-[0_0_12px_rgba(239,68,68,0.4)]'
                                : 'bg-gradient-to-t from-[#FF5500]/75 to-[#FF8A2B]'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold whitespace-nowrap ${
                            isWeak ? 'text-[#F87171]' : 'text-slate-300'
                          }`}
                        >
                          {bar.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Slipped Habits listed cleanly under weak days */}
                {Array.from(patternAnalytics.weakestDaySet).length > 0 && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-1">
                    {patternAnalytics.weekdayBars
                      .filter((b) => patternAnalytics.weakestDaySet.has(b.wd) && b.slippedHabits.length > 0)
                      .map((b) => (
                        <p key={b.wd} className="text-[11px] text-[#FCA5A5]">
                          <strong className="text-[#F87171]">{b.label}:</strong>{' '}
                          {b.slippedHabits.join(' · ')}
                        </p>
                      ))}
                  </div>
                )}
              </div>

              {/* 2-3 Friendly Actionable Suggestions */}
              {patternAnalytics.suggestions.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#10121C] border border-[#FF7B29]/30 space-y-2">
                  <p className="text-xs font-extrabold text-[#FF9B54]">
                    {lang === 'ar'
                      ? 'اقتراحات سريعة من واقع بياناتك:'
                      : 'Friendly Pattern Suggestions:'}
                  </p>
                  <ul className="space-y-1.5">
                    {patternAnalytics.suggestions.map((tip, i) => (
                      <li key={i} className="text-xs text-slate-200 leading-relaxed flex items-start gap-2">
                        <span className="text-[#FF9B54] font-bold">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
