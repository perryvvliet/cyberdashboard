/**
 * Pure helpers for Cyber Exposure Score by Business Context/Tag mapping.
 *
 * IMPORTANT: Tenable UI column order is:
 *   Tags | CES | Licensed Assets | 14 DAY CES TREND
 * Dashboard historically displayed Trend before Licensed Assets, which made
 * mis-mapped values harder to spot. Keep field names unambiguous:
 *   - trend14Day / trendDirection  → CES delta over 14 days (NOT asset counts)
 *   - licensedAssets               → licensed asset counts (NOT trend deltas)
 */

/**
 * Compute 14-day CES trend from an exposure card's ces_trend series.
 * @param {Array<{ces_score?: number, score?: number}>} cesTrend
 * @returns {{ trend14Day: number, trendDirection: 'up'|'down' } | null}
 */
function computeTrendFromCesTrend(cesTrend) {
  if (!Array.isArray(cesTrend) || cesTrend.length < 2) return null;

  const oldScore = Number(cesTrend[0]?.ces_score ?? cesTrend[0]?.score);
  const newScore = Number(
    cesTrend[cesTrend.length - 1]?.ces_score ?? cesTrend[cesTrend.length - 1]?.score
  );

  if (!Number.isFinite(oldScore) || !Number.isFinite(newScore)) return null;

  return {
    trend14Day: Math.abs(newScore - oldScore),
    trendDirection: newScore >= oldScore ? 'up' : 'down',
  };
}

/**
 * Resolve licensed asset count from reliable sources only.
 * Never accept CES trend deltas, card.tag_count, or similarly ambiguous fields —
 * those were the source of Licensed Assets showing 14-day trend magnitudes.
 *
 * Priority:
 * 1) Explicit workbench / counted licensed assets (number)
 * 2) Explicit licensed_* / asset_count fields on tag or card objects
 * 3) Stored reference licensedAssets from bam-tag-trends.json
 *
 * @param {object} sources
 * @param {number|null|undefined} sources.workbenchCount
 * @param {object|null|undefined} sources.tagObj
 * @param {object|null|undefined} sources.card
 * @param {object|null|undefined} sources.trendInfo  from getBamTagTrend()
 * @returns {number}
 */
function resolveLicensedAssetCount(sources = {}) {
  const { workbenchCount, tagObj, card, trendInfo } = sources;

  if (typeof workbenchCount === 'number' && Number.isFinite(workbenchCount) && workbenchCount > 0) {
    return workbenchCount;
  }

  const explicitCandidates = [
    tagObj?.licensed_assets,
    tagObj?.licensedAssets,
    tagObj?.asset_count,
    tagObj?.assetCount,
    card?.licensed_assets,
    card?.licensedAssets,
    card?.asset_count,
    card?.assetCount,
    // Intentionally NOT using card.tag_count / tagObj.count — ambiguous and
    // observed to align with 14-day CES trend magnitudes rather than assets.
    trendInfo?.licensedAssets,
  ];

  for (const value of explicitCandidates) {
    const n = typeof value === 'string' ? Number(value) : value;
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
      return n;
    }
  }

  return 0;
}

/**
 * Resolve 14-day CES trend: prefer live card series, else stored bam-tag-trends.
 * @param {object} options
 * @param {Array|null|undefined} options.cesTrend
 * @param {object|null|undefined} options.trendInfo
 * @returns {{ trend14Day: number, trendDirection: 'up'|'down' }}
 */
function resolveTrend14Day({ cesTrend, trendInfo } = {}) {
  const live = computeTrendFromCesTrend(cesTrend);
  if (live) return live;

  return {
    trend14Day: trendInfo?.trend14Day || 0,
    trendDirection: trendInfo?.trendDirection === 'down' ? 'down' : 'up',
  };
}

/**
 * Build one BusinessContextItem with explicitly separated trend vs asset fields.
 * Guards against accidentally assigning trend deltas into licensedAssets.
 */
function buildBusinessContextItem({
  tag,
  ces,
  cesColor,
  trend14Day,
  trendDirection,
  licensedAssets,
}) {
  const trend = Number(trend14Day) || 0;
  const assets = Number(licensedAssets) || 0;

  return {
    tag,
    ces: Number(ces) || 0,
    cesColor,
    trend14Day: trend,
    trendDirection: trendDirection === 'down' ? 'down' : 'up',
    licensedAssets: assets,
  };
}

module.exports = {
  computeTrendFromCesTrend,
  resolveLicensedAssetCount,
  resolveTrend14Day,
  buildBusinessContextItem,
};
