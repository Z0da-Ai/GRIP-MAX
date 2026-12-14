import { describe, expect, it } from 'vitest';
import {
  convertCurrencyAmount,
  detectDeclaredHomeCurrency,
  detectDirectFxQuery,
  FALLBACK_USD_RATES,
  FxRateSnapshot,
  normalizeMessyFinanceText,
} from '../currencyEngine';
import { parseAgentMessageLocally } from '../gripStorage';
import {
  createLedgerEntry,
  derivePointsSummary,
  isEntryReconciled,
  recalculateLedgerEntryRate,
  toggleWindfallAbsorbIntoDaily,
} from '../pointsLedger';
import { BudgetPlan, formatCurrencyUnit, PointsLedgerEntry } from '../../types/grip';

const FIXED_FX_SNAPSHOT: FxRateSnapshot = {
  rates: {
    ...FALLBACK_USD_RATES,
    USD: 1,
    EGP: 49.5,
    EUR: 0.92,
    GBP: 0.79,
    SAR: 3.75,
    AED: 3.67,
  },
  source: 'offline',
  timestamp: '2026-12-02T12:00:00.000Z',
};

const BASE_BUDGET: BudgetPlan = {
  label: 'ميزانية الأسبوع',
  totalEgp: 700,
  currency: 'PTS',
  homeCurrency: 'EGP',
  displayAsPoints: true,
  periodDays: 7,
  startDateKey: '2026-12-02',
  aiAdvice: '',
};

describe('Messy Bilingual & Dialectal Finance Golden Corpus (28 cases)', () => {
  it('1. Normalizes Eastern Arabic digits, thousands commas, and spoken Egyptian numbers', () => {
    expect(normalizeMessyFinanceText('جالي مية دولار فجأة')).toContain('100');
    expect(normalizeMessyFinanceText('مصروفي ألفين جنيه أسبوعين')).toContain('2000');
    expect(normalizeMessyFinanceText('مصروفي ألفين جنيه أسبوعين')).toContain('14 يوم');
    expect(normalizeMessyFinanceText('صرفت ٥٠٠ جنيه و 1,500 جنيه')).toBe('صرفت 500 جنيه و 1500 جنيه');
    expect(normalizeMessyFinanceText('جالي نص ألف دولار')).toContain('500');
  });

  it('2. Implicitly learns Egyptian Pound from Arabic declaration without numbers', () => {
    const res = parseAgentMessageLocally('أنا بتعامل بالمصري', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
    expect(res.budgetUpdate.hasUpdate).toBe(false);
  });

  it('3. Implicitly learns Saudi Riyal from Gulf Arabic declaration', () => {
    expect(detectDeclaredHomeCurrency('أنا أتعامل بالريال السعودي')).toBe('SAR');
    const res = parseAgentMessageLocally('عملتي ريال سعودي', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('SAR');
  });

  it('4. Implicitly learns EGP from English declaration ("I deal in EGP")', () => {
    const res = parseAgentMessageLocally('I deal in EGP', 'en', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
  });

  it('5. Single-sentence multi-currency: declares EGP AND converts sudden 100 USD windfall -> 4950 EGP', () => {
    const res = parseAgentMessageLocally(
      'أنا بتعامل بالمصري وجالي دخل مفاجئ 100 دولار',
      'ar',
      'PTS',
      { fxSnapshot: FIXED_FX_SNAPSHOT }
    );
    expect(res.budgetUpdate.hasUpdate).toBe(true);
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
    expect(res.budgetUpdate.originalAmount).toBe(100);
    expect(res.budgetUpdate.originalCurrency).toBe('USD');
    expect(res.budgetUpdate.targetCurrency).toBe('EGP');
    expect(res.budgetUpdate.fxRate).toBe(49.5);
    expect(res.budgetUpdate.totalEgp).toBe(4950);
    expect(res.budgetUpdate.rateSource).toBe('offline');
    expect(res.budgetUpdate.rateTimestamp).toBe(FIXED_FX_SNAPSHOT.timestamp);
  });

  it('6. Spoken Arabic windfall: "جالي مية دولار فجأة" with remembered EGP converts 100 USD -> 4950', () => {
    const res = parseAgentMessageLocally('جالي مية دولار فجأة', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.originalAmount).toBe(100);
    expect(res.budgetUpdate.originalCurrency).toBe('USD');
    expect(res.budgetUpdate.totalEgp).toBe(4950);
  });

  it('7. Eastern Arabic numerals windfall: "اتحولي ٥٠ يورو" with EGP home currency', () => {
    const res = parseAgentMessageLocally('اتحولي ٥٠ يورو', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    const expected = convertCurrencyAmount(50, 'EUR', 'EGP', FIXED_FX_SNAPSHOT);
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.originalAmount).toBe(50);
    expect(res.budgetUpdate.originalCurrency).toBe('EUR');
    expect(res.budgetUpdate.totalEgp).toBe(expected.converted);
    expect(res.budgetUpdate.totalEgp).toBe(Math.round(50 * (res.budgetUpdate.fxRate || 1)));
  });

  it('8. English windfall: "got a sudden $200 freelance bonus" with EGP home currency', () => {
    const res = parseAgentMessageLocally('got a sudden $200 freelance bonus', 'en', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.originalAmount).toBe(200);
    expect(res.budgetUpdate.originalCurrency).toBe('USD');
    expect(res.budgetUpdate.totalEgp).toBe(9900);
  });

  it('9. Ambiguous foreign windfall before home currency is known flags needsHomeCurrencyHint without fake conversion', () => {
    const res = parseAgentMessageLocally('جالي دخل مفاجئ 100 دولار', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.hasUpdate).toBe(true);
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.totalEgp).toBe(100);
    expect(res.budgetUpdate.fxRate).toBe(1);
    expect(res.budgetUpdate.needsHomeCurrencyHint).toBe(true);
  });

  it('10. Base allowance setup with spoken numbers & 2 weeks: "معايا ألفين جنيه أسبوعين"', () => {
    const res = parseAgentMessageLocally('معايا ألفين جنيه أسبوعين', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.hasUpdate).toBe(true);
    expect(res.budgetUpdate.mode).toBe('set');
    expect(res.budgetUpdate.totalEgp).toBe(2000);
    expect(res.budgetUpdate.periodDays).toBe(14);
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
  });

  it('11. Monthly allowance setup: "مصروفي 6000 جنيه للشهر"', () => {
    const res = parseAgentMessageLocally('مصروفي 6000 جنيه للشهر', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.mode).toBe('set');
    expect(res.budgetUpdate.totalEgp).toBe(6000);
    expect(res.budgetUpdate.periodDays).toBe(30);
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
  });

  it('12. Country-neutral points allowance: "ميزانيتي 1000 نقطة لأسبوع"', () => {
    const res = parseAgentMessageLocally('ميزانيتي 1000 نقطة لأسبوع', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.mode).toBe('set');
    expect(res.budgetUpdate.totalEgp).toBe(1000);
    expect(res.budgetUpdate.periodDays).toBe(7);
    expect(res.budgetUpdate.homeCurrencyLearned).toBeUndefined();
  });

  it('13. Foreign expense (verb-amount-item): "دفعت 12 دولار على شات جي بي تي" in EGP', () => {
    const res = parseAgentMessageLocally('دفعت 12 دولار على شات جي بي تي', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.expenses).toHaveLength(1);
    expect(res.expenses[0].originalAmount).toBe(12);
    expect(res.expenses[0].originalCurrency).toBe('USD');
    expect(res.expenses[0].fxRate).toBe(49.5);
    expect(res.expenses[0].amountEgp).toBe(594);
    expect(res.expenses[0].title).toContain('شات جي بي تي');
  });

  it('14. Foreign expense (item-first Arabic): "اشتريت كورس بـ 20 يورو" in EGP', () => {
    const res = parseAgentMessageLocally('اشتريت كورس بـ 20 يورو', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    const expected = convertCurrencyAmount(20, 'EUR', 'EGP', FIXED_FX_SNAPSHOT);
    expect(res.expenses).toHaveLength(1);
    expect(res.expenses[0].originalAmount).toBe(20);
    expect(res.expenses[0].originalCurrency).toBe('EUR');
    expect(res.expenses[0].amountEgp).toBe(expected.converted);
    expect(res.expenses[0].tag).toBe('study');
  });

  it('15. Foreign expense (item-first English): "bought coffee for €5" in EGP', () => {
    const res = parseAgentMessageLocally('bought coffee for €5', 'en', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    const expected = convertCurrencyAmount(5, 'EUR', 'EGP', FIXED_FX_SNAPSHOT);
    expect(res.expenses).toHaveLength(1);
    expect(res.expenses[0].originalCurrency).toBe('EUR');
    expect(res.expenses[0].amountEgp).toBe(expected.converted);
    expect(res.expenses[0].tag).toBe('coffee');
  });

  it('16. Local EGP expense with spoken number: "صرفت خمسين جنيه قهوة"', () => {
    const res = parseAgentMessageLocally('صرفت خمسين جنيه قهوة', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.expenses).toHaveLength(1);
    expect(res.expenses[0].amountEgp).toBe(50);
    expect(res.expenses[0].fxRate).toBe(1);
    expect(res.expenses[0].tag).toBe('coffee');
  });

  it('17. Single-sentence declaration + foreign expense: "بتعامل بالمصري ودفعت 10 دولار استضافة"', () => {
    const res = parseAgentMessageLocally('بتعامل بالمصري ودفعت 10 دولار استضافة', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.homeCurrencyLearned).toBe('EGP');
    expect(res.expenses).toHaveLength(1);
    expect(res.expenses[0].originalAmount).toBe(10);
    expect(res.expenses[0].originalCurrency).toBe('USD');
    expect(res.expenses[0].amountEgp).toBe(495);
  });

  it('18. SAR home currency + USD windfall: "جالي 100 دولار بونص" -> 375 SAR', () => {
    const res = parseAgentMessageLocally('جالي 100 دولار بونص', 'ar', 'PTS', {
      homeCurrency: 'SAR',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.totalEgp).toBe(375);
    expect(res.budgetUpdate.fxRate).toBe(3.75);
  });

  it('19. AED home currency + GBP expense: "paid £10 for uber"', () => {
    const res = parseAgentMessageLocally('paid £10 for uber', 'en', 'PTS', {
      homeCurrency: 'AED',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    const expected = convertCurrencyAmount(10, 'GBP', 'AED', FIXED_FX_SNAPSHOT);
    expect(res.expenses[0].originalCurrency).toBe('GBP');
    expect(res.expenses[0].amountEgp).toBe(expected.converted);
    expect(res.expenses[0].tag).toBe('transport');
  });

  it('20. Direct FX conversion query does NOT mutate budget or log an expense ("100 دولار بكام مصري؟")', () => {
    const q = detectDirectFxQuery(normalizeMessyFinanceText('100 دولار بكام مصري؟'));
    expect(q).toEqual({ amount: 100, fromCode: 'USD', toCode: 'EGP' });

    const res = parseAgentMessageLocally('100 دولار بكام مصري؟', 'ar', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.hasUpdate).toBe(false);
    expect(res.expenses).toHaveLength(0);
    expect(res.reply).toContain('4950');
  });

  it('21. English direct FX query: "convert 50 EUR to EGP"', () => {
    const res = parseAgentMessageLocally('convert 50 EUR to EGP', 'en', 'PTS', {
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.hasUpdate).toBe(false);
    expect(res.expenses).toHaveLength(0);
    expect(res.budgetUpdate.fxRate).toBeGreaterThan(50);
  });

  it('22. Mixed Arabic/English with comma thousands: "received $1,000 bonus" -> 49500 EGP', () => {
    const res = parseAgentMessageLocally('received $1,000 bonus', 'en', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.originalAmount).toBe(1000);
    expect(res.budgetUpdate.totalEgp).toBe(49500);
  });

  it('23. Non-financial study prompt does not trigger false budget/expense updates', () => {
    const res = parseAgentMessageLocally('عندي محاضرة أناتومي الساعة 8 الصبح', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.budgetUpdate.hasUpdate).toBe(false);
    expect(res.expenses).toHaveLength(0);
    expect(res.tasks.length).toBeGreaterThan(0);
    expect(res.calendarBlocks.length).toBeGreaterThan(0);
  });

  it('24. Decimal foreign spend: "spent $4.5 on latte" reconciles strictly via Math.round(original * rate)', () => {
    const res = parseAgentMessageLocally('spent $4.5 on latte', 'en', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    expect(res.expenses[0].originalAmount).toBe(4.5);
    expect(res.expenses[0].amountEgp).toBe(Math.round(4.5 * 49.5));
  });

  it('25. Windfall in SAR converted to EGP: "حولولي 300 ريال"', () => {
    const res = parseAgentMessageLocally('حولولي 300 ريال', 'ar', 'PTS', {
      homeCurrency: 'EGP',
      fxSnapshot: FIXED_FX_SNAPSHOT,
    });
    const expected = convertCurrencyAmount(300, 'SAR', 'EGP', FIXED_FX_SNAPSHOT);
    expect(res.budgetUpdate.mode).toBe('add');
    expect(res.budgetUpdate.originalAmount).toBe(300);
    expect(res.budgetUpdate.originalCurrency).toBe('SAR');
    expect(res.budgetUpdate.totalEgp).toBe(expected.converted);
  });
});

describe('Immutable Points Ledger & Behavioral Finance Invariants', () => {
  it('26. Windfall Reserve protects daily spending pace from sudden payout spikes', () => {
    const ledger: PointsLedgerEntry[] = [
      createLedgerEntry({
        id: 'allw-1',
        kind: 'allowance',
        title: 'ميزانية الأسبوع',
        originalAmount: 1400,
        originalCurrency: 'EGP',
        targetCurrency: 'EGP',
        periodDays: 7,
        createdAt: '2026-12-02T08:00:00.000Z',
      }),
      createLedgerEntry({
        id: 'winf-1',
        kind: 'windfall',
        title: 'دخل مفاجئ',
        originalAmount: 100,
        originalCurrency: 'USD',
        targetCurrency: 'EGP',
        fxRate: 49.5,
        rateSource: 'live',
        absorbIntoDaily: false,
        createdAt: '2026-12-02T10:00:00.000Z',
      }),
    ];

    const summary = derivePointsSummary({
      budget: BASE_BUDGET,
      ledger,
      legacyExpenses: [],
      todayKey: '2026-12-02',
    });

    // Base daily pace MUST stay 200/day (1400 / 7), NOT spiked to 907/day!
    expect(summary.baseAllowancePoints).toBe(1400);
    expect(summary.dailySafePacePoints).toBe(200);
    expect(summary.windfallReservePoints).toBe(4950);
    expect(summary.totalAvailablePoints).toBe(6350);

    // When user explicitly spreads windfall into daily pace, daily pace recalculates deterministically
    const spreadLedger = ledger.map((e) =>
      e.id === 'winf-1' ? toggleWindfallAbsorbIntoDaily(e) : e
    );
    const spreadSummary = derivePointsSummary({
      budget: BASE_BUDGET,
      ledger: spreadLedger,
      legacyExpenses: [],
      todayKey: '2026-12-02',
    });
    expect(spreadSummary.windfallReservePoints).toBe(0);
    expect(spreadSummary.absorbedWindfallPoints).toBe(4950);
    expect(spreadSummary.dailySafePacePoints).toBe(Math.round((1400 + 4950) / 7));
  });

  it('27. Strict reconciliation invariant holds on creation AND after manual FX rate correction', () => {
    const entry = createLedgerEntry({
      id: 'exp-fx-1',
      kind: 'expense',
      title: 'Cloud subscription',
      originalAmount: 19,
      originalCurrency: 'USD',
      targetCurrency: 'EGP',
      fxRate: 49.5,
      rateSource: 'cached',
      createdAt: '2026-12-02T11:00:00.000Z',
    });

    expect(isEntryReconciled(entry)).toBe(true);
    expect(entry.convertedPoints).toBe(Math.round(19 * 49.5));

    const corrected = recalculateLedgerEntryRate(entry, 50.25);
    expect(corrected.rateSource).toBe('manual');
    expect(corrected.fxRate).toBe(50.25);
    expect(corrected.convertedPoints).toBe(Math.round(19 * 50.25));
    expect(isEntryReconciled(corrected)).toBe(true);
  });

  it('28. View-independence invariant: toggling Points vs Currency changes ONLY labels, zero balance drift', () => {
    const ledger: PointsLedgerEntry[] = [
      createLedgerEntry({
        id: 'allw-view',
        kind: 'allowance',
        title: 'Base',
        originalAmount: 2100,
        originalCurrency: 'EGP',
        targetCurrency: 'EGP',
        periodDays: 7,
        createdAt: '2026-12-02T09:00:00.000Z',
      }),
      createLedgerEntry({
        id: 'exp-view',
        kind: 'expense',
        title: 'Coffee',
        originalAmount: 100,
        originalCurrency: 'EGP',
        targetCurrency: 'EGP',
        createdAt: '2026-12-02T10:00:00.000Z',
      }),
    ];

    const pointsModeSummary = derivePointsSummary({
      budget: { ...BASE_BUDGET, displayAsPoints: true },
      ledger,
      legacyExpenses: [],
      todayKey: '2026-12-02',
    });

    const currencyModeSummary = derivePointsSummary({
      budget: { ...BASE_BUDGET, displayAsPoints: false },
      ledger,
      legacyExpenses: [],
      todayKey: '2026-12-02',
    });

    expect(pointsModeSummary.baseRemainingPoints).toBe(currencyModeSummary.baseRemainingPoints);
    expect(pointsModeSummary.dailySafePacePoints).toBe(currencyModeSummary.dailySafePacePoints);
    expect(pointsModeSummary.totalAvailablePoints).toBe(currencyModeSummary.totalAvailablePoints);

    // Only display unit label changes
    expect(formatCurrencyUnit('EGP', 'ar', true)).toBe('نقطة');
    expect(formatCurrencyUnit('EGP', 'ar', false)).toBe('ج.م');
    expect(formatCurrencyUnit('EGP', 'en', true)).toBe('pts');
    expect(formatCurrencyUnit('EGP', 'en', false)).toBe('EGP');
  });
});
