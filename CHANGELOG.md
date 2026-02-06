# Changelog

All notable changes to the Cybersecurity Dashboard project.

## [2026-01-28] - CES Trend, Industry Benchmarks Automation & Project Summary

### Added
- **Cyber Exposure Score (CES) Trend** with industry benchmarks
  - Line chart (Tenable Cyber Exposure Score Trend) showing SNL (You), Transportation, and Population over time
  - Historical data on 14-day intervals; latest point is today’s data from Tenable
  - Industry benchmarks (Transportation, Population) in `server/data/industry-benchmarks.json` merged with CES history for the trend API
- **Industry benchmarks automation**
  - Puppeteer script `server/scripts/update-industry-benchmarks.cjs`: logs into Tenable Lumin, navigates to CES dashboard, extracts Transportation and Population from the CES widget, updates `industry-benchmarks.json`
  - Extraction uses “number before label” pattern (e.g. `482 Transportation`, `444 Population`) for reliability
  - Daily cron job (2 AM) when `TENABLE_USERNAME` / `TENABLE_PASSWORD` are set in `.env.server`
  - Manual trigger: `POST /api/admin/update-industry-benchmarks`
  - When updating today’s entry, keeps **lowest** value per day for history
- **Documentation**
  - `server/scripts/README-industry-benchmarks-automation.md` – automation setup and troubleshooting
  - `server/scripts/SETUP-INSTRUCTIONS.md` – quick setup for credentials and test/run
  - Lumin dashboard must be configured in Tenable to show **Transportation** (and Population); automation reads from the CES widget on that URL

### Changed
- **Project summary** (`docs/PROJECT_SUMMARY.md`)
  - Executive summary at top: overview, CES trend, Tenable automation, MFA, KPIs, run instructions (`npm run dev:all`, ports)
  - New “CES Trend & Industry Benchmarks” feature section
  - Backend section updated with automation, `industry-benchmarks.json`, `ces-history.json`
  - “Running locally” updated to recommend `npm run dev:all` and document frontend/API ports
  - Recent changes (Jan 28) and documentation links for industry benchmarks
- **README.md**
  - Short summary paragraph with main features and link to `docs/PROJECT_SUMMARY.md`

### Fixed
- CES trend: 14-day interval filtering so only Jan 11 then Jan 28 (no extra daily points like Jan 26/27) when cutoff is Jan 25
- Industry benchmark lookup: `getIndustryBenchmark` uses nearest date when exact date is missing so Transportation/Population lines are not broken
- Extraction logic: re-apply “number before label” after other methods so CES widget values (482, 444) always win; allow overwriting from other extraction steps (data changes frequently)

### Files Modified / Added
- `server/scripts/update-industry-benchmarks.cjs` – automation script (login, Lumin URL, extraction, save, lowest-per-day)
- `server/index.cjs` – trend filtering, `getIndustryBenchmark`, cron for benchmarks, `POST /api/admin/update-industry-benchmarks`
- `server/data/industry-benchmarks.json` – structure and today’s values
- `server/data/ces-history.json` – combined with industry benchmarks for trend
- `docs/PROJECT_SUMMARY.md` – executive summary, CES/benchmarks section, recent changes, run instructions
- `README.md` – summary paragraph and link to project summary
- `server/scripts/README-industry-benchmarks-automation.md`, `server/scripts/SETUP-INSTRUCTIONS.md` – new

---

## [2026-01-23] - Dashboard Layout Redesign

### Changed
- **New Grid Layout**: Restructured from 2 rows of 5 cards to optimized 5-column layout
  - **Top Row (4 cards)**: Cyber Exposure Score, Defender 365 Secure Score, External Attack Surface, External Threat Intel (spans 2 columns)
  - **Bottom Row (5 donuts)**: Patch Tuesday, Backup Success, Users with MFA, Cybersecurity Awareness Training, Sea Personnel Training

- **External Threat Intel Card**: Now spans 2 columns with larger text for better readability
  - Added `size` prop to `ThreatIntelList` component ('normal' | 'large')
  - Added `.threat-table-large` CSS styles
  - Added `.kpi-card-wide` class for grid spanning

- **Donut Chart Visibility Improvements**: Fixed near-100% values appearing as complete circles
  - Values 95-99% now show proportional visible gaps (99% = small gap, 95% = larger gap)
  - Changed background circle to darker gray (`#d1d5db`) for better contrast
  - Changed stroke linecap from 'round' to 'butt' for cleaner gap edges

- **Bottom Row Reordering**: Cards arranged in new order per business priority

### Removed
- **Assets Inventoried KPI Card**: Removed from dashboard

### Files Modified
- `src/pages/Dashboard.tsx` - Card order, layout structure, wide card class
- `src/pages/Dashboard.css` - 5-column grid, `.kpi-card-wide` spanning class, responsive breakpoints
- `src/components/KPICard/DonutChart.tsx` - Gap visibility logic for near-100% values
- `src/components/ThreatIntelList/ThreatIntelList.tsx` - Added `size` prop
- `src/components/ThreatIntelList/ThreatIntelList.css` - Large text variant styles

### Backups Created
- `backup/Dashboard.tsx.bak`
- `backup/Dashboard.css.bak`
- `backup/ThreatIntelList.tsx.bak`
- `backup/ThreatIntelList.css.bak`

---

## [2026-01-23] - API Integrations & UI Refinements (Morning Session)

### Added
- **Tenable.io API Integration** (KPI Card 2 - Cyber Exposure Score)
  - Created `src/services/tenableService.ts` for Tenable API calls
  - Added `/api/cyber-exposure` endpoint in `server/index.cjs`
  - Connects to Tenable One Exposure View API (`/api/v1/t1/exposure-view/cards`)
  - Fetches Global Exposure Card with CES score, grade, and trend data
  - Added debug endpoints: `/api/debug/tenable`, `/api/debug/tenable-cards`, `/api/debug/tenable-endpoints`
  
- **Microsoft Graph API Integration** (KPI Card 3 - Defender 365 Secure Score)
  - Already had `src/services/microsoftGraphService.ts`
  - Backend proxy at `/api/defender-score`
  - Fetches Secure Score with comparison data

- **Environment Configuration**
  - Added Tenable credentials to `.env.server`:
    - `TENABLE_ACCESS_KEY`
    - `TENABLE_SECRET_KEY`
    - `TENABLE_API_URL`

### Changed
- **Dashboard.tsx**: Added `useEffect` hooks to fetch live data for:
  - Cyber Exposure Score (from Tenable)
  - Defender 365 Secure Score (from Microsoft Graph)
- **KPI Cards 4 & 5**: Changed from `SemiCircularGauge` to `DonutChart`
  - Cybersecurity Awareness Training → Donut
  - Users with MFA → Donut
- Removed unused `percentageZones` constant
- Updated `datalakeService.ts` to use Tenable service with mock fallback

### Fixed
- Tenable API authentication (401 error) - was using placeholder credentials
- Tenable Exposure View API response parsing - `data` array instead of `cards`
- Global Exposure Card selection - prioritize `type === 'GLOBAL'`

---

## [2026-01-22] - Initial Development (Previous Session)

### Added
- Initial dashboard structure with KPI cards
- React + TypeScript + Vite setup
- Chart.js visualizations (gauges, donuts, number displays)
- Mock data for development
- Backend server for API proxying
- Microsoft Graph API service (Defender 365)
- Manual data entry modal
- Detailed view page with vulnerability table and trend charts
- Azure Static Web Apps deployment configuration

---

## File Structure Reference

```
cybersecurity-dashboard/
├── src/
│   ├── components/
│   │   ├── KPICard/           # Card, gauges, donuts, numbers
│   │   ├── CyberExposureGauge/
│   │   ├── ThreatIntelList/
│   │   └── ...
│   ├── pages/
│   │   ├── Dashboard.tsx      # Main dashboard
│   │   └── DetailedView.tsx   # Drill-down view
│   ├── services/
│   │   ├── tenableService.ts  # Tenable.io API
│   │   ├── microsoftGraphService.ts  # MS Graph API
│   │   └── datalakeService.ts # Aggregates API calls
│   └── data/
│       └── mockData.ts        # Development mock data
├── server/
│   └── index.cjs              # Backend API proxy
├── .env.server                # API credentials (not in git)
└── backup/                    # Layout backups
```
