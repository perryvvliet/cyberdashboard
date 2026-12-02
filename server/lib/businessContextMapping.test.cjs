/**
 * Regression checks for Licensed Assets vs 14-day CES trend mapping.
 * Run: node server/lib/businessContextMapping.test.cjs
 */
const assert = require('assert');
const {
  computeTrendFromCesTrend,
  resolveLicensedAssetCount,
  resolveTrend14Day,
  buildBusinessContextItem,
} = require('./businessContextMapping.cjs');

function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    console.error(`✗ ${name}`);
    console.error(e);
    process.exitCode = 1;
  }
}

test('computeTrendFromCesTrend returns abs delta and direction', () => {
  const result = computeTrendFromCesTrend([
    { ces_score: 300 },
    { ces_score: 190 },
  ]);
  assert.deepStrictEqual(result, { trend14Day: 110, trendDirection: 'down' });
});

test('resolveLicensedAssetCount prefers workbench count over card.tag_count', () => {
  // Regression: card.tag_count previously leaked CES trend magnitudes into Licensed Assets
  const count = resolveLicensedAssetCount({
    workbenchCount: 201,
    card: { tag_count: 110 }, // 110 == live trend, must be ignored
    tagObj: { count: 63 },
    trendInfo: { licensedAssets: 201, trend14Day: 27 },
  });
  assert.strictEqual(count, 201);
});

test('resolveLicensedAssetCount ignores ambiguous tag_count / count fields', () => {
  const count = resolveLicensedAssetCount({
    workbenchCount: 0,
    card: { tag_count: 256 },
    tagObj: { count: 110 },
    trendInfo: { licensedAssets: 431 },
  });
  // Falls back to stored licensedAssets — never the trend-like tag_count
  assert.strictEqual(count, 431);
});

test('resolveTrend14Day prefers live ces_trend over stored file', () => {
  const result = resolveTrend14Day({
    cesTrend: [{ ces_score: 100 }, { ces_score: 356 }],
    trendInfo: { trend14Day: 430, trendDirection: 'down' },
  });
  assert.deepStrictEqual(result, { trend14Day: 256, trendDirection: 'up' });
});

test('buildBusinessContextItem keeps trend and assets in separate fields', () => {
  const item = buildBusinessContextItem({
    tag: 'BAM: TCSFLEET',
    ces: 165,
    cesColor: '#22c55e',
    trend14Day: 256,
    trendDirection: 'up',
    licensedAssets: 431,
  });
  assert.strictEqual(item.trend14Day, 256);
  assert.strictEqual(item.licensedAssets, 431);
  assert.notStrictEqual(item.licensedAssets, item.trend14Day);
});

test('simulated pre-fix swap would fail this invariant', () => {
  // Document the user-reported bug shape so we never reintroduce it silently
  const buggy = {
    trend14Day: 430, // stale stored trend
    licensedAssets: 256, // wrongly filled with live trend magnitude
  };
  const fixed = buildBusinessContextItem({
    tag: 'BAM: TCSFLEET',
    ces: 165,
    cesColor: '#22c55e',
    trend14Day: 256,
    trendDirection: 'up',
    licensedAssets: 431,
  });
  assert.notStrictEqual(fixed.licensedAssets, buggy.licensedAssets);
  assert.strictEqual(fixed.licensedAssets, 431);
});

console.log(process.exitCode ? 'FAILED' : 'All mapping tests passed');
