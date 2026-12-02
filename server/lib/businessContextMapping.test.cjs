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
  matchCardToBamTag,
  indexCardsByBamTag,
} = require('./businessContextMapping.cjs');
const { filterToLicensedAssets } = require('./fetchLicensedAssetsForBamTag.cjs');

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

test('computeTrendFromCesTrend uses 14-day dated baseline, not full series', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  const result = computeTrendFromCesTrend(
    [
      { date: '2026-01-15', ces_score: 500 }, // ~45 days ago — outside window
      { date: '2026-02-15', ces_score: 300 }, // 14 days ago baseline
      { date: '2026-03-01', ces_score: 190 }, // latest
    ],
    now
  );
  // Must be |190-300|=110, NOT |190-500|=310 from full series
  assert.deepStrictEqual(result, { trend14Day: 110, trendDirection: 'down' });
});

test('computeTrendFromCesTrend returns null for undated long series (prefer stored)', () => {
  const result = computeTrendFromCesTrend([
    { ces_score: 100 },
    { ces_score: 200 },
    { ces_score: 300 },
  ]);
  assert.strictEqual(result, null);
});

test('computeTrendFromCesTrend returns null for frozen series older than 14 days', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  const result = computeTrendFromCesTrend(
    [
      { date: '2026-01-10', ces_score: 400 },
      { date: '2026-01-20', ces_score: 350 }, // newest already >14 days old
    ],
    now
  );
  assert.strictEqual(result, null);
});

test('resolveTrend14Day falls back to stored for frozen stale series', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  const result = resolveTrend14Day({
    cesTrend: [
      { date: '2026-01-10', ces_score: 400 },
      { date: '2026-01-20', ces_score: 350 },
    ],
    trendInfo: { trend14Day: 27, trendDirection: 'down' },
    now,
  });
  assert.deepStrictEqual(result, { trend14Day: 27, trendDirection: 'down' });
});

test('computeTrendFromCesTrend allows undated 2-point series', () => {
  const result = computeTrendFromCesTrend([{ ces_score: 300 }, { ces_score: 190 }]);
  assert.deepStrictEqual(result, { trend14Day: 110, trendDirection: 'down' });
});

test('resolveLicensedAssetCount prefers workbench count over card.tag_count', () => {
  const count = resolveLicensedAssetCount({
    workbenchCount: 201,
    card: { tag_count: 110 },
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
  assert.strictEqual(count, 431);
});

test('resolveTrend14Day prefers live 14-day window over stored file', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  const result = resolveTrend14Day({
    cesTrend: [
      { date: '2026-02-15', ces_score: 100 },
      { date: '2026-03-01', ces_score: 356 },
    ],
    trendInfo: { trend14Day: 430, trendDirection: 'down' },
    now,
  });
  assert.deepStrictEqual(result, { trend14Day: 256, trendDirection: 'up' });
});

test('resolveTrend14Day falls back to stored when undated long series', () => {
  const result = resolveTrend14Day({
    cesTrend: [{ ces_score: 1 }, { ces_score: 2 }, { ces_score: 3 }],
    trendInfo: { trend14Day: 27, trendDirection: 'down' },
  });
  assert.deepStrictEqual(result, { trend14Day: 27, trendDirection: 'down' });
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

test('filterToLicensedAssets drops unlicensed when signals exist', () => {
  const filtered = filterToLicensedAssets([
    { id: 1, is_licensed: true },
    { id: 2, is_licensed: false },
    { id: 3, last_licensed_scan_time: '2026-02-01' },
  ]);
  assert.strictEqual(filtered.length, 2);
  assert.deepStrictEqual(filtered.map((a) => a.id), [1, 3]);
});

test('filterToLicensedAssets accepts last_licensed_scan_date (Tenable workbench field)', () => {
  const filtered = filterToLicensedAssets([
    { id: 1, last_licensed_scan_date: '2026-02-01T00:00:00Z' },
    { id: 2 },
  ]);
  assert.deepStrictEqual(filtered.map((a) => a.id), [1]);
});

test('filterToLicensedAssets returns empty when no licensed signals (avoid counting all)', () => {
  const filtered = filterToLicensedAssets([{ id: 1 }, { id: 2 }]);
  assert.deepStrictEqual(filtered, []);
});

test('matchCardToBamTag prefers exact longer division over shorter substring (ST/STC)', () => {
  const bamTagMap = new Map([
    ['BAM: ST', { value: 'ST' }],
    ['BAM: STC', { value: 'STC' }],
  ]);
  assert.strictEqual(matchCardToBamTag({ name: 'STC' }, bamTagMap)?.tagName, 'BAM: STC');
  assert.strictEqual(matchCardToBamTag({ name: 'ST' }, bamTagMap)?.tagName, 'BAM: ST');
});

test('matchCardToBamTag prefers TCSFLEET over TCS for longer card name', () => {
  const bamTagMap = new Map([
    ['BAM: TCS', { value: 'TCS' }],
    ['BAM: TCSFLEET', { value: 'TCSFLEET' }],
  ]);
  assert.strictEqual(matchCardToBamTag({ name: 'TCSFLEET' }, bamTagMap)?.tagName, 'BAM: TCSFLEET');
  assert.strictEqual(matchCardToBamTag({ name: 'TCS' }, bamTagMap)?.tagName, 'BAM: TCS');
});

test('indexCardsByBamTag does not let longer card bind to shorter tag', () => {
  const bamTagMap = new Map([
    ['BAM: ST', { value: 'ST' }],
    ['BAM: STC', { value: 'STC' }],
    ['BAM: TCS', { value: 'TCS' }],
    ['BAM: TCSFLEET', { value: 'TCSFLEET' }],
  ]);
  const indexed = indexCardsByBamTag(
    [{ name: 'ST' }, { name: 'STC' }, { name: 'TCS' }, { name: 'TCSFLEET' }],
    bamTagMap
  );
  assert.strictEqual(indexed.get('BAM: ST')?.name, 'ST');
  assert.strictEqual(indexed.get('BAM: STC')?.name, 'STC');
  assert.strictEqual(indexed.get('BAM: TCS')?.name, 'TCS');
  assert.strictEqual(indexed.get('BAM: TCSFLEET')?.name, 'TCSFLEET');
});

test('indexCardsByBamTag keeps exact tag_value binding over weaker name-token card', () => {
  const bamTagMap = new Map([['BAM: BT', { value: 'BT' }]]);
  const indexed = indexCardsByBamTag(
    [
      { name: 'Other BT Widget', tag_value: 'BT' }, // exact tag_value → score 1000+
      { name: 'BT Division Overview' }, // token match only → score 100+
    ],
    bamTagMap
  );
  assert.strictEqual(indexed.get('BAM: BT')?.tag_value, 'BT');
  assert.strictEqual(indexed.get('BAM: BT')?.name, 'Other BT Widget');
});

test('computeTrendFromCesTrend cutoff uses YYYY-MM-DD keys (UTC-safe)', () => {
  // now = 2026-03-01T05:00:00-08:00 (US Pacific) → UTC date still 2026-03-01
  // Local setHours(23:59) would have pushed cutoff into the next UTC day.
  const now = new Date('2026-03-01T13:00:00.000Z'); // afternoon UTC
  const result = computeTrendFromCesTrend(
    [
      { date: '2026-02-15', ces_score: 300 }, // exactly 14 days before 2026-03-01
      { date: '2026-03-01', ces_score: 190 },
    ],
    now
  );
  assert.deepStrictEqual(result, { trend14Day: 110, trendDirection: 'down' });
});

console.log(process.exitCode ? 'FAILED' : 'All mapping tests passed');
