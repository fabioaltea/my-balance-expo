const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./load-ts.cjs');

const discovery = load('src/helpers/MovementDiscovery.ts');
const { recentMovementExamples, matchRecentLocation } = discovery;

const location = 'Via Roma, Roma|{"latitude":41.91,"longitude":12.48}';
const movement = (description, date, place = location) => ({
  description,
  date,
  category: 'Groceries',
  location: place,
});

test('recent locations prefer saved coordinates and ignore old or future movements', () => {
  const recent = recentMovementExamples(
    [
      movement('Mercato Centrale', '23-05-2026', 'Milano'),
      movement('Mercato Centrale', '12-10-2026', 'Torino'),
      movement('Mercato Centrale', '25-09-2026', 'Via Roma, Roma'),
      movement('Mercato - Centrale', '18-09-2026'),
    ],
    new Date(2026, 9, 1),
  );

  assert.deepEqual(
    Array.from(recent, ({ date }) => date),
    ['25-09-2026', '18-09-2026'],
  );
  assert.equal(matchRecentLocation('  MERCATO CENTRALE ', recent).location, location);
  assert.equal(matchRecentLocation('Mercato Nord', recent).location, undefined);
});

test('identical descriptions with different saved branches are ambiguous', () => {
  for (const otherLocation of ['Milano', 'Via Roma, Roma|{"latitude":41.82,"longitude":12.48}']) {
    const matches = [
      movement('Mercato Centrale', '25-09-2026'),
      movement('Mercato Centrale', '18-09-2026', otherLocation),
    ];
    const result = matchRecentLocation('Mercato Centrale', matches);
    assert.equal(result.ambiguous, true);
    assert.equal(result.location, undefined);
  }
});

test('Chrome discovery maps structured choices to existing categories and locations', async () => {
  let response = '{"categoryIndex":0,"locationIndex":0}';
  let destroyed = 0;
  let input;
  const model = {
    availability: async () => 'available',
    async create() {
      return {
        async prompt(prompt, options) {
          input = JSON.parse(prompt.split('\n').at(-1));
          assert.equal(options.responseConstraint.properties.categoryIndex.maximum, 0);
          return response;
        },
        destroy: () => {
          destroyed++;
        },
      };
    },
  };
  const globals = { window: { LanguageModel: model } };
  const { suggestMovementWithChrome } = load('src/helpers/ChromeMovementDiscovery.ts', {}, globals);
  const request = {
    description: 'Mercato Roma',
    categories: [{ name: 'Groceries', type: 'expense' }],
    findLocation: true,
    recent: [
      { ...movement('Mercato Centrale', '25-09-2026'), totalAmount: 9999 },
      movement('Ambiguous shop', '25-09-2026', 'Via Verdi'),
      movement('Ambiguous shop', '18-09-2026', 'Via Milano'),
    ],
  };
  const signal = new AbortController().signal;
  const suggestion = await suggestMovementWithChrome(request, signal);

  assert.equal(suggestion.category, 'Groceries');
  assert.equal(suggestion.location, location);
  assert.deepEqual(
    input.locations.map(({ address }) => address),
    ['Via Roma, Roma'],
  );
  assert.equal(JSON.stringify(input).includes('9999'), false);
  assert.equal(JSON.stringify(input).includes('41.91'), false);

  response = '{"categoryIndex":21,"locationIndex":-1}';
  const invalid = await suggestMovementWithChrome(request, signal);
  assert.equal(invalid.category, undefined);
  assert.equal(invalid.location, undefined);

  response = 'unexpected response';
  assert.equal(await suggestMovementWithChrome(request, signal), null);
  assert.equal(destroyed, 3);
});

test('Chrome discovery skips prompting when the model needs a download', async () => {
  let creations = 0;
  const model = {
    availability: async () => 'downloadable',
    async create() {
      creations++;
      return { destroy() {} };
    },
  };
  const ai = load('src/helpers/ChromeBuiltInAI.ts', {}, { window: { LanguageModel: model } });
  const signal = new AbortController().signal;

  assert.equal(await ai.getChromeAIAvailability(), 'downloadable');
  assert.equal(await ai.promptChromeAI('description', {}, signal), null);
  assert.equal(creations, 0);
  await ai.prepareChromeAI(signal, () => {});
  assert.equal(creations, 1);
});

test('location discovery handles merchant names and payment prefixes with Chrome unavailable', () => {
  const historical = [movement('PAGAMENTO CON CARTA POS Caffè Roma 18', '25-09-2026')];

  assert.equal(matchRecentLocation('Caffe Roma', historical).location, location);
  assert.equal(matchRecentLocation('Acquisto Caffè Roma 18', historical).location, location);
  assert.equal(matchRecentLocation('Caffè Roma 19', historical).location, undefined);
  assert.equal(matchRecentLocation('Caff', historical).location, undefined);
});

test('a short merchant name leaves location empty when it covers multiple branches', () => {
  const matches = [
    movement('POS Esselunga Roma', '25-09-2026'),
    movement('Esselunga Milano', '18-09-2026', 'Milano'),
  ];

  assert.equal(matchRecentLocation('Esselunga', matches).ambiguous, true);
  assert.equal(matchRecentLocation('Esselunga Roma', matches).location, location);
  assert.equal(matchRecentLocation('Esselunga Firenze', matches).location, undefined);
});
