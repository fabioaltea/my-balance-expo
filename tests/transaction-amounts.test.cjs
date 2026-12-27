const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load-ts.cjs');

const { TransactionsApiHelper } = load('src/helpers/TransactionsApiHelper.ts', {
  './HttpHelper': {},
});
const { MovementDataHelper } = load('src/helpers/MovementDataHelper.ts');

test('unconfirmed Shortcut movements preserve the amount returned by the API', () => {
  for (const [amount, expected] of [
    ['71.00', 71],
    ['-24.90', -24.9],
  ]) {
    const transaction = TransactionsApiHelper.rawToTransactionData({
      movementId: 'shortcut-movement',
      transactionId: 'shortcut-transaction',
      amount,
      status: 'unconfirmed',
    });
    const [movement] = MovementDataHelper.filterUnconfirmedMovements(
      MovementDataHelper.groupTransactionsIntoMovements([transaction]),
    );

    assert.equal(transaction.amount, Math.abs(expected), amount);
    assert.equal(movement.totalAmount, expected, amount);
  }
});

test('transaction amounts preserve decimal commas and support grouped amounts', () => {
  for (const [amount, expected] of [
    ['71,00', 71],
    ['-0.05', -0.05],
    ['1.234.567,89 €', 1234567.89],
    ['1,234.56', 1234.56],
    ['1.234', 1234],
  ]) {
    assert.equal(TransactionsApiHelper.parseAmount(amount), expected, amount);
  }
});
