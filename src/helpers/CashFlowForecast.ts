import type { Movement } from '../types/models';
import {
  detectPeriodType,
  parseDateFromDDMMYYYY,
  parseRecurrencePattern,
} from '../utils/dateUtils';
import { MovementDataHelper } from './MovementDataHelper';

type CashFlow = { income: number; expense: number };
type VariableMonth = { index: number; total: CashFlow; throughToday: CashFlow };
type VariableEntry = { index: number; date: Date; amount: CashFlow; future: boolean };
const SEASONAL_YEARS = 5;

export type ForecastPoint = {
  date: Date;
  recorded: CashFlow;
  scheduled: CashFlow;
  estimated: CashFlow;
  observed: boolean;
  partialHistory?: boolean;
  balance: { beforeForecast: number; scheduled: number; estimated: number; closing: number };
};

const zero = (): CashFlow => ({ income: 0, expense: 0 });
const add = (a: CashFlow, b: CashFlow): CashFlow => ({
  income: a.income + b.income,
  expense: a.expense + b.expense,
});
const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const monthDate = (index: number) => new Date(Math.floor(index / 12), index % 12, 1);
const daysInMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
const dayIndex = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function ordinaryAmounts(entries: VariableEntry[], currentMonth: number) {
  const actual = entries.filter((entry) => !entry.future);
  const completed = new Map<number, CashFlow>();
  for (const entry of actual) {
    if (entry.index < currentMonth) {
      completed.set(entry.index, add(completed.get(entry.index) ?? zero(), entry.amount));
    }
  }
  const limits = new Map<number, CashFlow>();
  const limitsFor = (month: number) => {
    const cached = limits.get(month);
    if (cached) return cached;

    // Compare against nearby finished months, excluding the month being checked.
    const nearby = [...completed.entries()]
      .filter(([index]) => index !== month)
      .sort(([a], [b]) => Math.abs(a - month) - Math.abs(b - month) || b - a);
    const limitFor = (direction: keyof CashFlow) => {
      const values = nearby
        .map(([, amount]) => amount[direction])
        .filter((amount) => amount > 0)
        .slice(0, 12);
      if (values.length < 2) return Infinity;
      const typical = median(values);
      const deviation = median(values.map((amount) => Math.abs(amount - typical)));
      return Math.max(5 * typical, typical + 6 * deviation);
    };
    const result = { income: limitFor('income'), expense: limitFor('expense') };
    limits.set(month, result);
    return result;
  };

  const keep = (entry: VariableEntry, direction: keyof CashFlow, limit: number) => {
    const amount = entry.amount[direction];
    if (amount <= limit) return amount;

    // Keep a large movement when similar amounts recur in other months or the same season.
    const similarMonths = new Set<number>();
    for (const other of actual) {
      const similar = other.amount[direction] / amount;
      if (other.index === entry.index || similar < 0.7 || similar > 1.3) continue;
      if (other.index % 12 === entry.index % 12) return amount;
      similarMonths.add(other.index);
      if (similarMonths.size >= 2) return amount;
    }
    return 0;
  };

  return (entry: VariableEntry): CashFlow => {
    const limit = limitsFor(Math.min(entry.index, currentMonth));
    return {
      income: keep(entry, 'income', limit.income),
      expense: keep(entry, 'expense', limit.expense),
    };
  };
}

function seasonalFactors(
  variable: Map<number, CashFlow>,
  firstObservedMonth: number,
  yearStart: number,
  direction: keyof CashFlow,
): number[] | undefined {
  const factors = Array<number>(12).fill(0);
  let observedYears = 0;

  for (let start = yearStart - SEASONAL_YEARS * 12; start < yearStart; start += 12) {
    if (start < firstObservedMonth) continue;
    const months = factors.map((_, month) => variable.get(start + month)?.[direction] ?? 0);
    const average = months.reduce((sum, amount) => sum + amount, 0) / 12;
    if (average <= 0) continue;

    observedYears++;
    // Compare the months within each year before averaging across years.
    months.forEach((amount, month) => {
      factors[month] += amount / average;
    });
  }

  if (!observedYears) return undefined;
  // With fewer years, pull the profile toward a flat year to limit one-off effects.
  return factors.map((sum) => (sum + SEASONAL_YEARS - observedYears) / SEASONAL_YEARS);
}

function monthlyLevel(months: VariableMonth[], direction: keyof CashFlow, factors?: number[]) {
  const seasonalMonths = months.reduce((sum, month) => sum + (factors?.[month.index % 12] ?? 1), 0);
  if (seasonalMonths === 0) return undefined;
  const total = months.reduce((sum, month) => sum + month.total[direction], 0);
  return total / seasonalMonths;
}

function recordedShare(months: VariableMonth[], direction: keyof CashFlow, elapsed: number) {
  const monthsWithActivity = months.filter((month) => month.total[direction] > 0);
  const share = monthsWithActivity.reduce(
    (sum, month) => sum + month.throughToday[direction] / month.total[direction],
    0,
  );
  // With sparse data, allow for cash flows spread evenly across the month.
  return (share + 2 * elapsed) / (monthsWithActivity.length + 2);
}

function occurrencesInMonth(start: Date, pattern: string, month: Date): number {
  const recurrence = parseRecurrencePattern(pattern);
  if (!recurrence?.frequency || monthIndex(start) > monthIndex(month)) return 0;

  const { unit, frequency } = recurrence;
  if (unit === 'M' || unit === 'Y') {
    // A monthly or yearly occurrence lands on the last day of a shorter month.
    const interval = unit === 'Y' ? frequency * 12 : frequency;
    return Number((monthIndex(month) - monthIndex(start)) % interval === 0);
  }

  const interval = unit === 'W' ? frequency * 7 : frequency;
  const elapsed = dayIndex(month) - dayIndex(start);
  const first = Math.max(0, Math.ceil(elapsed / interval));
  const last = Math.floor((elapsed + daysInMonth(month) - 1) / interval);
  return Math.max(0, last - first + 1);
}

export function buildCashFlowForecast({
  movements,
  recurringMovements,
  account,
  startDate,
  endDate,
  now = new Date(),
  monthlyWindow,
}: {
  movements: Movement[];
  recurringMovements: Movement[];
  account: string;
  startDate: string;
  endDate: string;
  now?: Date;
  monthlyWindow?: number;
}) {
  const start = parseDateFromDDMMYYYY(startDate);
  const end = parseDateFromDDMMYYYY(endDate);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!start || !end || end < start || today < start) return null;

  const periodType = detectPeriodType(startDate, endDate);
  const currentMonth = monthIndex(today);
  const firstMonth = monthIndex(start);
  const lastMonth = monthIndex(end);
  const monthsPerPoint = periodType === 'year' ? 12 : 1;
  const futurePeriods = periodType === 'year' ? 1 : 3;
  const historyPeriods =
    periodType === 'year' ? 2 : monthlyWindow ? monthlyWindow - futurePeriods - 1 : 3;
  const chartFirstMonth = firstMonth - monthsPerPoint * historyPeriods;
  const chartLastMonth = lastMonth + monthsPerPoint * futurePeriods;
  const chartEnd = monthDate(chartLastMonth + 1);
  const firstHistoryMonth = currentMonth - 12;
  const yearStart = currentMonth - today.getMonth();
  const currentPeriod = monthDate(periodType === 'year' ? yearStart : currentMonth);
  const firstSeasonalMonth = yearStart - SEASONAL_YEARS * 12;
  const monthProgress = today.getDate() / daysInMonth(today);
  const recorded = new Map<number, CashFlow>();
  const scheduled = new Map<number, CashFlow>();
  const recordedBalance = new Map<number, number>();
  const scheduledBalance = new Map<number, number>();
  const variable = new Map<number, CashFlow>();
  const variableThroughToday = new Map<number, CashFlow>();
  const bookedVariable = new Map<number, CashFlow>();
  const bookedOccurrences = new Map<number, Map<string, number>>();
  const recurringIncome = new Map<string, Map<number, VariableEntry>>();
  const variableEntries: VariableEntry[] = [];
  let firstObservedMonth = Infinity;
  let closingBalance = 0;

  const flow = (items: Movement[]) => ({
    income: MovementDataHelper.getTotalIncome(items, account),
    expense: MovementDataHelper.getTotalExpense(items, account),
  });
  const balanceChange = (movement: Movement) =>
    account === 'All'
      ? movement.totalAmount
      : movement.transactions.reduce((sum, transaction) => {
          if (transaction.account !== account) return sum;
          return sum + (transaction.type === 'income' ? transaction.amount : -transaction.amount);
        }, 0);

  for (const movement of MovementDataHelper.filterActualMovements(movements)) {
    const date = parseDateFromDDMMYYYY(movement.date);
    if (!date || date >= chartEnd || movement.status?.toLowerCase() === 'deleted') continue;

    const index = monthIndex(date);
    if (movement.recurrenceId && index >= currentMonth) {
      const booked = bookedOccurrences.get(index) ?? new Map<string, number>();
      booked.set(movement.recurrenceId, (booked.get(movement.recurrenceId) ?? 0) + 1);
      bookedOccurrences.set(index, booked);
    }

    if (account !== 'All' && !movement.transactions.some((item) => item.account === account)) {
      continue;
    }
    if (date <= today) firstObservedMonth = Math.min(firstObservedMonth, index);
    const net = balanceChange(movement);
    if (index < chartFirstMonth) {
      closingBalance += net;
    } else {
      const balances = date <= today ? recordedBalance : scheduledBalance;
      balances.set(index, (balances.get(index) ?? 0) + net);
    }
    if (index < Math.min(chartFirstMonth, firstSeasonalMonth)) continue;

    const amount = flow([movement]);
    const future = date > today;
    if (future) {
      scheduled.set(index, add(scheduled.get(index) ?? zero(), amount));
    } else if (index >= chartFirstMonth) {
      recorded.set(index, add(recorded.get(index) ?? zero(), amount));
    }
    if (
      chartLastMonth >= currentMonth &&
      index >= firstSeasonalMonth &&
      (amount.income || amount.expense)
    ) {
      if (!movement.recurrenceId) {
        variableEntries.push({ index, date, amount, future });
      } else if (amount.income > 0) {
        const months =
          recurringIncome.get(movement.recurrenceId) ?? new Map<number, VariableEntry>();
        const previous = months.get(index);
        months.set(index, {
          index,
          date: previous && previous.date > date ? previous.date : date,
          amount: { income: (previous?.amount.income ?? 0) + amount.income, expense: 0 },
          future: previous ? previous.future && future : future,
        });
        recurringIncome.set(movement.recurrenceId, months);
      }
    }
  }

  for (const template of recurringMovements) {
    const { recurrenceId, recurrencePattern } = template;
    const templateStart = parseDateFromDDMMYYYY(template.date);
    if (!recurrenceId || !recurrencePattern || !templateStart) continue;
    const months = recurringIncome.get(recurrenceId);
    const scheduledIncome = flow([template]).income;
    if (!months || scheduledIncome <= 0) continue;

    const regularAmounts = new Map<number, number[]>();
    const expectedCount = (date: Date) =>
      Math.max(1, occurrencesInMonth(templateStart, recurrencePattern, date));
    for (const entry of months.values()) {
      if (entry.index >= currentMonth) continue;
      const year = entry.date.getFullYear();
      const amounts = regularAmounts.get(year) ?? [];
      amounts.push(entry.amount.income / expectedCount(monthDate(entry.index)));
      regularAmounts.set(year, amounts);
    }
    for (const entry of months.values()) {
      const amounts = regularAmounts.get(entry.date.getFullYear());
      const regular = amounts && amounts.length >= 3 ? median(amounts) : scheduledIncome;
      const income = entry.amount.income - regular * expectedCount(monthDate(entry.index));
      if (income > 0) variableEntries.push({ ...entry, amount: { income, expense: 0 } });
    }
  }

  // Apply the filter to model inputs while retaining the full ledger totals above.
  const ordinaryAmount = ordinaryAmounts(variableEntries, currentMonth);
  for (const entry of variableEntries) {
    const { index, date, future } = entry;
    const amount = ordinaryAmount(entry);
    if (future) {
      bookedVariable.set(index, add(bookedVariable.get(index) ?? zero(), amount));
      continue;
    }
    variable.set(index, add(variable.get(index) ?? zero(), amount));
    if (index >= firstHistoryMonth && date.getDate() / daysInMonth(date) <= monthProgress) {
      variableThroughToday.set(index, add(variableThroughToday.get(index) ?? zero(), amount));
    }
  }

  for (const template of recurringMovements) {
    const { recurrenceId, recurrencePattern } = template;
    const templateStart = parseDateFromDDMMYYYY(template.date);
    if (!templateStart || !recurrenceId || !recurrencePattern) continue;

    const amount = flow([template]);
    const net = balanceChange(template);
    if (!amount.income && !amount.expense && !net) continue;

    for (let index = currentMonth; index <= chartLastMonth; index++) {
      const expected = occurrencesInMonth(templateStart, recurrencePattern, monthDate(index));
      const booked = bookedOccurrences.get(index)?.get(recurrenceId) ?? 0;
      const missing = Math.max(0, expected - booked);
      scheduledBalance.set(index, (scheduledBalance.get(index) ?? 0) + net * missing);
      scheduled.set(
        index,
        add(scheduled.get(index) ?? zero(), {
          income: amount.income * missing,
          expense: amount.expense * missing,
        }),
      );
    }
  }

  const history = new Map<number, VariableMonth>();
  for (let index = Math.max(firstObservedMonth, firstHistoryMonth); index < currentMonth; index++) {
    history.set(index, {
      index,
      total: variable.get(index) ?? zero(),
      throughToday: variableThroughToday.get(index) ?? zero(),
    });
  }
  const historicalMonths = [...history.values()];
  const yearMonths = historicalMonths.filter((month) => month.index >= yearStart);
  const yearWeight = yearMonths.length / Math.max(1, history.size + yearMonths.length);
  const seasonality = {
    income: seasonalFactors(variable, firstObservedMonth, yearStart, 'income'),
    expense: seasonalFactors(variable, firstObservedMonth, yearStart, 'expense'),
  };

  const trendFor = (direction: keyof CashFlow) => {
    const factors = seasonality[direction];
    const historical = monthlyLevel(historicalMonths, direction, factors) ?? 0;
    const currentYear = monthlyLevel(yearMonths, direction, factors) ?? historical;
    return historical * (1 - yearWeight) + currentYear * yearWeight;
  };
  const trends = { income: trendFor('income'), expense: trendFor('expense') };
  const observed = variable.get(currentMonth) ?? zero();
  const elapsedShare = {
    income: recordedShare(historicalMonths, 'income', monthProgress),
    expense: recordedShare(historicalMonths, 'expense', monthProgress),
  };

  const estimate = (index: number, direction: keyof CashFlow) => {
    const factors = seasonality[direction];
    const yearsBack = Math.floor((index - currentMonth) / 12) + 1;
    const previousSeason = history.get(index - yearsBack * 12)?.total[direction];
    const trend = trends[direction];
    // A prior-year month remains useful even when there is no full year to learn from.
    let baseline = trend;
    if (factors) baseline *= factors[index % 12];
    else if (previousSeason !== undefined) baseline = 0.75 * trend + 0.25 * previousSeason;
    let remaining = baseline;

    if (index === currentMonth) {
      const share = elapsedShare[direction];
      if (baseline > 0) {
        // Give the observed pace more weight once a meaningful share is typically on the books.
        const pace = Math.min(3 * baseline, observed[direction] / Math.max(0.15, share));
        const paceWeight = 0.65 * share;
        remaining = (baseline * (1 - paceWeight) + pace * paceWeight) * (1 - share);
      } else {
        // A partial month alone is only used to finish that month, with a damped early pace.
        remaining = (observed[direction] * (1 - monthProgress)) / Math.max(0.5, monthProgress);
      }
    }

    const extra = Math.max(0, remaining - (bookedVariable.get(index)?.[direction] ?? 0));
    return Math.round(extra * 100) / 100;
  };

  const points: ForecastPoint[] = [];
  for (let index = chartFirstMonth; index <= chartLastMonth; index += monthsPerPoint) {
    const point: ForecastPoint = {
      date: monthDate(index),
      recorded: zero(),
      scheduled: zero(),
      estimated: zero(),
      observed: false,
      balance: { beforeForecast: closingBalance, scheduled: 0, estimated: 0, closing: 0 },
    };
    for (let month = index; month < index + monthsPerPoint; month++) {
      point.recorded = add(point.recorded, recorded.get(month) ?? zero());
      point.scheduled = add(point.scheduled, scheduled.get(month) ?? zero());
      point.balance.beforeForecast += recordedBalance.get(month) ?? 0;
      point.balance.scheduled += scheduledBalance.get(month) ?? 0;
      if (month >= currentMonth) {
        point.estimated = add(point.estimated, {
          income: estimate(month, 'income'),
          expense: estimate(month, 'expense'),
        });
      }
      point.observed ||= month >= firstObservedMonth || month >= currentMonth;
    }
    point.balance.estimated = point.estimated.income - point.estimated.expense;
    closingBalance =
      point.balance.beforeForecast + point.balance.scheduled + point.balance.estimated;
    point.balance.closing = closingBalance;
    point.partialHistory = index < firstMonth && point.observed && index < firstObservedMonth;
    points.push(point);
  }

  const hasEstimate =
    chartLastMonth >= currentMonth &&
    (history.size > 0 || observed.income > 0 || observed.expense > 0);
  return { periodType, end, currentPeriod, points, totals: points[historyPeriods], hasEstimate };
}

export type CashFlowForecast = NonNullable<ReturnType<typeof buildCashFlowForecast>>;
