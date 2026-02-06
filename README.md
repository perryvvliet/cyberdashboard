# Cybersecurity Dashboard

A modern, interactive web dashboard for visualizing cybersecurity KPIs, built with React, TypeScript, and Chart.js. This dashboard replaces a traditional PowerBI dashboard with a more customizable web-based solution deployable to Azure Static Web Apps.

**Summary:** Live Cyber Exposure Score (CES) trend with Transportation and Population benchmarks; automated daily capture from Tenable Lumin; MFA compliance by persona (Azure AD); 10+ KPI cards, threat intel, VPR, and manual data entry. Run: `npm run dev:all` → frontend (e.g. http://localhost:5173) + API (http://localhost:3001). See [docs/PROJECT_SUMMARY.md](docs/PROJECT_SUMMARY.md) for full project summary.

## Features

- **10 KPI Cards** with semi-circular gauges, donut charts, and number displays
- **Threat Intelligence** visualization with risk level indicators
- **Cyber Exposure Score** gauge with trend indicators and comparisons
- **Vulnerability Priority Rating** table with color-coded ratings
- **Trend Analysis** with interactive line charts
- **Business Context** table showing exposure scores by tag
- **Manual Data Entry** interface for updating manually-entered KPIs
- **Responsive Design** that works on desktop and mobile
- **Azure Ready** with Static Web Apps deployment configuration

## Tech Stack

- **Frontend**: React 18 with TypeScript
- **Build Tool**: Vite
- **Charts**: Chart.js with react-chartjs-2
- **Routing**: React Router DOM
- **Styling**: CSS with CSS Variables
- **Deployment**: Azure Static Web Apps

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn

### Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd cybersecurity-dashboard
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy the environment example file:
   ```bash
   cp .env.example .env.development
   ```

4. Start the development server:
   ```bash
   npm run dev
   ```

5. Open http://localhost:3000 in your browser

### Build for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `VITE_API_BASE_URL` | Base URL for API endpoints | `/api` |
| `VITE_DATALAKE_API_URL` | URL for datalake API | `/api/datalake` |
| `VITE_MANUAL_DATA_API_URL` | URL for manual data API | `/api/manual` |
| `VITE_USE_MOCK_DATA` | Use mock data instead of APIs | `true` |

### Connecting to Your APIs

1. Set `VITE_USE_MOCK_DATA=false` in your environment
2. Configure the API URLs to point to your actual endpoints
3. Implement the expected API response formats (see `src/types/dashboard.types.ts`)

### API Endpoints Expected

**Datalake API:**
- `GET /cyber-exposure-score` - Returns cyber exposure score data
- `GET /defender-score` - Returns Defender 365 score
- `GET /vulnerability-ratings` - Returns VPR data
- `GET /training-completion` - Returns training metrics
- `GET /trend-data` - Returns historical trend data
- `GET /mfa-usage` - Returns MFA usage statistics
- `GET /external-attack-surface` - Returns attack surface data
- `GET /patch-tuesday` - Returns patch compliance data
- `GET /assets-inventoried` - Returns asset inventory data
- `GET /backup-success` - Returns backup success metrics

**Manual Data API:**
- `GET /threat-intel` - Get threat intelligence data
- `PUT /threat-intel` - Update threat intelligence
- `GET /kpis` - Get all manual KPI data
- `PUT /kpis/:id` - Update a specific KPI

## Deployment to Azure

### Prerequisites

1. Azure account with Static Web Apps access
2. GitHub repository connected to Azure

### Steps

1. Create an Azure Static Web App in the Azure Portal
2. Connect it to your GitHub repository
3. Add the deployment token to GitHub Secrets as `AZURE_STATIC_WEB_APPS_API_TOKEN`
4. Configure environment variables in Azure Portal or GitHub Actions
5. Push to the main branch to trigger deployment

### Azure AD Authentication (Optional)

The `staticwebapp.config.json` is pre-configured for Azure AD authentication. Uncomment the authentication routes to enable.

## Project Structure

```
cybersecurity-dashboard/
├── src/
│   ├── components/          # Reusable UI components
│   │   ├── KPICard/         # Card, gauge, donut, number display
│   │   ├── ThreatIntelList/ # Threat level list
│   │   ├── CyberExposureGauge/
│   │   ├── VulnerabilityTable/
│   │   ├── TrendChart/
│   │   ├── BusinessContextTable/
│   │   └── ManualDataEntry/ # Manual data entry modal
│   ├── pages/
│   │   ├── Dashboard.tsx    # Main KPI grid
│   │   └── DetailedView.tsx # Detailed analysis view
│   ├── services/
│   │   ├── api.ts           # API client configuration
│   │   ├── datalakeService.ts
│   │   └── manualDataService.ts
│   ├── types/
│   │   └── dashboard.types.ts
│   ├── hooks/
│   │   └── useDashboardData.ts
│   ├── utils/
│   │   └── chartHelpers.ts
│   ├── data/
│   │   └── mockData.ts      # Mock data for development
│   ├── App.tsx
│   └── main.tsx
├── .github/workflows/       # CI/CD configuration
├── staticwebapp.config.json # Azure Static Web Apps config
└── package.json
```

## Customization

### Adding New KPIs

1. Add the type definition in `src/types/dashboard.types.ts`
2. Add mock data in `src/data/mockData.ts`
3. Create or reuse a component in `src/components/`
4. Add the KPI card to `src/pages/Dashboard.tsx`

### Changing the Color Scheme

Edit the CSS variables in `src/index.css`:
- Status colors: `--color-critical`, `--color-high`, etc.
- Gauge colors: `--color-gauge-red`, `--color-gauge-green`, etc.

### Modifying Chart Behavior

See `src/utils/chartHelpers.ts` for common chart configurations.

## License

MIT
