# To Be Fixed

## 1. Remove mock data fallback; use cached data instead

**Current behavior:** When the Tenable or Defender API fails (e.g. proxy error, ECONNREFUSED), the app falls back to **mock data** (e.g. CES 564, hardcoded in mock). All mock data was intended to be removed; the fallback should be **cached data** (localStorage or server cache), not mock.

**Places to change:**

| Location | What to do |
|----------|------------|
| `src/services/datalakeService.ts` | **getCyberExposureScore()** (lines ~33–47): On catch, do **not** return `getMockCyberExposureScore()`. Either rethrow so the caller keeps showing cached data, or accept/return cached CES from caller or from a cache read. |
| `src/services/datalakeService.ts` | **getDefenderScore()** (lines ~55–91): On catch, do **not** return `getMockSecureScore()`. Same as above—rethrow or use cached Defender data. |
| `src/pages/Dashboard.tsx` | **Initial state** (line ~89): `useState<DashboardData>(mockDashboardData)` shows 564 on first paint. Consider initializing from cache (e.g. empty/minimal shape or read cache synchronously if possible) so no mock values appear. |
| `src/hooks/useDashboardData.ts` | Remove or replace uses of `mockDashboardData` / `mockDetailedViewData` for fallbacks and “use mock for non-implemented endpoints”; use cached data or explicit empty/loading state instead. |
| `src/pages/DetailedView.tsx` | Replace fallbacks to `mockDetailedViewData` (e.g. lines ~161, 181, 198) with cached data or leave state unchanged on error. |
| `src/services/tenableService.ts` | **getMockCyberExposureScore()** (lines ~57–72): Remove or restrict to dev-only; no production fallback path should call it. |
| `src/services/microsoftGraphService.ts` | **getMockSecureScore()**: Same—remove from production fallback path. |
| `src/data/mockData.ts` | Eventually remove or gate so it is never used as fallback in production; only for local/dev fixtures if needed. |

**Desired behavior:**

- **CES / Defender API fails** → UI keeps showing **cached data** (from localStorage or from `/api/dashboard/cached`), and optionally shows an error/toast. No mock values (e.g. 564).
- **No cache yet** → Show loading or empty state; do not show mock data.

---

*Add new items below.*
