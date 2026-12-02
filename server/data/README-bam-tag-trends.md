# BAM Tag 14-Day Trends

This file documents how to maintain the 14-day CES trend data for BAM (Business Asset Management) tags.

## File: `bam-tag-trends.json`

This file contains the 14-day CES trend values for each BAM tag, extracted from Tenable's "Cyber Exposure Score by Business Context/Tag" table.

### Data Structure

```json
{
  "lastUpdated": "2026-01-26T05:54:35.000Z",
  "description": "14-day CES trend data for BAM tags from Tenable",
  "trends": {
    "BAM: BT": {
      "trend14Day": 27,
      "trendDirection": "down",
      "currentCES": 248,
      "licensedAssets": 201
    }
  }
}
```

## How to Update Trend Data

When you have a new screenshot from Tenable showing updated trends:

**Column order warning (common mix-up):** Tenable UI columns are
`Tags | CES | Licensed Assets | 14 DAY CES TREND`.
Do **not** map by position into older dashboard layouts that showed Trend before
Licensed Assets — that swap put trend magnitudes into `licensedAssets`.

1. Open `server/data/bam-tag-trends.json`
2. For each BAM tag, update by **column name** (not position):
   - `trend14Day`: The numeric value shown in the "14 DAY CES TREND" column
   - `trendDirection`: Either "up" (↑) or "down" (↓) based on the arrow
   - `currentCES`: Current CES score (for reference)
   - `licensedAssets`: Number from the "Licensed Assets" column (for reference / fallback only)
3. Update the `lastUpdated` timestamp
4. Save the file
5. Restart the server or it will auto-reload
6. Run the cache update: `POST http://localhost:3001/api/admin/update-cached-data`

Live `/api/exposure/by-tag` now prefers workbench licensed-asset counts and live
`ces_trend` deltas; stored `licensedAssets` / `trend14Day` are fallbacks only.

### Example Update for Jan 26, 2026

From Tenable screenshot:
- **BAM: BT**: CES 248, Trend ↓ 27, Assets 201

Update in JSON:
```json
"BAM: BT": {
  "trend14Day": 27,
  "trendDirection": "down",
  "currentCES": 248,
  "licensedAssets": 201
}
```

## Trend Direction Mapping

- ↓ (red arrow pointing down) = `"down"` - CES decreased (improvement)
- ↑ (red arrow pointing up) = `"up"` - CES increased (worsening)

**Note**: In cybersecurity, a lower CES is better, so:
- "down" trend = positive (lower exposure risk)
- "up" trend = negative (higher exposure risk)

## Data Sources

- Trends come from Tenable's "Cyber Exposure Score by Business Context/Tag" table
- Located in: Tenable One > Dashboards > Lumin > "Cyber Exposure Distribution Trend"
- The "14 DAY CES TREND" column shows the change in CES over the past 14 days

## Current Data (as of Jan 26, 2026)

| Tag | Current CES | 14-Day Trend | Direction | Assets |
|-----|-------------|--------------|-----------|---------|
| BAM: BT | 248 | 27 | ↓ down | 201 |
| BAM: CORP | 247 | 16 | ↑ up | 10 |
| BAM: SHVN | 292 | 61 | ↓ down | 46 |
| BAM: ST | 307 | 14 | ↓ down | 21 |
| BAM: STC | 437 | 30 | ↓ down | 28 |
| BAM: SSF | 505 | 59 | ↓ down | 13 |
| BAM: TCS | 291 | 14 | ↑ up | 59 |

## Maintenance Schedule

**Recommended frequency**: Weekly or bi-weekly updates

This aligns with the 14-day trend window - updating weekly ensures you always have current trend data without too frequent updates.

## Automation Potential

Currently, this data must be manually extracted from Tenable's UI since:
- Tenable's API doesn't provide historical CES data per tag
- The trend calculation requires 14 days of historical data per tag
- Tenable only exposes this in their dashboard UI

**Future enhancement**: Consider implementing:
1. Daily CES recording per BAM tag (store in `bam-tag-history.json`)
2. Automatic 14-day trend calculation from stored history
3. Eliminates need for manual screenshot extraction

## Troubleshooting

### Trends showing as "0" on frontend
1. Check if `bam-tag-trends.json` exists in `server/data/`
2. Verify JSON format is valid
3. Check tag names match exactly (case-sensitive: "BAM: BT" not "BAM:BT")
4. Restart server to reload data
5. Update cached data via admin endpoint

### Mismatched values
- Ensure tag names in JSON exactly match API responses
- Tag format: "BAM: {DIVISION}" with space after colon
- Check for special characters (TCSFLEET vs TCS-FLEET)

### Missing tags
- Add new BAM tags as they're created in Tenable
- Use same structure as existing tags
- Set trend to 0 if no historical data available

## Related Files

- `server/data/industry-benchmarks.json` - Transportation/Population trend data
- `server/data/ces-history.json` - Your organization's CES history
- `server/data/cached-detailed-data.json` - Cached data served to frontend

## Code References

Backend functions:
- `loadBamTagTrends()` - Loads trend data from file
- `getBamTagTrend(tagName, trendsData)` - Gets trend for specific tag
- `/api/exposure/by-tag` endpoint - Uses trend data when building response

Frontend display:
- `BusinessContextTable` component - Displays trend with arrow indicators
- Trend colors: up (red), down (green)

---

**File Location**: `server/data/bam-tag-trends.json`  
**Last Updated**: January 26, 2026  
**Update Frequency**: Weekly/Bi-weekly
