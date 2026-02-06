# Automated Industry Benchmarks Update

This script automatically extracts Transportation and Population benchmark values from the Tenable One portal and updates the `industry-benchmarks.json` file.

## Setup

### 1. Configure Credentials

Add your Tenable login credentials to your `.env.server` file (or environment variables):

```env
TENABLE_USERNAME=your-email@example.com
TENABLE_PASSWORD=your-password
TENABLE_URL=https://cloud.tenable.com
```

**Security Note:** Never commit credentials to git. The `.env.server` file should be in `.gitignore`.

### 2. Configure Tenable Lumin Dashboard

The script reads Transportation and Population from the **Cyber Exposure Score (CES)** widget on the Lumin dashboard. Ensure the dashboard is configured to show the correct industries:

- Log in to Tenable (cloud.tenable.com) with the same user used by the script.
- Go to **Lumin** → dashboard.
- In the CES widget (or dashboard settings), set the industry to **Transportation** (and **Population** as applicable). If the dashboard shows "Technology" or another industry, the script will capture the wrong values.
- Save or leave the dashboard with Transportation and Population visible so the automation sees the right data.

### 3. Install Dependencies

The script uses `puppeteer-core` which is already installed. Make sure Chrome or Edge browser is installed on your system.

### 4. Test the Script

Run the script manually to test:

```bash
node server/scripts/update-industry-benchmarks.cjs
```

The script will:
1. Launch a browser (headless: false by default for debugging)
2. Log into Tenable One
3. Navigate to the Exposure View / Cyber Exposure Distribution Trend chart
4. Extract Transportation and Population values
5. Update `server/data/industry-benchmarks.json`

### 5. Customize for Your Tenable UI

The script includes multiple methods to extract values, but you may need to adjust:

- **Login page selectors**: The script tries common selectors, but Tenable's login page might differ
- **Chart navigation**: The URL path to the Exposure View might vary
- **Value extraction**: The script tries several methods (tooltip, page text, chart data), but you may need to adjust selectors

### 6. Enable Daily Automation

The script is automatically scheduled to run daily at 2 AM when credentials are configured. You can customize the schedule by setting:

```env
BENCHMARKS_UPDATE_CRON=0 2 * * *  # Daily at 2 AM (cron format)
```

### 7. Manual Trigger

You can also trigger the update manually via API:

```bash
POST http://localhost:3001/api/admin/update-industry-benchmarks
```

## Troubleshooting

### Script Fails to Extract Values

If the automated extraction fails:
1. Check the screenshot saved in `server/data/tenable-chart-YYYY-MM-DD.png`
2. Manually extract values from the screenshot
3. Update `industry-benchmarks.json` manually

### Login Issues

- Verify credentials are correct
- Check if Tenable requires MFA (the script doesn't handle MFA yet)
- Ensure the login page structure matches the selectors in the script

### Browser Not Found

Set the `CHROME_PATH` environment variable:

```env
CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
```

## Security Considerations

1. **Credentials**: Store credentials securely in environment variables, never in code
2. **Headless Mode**: For production, set `headless: true` in the script
3. **Access Control**: Consider adding authentication to the `/api/admin/update-industry-benchmarks` endpoint

## Future Enhancements

- Add MFA support
- Add retry logic for failed extractions
- Add email notifications on success/failure
- Support for multiple Tenable accounts
- More robust value extraction methods
