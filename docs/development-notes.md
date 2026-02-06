# Development Notes

## Session: 2026-01-23

### Summary
Connected the Cybersecurity Dashboard to live APIs:
1. **Tenable.io** for Cyber Exposure Score (KPI Card 2)
2. **Microsoft Graph** for Defender 365 Secure Score (KPI Card 3)

Also refined the UI by changing Training and MFA cards from gauges to donuts for visual consistency.

---

## API Integrations

### 1. Microsoft Graph API (Defender 365 Secure Score)

**Already configured from previous session.**

**Endpoint:** `GET /api/defender-score`

**Flow:**
```
Dashboard.tsx
  → getDefenderScore() [datalakeService]
    → getSecureScore() [microsoftGraphService]
      → /api/defender-score [backend]
        → Microsoft Graph API
```

**Credentials in `.env.server`:**
```
AZURE_TENANT_ID=xxxxx
AZURE_CLIENT_ID=xxxxx
AZURE_CLIENT_SECRET=xxxxx
```

---

### 2. Tenable.io API (Cyber Exposure Score)

**Endpoint:** `GET /api/cyber-exposure`

**Flow:**
```
Dashboard.tsx
  → getCyberExposureScore() [datalakeService]
    → getTenableCyberExposureScore() [tenableService]
      → /api/cyber-exposure [backend]
        → Tenable One Exposure View API
```

**Tenable API Details:**
- Base URL: `https://cloud.tenable.com`
- Auth Header: `X-ApiKeys: accessKey=...;secretKey=...`
- Endpoint: `GET /api/v1/t1/exposure-view/cards`

**Response Structure:**
```json
{
  "data": [
    {
      "id": "...",
      "name": "Global Exposure Card",
      "type": "GLOBAL",
      "ces_score": { "score": 314, "grade": "B" },
      "ces_trend": [{ "date": "...", "ces_score": 606 }, ...],
      "last_data_update_date": "..."
    }
  ]
}
```

**Credentials in `.env.server`:**
```
TENABLE_API_URL=https://cloud.tenable.com
TENABLE_ACCESS_KEY=xxxxx
TENABLE_SECRET_KEY=xxxxx
```

**Troubleshooting:**
- 401 Error: Check API keys are correct and server was restarted
- 404 Error: The Exposure View API path may differ by Tenable subscription
- Use `/api/debug/tenable-endpoints` to discover available endpoints

---

## UI Changes

### Chart Type Decisions

| KPI Card | Chart Type | Reason |
|----------|------------|--------|
| 1. External Threat Intel | List | Text-based threat levels |
| 2. Cyber Exposure Score | Custom Gauge | Score with risk zones |
| 3. Defender 365 Score | Semi-circular Gauge | Score with target zones |
| 4. Awareness Training | Donut | Simple % completion |
| 5. Users with MFA | Donut | Simple % completion |
| 6. External Attack Surface | Number | Count display |
| 7-10. Various | Donut | % compliance/completion |

**Best Practice Applied:** Gauges for score-based metrics with zones, Donuts for simple percentage KPIs.

---

## Planned: Layout Redesign

**Current:** 2 rows × 5 columns (10 cards)

**Proposed:**
- Top row: CES, Defender, Attack Surface, Threat Intel (wider)
- Bottom row: 6 donut charts

**Backup created:** `backup/` folder contains pre-change files.

---

## Running the Project

```bash
# Start both frontend and backend
npm run dev:all

# Frontend only
npm run dev

# Backend only
npm run server
```

**URLs:**
- Frontend: http://localhost:5173
- Backend: http://localhost:3001
- Health check: http://localhost:3001/api/health

---

## Debug Endpoints

| Endpoint | Purpose |
|----------|---------|
| `/api/health` | Check API configuration status |
| `/api/debug/tenable` | Test Tenable authentication |
| `/api/debug/tenable-cards` | List available exposure cards |
| `/api/debug/tenable-endpoints` | Discover available Tenable APIs |
| `/api/debug/secure-score` | Raw Microsoft Graph data |

---

## Tips for Future Sessions

1. **Start sessions with:** "Can you summarize what we did last time?"
2. **End sessions with:** "Please update the CHANGELOG with today's changes"
3. **Before major changes:** Create backups or use git
4. **Test API changes:** Use the debug endpoints to verify data
