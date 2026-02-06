# Industry Benchmarks Data

This file documents how to maintain the historical industry benchmark data for Transportation and Population sectors.

## File: `industry-benchmarks.json`

This file contains real historical CES (Cyber Exposure Score) data for Transportation and Population industry sectors from Tenable.

### Data Structure

```json
{
  "lastUpdated": "2026-01-25T22:00:00.000Z",
  "description": "Historical industry benchmark data for Transportation and Population sectors from Tenable",
  "dataPoints": [
    {
      "date": "YYYY-MM-DD",
      "transportation": 516,
      "population": 483,
      "notes": "Optional notes about this data point"
    }
  ]
}
```

## Screenshots for trend datapoints

To attach **screenshots per trend datapoint** (e.g. for reference or future UI), put them in **`server/data/trend-screenshots/`** with filenames `YYYY-MM-DD.png` (one file per date). See `trend-screenshots/README.md` for details.

## How to Add New Data Points

When you have new screenshots from Tenable showing updated benchmark data:

1. Open `server/data/industry-benchmarks.json`
2. Add a new entry to the `dataPoints` array with:
   - `date`: The date in format "YYYY-MM-DD"
   - `transportation`: The Transportation sector CES score (from Tenable tooltip)
   - `population`: The Population sector CES score (from Tenable tooltip)
   - `notes`: (Optional) Any relevant notes
3. Update the `lastUpdated` field to the current timestamp
4. Save the file
5. Restart the server or it will auto-reload

### Example: Adding data for Jan 25, 2026

If you hover over Jan 25 in Tenable and see:
- Transportation: 450
- Population: 410

Add this to the dataPoints array:

```json
{
  "date": "2026-01-25",
  "transportation": 450,
  "population": 410
}
```

## Data Sources

- Transportation and Population benchmarks come from Tenable's "Cyber Exposure Distribution Trend" chart
- These represent industry-wide CES averages for comparison
- Data points should be added periodically (weekly or bi-weekly recommended)

## Current Data Coverage

- **Start date**: July 27, 2025
- **Latest date**: January 11, 2026
- **Total data points**: 12
- **Frequency**: Approximately bi-weekly

## Dashboard

When you run the scraper (`node server/scripts/update-industry-benchmarks.cjs`) or manually update this file, the cyber dashboard and CES Trend chart use the new data on the **next** page load or API request. No restart is required for the dashboard to reflect updated Transportation/Population values.

## Notes

- If a benchmark value is not available for a date, use `null`
- The system keeps **one data point per day** (deduplicated by date) and at most **1 year** of history
- Old data points (beyond 180 days) are automatically filtered out in the trend display
- Data points must be in chronological order for best performance
