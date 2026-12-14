import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  evaluateStreakWithGrace,
  getDefaultSettings,
  gripStorage,
  subscribeStorageHealth,
} from '../gripStorage';
import { matchesGripWakeWord } from '../../hooks/useWakeWordListener';
import {
  analyzeMedicalCourseFiles,
  completeCheckpointWithAdaptiveRecalibration,
} from '../medicalCoursePlanner';
import { detectSpokenDialect, runStandaloneGripAgent } from '../gripLocalBrain';
import { createLedgerEntry } from '../pointsLedger';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Storage Fault Injection & Data Durability', () => {
  let memStorage: Storage;

  beforeEach(() => {
    memStorage = createMemoryStorage();
    vi.stubGlobal('localStorage', memStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recovers cleanly from malformed/truncated JSON in localStorage without crashing', () => {
    memStorage.setItem('gripo_tasks_v2', '{broken json[[[');
    const events: string[] = [];
    const unsub = subscribeStorageHealth((e) => events.push(`${e.type}:${e.key}`));

    const tasks = gripStorage.loadTasks();
    unsub();

    expect(Array.isArray(tasks)).toBe(true);
    expect(tasks.length).toBeGreaterThan(0);
    expect(events).toContain('corrupted_recovered:gripo_tasks_v2');
  });

  it('rejects wrong JSON type (object/number where array is expected) and falls back safely', () => {
    memStorage.setItem('gripo_points_ledger_v1', JSON.stringify({ corrupted: true }));
    memStorage.setItem('gripo_expenses_v2', JSON.stringify(42));

    expect(gripStorage.loadLedger()).toEqual([]);
    expect(Array.isArray(gripStorage.loadExpenses())).toBe(true);
  });

  it('rejects wrong JSON type (array where object is expected) for settings and budget', () => {
    memStorage.setItem('gripo_settings_v3', JSON.stringify(['not', 'an', 'object']));
    memStorage.setItem('gripo_budget_v2', JSON.stringify('broken'));

    const settings = gripStorage.loadSettings();
    const budget = gripStorage.loadBudget();

    expect(settings.lang).toBe('ar');
    expect(budget.currency).toBe('PTS');
    expect(budget.displayAsPoints).toBe(true);
  });

  it('auto-trims old chat turns and recovers when QuotaExceededError hits during ledger save', () => {
    // Seed 80 chat turns
    const longChat = Array.from({ length: 80 }, (_, idx) => ({
      id: `c-${idx}`,
      role: 'user' as const,
      text: `turn ${idx}`,
      timestamp: new Date().toISOString(),
    }));
    memStorage.setItem('gripo_chat_v2', JSON.stringify(longChat));

    let firstLedgerWrite = true;
    const origSetItem = memStorage.setItem.bind(memStorage);
    memStorage.setItem = (key: string, value: string) => {
      if (key === 'gripo_points_ledger_v1' && firstLedgerWrite) {
        firstLedgerWrite = false;
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      origSetItem(key, value);
    };

    const entry = createLedgerEntry({
      kind: 'windfall',
      title: 'Freelance',
      originalAmount: 100,
      originalCurrency: 'USD',
      targetCurrency: 'EGP',
      fxRate: 50,
      rateSource: 'offline',
    });

    const result = gripStorage.saveLedger([entry]);
    expect(result.ok).toBe(true);
    expect(result.quotaExceeded).toBe(true);
    expect(result.recovered).toBe(true);

    // Chat trimmed to 40 turns, ledger preserved intact
    expect(gripStorage.loadChat().length).toBe(40);
    expect(gripStorage.loadLedger()).toHaveLength(1);
    expect(gripStorage.loadLedger()[0].convertedPoints).toBe(5000);
  });

  it('notifies storage health listeners transparently when QuotaExceededError cannot be recovered', () => {
    memStorage.setItem = () => {
      const err = new Error('Disk full');
      err.name = 'QuotaExceededError';
      throw err;
    };

    const issues: string[] = [];
    const unsub = subscribeStorageHealth((e) => issues.push(e.type));

    const result = gripStorage.saveTasks([]);
    unsub();

    expect(result.ok).toBe(false);
    expect(result.quotaExceeded).toBe(true);
    expect(issues).toContain('quota_exceeded');
  });

  it('protects ADHD streaks for up to 2 missed grace days and resets cleanly after 3+', () => {
    const base = {
      ...getDefaultSettings(),
      streakDays: 6,
      maxGraceDays: 2,
      lastActiveDate: '2026-12-01',
    };

    expect(evaluateStreakWithGrace(base, '2026-12-02').status).toBe('active');
    const grace1 = evaluateStreakWithGrace(base, '2026-12-03');
    expect(grace1.status).toBe('grace_protected');
    expect(grace1.streakDays).toBe(6);

    const grace2 = evaluateStreakWithGrace(base, '2026-12-04');
    expect(grace2.status).toBe('grace_protected');
    expect(grace2.graceDaysUsed).toBe(2);

    const reset = evaluateStreakWithGrace(base, '2026-12-05');
    expect(reset.status).toBe('fresh_start');
    expect(reset.streakDays).toBe(0);
  });
});

describe('Wake-Word Bilingual & Phonetic Matcher', () => {
  it('matches natural Arabic greetings and diacritics', () => {
    expect(matchesGripWakeWord('أهلاً جريب')).toBe(true);
    expect(matchesGripWakeWord('أَهْلاً جَرِيب')).toBe(true);
    expect(matchesGripWakeWord('اهلا يا جريب')).toBe(true);
    expect(matchesGripWakeWord('جريب')).toBe(true);
  });

  it('matches common Arabic/English ASR phonetic variants', () => {
    expect(matchesGripWakeWord('يا قريب')).toBe(true);
    expect(matchesGripWakeWord('Hi Grip')).toBe(true);
    expect(matchesGripWakeWord('Hey grape')).toBe(true);
    expect(matchesGripWakeWord('Okay gripo')).toBe(true);
  });

  it('does NOT false-trigger on normal Arabic or English study/finance sentences', () => {
    expect(matchesGripWakeWord('أنا بذاكر محاضرة الأناتومي النهاردة')).toBe(false);
    expect(matchesGripWakeWord('صرفت 50 جنيه قهوة ومواصلات')).toBe(false);
    expect(matchesGripWakeWord('Please summarize the pharmacology mechanisms')).toBe(false);
    expect(matchesGripWakeWord('')).toBe(false);
  });
});

describe('Medical Course 7-Phase Planner Invariants', () => {
  it('estimates MORE study time per slide for dense pharmacology mechanisms than light intro text', async () => {
    const denseText = Array.from(
      { length: 6 },
      (_, i) =>
        `Slide ${i + 1}: Autonomic Pharmacology Receptor Mechanism\n` +
        `Beta-blocker antagonist vs agonist comparison, Gs vs Gi G-protein signal transduction cascade, ` +
        `cAMP phosphorylation enzyme pathway, pharmacokinetics half-life clearance bioavailability, ` +
        `adverse effect toxicity contraindication in asthma COPD and heart failure clinical scenario ECG diagram.`
    ).join('\n\n---\n\n');

    const lightText = Array.from(
      { length: 6 },
      (_, i) =>
        `Slide ${i + 1}: Course Overview\n` +
        `Welcome to the semester schedule. Office hours are Tuesday and exams are listed on the syllabus.`
    ).join('\n\n---\n\n');

    const denseFile = new File([denseText], 'Autonomic_Pharmacology_Mechanisms.txt', {
      type: 'text/plain',
    });
    const lightFile = new File([lightText], 'Course_Syllabus_Intro.txt', {
      type: 'text/plain',
    });

    const roadmap = await analyzeMedicalCourseFiles([denseFile, lightFile], 'en');
    expect(roadmap.lectures).toHaveLength(2);

    const [denseLec, lightLec] = roadmap.lectures;
    expect(denseLec.estimatedTotalMinutes).toBeGreaterThan(lightLec.estimatedTotalMinutes);
  });

  it('keeps lecture totals, checkpoint sums, and course roadmap aggregates mathematically consistent', async () => {
    const text =
      'Brachial Plexus Roots Trunks Divisions Cords\n' +
      'Anatomy physiology nerve lesion Erb-Duchenne palsy vs Klumpke palsy clinical scenario.\n\n' +
      'Ulnar vs Median vs Radial Nerve Injury\n' +
      'Differential diagnosis wrist drop claw hand sensory distribution diagram table.\n\n' +
      'Clinical Cases and Active Recall\n' +
      'Patient presentation fracture of humeral shaft management and complications.';

    const file = new File([text], 'Upper_Limb_Brachial_Plexus.txt', { type: 'text/plain' });
    const roadmap = await analyzeMedicalCourseFiles([file], 'ar');

    for (const lec of roadmap.lectures) {
      const cpSum = lec.checkpoints.reduce((s, cp) => s + cp.estimatedMinutes, 0);
      expect(lec.estimatedTotalMinutes).toBe(cpSum);
      expect(lec.checkpoints.length).toBeGreaterThan(0);
    }

    const totalMinFromLectures = roadmap.lectures.reduce((s, l) => s + l.estimatedTotalMinutes, 0);
    const totalCpFromLectures = roadmap.lectures.reduce((s, l) => s + l.checkpoints.length, 0);
    expect(roadmap.totals.totalEstimatedMinutes).toBe(totalMinFromLectures);
    expect(roadmap.totals.totalCheckpoints).toBe(totalCpFromLectures);
    expect(roadmap.totals.totalLectures).toBe(1);
  });

  it('adaptively recalibrates remaining checkpoint times on faster/harder student feedback', async () => {
    const text = Array.from(
      { length: 12 },
      (_, i) =>
        `Section ${i + 1}: Renal Physiology Nephron Mechanism\n` +
        `Glomerular filtration transporter reabsorption loop diuretic pharmacology mechanism clinical case edema.`
    ).join('\n\n---\n\n');

    const file = new File([text], 'Renal_Physiology.txt', { type: 'text/plain' });
    const roadmap = await analyzeMedicalCourseFiles([file], 'en');
    const lec = roadmap.lectures[0];

    // Ensure at least 2 checkpoints to verify adaptive scaling on remaining ones
    expect(lec.checkpoints.length).toBeGreaterThanOrEqual(2);
    const firstCp = lec.checkpoints[0];
    const secondCpBefore = lec.checkpoints[1].estimatedMinutes;

    const harderRoadmap = completeCheckpointWithAdaptiveRecalibration(
      roadmap,
      lec.id,
      firstCp.id,
      'NKCC2 transporter in thick ascending limb',
      'harder'
    );
    expect(harderRoadmap.lectures[0].checkpoints[0].completed).toBe(true);
    expect(harderRoadmap.lectures[0].checkpoints[1].estimatedMinutes).toBeGreaterThanOrEqual(
      secondCpBefore
    );

    const fasterRoadmap = completeCheckpointWithAdaptiveRecalibration(
      roadmap,
      lec.id,
      firstCp.id,
      'Easy recall',
      'faster'
    );
    expect(fasterRoadmap.lectures[0].checkpoints[1].estimatedMinutes).toBeLessThanOrEqual(
      secondCpBefore
    );
    expect(fasterRoadmap.lectures[0].checkpoints[1].estimatedMinutes).toBeGreaterThanOrEqual(10);
  });
});

describe('Standalone Offline Local Brain & Dialect Detection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects Egyptian, Gulf, MSA Arabic, and English dialects accurately', () => {
    expect(detectSpokenDialect('عايز أبدأ مذاكرة بس مكسل ومش قادر')).toBe('egyptian');
    expect(detectSpokenDialect('أبغى أرتب جدولي الحين عشان الاختبار')).toBe('gulf');
    expect(detectSpokenDialect('أريد تنظيم جدول الدراسة والمهام اليوم')).toBe('arabic');
    expect(detectSpokenDialect('I want to plan my medical study week')).toBe('english');
  });

  it('answers financial & study chat 100% offline even when network fetch completely fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ERR_INTERNET_DISCONNECTED'))
    );

    const res = await runStandaloneGripAgent({
      message: 'أنا بتعامل بالمصري وجالي 100 دولار من مشروع',
      lang: 'ar',
      currency: 'PTS',
      contextSummary: { homeCurrency: undefined, displayAsPoints: true },
    });

    expect(res.reply.length).toBeGreaterThan(15);
    expect(res.budgetUpdate?.mode).toBe('add');
    expect(res.budgetUpdate?.currency).toBe('PTS');
    expect(res.budgetUpdate?.homeCurrencyLearned).toBe('EGP');
    expect(res.budgetUpdate?.rateSource).toBe('offline');
    expect(res.budgetUpdate?.totalEgp).toBeGreaterThan(4000);
  });
});
