# Cybersecurity Dashboard - Project Summary

**Last Updated:** February 5, 2026  
**Status:** Active Development

## Executive Summary

The Cybersecurity Dashboard is a web-based security operations dashboard that replaces PowerBI for visualizing cybersecurity KPIs. It combines **live data from Tenable.io** (Cyber Exposure Score), **Azure AD** (MFA compliance, groups), and **manual KPIs** into a single view. Key capabilities include:

- **Cyber Exposure Score (CES) trend** with your organization vs. **Transportation** and **Population** industry benchmarks, plotted on 14-day intervals
- **Automated daily capture** of Transportation and Population CES from the Tenable Lumin dashboard (browser automation)
- **Users with MFA** tile (manual/mock data); **click opens the User-MFA app** (standalone app at `User-MFA/`) for Azure AD groups and MFA details
- **10+ KPI cards** (gauges, donuts, tables), threat intel, VPR, business context, and manual data entry
- **Backend API** (Express) for Tenable, Microsoft Graph, caching, weekly reports, and industry-benchmark automation

**Run locally:** `npm run dev:all` (frontend + backend). **Open the app at http://localhost:5173** (Vite). API: http://localhost:3001; opening 3001 in a browser shows a short “open correct URL” page instead of a blank screen.

---

## Overview

The Cybersecurity Dashboard is a modern, interactive web application built to replace traditional PowerBI dashboards. It provides real-time visualization of cybersecurity KPIs, integrates with Azure AD for user authentication and MFA compliance tracking, integrates with Tenable.io for CES and industry benchmarks, and supports both automated data sources and manual data entry.

## Key Features

### 1. Main Dashboard (`/`)
- **10 KPI Cards** displaying critical cybersecurity metrics:
  - Cyber Exposure Score (gauge)
  - Defender 365 Secure Score (gauge)
  - External Attack Surface (number)
  - External Threat Intel (list)
  - Patch Tuesday Compliance (donut)
  - Backup Success Rate (donut)
  - Users with MFA (donut) - **Clickable: opens User-MFA app** (manual/mock data on dashboard)
  - Cybersecurity Awareness Training (donut)
  - Sea Personnel Training (donut)
- **Responsive 5-column grid layout**
- **Real-time data** from Azure AD, Tenable.io, and other sources
- **Manual data entry** interface for updating KPIs

### 2. User-MFA App (standalone)
- MFA details (Azure AD groups, persona breakdown, mitigations) live in the **User-MFA** app (`User-MFA/` in this repo).
- The dashboard "Users with MFA" tile opens the User-MFA app in a new tab (configurable via `VITE_USER_MFA_APP_URL`, default http://localhost:5174).
- See `User-MFA/README.md` and `docs/mfa-api-permissions.md` for setup.

### 3. Cyber Exposure Score (CES) Trend
- **Tenable Cyber Exposure Score Trend** line chart: SNL (You), Transportation, and Population over time
- **14-day interval** for historical points; latest point is today’s data from Tenable
- **Industry benchmarks** (Transportation, Population) stored in `server/data/industry-benchmarks.json` and combined with CES history
- **Automated daily capture**: Puppeteer script logs into Tenable Lumin, reads CES widget values (Transportation, Population), and updates `industry-benchmarks.json`; scheduled daily at 2 AM (configurable via cron)
- **History rule**: When updating today’s entry, the script keeps the **lowest** value per day (best CES for that day)

### 4. Other Detailed Views
- Vulnerability Priority Rating (VPR) table
- Patch Tuesday compliance details
- Training completion tracking

## Technical Architecture

### Frontend
- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite
- **Routing**: React Router DOM
- **Charts**: Chart.js with react-chartjs-2
- **Styling**: CSS with CSS Variables
- **State Management**: React Hooks (useState, useEffect)

### Backend
- **Runtime**: Node.js with Express.js
- **API Proxy**: Secure server-side proxy for Microsoft Graph API
- **Authentication**: Azure AD Client Credentials Flow
- **Caching**: File-based JSON cache (`cached-dashboard-data.json`, CES history, industry benchmarks)
- **Data Storage**: JSON files for manual data, CES history (`ces-history.json`), industry benchmarks (`industry-benchmarks.json`), and cached API responses
- **Automation**: `node-cron` for weekly reports and daily industry-benchmark updates; Puppeteer script for Tenable Lumin scraping

### External Integrations
- **Microsoft Graph API**: Defender 365 Secure Score (MFA details are in User-MFA app)
- **Tenable.io API**: Cyber Exposure Score, vulnerability data
- **Azure Static Web Apps**: Deployment platform

## Project Structure

```
cybersecurity-dashboard/
├── src/
│   ├── components/
│   │   ├── KPICard/              # Reusable KPI card components
│   │   ├── ThreatIntelList/     # Threat intelligence display
│   │   ├── CyberExposureGauge/   # CES gauge visualization
│   │   ├── VulnerabilityTable/  # VPR table
│   │   └── shared/
│   │       ├── PageHeader.tsx    # Reusable page header component
│   │       ├── PageHeader.css    # Header styling
│   │       └── StoltNielsenLogo.tsx # Company logo component
│   ├── pages/
│   │   ├── Dashboard.tsx         # Main dashboard page (with ↻ Refresh)
│   │   └── DetailedView.tsx       # CES trend, VPR, business context
│   ├── ErrorBoundary.tsx         # Catches render errors (shows message instead of blank)
│   ├── services/
│   │   ├── datalakeService.ts    # API service layer
│   │   ├── tenableService.ts     # Tenable.io integration
│   │   └── microsoftGraphService.ts # MS Graph integration
│   ├── types/
│   │   └── dashboard.types.ts    # TypeScript type definitions
│   ├── utils/
│   │   ├── dateUtils.ts          # Date formatting utilities
│   │   ├── cacheSettings.ts      # Cache TTL configuration
│   │   └── chartHelpers.ts       # Chart utility functions
│   └── hooks/
│       └── useDashboardData.ts   # Data fetching hooks
├── server/
│   ├── index.cjs                 # Express.js backend server
│   └── data/
│       ├── manual-kpi-data.json  # Manual KPI data
│       ├── ces-history.json      # CES historical data
│       ├── industry-benchmarks.json  # Transportation/Population benchmarks
│       ├── trend-screenshots/    # Per-datapoint screenshots (YYYY-MM-DD.png)
│       ├── cached-dashboard-data.json
│       └── cached-detailed-data.json
├── docs/
│   ├── PROJECT_SUMMARY.md        # This file
│   ├── mfa-api-permissions.md    # MFA API setup guide
│   ├── development-notes.md     # Development documentation
│   └── patch-tuesday-implementation.md
└── package.json
```

## MFA (Users with MFA tile)

The dashboard shows a **Users with MFA** tile with manual/mock data. **Clicking the tile opens the User-MFA app** (standalone app in `User-MFA/`) in a new tab. The User-MFA app provides Azure AD groups, MFA status by persona, and mitigations. See `User-MFA/README.md` and `docs/mfa-api-permissions.md` for setup.

## Configuration Requirements

### Environment Variables

**Backend** (`.env.server` or environment):
```bash
AZURE_TENANT_ID=your-tenant-id
AZURE_CLIENT_ID=your-client-id
AZURE_CLIENT_SECRET=your-client-secret
```

**Frontend** (`.env.development`):
```bash
VITE_API_BASE_URL=/api
VITE_USE_MOCK_DATA=false
```

### Azure AD App Registration Permissions

Required Microsoft Graph API permissions (Application permissions):
- `GroupMember.Read.All` - Read group memberships
- `User.Read.All` - Read user profiles
- `UserAuthenticationMethod.Read.All` - Read MFA enrollment status

See `docs/mfa-api-permissions.md` for detailed setup instructions.

## Recent Changes (February 5, 2026)

### Dashboard & Frontend
- ✅ **Refresh button** on main dashboard header: clears localStorage cache and refetches Cyber Exposure Score and Defender scores (useful when Transportation/Population or other CES data should update immediately).
- ✅ **Error boundary** (`src/ErrorBoundary.tsx`): wraps the app so React render errors show a message instead of a blank page; fixed missing `handleRefresh` callback that had caused a blank dashboard.
- ✅ **Backend GET /** on port 3001: returns a small HTML page with a link to http://localhost:5173 so users who open the API port by mistake see guidance instead of a blank or error page.

### CES & Industry Benchmarks
- ✅ **Dynamic Transportation/Population**: main dashboard and trend use `getLatestIndustryBenchmark()` from `server/data/industry-benchmarks.json`; fallback 516/483 only when file is missing or has no valid point.
- ✅ **Backend logging** for industry benchmarks: logs resolved path, dataPoints count, and whether latest benchmark or fallback is used (`[industry-benchmarks]` in server console).
- ✅ **Trend datapoint screenshots**: new folder `server/data/trend-screenshots/` for per-datapoint screenshots; naming `YYYY-MM-DD.png` to match trend dateKey. See `server/data/trend-screenshots/README.md` and `server/data/README-industry-benchmarks.md`.

## Recent Changes (February 2, 2026)

### Patch Tuesday Improvements
- ✅ Future-proof Patch Tuesday logic: Shows previous month's data before the 2nd Tuesday, current month's data on/after 2nd Tuesday
- ✅ Fixed manual data not overwriting live API data for Patch Tuesday percentage
- ✅ Added `getPatchTuesdayPeriod()` function in `server/index.cjs` for dynamic month calculation

### Dashboard Caching
- ✅ Added client-side localStorage caching for Cyber Exposure Score and Defender 365 Score
- ✅ Cache uses same configurable TTL as DetailedView (default 2 hours)
- ✅ Cache displays "Cached X ago (TTL: Y)" in KPI card subtitles

### Configurable Cache Settings
- ✅ Added cache TTL configuration in Manual Data Entry modal
- ✅ Quick preset buttons (30 min, 1 hour, 2 hours, 4 hours, 8 hours)
- ✅ Settings stored in localStorage and shared between Dashboard and DetailedView

### Reusable PageHeader Component
- ✅ Created `src/components/shared/PageHeader.tsx` for consistent headers
- ✅ Added `src/components/shared/PageHeader.css` with responsive styling
- ✅ Updated Dashboard, DetailedView, and MFADetailedView to use PageHeader
- ✅ Headers now have consistent `min-height: 80px`

### Cache Refresh Improvements
- ✅ "Force Refresh Cache from Tenable Now" button now clears both Dashboard and DetailedView localStorage caches
- ✅ Page auto-reloads after cache refresh to show fresh data

### Code Efficiency Improvements
- ✅ Consolidated API calls using `Promise.all`/`Promise.allSettled`
- ✅ Added `AbortController` for proper cleanup on component unmount
- ✅ Created shared utilities: `src/utils/dateUtils.ts`, `src/utils/cacheSettings.ts`
- ✅ Memoization in TrendChart for derived values and chart data
- ✅ Moved pure functions outside components (e.g., `generateArc` in CyberExposureGauge)

---

## Recent Changes (January 28, 2026)

### CES Trend & Industry Benchmarks
- ✅ CES trend chart with Transportation and Population industry benchmarks (14-day intervals)
- ✅ Industry benchmarks automation: Puppeteer script logs into Tenable Lumin and extracts Transportation/Population from CES widget
- ✅ Daily cron job (2 AM) for industry-benchmark updates when Tenable credentials are set
- ✅ API endpoint `POST /api/admin/update-industry-benchmarks` to trigger benchmark update manually
- ✅ “Number before label” extraction so CES widget values (e.g. 482 Transportation, 444 Population) are read correctly
- ✅ When updating today’s entry, keep **lowest** value per day for history
- ✅ Lumin dashboard must be configured to show **Transportation** (and Population) in Tenable; see `server/scripts/README-industry-benchmarks-automation.md`

## Recent Changes (January 26, 2026)

### MFA Detailed Page Implementation
- ✅ Created `/mfa-details` route and page component
- ✅ Implemented Azure AD group fetching by ID
- ✅ Added persona-based grouping logic
- ✅ Created group verification table with member counts
- ✅ Implemented caching system for performance
- ✅ Added fuzzy matching for unassigned groups
- ✅ Fixed data normalization issues with cached data
- ✅ Improved error handling and user feedback

### UI Improvements
- ✅ Compact table layout fitting on one page
- ✅ Two-column layout (Personas, Dynamic Group, Members)
- ✅ Button alignment with column headers
- ✅ Summary section at bottom
- ✅ Responsive font sizes and spacing

### Bug Fixes
- ✅ Fixed "not found" labels appearing incorrectly
- ✅ Fixed data normalization for cached groups
- ✅ Improved error handling for missing properties
- ✅ Fixed group name display from Azure AD

## Known Issues & Future Work

### Plan (short-term)
- **CES trend**: Use `server/data/trend-screenshots/` for per-datapoint screenshots (see README there); optional: expose screenshots in UI (e.g. tooltip/popup on chart point).
- **Dashboard/API**: Keep using http://localhost:5173 for the app; backend GET / on 3001 guides users to the correct URL.
- **Industry benchmarks**: Run `POST /api/admin/update-industry-benchmarks` or scheduled job to refresh Transportation/Population; check server logs for `[industry-benchmarks]` if values look stale.

### Pending Features
- [ ] Implement full MFA persona breakdown table (currently shows groups verification only)
- [ ] Add "last week" historical data for VPR table
- [ ] Implement Cybersecurity Awareness Training detailed page (XLS upload)
- [ ] Implement "Historical Trend for BAM Tags" (14-day CES trend)
- [ ] Add location-based filtering for "Shared accounts SSF" persona
- [ ] Add user-level table in MFA detailed view
- [ ] Industry benchmarks: MFA support in Tenable automation; optional auth for `/api/admin/update-industry-benchmarks`
- [ ] Optional: serve or display trend-screenshots in CES trend chart (e.g. on point hover/click)

### Technical Debt
- [x] Extracted reusable PageHeader component for consistent headers
- [x] Created shared utility modules (dateUtils, cacheSettings)
- [x] Moved pure functions outside components for better performance
- [ ] Improve error handling for Graph API rate limits
- [ ] Add retry logic for failed API calls
- [ ] Implement incremental cache updates
- [ ] Add unit tests for persona grouping logic
- [ ] Add integration tests for API endpoints

### Performance Optimizations
- [x] Client-side localStorage caching for Dashboard and DetailedView
- [x] Configurable cache TTL with UI controls
- [x] Consolidated API calls using Promise.all/Promise.allSettled
- [x] Memoization for expensive calculations (TrendChart)
- [x] AbortController for cleanup on unmount
- [ ] Implement pagination for large user lists
- [ ] Add background refresh for cache
- [ ] Optimize Graph API batch requests
- [ ] Add request deduplication

## Development Workflow

### Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start both frontend and backend** (recommended):
   ```bash
   npm run dev:all
   ```
   - Frontend: http://localhost:5173 (or 5174 if 5173 is in use)
   - Backend API: http://localhost:3001
   - For MFA details: run the **User-MFA** app separately (see `User-MFA/README.md`).

3. **Or run separately**:
   - Backend: `npm run server` (or `node server/index.cjs`)
   - Frontend: `npm run dev` (separate terminal)

4. **Access dashboard**: http://localhost:5173 (or the port Vite reports)

### Testing MFA Features

1. Run the **User-MFA** app (see `User-MFA/README.md`).
2. Ensure Azure AD credentials are configured in User-MFA backend.
3. From the dashboard, click "Users with MFA" to open User-MFA in a new tab.
4. In User-MFA, click "Refresh Groups" and "Load Full MFA Data" as needed.

### Debugging

- **Backend logs**: Check server console for API errors
- **Frontend errors**: Check browser console
- **Cache issues**: Delete `server/data/mfa-groups.json` and refresh
- **API errors**: Verify permissions in Azure Portal

## Deployment

### Azure Static Web Apps

1. Frontend builds automatically on push to main branch
2. Backend API runs as Azure Function or separate Node.js service
3. Environment variables configured in Azure Portal
4. Static assets served from CDN

### Environment Setup

- Production: Configured in Azure Portal
- Development: Use `.env.development` and `.env.server`
- Never commit credentials to git

## Documentation

- **This Summary**: `docs/PROJECT_SUMMARY.md`
- **API Permissions**: `docs/mfa-api-permissions.md`
- **Development Notes**: `docs/development-notes.md`
- **Patch Tuesday**: `docs/patch-tuesday-implementation.md`
- **Industry Benchmarks Automation**: `server/scripts/README-industry-benchmarks-automation.md`, `server/scripts/SETUP-INSTRUCTIONS.md`
- **Trend datapoint screenshots**: `server/data/trend-screenshots/README.md`

## Support & Maintenance

### Common Issues

1. **Blank page**: Open **http://localhost:5173** (frontend). Opening http://localhost:3001 shows the API “open correct URL” page, not the app.
2. **MFA details / groups**: Use the **User-MFA** app (see `User-MFA/README.md`). For "Failed to load groups" or "(not found)", check User-MFA backend Azure AD credentials and permissions.
3. **Groups showing "(not found)"**: In User-MFA, refresh groups or check group IDs
5. **CES Transportation/Population not updating**: Use the dashboard **↻ Refresh** button to clear cache and refetch; ensure backend has restarted so it reads `server/data/industry-benchmarks.json`. Check server console for `[industry-benchmarks]` logs.
6. **Frontend error (e.g. "Something went wrong")**: Check browser console; the error boundary shows the message on the page.

### Contact

For issues or questions, check:
- Server logs for backend errors
- Browser console for frontend errors
- Azure Portal for API permission status

---

**Note**: This is a living document. Update as features are added or changed.
