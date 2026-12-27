const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load-ts.cjs');

const { buildCashFlowForecast } = load('src/helpers/CashFlowForecast.ts');
const { MovementDataHelper } = load('src/helpers/MovementDataHelper.ts');

function transaction(movementId, date, account, amount, extra = {}) {
  return {
    movementId,
    transactionId: `${movementId}-${account}`,
    date,
    account,
    type: amount < 0 ? 'expense' : 'income',
    amount: Math.abs(amount),
    category: 'General',
    ...extra,
  };
}

function forecast(transactions, options = {}) {
  const all = MovementDataHelper.groupTransactionsIntoMovements(transactions);
  return buildCashFlowForecast({
    movements: all,
    recurringMovements: MovementDataHelper.filterRecurringMovements(all),
    account: 'All',
    startDate: '01-02-2026',
    endDate: '28-02-2026',
    now: new Date(2026, 1, 14),
    ...options,
  });
}

test('expanded monthly forecast spans twelve months including three months after the selection', () => {
  const transactions = [transaction('old-income', '08-06-2025', 'Bank', 120)];
  const result = forecast(transactions, { monthlyWindow: 12 });
  assert.equal(result.points.length, 12);
  assert.equal(result.points[0].date.getTime(), new Date(2025, 5, 1).getTime());
  assert.equal(result.points[0].recorded.income, 120);
  assert.equal(result.points.at(-1).date.getTime(), new Date(2026, 4, 1).getTime());
  assert.equal(result.points[8], result.totals);
  assert.equal(result.totals.date.getTime(), result.currentPeriod.getTime());
  assert.deepEqual(result.totals, forecast(transactions).totals);
});

test('forecast respects split accounts and counts each booked recurring occurrence once', () => {
  const recurring = { recurrenceId: 'rent', recurrencePattern: 'P1M', status: 'recurrent' };
  const transactions = [
    transaction('rent-template', '15-01-2026', 'Bank', -100, recurring),
    transaction('rent-template', '15-01-2026', 'Cash', -20, recurring),
    transaction('rent-feb', '15-02-2026', 'Bank', -110, { recurrenceId: 'rent' }),
    transaction('rent-feb', '15-02-2026', 'Cash', -30, { recurrenceId: 'rent' }),
    transaction('purchase', '05-02-2026', 'Bank', -40),
    transaction('purchase', '05-02-2026', 'Cash', -60),
    transaction('opening', '01-02-2026', 'Bank', 2000, { category: 'Initial Balance' }),
    transaction('draft', '07-02-2026', 'Bank', -50, { status: 'Unconfirmed' }),
  ];

  const bank = forecast(transactions, { account: 'Bank' });
  assert.equal(bank.totals.recorded.expense, 40);
  assert.equal(bank.totals.recorded.income, 0);
  assert.equal(bank.totals.scheduled.expense, 110);
  const all = forecast(transactions);
  assert.equal(all.totals.recorded.expense, 100);
  assert.equal(all.totals.scheduled.expense, 140);
});

test('closing balance starts from the posted ledger and applies each scheduled change once', () => {
  const movements = [
    transaction('opening-bank', '01-01-2024', 'Bank', 1000, { category: 'Initial Balance' }),
    transaction('opening-cash', '01-01-2024', 'Cash', 250, { category: 'Initial Balance' }),
    transaction('salary', '05-02-2026', 'Bank', 200, { recurrenceId: 'salary' }),
    transaction('draft', '08-02-2026', 'Bank', -700, { status: 'Unconfirmed' }),
    transaction('transfer', '22-02-2026', 'Bank', -90),
    transaction('transfer', '22-02-2026', 'Cash', 90),
    transaction('bill-paid-ahead', '26-02-2026', 'Bank', -60, { recurrenceId: 'bill' }),
    transaction('bill-template', '26-01-2026', 'Bank', -50, {
      recurrenceId: 'bill',
      recurrencePattern: 'P1M',
      status: 'recurrent',
    }),
    transaction('fee-template', '15-01-2026', 'Bank', -30, {
      recurrenceId: 'fee',
      recurrencePattern: 'P1M',
      status: 'recurrent',
    }),
    transaction('future-opening', '28-02-2026', 'Cash', 20, { category: 'Initial Balance' }),
  ];
  const bank = forecast(movements, { account: 'Bank' });
  assert.equal(bank.totals.balance.beforeForecast, 1200);
  assert.equal(bank.totals.balance.scheduled, -180);
  assert.equal(bank.totals.balance.estimated, 0);
  assert.equal(bank.totals.balance.closing, 1020);
  assert.equal(bank.points[4].balance.beforeForecast, 1020);
  assert.equal(bank.points[4].balance.closing, 940);

  const cash = forecast(movements, { account: 'Cash' });
  assert.equal(cash.totals.balance.closing, 360);
  const all = forecast(movements);
  assert.equal(all.totals.balance.beforeForecast, 1450);
  assert.equal(all.totals.balance.scheduled, -70);
  assert.equal(
    all.totals.balance.closing,
    bank.totals.balance.closing + cash.totals.balance.closing,
  );
});

test('annual forecast includes this month and future schedules anchored at month end', () => {
  const transactions = [
    transaction('start', '31-01-2026', 'Bank', -50, {
      recurrenceId: 'bill',
      recurrencePattern: 'P1M',
      status: 'recurrent',
    }),
    transaction('payment', '10-02-2026', 'Bank', -25),
  ];
  const result = forecast(transactions, { startDate: '01-01-2026', endDate: '31-12-2026' });
  assert.equal(result.periodType, 'year');
  assert.deepEqual(
    Array.from(result.points, (point) => point.date.getFullYear()),
    [2024, 2025, 2026, 2027],
  );
  assert.equal(result.points[0].scheduled.expense, 0);
  assert.equal(result.points[2].scheduled.expense, 550);
  assert.equal(result.points[3].scheduled.expense, 600);
  assert.equal(result.totals.scheduled.expense, 550);
  assert.equal(result.totals.recorded.expense, 25);
  assert.equal(forecast(transactions).points[4].scheduled.expense, 50);
});

test('one forecast combines the rolling average, seasonality and the current year trend', () => {
  const transactions = [
    transaction('opening', '01-02-2025', 'Bank', 2000, { category: 'Initial Balance' }),
    transaction('last-march', '10-03-2025', 'Bank', 600),
    transaction('last-april', '10-04-2025', 'Bank', 120),
    transaction('last-november', '10-11-2025', 'Bank', 120),
    transaction('last-december', '10-12-2025', 'Bank', 120),
    transaction('this-january', '10-01-2026', 'Bank', 480),
    transaction('this-february', '05-02-2026', 'Bank', 150),
  ];
  const year = { startDate: '01-01-2026', endDate: '31-12-2026' };
  const marchEstimate = (entries) => forecast(entries).points[4].estimated.income;
  const estimate = marchEstimate(transactions);
  const changeAmounts = (amounts) =>
    transactions.map((entry) => ({
      ...entry,
      amount: amounts[entry.movementId] ?? entry.amount,
    }));

  assert.ok(estimate > marchEstimate(changeAmounts({ 'last-march': 120, 'last-april': 600 })));
  assert.ok(estimate > marchEstimate(changeAmounts({ 'this-january': 120, 'last-december': 480 })));
  assert.ok(estimate > marchEstimate(changeAmounts({ 'last-november': 0 })));
  const month = forecast(transactions);
  assert.equal(month.points.length, 7);
  assert.equal(forecast(transactions, year).totals.recorded.income, 630);
  assert.equal(month.totals.recorded.income, 150);
});

test('five-year seasonality compares each month to its own year before combining years', () => {
  const annualLevels = [100, 400, 50, 200, 1000];
  const transactions = annualLevels.flatMap((level, yearIndex) =>
    Array.from({ length: 12 }, (_, monthIndex) => {
      const year = 2021 + yearIndex;
      const month = String(monthIndex + 1).padStart(2, '0');
      const date = `01-${month}-${year}`;
      const december = monthIndex === 11;
      return [
        transaction(`income-${date}`, date, 'Bank', level * (december ? 1.4 : 1)),
        transaction(`expense-${date}`, date, 'Bank', -level * (december ? 0.8 : 1)),
      ];
    }).flat(),
  );
  const currentYear = Array.from({ length: 9 }, (_, monthIndex) => {
    const date = `01-${String(monthIndex + 1).padStart(2, '0')}-2026`;
    return [
      transaction(`income-${date}`, date, 'Bank', 1000),
      transaction(`expense-${date}`, date, 'Bank', -1000),
    ];
  }).flat();
  transactions.push(...currentYear);
  const october = {
    account: 'Bank',
    startDate: '01-10-2026',
    endDate: '31-10-2026',
    now: new Date(2026, 9, 14),
  };
  const result = forecast(transactions, october);
  const typical = result.points[4].estimated;
  const december = result.points[5].estimated;
  assert.equal(typical.income, 1000);
  assert.equal(december.income, 1400);
  assert.equal(typical.expense, 1000);
  assert.equal(december.expense, 800);

  const withOldOutlier = forecast(
    [...transactions, transaction('older-than-seasonal-window', '01-12-2020', 'Bank', 100000)],
    october,
  );
  assert.deepEqual(withOldOutlier.points[5].estimated, december);

  const atypicalLatestDecember = transactions.map((entry) =>
    entry.movementId === 'income-01-12-2025' ? { ...entry, amount: 1000 } : entry,
  );
  const multiYear = forecast(atypicalLatestDecember, october);
  assert.ok(multiYear.points[5].estimated.income / multiYear.points[4].estimated.income > 1.3);
});

test('monthly timeline crosses the year with three future months and leaves the compact total unchanged', () => {
  const result = forecast(
    [
      transaction('past', '11-09-2026', 'Bank', 250),
      transaction('current', '05-12-2026', 'Bank', 100),
      transaction('future', '31-03-2027', 'Bank', -90),
      transaction('outside-horizon', '01-04-2027', 'Bank', -900),
    ],
    { startDate: '01-12-2026', endDate: '31-12-2026', now: new Date(2026, 11, 14) },
  );
  assert.deepEqual(
    Array.from(result.points, (point) => point.date.getMonth()),
    [8, 9, 10, 11, 0, 1, 2],
  );
  assert.equal(result.points[0].recorded.income, 250);
  assert.equal(result.points[6].date.getFullYear(), 2027);
  assert.equal(result.points[6].scheduled.expense, 90);
  assert.equal(result.totals.recorded.income, 100);
  assert.equal(result.totals.scheduled.expense, 0);
});

test('annual timeline includes the full previous calendar year and future entries in the next year', () => {
  const transactions = [
    transaction('earlier-year', '11-06-2024', 'Bank', 1200),
    transaction('prior-january', '03-01-2025', 'Bank', 800),
    transaction('prior-december', '25-12-2025', 'Bank', 1300),
    transaction('current', '01-11-2026', 'Bank', 500),
    transaction('future', '31-12-2027', 'Bank', -90),
  ];
  const annual = { startDate: '01-01-2026', endDate: '31-12-2026', now: new Date(2026, 10, 14) };
  const result = forecast(transactions, annual);
  assert.equal(result.points[0].recorded.income, 1200);
  assert.equal(result.points[1].recorded.income, 2100);
  assert.equal(result.points[1].partialHistory, false);
  assert.equal(result.points[1].estimated.income, 0);
  assert.equal(result.totals.recorded.income, 500);
  assert.equal(result.totals.scheduled.expense, 0);
  assert.equal(result.points[3].scheduled.expense, 90);
  assert.equal(forecast(transactions.slice(2), annual).points[1].partialHistory, true);
});

test('selecting a past month moves the timeline but leaves projections anchored to the real current month', () => {
  const transactions = [
    transaction('opening', '01-11-2025', 'Bank', 2000, { category: 'Initial Balance' }),
    transaction('last-month', '10-01-2026', 'Bank', -100),
    transaction('this-month', '05-02-2026', 'Bank', -40),
    transaction('scheduled', '24-02-2026', 'Bank', -60),
  ];
  const result = forecast(transactions, { startDate: '01-01-2026', endDate: '31-01-2026' });
  const current = forecast(transactions).totals;
  assert.equal(result.totals.date.getMonth(), 0);
  assert.equal(result.currentPeriod.getMonth(), 1);
  assert.equal(result.totals.recorded.expense, 100);
  assert.equal(result.totals.estimated.expense, 0);
  assert.equal(result.totals.scheduled.expense, 0);
  assert.deepEqual(result.points[4], current);
});

test('historical chart windows before the seasonality lookback still include posted cash flows', () => {
  const result = forecast([transaction('old-record', '11-10-2019', 'Bank', -250)], {
    startDate: '01-01-2019',
    endDate: '31-12-2019',
  });
  assert.equal(result.totals.recorded.expense, 250);
  assert.equal(result.totals.balance.closing, -250);
  assert.ok(result.points.every((point) => !point.estimated.expense));
});

test('remaining monthly costs react to both the timing and pace of observed expenses', () => {
  const predict = (historyDay, observedAmount, now = new Date(2026, 1, 14)) =>
    forecast(
      [
        ...['11-2025', '12-2025', '01-2026'].map((month) =>
          transaction(month, `${historyDay}-${month}`, 'Bank', -100),
        ),
        transaction('today', '05-02-2026', 'Bank', -observedAmount),
      ],
      { now },
    ).totals.estimated.expense;

  assert.ok(predict('25', 40) > predict('05', 40));
  assert.ok(predict('05', 80) > predict('05', 40));
  assert.ok(predict('25', 40, new Date(2026, 1, 26)) < predict('25', 40));
  assert.equal(predict('25', 40, new Date(2026, 1, 28)), 0);
});

const regularExpenses = Array.from({ length: 26 }, (_, index) => {
  const month = String((index % 12) + 1).padStart(2, '0');
  return transaction(
    `regular-${index}`,
    `10-${month}-${2024 + Math.floor(index / 12)}`,
    'Bank',
    -1000,
  );
});

test('isolated expenses do not change seasonal averages, the annual trend, or the current pace', () => {
  const annual = { startDate: '01-01-2026', endDate: '31-12-2026' };
  const reference = forecast(regularExpenses, annual);
  for (const date of ['13-12-2024', '13-01-2026', '13-02-2026']) {
    const result = forecast(
      [...regularExpenses, transaction('one-off', date, 'Bank', -17000)],
      annual,
    );
    assert.equal(result.totals.estimated.expense, reference.totals.estimated.expense);
    assert.equal(result.points[3].estimated.expense, 12000);
    assert.equal(
      result.totals.balance.beforeForecast,
      reference.totals.balance.beforeForecast - 17000,
    );
    if (date.endsWith('2026')) {
      assert.equal(result.totals.recorded.expense, reference.totals.recorded.expense + 17000);
    }
  }
});

test('a scheduled one-off lowers the balance once and leaves regular estimates intact', () => {
  const reference = forecast(regularExpenses);
  const result = forecast([
    ...regularExpenses,
    transaction('one-off', '25-02-2026', 'Bank', -17000),
  ]);
  assert.ok(reference.totals.estimated.expense > 0);
  assert.equal(result.totals.estimated.expense, reference.totals.estimated.expense);
  assert.equal(result.totals.scheduled.expense, 17000);
  assert.ok(
    Math.abs(result.totals.balance.closing - reference.totals.balance.closing + 17000) < 0.005,
  );
});

test('similar large expenses in the same month of different years remain seasonal', () => {
  const november = { startDate: '01-11-2026', endDate: '30-11-2026', now: new Date(2026, 10, 14) };
  const regular = [
    ...regularExpenses,
    ...Array.from({ length: 8 }, (_, index) => {
      const month = String(index + 3).padStart(2, '0');
      return transaction(`regular-2026-${month}`, `10-${month}-2026`, 'Bank', -1000);
    }),
  ];
  const seasonal = forecast(
    [
      ...regular,
      transaction('annual-2024', '20-12-2024', 'Bank', -17000),
      transaction('annual-2025', '20-12-2025', 'Bank', -17500),
    ],
    november,
  );
  assert.ok(seasonal.points[4].estimated.expense > 2 * seasonal.points[5].estimated.expense);
});

test('December income includes repeated extras on a monthly salary without double-counting it', () => {
  const salary = { recurrenceId: 'salary' };
  const transactions = [
    transaction('salary-template', '20-01-2024', 'Bank', 1200, {
      ...salary,
      recurrencePattern: 'P1M',
      status: 'recurrent',
    }),
  ];
  for (const [year, level, months] of [[2024, 1000, 12], [2025, 1100, 12], [2026, 1200, 10]]) {
    for (let month = 1; month <= months; month++) {
      const date = `20-${String(month).padStart(2, '0')}-${year}`;
      transactions.push(transaction(`salary-${date}`, date, 'Bank', level * (month === 12 ? 2 : 1), salary));
    }
  }
  const result = forecast(transactions, {
    startDate: '01-11-2026',
    endDate: '30-11-2026',
    now: new Date(2026, 10, 14),
    monthlyWindow: 12,
  });
  const [, december, january] = result.points.slice(8);
  assert.equal(december.scheduled.income, 1200);
  assert.equal(january.scheduled.income, 1200);
  assert.ok(december.estimated.income > january.estimated.income + 300);
  assert.ok(december.estimated.income < 1200);
});

test('the variable estimate excludes recurring history and accounts for future booked expenses', () => {
  const recurring = { recurrenceId: 'rent', recurrencePattern: 'P1M', status: 'recurrent' };
  const rent = [
    transaction('rent-template', '01-12-2025', 'Bank', -500, recurring),
    transaction('rent-dec', '01-12-2025', 'Bank', -500, { recurrenceId: 'rent' }),
    transaction('rent-jan', '01-01-2026', 'Bank', -500, { recurrenceId: 'rent' }),
  ];
  const onlyRent = forecast(rent);
  assert.equal(onlyRent.totals.scheduled.expense, 500);
  assert.equal(onlyRent.totals.estimated.expense, 0);

  const variable = [
    transaction('extras-dec', '24-12-2025', 'Bank', -100),
    transaction('extras-jan', '24-01-2026', 'Bank', -100),
  ];
  const base = forecast([...rent, ...variable]);
  const booked = forecast([
    ...rent,
    ...variable,
    transaction('appointment', '25-02-2026', 'Bank', -30),
  ]);
  assert.ok(base.totals.estimated.expense > 30);
  assert.equal(booked.totals.scheduled.expense, 530);
  assert.ok(Math.abs(base.totals.estimated.expense - booked.totals.estimated.expense - 30) < 0.001);
});

test('sparse accounts can show known schedules without inventing historical data', () => {
  const result = forecast([transaction('upcoming', '28-02-2026', 'Bank', -18)]);
  assert.equal(result.hasEstimate, false);
  assert.equal(result.totals.scheduled.expense, 18);
  assert.equal(result.points[0].observed, false);
});
