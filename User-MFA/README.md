# User-MFA

MFA (Multi-Factor Authentication) detailed view and Azure AD group/MFA status. Extracted from the Cybersecurity Dashboard; runs as a standalone app.

## Structure

- **backend/** – Express API (port 3002). Exposes `/mfa/groups`, `/mfa/status`, `/mfa/mitigations`, `/mfa/groups/:groupId/mfa-count`. Talks to Microsoft Graph.
- **frontend/** – React (Vite) app (port 5174). Single page: Users with MFA (groups table, Load Full MFA Data, mitigations modal).

## Run locally

1. **Backend**
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env: AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET
   npm install
   npm run dev
   ```
   Backend: http://localhost:3002

2. **Frontend**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Frontend: http://localhost:5174 (Vite proxy forwards `/mfa` to backend).

3. **Dashboard link**  
   The Cybersecurity Dashboard "Users with MFA" tile opens this app (default `VITE_USER_MFA_APP_URL=http://localhost:5174`). This app's "Back to Dashboard" link uses `VITE_DASHBOARD_URL` (default http://localhost:5173).

## Environment

- **Backend** (`.env` in `backend/`): `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `PORT` (default 3002).
- **Frontend** (`.env` in `frontend/`): `VITE_MFA_API_URL` (default http://localhost:3002), `VITE_DASHBOARD_URL` (default http://localhost:5173).

## Azure AD permissions

See `docs/mfa-api-permissions.md` for required Graph API permissions: `GroupMember.Read.All`, `User.Read.All`, `UserAuthenticationMethod.Read.All`.
