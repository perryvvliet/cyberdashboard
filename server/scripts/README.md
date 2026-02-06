# Daily Cached Data Update

This script updates the cached detailed view data daily to eliminate the flash of mock data when the page loads.

## Setup

### Option 1: Windows Task Scheduler

1. Open Task Scheduler
2. Create Basic Task
3. Set trigger: Daily at midnight (or your preferred time)
4. Action: Start a program
5. Program: `node`
6. Arguments: `c:\Users\pyv\cybersecurity-dashboard\server\scripts\update-cached-data.cjs`
7. Start in: `c:\Users\pyv\cybersecurity-dashboard`

**Note:** Ensure the backend server is running when the task executes.

### Option 2: Manual API Call

Call the endpoint directly:
```bash
curl -X POST http://localhost:3001/api/admin/update-cached-data
```

Or use PowerShell:
```powershell
Invoke-WebRequest -Uri "http://localhost:3001/api/admin/update-cached-data" -Method POST
```

### Option 3: Cron Job (Linux/Mac)

Add to crontab (`crontab -e`):
```
0 0 * * * cd /path/to/cybersecurity-dashboard && node server/scripts/update-cached-data.cjs
```

## How It Works

1. The script calls `/api/admin/update-cached-data`
2. The endpoint fetches live data from Tenable APIs
3. Data is saved to `server/data/cached-detailed-data.json`
4. Frontend loads cached data immediately on page load
5. Frontend then refreshes with latest live data

## Testing

Test the update manually:
```bash
node server/scripts/update-cached-data.cjs
```

Check cached data:
```bash
curl http://localhost:3001/api/detailed-view/cached
```
