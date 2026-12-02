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

const TREND_WINDOW_DAYS = 14;

/**
 * Parse a ces_trend point's date into a Date, or null if unknown.
 * @param {object} point
 * @returns {Date|null}
 */
function parseTrendPointDate(point) {
  if (!point || typeof point !== 'object') return null;
  const raw =
    point.date ||
    point.dateKey ||
    point.timestamp ||
    point.time ||
    point.recorded_at ||
    point.created_at;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Read CES score from a trend point.
 * @param {object} point
 * @returns {number|null}
 */
function readTrendPointScore(point) {
  const score = Number(point?.ces_score ?? point?.score);
  return Number.isFinite(score) ? score : null;
}

/**
 * Compute 14-day CES trend from an exposure card's ces_trend series.
 * Uses dated points when available (baseline = score at/before 14 days ago,
 * latest = most recent). Falls back to first/last only when dates are absent
 * and the series has exactly 2 points (legacy short series).
 *
 * @param {Array<object>} cesTrend
 * @param {Date} [now]
 * @returns {{ trend14Day: number, trendDirection: 'up'|'down' } | null}
 */
function computeTrendFromCesTrend(cesTrend, now = new Date()) {
  if (!Array.isArray(cesTrend) || cesTrend.length < 2) return null;

  const dated = cesTrend
    .map((point) => ({ point, date: parseTrendPointDate(point), score: readTrendPointScore(point) }))
    .filter((p) => p.date && p.score != null)
    .sort((a, b) => a.date - b.date);

  if (dated.length >= 2) {
    const latest = dated[dated.length - 1];
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - TREND_WINDOW_DAYS);
    cutoff.setHours(23, 59, 59, 999);

    // Frozen/stale series: newest point already older than the 14-day window →
    // baseline would equal latest and report a spurious ↑0. Fall back to stored.
    if (latest.date <= cutoff) {
      return null;
    }

    const atOrBefore = dated.filter((p) => p.date <= cutoff);
    const baseline = atOrBefore.length > 0 ? atOrBefore[atOrBefore.length - 1] : dated[0];

    // If the entire series is newer than 14 days, prefer stored trend over a
    // shorter-window first→last delta (card lists often default to ~30 days).
    if (atOrBefore.length === 0 && dated[0].date > cutoff) {
      return null;
    }

    // Same-point baseline/latest (no span across the window) → not a real 14-day delta
    if (baseline === latest || baseline.date.getTime() === latest.date.getTime()) {
      return null;
    }

    const oldScore = baseline.score;
    const newScore = latest.score;
    return {
      trend14Day: Math.abs(newScore - oldScore),
      trendDirection: newScore >= oldScore ? 'up' : 'down',
    };
  }

  // Undated series: only trust first→last when there are exactly two points
  // (legacy short window). Longer undated series are ambiguous vs 14 days.
  if (cesTrend.length === 2) {
    const oldScore = readTrendPointScore(cesTrend[0]);
    const newScore = readTrendPointScore(cesTrend[1]);
    if (oldScore == null || newScore == null) return null;
    return {
      trend14Day: Math.abs(newScore - oldScore),
      trendDirection: newScore >= oldScore ? 'up' : 'down',
    };
  }

  return null;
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
 * Resolve 14-day CES trend: prefer live card series (dated 14-day window),
 * else stored bam-tag-trends.
 * @param {object} options
 * @param {Array|null|undefined} options.cesTrend
 * @param {object|null|undefined} options.trendInfo
 * @param {Date} [options.now]
 * @returns {{ trend14Day: number, trendDirection: 'up'|'down' }}
 */
function resolveTrend14Day({ cesTrend, trendInfo, now } = {}) {
  const live = computeTrendFromCesTrend(cesTrend, now);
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

/**
 * Match an exposure card to the best BAM tag.
 * Prefers exact name/value equality, then the longest division token that is a
 * whole-token match — so "STC" binds to BAM: STC (not BAM: ST) and "TCSFLEET"
 * binds to BAM: TCSFLEET (not BAM: TCS).
 *
 * @param {object} card
 * @param {Map<string, object>|Iterable<[string, object]>} bamTagEntries
 * @returns {string|null} matched BAM tag name, or null
 */
function matchCardToBamTag(card, bamTagEntries) {
  if (!card) return null;
  const cardNameUpper = String(card.name || '').trim().toUpperCase();
  const cardTagValue = String(card.tag_value || '').trim().toUpperCase();
  const entries = bamTagEntries instanceof Map ? [...bamTagEntries.entries()] : [...bamTagEntries];

  let best = null; // { tagName, score }

  for (const [bamTagName, tagObj] of entries) {
    const divisionName = String(bamTagName).replace(/^BAM:\s*/i, '').trim().toUpperCase();
    const tagValue = String(tagObj?.value || '').trim().toUpperCase();
    if (!divisionName && !tagValue) continue;

    let score = 0;

    // Exact equality on card name or tag value / card.tag_value
    if (cardNameUpper && (cardNameUpper === divisionName || cardNameUpper === tagValue)) {
      score = 1000 + divisionName.length;
    } else if (cardTagValue && (cardTagValue === divisionName || cardTagValue === tagValue)) {
      score = 1000 + divisionName.length;
    } else if (cardNameUpper && divisionName) {
      // Whole-token containment only (avoid ST matching inside STC via bare includes).
      // Match when card name equals division, or card tokens include the full division
      // as its own token (split on non-alphanumeric).
      const tokens = cardNameUpper.split(/[^A-Z0-9]+/).filter(Boolean);
      if (tokens.includes(divisionName)) {
        score = 100 + divisionName.length;
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { tagName: bamTagName, score };
    }
  }

  return best ? best.tagName : null;
}

/**
 * Build card → BAM tag index with collision-safe matching.
 * Each card binds to at most one tag; if two cards claim the same tag, keep the
 * higher-scoring (exact/longer) match.
 *
 * @param {object[]} cards
 * @param {Map<string, object>} bamTagMap
 * @returns {Map<string, object>} bamTagName → card
 */
function indexCardsByBamTag(cards, bamTagMap) {
  const cardByBamTag = new Map();
  const scoreByTag = new Map();

  for (const card of cards || []) {
    if (card.type === 'GLOBAL' || card.card_type === 'GLOBAL' || card.is_global_card) continue;

    const matchedTag = matchCardToBamTag(card, bamTagMap);
    if (!matchedTag) continue;

    const divisionName = matchedTag.replace(/^BAM:\s*/i, '').trim().toUpperCase();
    const cardNameUpper = String(card.name || '').trim().toUpperCase();
    const score =
      cardNameUpper === divisionName ||
      cardNameUpper === String(bamTagMap.get(matchedTag)?.value || '').trim().toUpperCase()
        ? 1000 + divisionName.length
        : 100 + divisionName.length;

    const prevScore = scoreByTag.get(matchedTag) || 0;
    if (!cardByBamTag.has(matchedTag) || score > prevScore) {
      cardByBamTag.set(matchedTag, card);
      scoreByTag.set(matchedTag, score);
    }
  }

  return cardByBamTag;
}

module.exports = {
  TREND_WINDOW_DAYS,
  computeTrendFromCesTrend,
  resolveLicensedAssetCount,
  resolveTrend14Day,
  buildBusinessContextItem,
  parseTrendPointDate,
  matchCardToBamTag,
  indexCardsByBamTag,
};
