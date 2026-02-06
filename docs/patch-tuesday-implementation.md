# Patch Tuesday KPI Implementation

## Overview

The Patch Tuesday KPI has been fully integrated with the Tenable.io API to automatically calculate completion percentage based on real vulnerability data. The implementation queries Tenable for vulnerabilities matching Patch Tuesday filters and calculates the percentage of fixed vs. total findings.

## Implementation Date

January 26, 2026

## Features

### 1. Automatic Calculation from Tenable API

- **Real-time Data**: Fetches live vulnerability data from Tenable.io
- **Dynamic Month Detection**: Automatically detects current month and year
- **Future-Proof**: Works automatically for all future months without code changes

### 2. Filter Criteria

The implementation matches the exact filters used in Tenable Remediation Projects:

- **Plugin Name**: `* (Month Year)` - e.g., `* (January 2026)`
- **Risk Modified**: Not equal to `Accepted`
- **Severity**: Not equal to `Info`
- **State**: Not equal to `Fixed` (for not-fixed count)
- **Plugin Family**: Not equal to `Misc.` (Family ID: 23)

### 3. Calculation Logic

```
Total Findings = Fixed + Not Fixed
Completion % = (Fixed / Total) × 100

Where:
- Fixed = Vulnerabilities with state = Fixed
- Not Fixed = Vulnerabilities with state != Fixed (includes Active, Resurfaced, New)
- Resurfaced findings are included in Not Fixed count
```

### 4. Date Range

- **Start Date**: 2nd Tuesday of the current month (Patch Tuesday)
- **End Date**: Day before the 2nd Tuesday of the next month

## Technical Implementation

### Backend (`server/index.cjs`)

**Endpoint**: `GET /api/patch-tuesday`

**Key Functions**:
- `getSecondTuesday(year, month)`: Calculates the 2nd Tuesday of any given month/year
- Queries Tenable workbenches API with multiple filter combinations
- Handles pattern matching fallbacks (tries `eq` operator first, falls back to `match`)

**Response Structure**:
```json
{
  "success": true,
  "data": {
    "month": "January",
    "year": 2026,
    "startDate": "2026-01-12",
    "endDate": "2026-02-08",
    "pluginPattern": "* (January 2026)",
    "totalVulnerabilities": 1324,
    "fixedVulnerabilities": 1288,
    "notFixedVulnerabilities": 36,
    "resurfacedVulnerabilities": 0,
    "percentage": 97,
    "totalPlugins": 9,
    "notFixedPlugins": 9
  }
}
```

### Frontend (`src/pages/Dashboard.tsx`)

**Data Flow**:
1. Loads manual data on mount (fallback)
2. Fetches API data from `/api/patch-tuesday`
3. API data **always overrides** manual data when available
4. Displays "Live from Tenable.io" subtitle when API data is present

**Display Components**:
- Donut chart showing completion percentage
- SLA indicator (100%)
- Totals display:
  - Total vulnerabilities
  - Fixed vulnerabilities
  - Not Fixed vulnerabilities

### Type Definitions (`src/types/dashboard.types.ts`)

```typescript
export interface PatchTuesday {
  percentage: number;
  sla: number;
  month: string;
  totalVulnerabilities?: number;
  fixedVulnerabilities?: number;
  notFixedVulnerabilities?: number;
}
```

## User Interface

### Tile Display

**Title**: `Patch Tuesday {Month}` (e.g., "Patch Tuesday January")

**Subtitle**: "Live from Tenable.io" (only shown when API data is available)

**Content**:
- Donut chart with completion percentage
- SLA = 100% indicator
- Totals (below SLA):
  - **Total**: X vulnerabilities
  - **Fixed**: X vulnerabilities
  - **Not Fixed**: X vulnerabilities

### Visual Indicators

- **Green**: Completion ≥ 100% (SLA met)
- **Yellow**: Completion 50-99% (in progress)
- **Red**: Completion < 50% (needs attention)

## Future-Proofing

### Automatic Month/Year Detection

The implementation uses JavaScript's `Date` object to automatically determine:
- Current month name (January, February, March, etc.)
- Current year (2026, 2027, etc.)

### Year Rollover Handling

The code correctly handles year transitions:
- December 2026 → January 2027
- Properly calculates next month's year when needed

### Plugin Name Pattern

The system constructs plugin name patterns dynamically:
- January 2026: `* (January 2026)`
- February 2026: `* (February 2026)`
- March 2026: `* (March 2026)`
- etc.

**Note**: This assumes Tenable continues using the `* (Month Year)` naming convention for Patch Tuesday plugins.

## Error Handling

### Fallback Behavior

1. **API Success**: Uses calculated percentage from Tenable
2. **API Failure**: Falls back to manual data (if available)
3. **No Data**: Shows mock/default data

### Pattern Matching Fallbacks

The implementation tries multiple approaches to find matching plugins:
1. `eq` operator with `* (Month Year)` pattern
2. `match` operator with `(Month Year)` pattern (without leading wildcard)
3. `match` operator with simpler patterns if needed

## Resurfaced Findings

Resurfaced vulnerabilities are:
- **Included** in the "Not Fixed" count
- **Tracked separately** for visibility (`resurfacedVulnerabilities` field)
- **Accounted for** in completion percentage calculation

Currently, resurfaced count is 0, but the system is ready to handle future resurfaced findings.

## API Integration Details

### Tenable Workbenches API

**Endpoint**: `/workbenches/vulnerabilities`

**Query Parameters**:
- `filter.0.filter=plugin.name`
- `filter.0.quality=match` (or `eq`)
- `filter.0.value=* (January 2026)`
- `filter.1.filter=modification`
- `filter.1.quality=neq`
- `filter.1.value=Accepted`
- `filter.2.filter=severity`
- `filter.2.quality=neq`
- `filter.2.value=Info`
- `filter.3.filter=plugin.family_id`
- `filter.3.quality=neq`
- `filter.3.value=23`
- `filter.4.filter=tracking.state` (for state filtering)
- `filter.search_type=and`

## Testing

### Expected Results (January 2026)

- **Total**: ~1215-1324 vulnerabilities
- **Fixed**: ~1179-1288 vulnerabilities
- **Not Fixed**: ~36 vulnerabilities
- **Completion**: ~97%

*Note: Actual numbers may vary slightly due to timing and ongoing remediation efforts.*

## Manual Override

While the system prioritizes API data, manual data entry is still available:
- Accessible via "Edit Manual Data" button
- Used as fallback when API is unavailable
- Stored in `server/data/manual-kpi-data.json`

## Files Modified

### Backend
- `server/index.cjs`: Added `/api/patch-tuesday` endpoint

### Frontend
- `src/pages/Dashboard.tsx`: Added API integration and display logic
- `src/services/datalakeService.ts`: Updated `getPatchTuesday()` function
- `src/types/dashboard.types.ts`: Extended `PatchTuesday` interface

## Related Documentation

- See `server/data/README-*.md` files for data file documentation
- See `CHANGELOG.md` for version history

## Maintenance Notes

### Monthly Verification

It's recommended to verify the calculation each month:
1. Check that plugin names match the expected pattern
2. Verify the 2nd Tuesday date calculation is correct
3. Confirm filter criteria match Tenable Remediation Project settings

### Troubleshooting

If the API returns 0 results:
1. Check Tenable plugin naming convention hasn't changed
2. Verify API credentials are valid
3. Check server logs for detailed error messages
4. Verify filter syntax matches Tenable API requirements

## Future Enhancements

Potential improvements:
- Historical trend tracking for Patch Tuesday completion
- Comparison with previous months
- Alert notifications when completion drops below threshold
- Detailed breakdown by severity or plugin family
