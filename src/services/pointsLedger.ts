import {
  BudgetPlan,
  ExpenseEntry,
  FxRateSource,
  PointsLedgerEntry,
} from '../types/grip';

export interface DerivedPointsSummary {
  /** Base recurring allowance points for the active period */
  baseAllowancePoints: number;
  periodDays: number;
  /** Sudden windfalls kept safely in Reserve so they NEVER distort daily spending pace */
  windfallReservePoints: number;
  /** Windfalls the user explicitly chose to absorb into daily spending pace */
  absorbedWindfallPoints: number;
  /** Total expenses logged */
  spentTotalPoints: number;
  /** Expenses logged today */
  spentTodayPoints: number;
  /** Remaining points from base allowance (+ any absorbed windfalls) */
  baseRemainingPoints: number;
  /** Total available points including windfall reserve */
  totalAvailablePoints: number;
  /** Protected safe daily pace (based on base allowance + absorbed windfalls ONLY) */
  dailySafePacePoints: number;
  /** Percentage of base allowance spent (0..100) */
  baseSpentRatioPct: number;
  /** Active windfall entries for transparent audit & reserve/daily toggle */
  windfallEntries: PointsLedgerEntry[];
  /** Expense entries derived from ledger */
  expenseEntries: PointsLedgerEntry[];
}

/**
 * Strict mathematical reconciliation invariant:
 * Every ledger entry MUST satisfy convertedPoints === Math.round(originalAmount * fxRate).
 */
export function isEntryReconciled(entry: PointsLedgerEntry): boolean {
  if (!Number.isFinite(entry.originalAmount) || !Number.isFinite(entry.fxRate)) return false;
  return entry.convertedPoints === Math.round(entry.originalAmount * entry.fxRate);
}

/** Creates an immutable, reconciled PointsLedgerEntry */
export function createLedgerEntry(params: {
  id?: string;
  kind: PointsLedgerEntry['kind'];
  title: string;
  tag?: PointsLedgerEntry['tag'];
  originalAmount: number;
  originalCurrency?: string;
  targetCurrency?: string;
  fxRate?: number;
  rateSource?: FxRateSource;
  rateTimestamp?: string;
  periodDays?: number;
  absorbIntoDaily?: boolean;
  createdAt?: string;
}): PointsLedgerEntry {
  const fxRate =
    typeof params.fxRate === 'number' && Number.isFinite(params.fxRate) && params.fxRate > 0
      ? Math.round(params.fxRate * 100) / 100
      : 1;
  const convertedPoints = Math.round(params.originalAmount * fxRate);
  const nowIso = params.createdAt || new Date().toISOString();

  return {
    id: params.id || `led-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: params.kind,
    title: params.title,
    tag: params.tag,
    originalAmount: params.originalAmount,
    originalCurrency: (params.originalCurrency || 'PTS').toUpperCase(),
    targetCurrency: (params.targetCurrency || params.originalCurrency || 'PTS').toUpperCase(),
    fxRate,
    rateSource: params.rateSource || (fxRate === 1 ? 'none' : 'offline'),
    rateTimestamp: params.rateTimestamp || nowIso,
    convertedPoints,
    periodDays: params.periodDays,
    absorbIntoDaily: params.kind === 'windfall' ? Boolean(params.absorbIntoDaily) : undefined,
    createdAt: nowIso,
  };
}

/** Recomputes a converted entry cleanly when the user edits the FX rate (zero drift) */
export function recalculateLedgerEntryRate(
  entry: PointsLedgerEntry,
  newRate: number
): PointsLedgerEntry {
  const cleanRate = Math.round(Math.max(0.0001, newRate) * 100) / 100;
  return {
    ...entry,
    fxRate: cleanRate,
    convertedPoints: Math.round(entry.originalAmount * cleanRate),
    rateSource: 'manual',
    rateTimestamp: new Date().toISOString(),
  };
}

/** Toggles whether a windfall stays in Reserve (default) or spreads into daily safe pace */
export function toggleWindfallAbsorbIntoDaily(entry: PointsLedgerEntry): PointsLedgerEntry {
  if (entry.kind !== 'windfall') return entry;
  return {
    ...entry,
    absorbIntoDaily: !entry.absorbIntoDaily,
  };
}

/**
 * Pure deterministic reducer deriving all balance & daily pace metrics from
 * the immutable append-only ledger (with graceful fallback for legacy expenses/budget).
 */
export function derivePointsSummary(params: {
  budget: BudgetPlan;
  ledger: PointsLedgerEntry[];
  legacyExpenses: ExpenseEntry[];
  todayKey: string;
}): DerivedPointsSummary {
  const { budget, ledger, legacyExpenses, todayKey } = params;

  // Latest allowance entry defines base allowance; falls back to budget.totalEgp if ledger has no allowance yet
  const allowanceEntries = ledger.filter((e) => e.kind === 'allowance');
  const latestAllowance = allowanceEntries[allowanceEntries.length - 1];
  const baseAllowancePoints = latestAllowance ? latestAllowance.convertedPoints : budget.totalEgp;
  const periodDays = Math.max(1, latestAllowance?.periodDays || budget.periodDays || 7);

  const windfallEntries = ledger.filter((e) => e.kind === 'windfall');
  const windfallReservePoints = windfallEntries
    .filter((e) => !e.absorbIntoDaily)
    .reduce((sum, e) => sum + e.convertedPoints, 0);
  const absorbedWindfallPoints = windfallEntries
    .filter((e) => e.absorbIntoDaily)
    .reduce((sum, e) => sum + e.convertedPoints, 0);

  const ledgerExpenses = ledger.filter((e) => e.kind === 'expense');
  const ledgerExpenseIds = new Set(ledgerExpenses.map((e) => e.id));

  // Include any legacy expenses not yet mirrored into ledger
  const extraLegacyExpenses: PointsLedgerEntry[] = legacyExpenses
    .filter((ex) => !ledgerExpenseIds.has(ex.id))
    .map((ex) =>
      createLedgerEntry({
        id: ex.id,
        kind: 'expense',
        title: ex.title,
        tag: ex.tag,
        originalAmount: ex.originalAmount ?? ex.amountEgp,
        originalCurrency: ex.originalCurrency || budget.homeCurrency || budget.currency || 'PTS',
        targetCurrency: ex.targetCurrency || budget.homeCurrency || budget.currency || 'PTS',
        fxRate: ex.fxRate ?? 1,
        rateSource: ex.rateSource || 'none',
        rateTimestamp: ex.rateTimestamp || ex.createdAt,
        createdAt: ex.createdAt,
      })
    );

  const allExpenses = [...ledgerExpenses, ...extraLegacyExpenses].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const spentTotalPoints = allExpenses.reduce((sum, e) => sum + e.convertedPoints, 0);
  const spentTodayPoints = allExpenses
    .filter((e) => e.createdAt.slice(0, 10) === todayKey)
    .reduce((sum, e) => sum + e.convertedPoints, 0);

  const activeDailyPool = baseAllowancePoints + absorbedWindfallPoints;
  const dailySafePacePoints = Math.round(activeDailyPool / periodDays);
  const baseRemainingPoints = activeDailyPool - spentTotalPoints;
  const totalAvailablePoints = baseRemainingPoints + windfallReservePoints;
  const baseSpentRatioPct =
    activeDailyPool > 0
      ? Math.min(100, Math.round((spentTotalPoints / activeDailyPool) * 100))
      : 0;

  return {
    baseAllowancePoints,
    periodDays,
    windfallReservePoints,
    absorbedWindfallPoints,
    spentTotalPoints,
    spentTodayPoints,
    baseRemainingPoints,
    totalAvailablePoints,
    dailySafePacePoints,
    baseSpentRatioPct,
    windfallEntries,
    expenseEntries: allExpenses,
  };
}
