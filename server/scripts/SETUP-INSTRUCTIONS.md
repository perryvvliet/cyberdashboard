# Industry Benchmarks Automation Setup

## Quick Start

1. **Add credentials to `.env.server`**:
   ```env
   TENABLE_USERNAME=your-email@example.com
   TENABLE_PASSWORD=your-password
   ```

2. **Test the script**:
   ```bash
   # Test mode (no login, just navigation)
   node server/scripts/update-industry-benchmarks.cjs --test
   
   # Full automation (with login)
   node server/scripts/update-industry-benchmarks.cjs
   ```

3. **Or trigger via API** (after server restart):
   ```bash
   POST http://localhost:3001/api/admin/update-industry-benchmarks
   ```

## What the Script Does

1. Launches Chrome/Edge browser
2. Logs into Tenable One portal
3. Navigates to: `https://cloud.tenable.com/tio/app.html#/lumin/dashboard?...`
4. Waits for the Cyber Exposure Distribution Trend chart to load
5. Extracts Transportation and Population values using multiple methods:
   - Method 1: Page text extraction
   - Method 2: UI element search
   - Method 3: Chart tooltip (on hover)
   - Method 4: Chart.js data access
6. Updates `server/data/industry-benchmarks.json` with today's values

## Daily Automation

The script is automatically scheduled to run daily at 2 AM when credentials are configured.

To customize the schedule, set in `.env.server`:
```env
BENCHMARKS_UPDATE_CRON=0 2 * * *  # Daily at 2 AM (cron format)
```

## Troubleshooting

### Script Can't Find Values

If automated extraction fails:
1. Check the screenshot saved in `server/data/tenable-chart-YYYY-MM-DD.png`
2. Manually extract values from the screenshot
3. Update `industry-benchmarks.json` manually

### Login Issues

- Verify credentials are correct
- Check if Tenable requires MFA (script doesn't handle MFA yet)
- The script will save a screenshot if login fails

### Browser Not Found

Set `CHROME_PATH` in `.env.server`:
```env
CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
```

## Security

- Never commit `.env.server` to git
- Credentials are stored in environment variables only
- For production, set `headless: true` in the script
