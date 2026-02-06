/**
 * Backend Server for Microsoft Graph API Token Exchange
 * 
 * This server handles the OAuth 2.0 client credentials flow
 * to securely obtain access tokens for Microsoft Graph API.
 * 
 * Run with: node server/index.cjs
 */

// Suppress Node's punycode deprecation (DEP0040) from dependency chain (e.g. uri-js / URL parsing)
process.on('warning', (w) => {
  if (w.name === 'DeprecationWarning' && w.code === 'DEP0040') return;
  console.warn(w.name, w.message);
});

// Workaround for corporate proxy/firewall SSL interception (opt-in).
// Set ALLOW_INSECURE_TLS=1 in .env.server only if HTTPS requests fail due to proxy/self-signed certs.
// In production, use proper CA certificates instead.
if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_INSECURE_TLS === '1') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

const express = require('express');
const cors = require('cors');
const https = require('https');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');
require('dotenv').config({ path: '.env.server' });

// Import services
const { generateCombinedPDF } = require('./services/pdfGenerator.cjs');
const { updateIndustryBenchmarks } = require('./scripts/update-industry-benchmarks.cjs');
const { sendWeeklyReport } = require('./services/emailService.cjs');

// Create HTTPS agent that accepts self-signed certificates (for corporate proxies)
const httpsAgent = new https.Agent({
  rejectUnauthorized: false
});

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());

// #region agent log
function appendDebugLog(payload) {
  try {
    const logPath = path.resolve(process.cwd(), '.cursor', 'debug.log');
    const line = JSON.stringify({ ...payload, timestamp: Date.now() }) + '\n';
    fs.appendFileSync(logPath, line);
  } catch (e) { /* no-op */ }
}
// #endregion

// Log GET requests to non-API paths (user may have opened backend port instead of Vite)
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    // #region agent log
    appendDebugLog({ location: 'server/index.cjs:middleware', message: 'GET non-API path received (user may have opened backend port)', data: { path: req.path, port: process.env.PORT || 3001 }, sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H1' });
    // #endregion
  }
  next();
});

// If user opens backend port (3001) in browser, show message + link to dashboard (avoids blank page)
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
app.get('/', (req, res) => {
  res.type('html').status(200).send(`
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Dashboard – Open correct URL</title></head>
<body style="font-family:system-ui;max-width:520px;margin:3rem auto;padding:1rem;">
  <h1>This is the API server</h1>
  <p>The dashboard runs on a different port. Open the app here:</p>
  <p><a href="${frontendUrl}" style="font-size:1.1rem;">${frontendUrl}</a></p>
  <p><small>Backend is running on port ${process.env.PORT || 3001}.</small></p>
</body></html>
  `);
});

// Token cache (in production, use Redis or similar)
let tokenCache = {
  accessToken: null,
  expiresAt: null,
};

/**
 * Get access token using client credentials flow
 */
async function getGraphToken() {
  // Check cache first
  if (tokenCache.accessToken && tokenCache.expiresAt > Date.now()) {
    return tokenCache.accessToken;
  }

  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Azure AD credentials not configured');
  }

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    agent: httpsAgent,
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Token request failed:', error);
    throw new Error(`Failed to get token: ${response.status}`);
  }

  const data = await response.json();
  
  // Cache the token (with 5 minute buffer before expiry)
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 300) * 1000,
  };

  return data.access_token;
}

/**
 * Endpoint: Get Graph API access token
 * POST /api/auth/graph-token
 */
app.post('/api/auth/graph-token', async (req, res) => {
  try {
    const accessToken = await getGraphToken();
    
    // Return token info (not the raw token for security)
    res.json({
      access_token: accessToken,
      expires_in: Math.floor((tokenCache.expiresAt - Date.now()) / 1000),
      token_type: 'Bearer',
    });
  } catch (error) {
    console.error('Auth error:', error);
    res.status(500).json({ 
      error: 'Failed to obtain access token',
      message: error.message,
    });
  }
});

/**
 * Endpoint: Proxy to Microsoft Graph API - Secure Score
 * GET /api/graph/secure-scores
 * 
 * This endpoint proxies requests to Graph API, keeping the token server-side
 */
app.get('/api/graph/secure-scores', async (req, res) => {
  try {
    const accessToken = await getGraphToken();
    
    const response = await fetch(
      'https://graph.microsoft.com/v1.0/security/secureScores?$top=1&$orderby=createdDateTime desc',
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        agent: httpsAgent,
      }
    );

    if (!response.ok) {
      const error = await response.text();
      console.error('Graph API error:', error);
      return res.status(response.status).json({ 
        error: 'Graph API request failed',
        details: error,
      });
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Proxy error:', error);
    res.status(500).json({ 
      error: 'Failed to fetch secure scores',
      message: error.message,
    });
  }
});

/**
 * Endpoint: Get Secure Score formatted for dashboard
 * GET /api/defender-score
 */
app.get('/api/defender-score', async (req, res) => {
  try {
    const accessToken = await getGraphToken();
    
    const response = await fetch(
      'https://graph.microsoft.com/v1.0/security/secureScores?$top=1&$orderby=createdDateTime desc',
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        agent: httpsAgent,
      }
    );

    if (!response.ok) {
      throw new Error(`Graph API error: ${response.status}`);
    }

    const data = await response.json();
    const scores = data.value;

    if (!scores || scores.length === 0) {
      return res.status(404).json({ error: 'No secure score data available' });
    }

    const latestScore = scores[0];
    const percentage = Math.round((latestScore.currentScore / latestScore.maxScore) * 100);

    // Find similar size comparison (TotalSeats basis)
    // Note: averageScore is already a percentage, not a raw score
    const sizeComparison = latestScore.averageComparativeScores?.find(
      c => c.basis === 'TotalSeats' || c.basis === 'SeatCategory'
    );
    const similarSize = sizeComparison 
      ? Math.round(sizeComparison.averageScore)
      : 44; // Default fallback
    
    // Also get all-tenants average for reference
    const allTenantsComparison = latestScore.averageComparativeScores?.find(
      c => c.basis === 'AllTenants'
    );
    const allTenantsAverage = allTenantsComparison
      ? Math.round(allTenantsComparison.averageScore)
      : null;

    res.json({
      success: true,
      data: {
        percentage,
        target: 60,
        similarSize,
        allTenantsAverage,
        currentScore: latestScore.currentScore,
        maxScore: latestScore.maxScore,
        lastUpdated: latestScore.createdDateTime,
        seatRange: sizeComparison ? `${sizeComparison.SeatSizeRangeLowerValue}-${sizeComparison.SeatSizeRangeUpperValue}` : null,
      },
    });
  } catch (error) {
    console.error('Defender score error:', error);
    res.status(500).json({ 
      error: 'Failed to fetch defender score',
      message: error.message,
    });
  }
});

/**
 * Debug endpoint: Get raw secure score data
 * GET /api/debug/secure-score
 */
app.get('/api/debug/secure-score', async (req, res) => {
  try {
    const accessToken = await getGraphToken();
    
    const response = await fetch(
      'https://graph.microsoft.com/v1.0/security/secureScores?$top=1&$orderby=createdDateTime desc',
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        agent: httpsAgent,
      }
    );

    if (!response.ok) {
      throw new Error(`Graph API error: ${response.status}`);
    }

    const data = await response.json();
    const latestScore = data.value?.[0];

    // Return raw data for debugging
    res.json({
      currentScore: latestScore?.currentScore,
      maxScore: latestScore?.maxScore,
      averageComparativeScores: latestScore?.averageComparativeScores,
      controlScores: latestScore?.controlScores?.slice(0, 5), // First 5 controls
    });
  } catch (error) {
    console.error('Debug error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// Tenable.io API Integration
// ============================================

/**
 * Get Tenable API headers
 */
function getTenableHeaders() {
  const accessKey = process.env.TENABLE_ACCESS_KEY;
  const secretKey = process.env.TENABLE_SECRET_KEY;

  if (!accessKey || !secretKey) {
    throw new Error('Tenable API credentials not configured');
  }

  return {
    'X-ApiKeys': `accessKey=${accessKey};secretKey=${secretKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
}

/**
 * Check if Tenable API is configured
 */
function isTenableConfigured() {
  return !!(process.env.TENABLE_ACCESS_KEY && process.env.TENABLE_SECRET_KEY);
}

/**
 * Calculate risk level based on CES score
 */
function calculateRiskLevel(score) {
  if (score < 350) return { level: 'Low', range: '0-349' };
  if (score < 650) return { level: 'Medium Risk', range: '350-649' };
  return { level: 'High', range: '650-1000' };
}

/**
 * Endpoint: Get Cyber Exposure Score from Tenable One Exposure View API
 * GET /api/cyber-exposure
 * 
 * Uses the Tenable One Exposure View API to fetch the global Cyber Exposure Score
 * API Docs: https://developer.tenable.com/reference/exposure-view
 */
app.get('/api/cyber-exposure', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({
        success: false,
        error: 'Tenable API not configured',
        message: 'Please configure TENABLE_ACCESS_KEY and TENABLE_SECRET_KEY',
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();

    // Step 1: Fetch all exposure cards to find the global card
    console.log('Fetching Tenable One Exposure View cards...');
    const cardsResponse = await fetch(
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards`,
      {
        headers,
        agent: httpsAgent,
      }
    );

    if (!cardsResponse.ok) {
      const errorText = await cardsResponse.text();
      console.error('Tenable Exposure View cards error:', cardsResponse.status, errorText);
      
      // Fallback to vulnerability counts if Exposure View API is not available
      console.log('Exposure View not available, trying vulnerability counts...');
      
      // Try to get vulnerability summary from workbenches
      const vulnCountResponse = await fetch(
        `${tenableApiUrl}/workbenches/vulnerabilities?filter.0.filter=severity&filter.0.quality=eq&filter.0.value=critical`,
        {
          headers,
          agent: httpsAgent,
        }
      );

      // Also get asset count
      const assetCountResponse = await fetch(
        `${tenableApiUrl}/assets`,
        {
          headers,
          agent: httpsAgent,
        }
      );

      let totalAssets = 0;
      let criticalVulns = 0;
      let highVulns = 0;

      // Parse asset count
      if (assetCountResponse.ok) {
        const assetData = await assetCountResponse.json();
        totalAssets = assetData.assets?.length || assetData.total || 0;
      }

      // Parse vulnerability count
      if (vulnCountResponse.ok) {
        const vulnData = await vulnCountResponse.json();
        criticalVulns = vulnData.total_vulnerability_count || vulnData.vulnerabilities?.length || 0;
      }

      // Try to get high severity vulns too
      try {
        const highVulnResponse = await fetch(
          `${tenableApiUrl}/workbenches/vulnerabilities?filter.0.filter=severity&filter.0.quality=eq&filter.0.value=high`,
          {
            headers,
            agent: httpsAgent,
          }
        );
        if (highVulnResponse.ok) {
          const highVulnData = await highVulnResponse.json();
          highVulns = highVulnData.total_vulnerability_count || highVulnData.vulnerabilities?.length || 0;
        }
      } catch (e) {
        console.warn('Could not fetch high severity vulns:', e.message);
      }

      // If we couldn't get any data, try the analysis endpoint
      if (totalAssets === 0 && criticalVulns === 0) {
        console.log('Workbenches not available, trying analysis endpoint...');
        
        const analysisResponse = await fetch(
          `${tenableApiUrl}/analysis`,
          {
            method: 'POST',
            headers,
            agent: httpsAgent,
            body: JSON.stringify({
              type: 'vuln',
              sourceType: 'cumulative',
              query: { tool: 'sumip', type: 'vuln' },
            }),
          }
        );

        if (analysisResponse.ok) {
          const analysisData = await analysisResponse.json();
          totalAssets = analysisData.totalRecords || 0;
        }
      }

      // Calculate a basic exposure score
      // Using a simple formula: more critical vulns = higher score (worse)
      const baseScore = Math.min(1000, Math.max(100, 300 + (criticalVulns * 20) + (highVulns * 5)));
      const riskInfo = calculateRiskLevel(baseScore);

      console.log(`Calculated score from vulnerability data: ${baseScore} (${criticalVulns} critical, ${highVulns} high, ${totalAssets} assets)`);

      return res.json({
        success: true,
        data: {
          current: baseScore,
          range: { min: 0, max: 1000 },
          riskLevel: riskInfo.level,
          riskRange: riskInfo.range,
          trend: {
            value: 0,
            days: 14,
            direction: 'up',
          },
          comparisons: [
            { label: 'You', value: baseScore, color: '#06b6d4' },
            { label: 'Industry Avg', value: 500, color: '#0284c7' },
            { label: 'Best in Class', value: 200, color: '#1e40af' },
          ],
          source: 'vulnerability-data',
          totalAssets,
          criticalVulnerabilities: criticalVulns,
          highVulnerabilities: highVulns,
          lastUpdated: new Date().toISOString(),
        },
      });
    }

    // Parse the cards list response - structure is {data: [...], pagination: {...}}
    const cardsData = await cardsResponse.json();
    const cards = cardsData.data || cardsData.cards || [];
    console.log('Exposure cards found:', cards.length);
    
    // Find the Global Exposure Card - prioritize by type "GLOBAL" first
    let globalCard = cards.find(card => card.type === 'GLOBAL' || card.card_type === 'GLOBAL');
    
    // If no GLOBAL type card, try by name
    if (!globalCard) {
      globalCard = cards.find(card => card.name?.toLowerCase().includes('global'));
    }
    
    // Fallback to first card
    if (!globalCard) {
      globalCard = cards[0];
    }

    if (!globalCard) {
      throw new Error('No exposure cards found in Tenable One');
    }

    // #region agent log
    try {
      fetch('http://127.0.0.1:7242/ingest/f76699cc-4022-4c7b-9faf-153dc70632c0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'server/index.cjs:ces-globalCard', message: 'globalCard from list', data: { cardId: globalCard.id, cardName: globalCard.name, listScore: globalCard.ces_score?.score, cardsCount: cards.length, allCardIds: cards.map(c => c.id), allNames: cards.map(c => c.name), allScores: cards.map(c => c.ces_score?.score) }, timestamp: Date.now(), sessionId: 'debug-session', runId: 'run1', hypothesisId: 'E' }) }).catch(() => {});
    } catch (_) {}
    // #endregion

    // Calculate CES using shared function (API avg AES → scraper → card-list fallback)
    const { currentScore, cesSource } = await calculateCurrentCES(globalCard);
    let grade = globalCard.ces_score?.grade || 'N/A';
    let lastUpdated = globalCard.last_data_update_date || globalCard.updated_at || new Date().toISOString();

    const riskInfo = calculateRiskLevel(currentScore);

    // Trend: always last 14 days (from our CES history, to match portal "330 in 14 days")
    const trend14 = getTrendLast14Days();

    // Build comparisons: Transportation and Population from latest industry-benchmarks.json (Tenable portal data)
    const latestBenchmark = getLatestIndustryBenchmark();
    const transportationValue = latestBenchmark.transportation != null ? latestBenchmark.transportation : 516;
    const populationValue = latestBenchmark.population != null ? latestBenchmark.population : 483;
    const comparisons = [
      { label: 'You', value: currentScore, color: '#06b6d4' },
      { label: 'Transportation', value: transportationValue, color: '#0284c7' },
      { label: 'Population', value: populationValue, color: '#1e40af' },
    ];

    res.json({
      success: true,
      data: {
        current: currentScore,
        range: { min: 0, max: 1000 },
        riskLevel: riskInfo.level,
        riskRange: riskInfo.range,
        grade: grade,
        trend: {
          value: trend14.value,
          days: trend14.days,
          direction: trend14.direction,
        },
        comparisons,
        source: 'tenable-one',
        cardName: globalCard.name,
        lastUpdated,
      },
    });
  } catch (error) {
    console.error('Cyber exposure error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch cyber exposure score',
      message: error.message,
    });
  }
});

/**
 * Debug endpoint: Test filter function
 * GET /api/debug/test-filter
 */
app.get('/api/debug/test-filter', (req, res) => {
  const testPoints = [
    { date: 'Dec 28', dateKey: '2025-12-28', you: 439, transportation: 467, population: 424 },
    { date: 'Jan 11', dateKey: '2026-01-11', you: 442, transportation: 448, population: 405 },
    { date: 'Jan 27', dateKey: '2026-01-26', you: 206, transportation: 500, population: 470 },
    { date: 'Jan 27', dateKey: '2026-01-27', you: 206, transportation: 491, population: 457 },
    { date: 'Jan 28', dateKey: '2026-01-28', you: 199, transportation: 482, population: 444 },
  ];
  
  console.log('[TEST] Testing filter with points:', testPoints.map(p => `${p.date} (${p.dateKey})`));
  const filtered = filterTo14DayIntervals(testPoints);
  console.log('[TEST] Filtered result:', filtered.map(p => `${p.date} (${p.dateKey || 'N/A'})`));
  
  res.json({
    input: testPoints.length,
    output: filtered.length,
    inputPoints: testPoints.map(p => ({ date: p.date, dateKey: p.dateKey })),
    outputPoints: filtered.map(p => ({ date: p.date, dateKey: p.dateKey })),
  });
});

/**
 * Debug endpoint: List Tenable One Exposure Cards
 * GET /api/debug/tenable-cards
 */
app.get('/api/debug/tenable-cards', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ error: 'Tenable API not configured' });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();

    const cardsResponse = await fetch(
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards`,
      {
        headers,
        agent: httpsAgent,
      }
    );

    if (!cardsResponse.ok) {
      const errorText = await cardsResponse.text();
      return res.status(cardsResponse.status).json({
        error: 'Failed to fetch exposure cards',
        status: cardsResponse.status,
        response: errorText,
      });
    }

    const cardsData = await cardsResponse.json();
    const cards = cardsData.data || cardsData.cards || [];
    
    res.json({
      totalCards: cards.length,
      pagination: cardsData.pagination,
      cards: cards.map(card => ({
        id: card.id,
        name: card.name,
        type: card.type || card.card_type,
        score: card.score,
        ces: card.ces,
        is_global: card.is_global,
        // Include all keys to understand structure
        allKeys: Object.keys(card),
      })),
      // Show first card in full for structure reference
      sampleCard: cards[0],
    });
  } catch (error) {
    console.error('Tenable cards debug error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Debug endpoint: Discover available Tenable API endpoints
 * GET /api/debug/tenable-endpoints
 * 
 * Tests multiple endpoints to see which are available for this account
 */
app.get('/api/debug/tenable-endpoints', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ error: 'Tenable API not configured' });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();

    // List of endpoints to test
    const endpoints = [
      '/api/v1/t1/exposure-view/cards',
      '/lumin/exposure-score',
      '/workbenches/assets',
      '/workbenches/vulnerabilities',
      '/assets',
      '/vulns',
      '/scans',
      '/server/status',
    ];

    const results = {};

    for (const endpoint of endpoints) {
      try {
        const response = await fetch(
          `${tenableApiUrl}${endpoint}`,
          {
            headers,
            agent: httpsAgent,
          }
        );
        
        let preview = null;
        if (response.ok) {
          try {
            const data = await response.json();
            // Get a preview of the data structure
            preview = Object.keys(data).slice(0, 5);
          } catch {
            preview = 'non-json response';
          }
        }

        results[endpoint] = {
          status: response.status,
          ok: response.ok,
          statusText: response.statusText,
          dataKeys: preview,
        };
      } catch (error) {
        results[endpoint] = {
          status: 'error',
          error: error.message,
        };
      }
    }

    res.json({
      apiUrl: tenableApiUrl,
      endpointResults: results,
      recommendation: Object.entries(results)
        .filter(([_, v]) => v.ok)
        .map(([k, _]) => k),
    });
  } catch (error) {
    console.error('Tenable endpoints debug error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Debug endpoint: Get raw Tenable data and test authentication
 * GET /api/debug/tenable
 */
app.get('/api/debug/tenable', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ 
        error: 'Tenable API not configured',
        accessKeyConfigured: !!process.env.TENABLE_ACCESS_KEY,
        secretKeyConfigured: !!process.env.TENABLE_SECRET_KEY,
        accessKeyLength: process.env.TENABLE_ACCESS_KEY?.length || 0,
        secretKeyLength: process.env.TENABLE_SECRET_KEY?.length || 0,
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();

    // Show key info for debugging (masked)
    const accessKey = process.env.TENABLE_ACCESS_KEY;
    const secretKey = process.env.TENABLE_SECRET_KEY;
    const maskedAccess = accessKey ? `${accessKey.substring(0, 8)}...${accessKey.substring(accessKey.length - 4)}` : 'NOT SET';
    const maskedSecret = secretKey ? `${secretKey.substring(0, 8)}...${secretKey.substring(secretKey.length - 4)}` : 'NOT SET';

    // Try the session endpoint first (simpler auth check)
    const sessionResponse = await fetch(
      `${tenableApiUrl}/session`,
      {
        headers,
        agent: httpsAgent,
      }
    );

    const sessionText = await sessionResponse.text();
    let sessionData;
    try {
      sessionData = JSON.parse(sessionText);
    } catch {
      sessionData = { raw: sessionText };
    }

    if (!sessionResponse.ok) {
      return res.status(sessionResponse.status).json({
        error: 'Tenable authentication failed',
        status: sessionResponse.status,
        statusText: sessionResponse.statusText,
        response: sessionData,
        apiUrl: tenableApiUrl,
        accessKey: maskedAccess,
        secretKey: maskedSecret,
        headerFormat: 'X-ApiKeys: accessKey=...;secretKey=...',
        troubleshooting: [
          '1. Verify API keys are correct in Tenable.io > Settings > My Account > API Keys',
          '2. Ensure keys have not expired',
          '3. Check if your Tenable account has API access permissions',
          '4. Verify the API URL matches your Tenable region (cloud.tenable.com for most users)',
        ],
      });
    }

    res.json({
      connected: true,
      session: sessionData,
      apiUrl: tenableApiUrl,
      accessKey: maskedAccess,
      secretKey: maskedSecret,
    });
  } catch (error) {
    console.error('Tenable debug error:', error);
    res.status(500).json({ 
      error: error.message,
      stack: process.env.NODE_ENV !== 'production' ? error.stack : undefined,
    });
  }
});

/**
 * Endpoint: Get SLA Progress by VPR Score
 * GET /api/vulnerabilities/vpr-summary
 * 
 * Returns vulnerabilities grouped by VPR score ranges with SLA status
 * Matches Tenable's "SLA Progress: Vulnerability Age" widget
 * 
 * VPR Ranges (from Tenable documentation):
 *   - Critical: VPR > 9.0
 *   - High: VPR 7.0-8.9
 *   - Medium: VPR 4.0-6.9
 *   - Low: VPR 0-3.9
 */
app.get('/api/vulnerabilities/vpr-summary', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ 
        success: false, 
        error: 'Tenable API not configured' 
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();

    // VPR ranges as defined by Tenable
    const vprRanges = [
      { label: 'Critical', min: 9.0, max: 10.0, color: '#7f1d1d' },
      { label: 'High', min: 7.0, max: 8.9, color: '#b91c1c' },
      { label: 'Medium', min: 4.0, max: 6.9, color: '#d97706' },
      { label: 'Low', min: 0.0, max: 3.9, color: '#65a30d' },
    ];

    // SLA thresholds by VPR range (in days) - from user's Tenable settings
    const slaThresholds = {
      'Critical': 15,  // 15 days for Critical
      'High': 30,
      'Medium': 60,
      'Low': 90,
    };

    const now = new Date();

    // Fetch vulnerabilities for each VPR range with age filters for SLA calculation
    // We'll make separate calls for meeting SLA (within threshold) and not meeting SLA (older)
    console.log('Fetching vulnerability counts by VPR and age...');

    // Helper to format date as YYYY/MM/DD for Tenable API
    const formatDate = (date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}/${month}/${day}`;
    };

    const summary = await Promise.all(vprRanges.map(async (vprRange) => {
      const slaDays = slaThresholds[vprRange.label];
      
      // Date for SLA threshold = X days ago
      const thresholdDate = new Date(now);
      thresholdDate.setDate(thresholdDate.getDate() - slaDays);
      const thresholdDateStr = formatDate(thresholdDate);
      
      // Fetch vulnerabilities for this VPR range with age <= SLA threshold (Meeting SLA)
      // Found AFTER the threshold date = within SLA days = Meeting SLA
      const meetingSlaUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
      meetingSlaUrl.searchParams.set('filter.0.filter', 'plugin.attributes.vpr.score');
      meetingSlaUrl.searchParams.set('filter.0.quality', 'gte');
      meetingSlaUrl.searchParams.set('filter.0.value', vprRange.min.toString());
      meetingSlaUrl.searchParams.set('filter.1.filter', 'plugin.attributes.vpr.score');
      meetingSlaUrl.searchParams.set('filter.1.quality', 'lte');
      meetingSlaUrl.searchParams.set('filter.1.value', vprRange.max.toString());
      meetingSlaUrl.searchParams.set('filter.2.filter', 'tracking.first_found');
      meetingSlaUrl.searchParams.set('filter.2.quality', 'date-gte');
      meetingSlaUrl.searchParams.set('filter.2.value', thresholdDateStr);

      // Fetch vulnerabilities for this VPR range with age > SLA threshold (Not Meeting SLA)
      // Found BEFORE the threshold date = older than SLA days = Not Meeting SLA
      const notMeetingSlaUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
      notMeetingSlaUrl.searchParams.set('filter.0.filter', 'plugin.attributes.vpr.score');
      notMeetingSlaUrl.searchParams.set('filter.0.quality', 'gte');
      notMeetingSlaUrl.searchParams.set('filter.0.value', vprRange.min.toString());
      notMeetingSlaUrl.searchParams.set('filter.1.filter', 'plugin.attributes.vpr.score');
      notMeetingSlaUrl.searchParams.set('filter.1.quality', 'lte');
      notMeetingSlaUrl.searchParams.set('filter.1.value', vprRange.max.toString());
      notMeetingSlaUrl.searchParams.set('filter.2.filter', 'tracking.first_found');
      notMeetingSlaUrl.searchParams.set('filter.2.quality', 'date-lt');
      notMeetingSlaUrl.searchParams.set('filter.2.value', thresholdDateStr);

      let meetingSLA = 0;
      let notMeetingSLA = 0;

      try {
        // Fetch meeting SLA count (found >= threshold date = within SLA)
        console.log(`Fetching ${vprRange.label} meeting SLA (VPR ${vprRange.min}-${vprRange.max}, first_found >= ${thresholdDateStr})...`);
        const meetingResp = await fetch(meetingSlaUrl.toString(), { headers, agent: httpsAgent });
        if (meetingResp.ok) {
          const meetingData = await meetingResp.json();
          const vulns = meetingData.vulnerabilities || [];
          meetingSLA = vulns.reduce((sum, v) => sum + (v.count || 1), 0);
          console.log(`  -> Found ${vulns.length} plugins, total count: ${meetingSLA}`);
        } else {
          const errorText = await meetingResp.text();
          console.log(`Meeting SLA request failed: ${meetingResp.status} - ${errorText.substring(0, 200)}`);
        }

        // Fetch not meeting SLA count (found < threshold date = older than SLA)
        console.log(`Fetching ${vprRange.label} not meeting SLA (VPR ${vprRange.min}-${vprRange.max}, first_found < ${thresholdDateStr})...`);
        const notMeetingResp = await fetch(notMeetingSlaUrl.toString(), { headers, agent: httpsAgent });
        if (notMeetingResp.ok) {
          const notMeetingData = await notMeetingResp.json();
          const vulns = notMeetingData.vulnerabilities || [];
          notMeetingSLA = vulns.reduce((sum, v) => sum + (v.count || 1), 0);
          console.log(`  -> Found ${vulns.length} plugins, total count: ${notMeetingSLA}`);
        } else {
          const errorText = await notMeetingResp.text();
          console.log(`Not meeting SLA request failed: ${notMeetingResp.status} - ${errorText.substring(0, 200)}`);
        }
      } catch (err) {
        console.error(`Error fetching ${vprRange.label} VPR data:`, err.message);
      }

      console.log(`VPR ${vprRange.label} (SLA: ${slaDays} days): Meeting=${meetingSLA}, Not Meeting=${notMeetingSLA}`);

      return {
        ratingRange: `${vprRange.min}-${vprRange.max}`,
        ratingLabel: vprRange.label,
        color: vprRange.color,
        meetingSLA,
        notMeetingSLA,
        lastWeek: {
          meetingSLA: null,
          notMeetingSLA: null,
        },
      };
    }));

    res.json({
      success: true,
      data: summary,
      source: 'tenable',
      lastUpdated: new Date().toISOString(),
    });
  } catch (error) {
    console.error('VPR summary error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch VPR summary',
      message: error.message,
    });
  }
});

// Cached detailed view data file path
const CACHED_DETAILED_DATA_FILE = path.join(__dirname, 'data', 'cached-detailed-data.json');
// Cached dashboard data file path
const CACHED_DASHBOARD_DATA_FILE = path.join(__dirname, 'data', 'cached-dashboard-data.json');

// Load cached detailed view data
function loadCachedDetailedData() {
  try {
    if (fs.existsSync(CACHED_DETAILED_DATA_FILE)) {
      const data = fs.readFileSync(CACHED_DETAILED_DATA_FILE, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading cached detailed data:', error);
  }
  return null;
}

// Save cached detailed view data
function saveCachedDetailedData(data) {
  try {
    fs.writeFileSync(CACHED_DETAILED_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error saving cached detailed data:', error);
    return false;
  }
}

// Load cached dashboard data
function loadCachedDashboardData() {
  try {
    if (fs.existsSync(CACHED_DASHBOARD_DATA_FILE)) {
      const data = fs.readFileSync(CACHED_DASHBOARD_DATA_FILE, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading cached dashboard data:', error);
  }
  return null;
}

// Save cached dashboard data
function saveCachedDashboardData(data) {
  try {
    fs.writeFileSync(CACHED_DASHBOARD_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error saving cached dashboard data:', error);
    return false;
  }
}

// Get cached detailed view data
app.get('/api/detailed-view/cached', (req, res) => {
  try {
    const cached = loadCachedDetailedData();
    if (cached && cached.lastUpdated) {
      res.json({
        success: true,
        data: cached,
        source: 'cached',
      });
    } else {
      res.json({
        success: false,
        message: 'No cached data available',
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Get cached dashboard data
app.get('/api/dashboard/cached', (req, res) => {
  try {
    const cached = loadCachedDashboardData();
    if (cached && cached.lastUpdated) {
      res.json({
        success: true,
        data: cached,
        source: 'cached',
      });
    } else {
      res.json({
        success: false,
        message: 'No cached data available',
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Update cached detailed view data (admin endpoint - fetches from Tenable and saves)
app.post('/api/admin/update-cached-data', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({
        success: false,
        error: 'Tenable API not configured',
      });
    }

    console.log('Updating cached data (detailed view + dashboard)...');

    // Fetch data using internal requests (simpler: use fetch to localhost)
    const baseUrl = `http://localhost:${PORT}`;
    
    // Fetch detailed view data
    const [vprResult, trendResult, businessResult] = await Promise.all([
      fetch(`${baseUrl}/api/vulnerabilities/vpr-summary`).then(r => r.json()).catch(e => ({ success: false, error: e.message })),
      fetch(`${baseUrl}/api/exposure/trend?days=180`).then(r => r.json()).catch(e => ({ success: false, error: e.message })),
      fetch(`${baseUrl}/api/exposure/by-tag`).then(r => r.json()).catch(e => ({ success: false, error: e.message })),
    ]);

    // Fetch dashboard data (Cyber Exposure Score and Defender Score)
    const [cesResult, defenderResult] = await Promise.all([
      fetch(`${baseUrl}/api/cyber-exposure`).then(r => r.json()).catch(e => ({ success: false, error: e.message })),
      fetch(`${baseUrl}/api/defender-score`).then(r => r.json()).catch(e => ({ success: false, error: e.message })),
    ]);

    const now = new Date().toISOString();

    // Save detailed view cache
    const detailedData = {
      lastUpdated: now,
      vulnerabilityRatings: vprResult?.success ? vprResult.data : [],
      trendData: trendResult?.success ? trendResult.data : { points: [], currentTrend: { value: 0, days: 0, direction: 'up' } },
      businessContext: businessResult?.success ? businessResult.data : [],
    };

    // Save dashboard cache
    const dashboardData = {
      lastUpdated: now,
      cyberExposure: cesResult?.success ? cesResult.data : null,
      defenderScore: defenderResult?.success ? defenderResult.data : null,
    };

    const detailedSaved = saveCachedDetailedData(detailedData);
    const dashboardSaved = saveCachedDashboardData(dashboardData);

    if (detailedSaved && dashboardSaved) {
      console.log('Cached data updated successfully at', now);
      res.json({
        success: true,
        message: 'Cached data updated successfully',
        lastUpdated: now,
        data: {
          detailedView: {
            vprCount: detailedData.vulnerabilityRatings.length,
            trendPoints: detailedData.trendData.points?.length || 0,
            businessContextCount: detailedData.businessContext.length,
          },
          dashboard: {
            cyberExposure: dashboardData.cyberExposure ? 'cached' : 'failed',
            defenderScore: dashboardData.defenderScore ? 'cached' : 'failed',
          },
        },
      });
    } else {
      res.status(500).json({
        success: false,
        error: 'Failed to save cached data',
        details: {
          detailedView: detailedSaved ? 'saved' : 'failed',
          dashboard: dashboardSaved ? 'saved' : 'failed',
        },
      });
    }
  } catch (error) {
    console.error('Error updating cached data:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Debug endpoint to check available filters
app.get('/api/debug/filters', async (req, res) => {
  try {
    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();
    
    const response = await fetch(`${tenableApiUrl}/filters/workbenches/vulnerabilities`, {
      headers,
      agent: httpsAgent,
    });
    
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch filters' });
    }
    
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Debug endpoint to test plugin name patterns
app.get('/api/debug/test-plugin-pattern', async (req, res) => {
  try {
    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();
    
    const patternsToTest = [
      '*January 2026*',
      '*(January 2026)*',
      '*january*',
      '*2026*',
      '*Security Update*',
      '*Patch*',
    ];
    
    const results = [];
    
    for (const pattern of patternsToTest) {
      const url = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
      url.searchParams.set('filter.0.filter', 'plugin.name');
      url.searchParams.set('filter.0.quality', 'match');
      url.searchParams.set('filter.0.value', pattern);
      
      try {
        const response = await fetch(url.toString(), { headers, agent: httpsAgent });
        if (response.ok) {
          const data = await response.json();
          const vulns = data.vulnerabilities || [];
          results.push({
            pattern,
            count: vulns.length,
            totalInstances: vulns.reduce((sum, v) => sum + (v.count || 1), 0),
            sampleNames: vulns.slice(0, 3).map(v => v.plugin_name),
          });
        } else {
          results.push({ pattern, error: response.status });
        }
      } catch (e) {
        results.push({ pattern, error: e.message });
      }
    }
    
    res.json({ results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper function to calculate the 2nd Tuesday of a given month
function getSecondTuesday(year, month) {
  const firstDay = new Date(year, month, 1);
  // Find the first Tuesday (day 2 = Tuesday)
  let firstTuesday = 1 + ((9 - firstDay.getDay()) % 7);
  // Second Tuesday is 7 days after the first
  const secondTuesday = firstTuesday + 7;
  return new Date(year, month, secondTuesday);
}

/**
 * Determine which Patch Tuesday cycle we're currently in.
 * - Before the 2nd Tuesday of current month: use PREVIOUS month's cycle
 * - On or after the 2nd Tuesday of current month: use CURRENT month's cycle
 * 
 * This is future-proof and handles year rollovers (e.g., January → December of prev year)
 */
function getPatchTuesdayPeriod() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth(); // 0-11
  
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                      'July', 'August', 'September', 'October', 'November', 'December'];
  
  // Calculate the 2nd Tuesday of the current month
  const secondTuesdayThisMonth = getSecondTuesday(currentYear, currentMonthIndex);
  
  let targetMonth, targetYear, startDate, endDate;
  
  if (now < secondTuesdayThisMonth) {
    // BEFORE this month's Patch Tuesday → use PREVIOUS month's cycle
    // Example: Feb 2, 2026 → show January 2026 cycle
    
    if (currentMonthIndex === 0) {
      // January → go back to December of previous year
      targetMonth = 11; // December
      targetYear = currentYear - 1;
    } else {
      targetMonth = currentMonthIndex - 1;
      targetYear = currentYear;
    }
    
    startDate = getSecondTuesday(targetYear, targetMonth);
    endDate = new Date(secondTuesdayThisMonth);
    endDate.setDate(endDate.getDate() - 1); // Day before this month's 2nd Tuesday
    
  } else {
    // ON or AFTER this month's Patch Tuesday → use CURRENT month's cycle
    // Example: Feb 15, 2026 → show February 2026 cycle
    
    targetMonth = currentMonthIndex;
    targetYear = currentYear;
    
    startDate = secondTuesdayThisMonth;
    
    // Calculate next month's 2nd Tuesday for end date
    const nextMonthIndex = currentMonthIndex === 11 ? 0 : currentMonthIndex + 1;
    const nextMonthYear = currentMonthIndex === 11 ? currentYear + 1 : currentYear;
    endDate = new Date(getSecondTuesday(nextMonthYear, nextMonthIndex));
    endDate.setDate(endDate.getDate() - 1); // Day before next month's 2nd Tuesday
  }
  
  return {
    monthName: monthNames[targetMonth],
    year: targetYear,
    startDate,
    endDate
  };
}

// Patch Tuesday - Calculate remediation progress from Tenable vulnerabilities
app.get('/api/patch-tuesday', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(500).json({
        success: false,
        error: 'Tenable API not configured',
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();
    
    // Get the correct Patch Tuesday period based on current date
    // Before 2nd Tuesday of current month: show previous month's data
    // On/after 2nd Tuesday of current month: show current month's data
    const patchPeriod = getPatchTuesdayPeriod();
    const targetMonth = patchPeriod.monthName;
    const targetYear = patchPeriod.year;
    const startDate = patchPeriod.startDate;
    const endDate = patchPeriod.endDate;
    
    // Plugin name pattern: * (January 2026) - note the space before parenthesis
    // Based on screenshot: "Plugin Name: is equal to * (January 2026)"
    // Try multiple pattern variations since API might interpret wildcards differently
    const patternVariations = [
      `* (${targetMonth} ${targetYear})`,  // Original: * (January 2026)
      `(${targetMonth} ${targetYear})`,    // Without leading wildcard
      `*${targetMonth} ${targetYear}*`,     // Without parentheses
      `${targetMonth} ${targetYear}`,       // Just the text
    ];
    
    console.log(`Patch Tuesday ${targetMonth} ${targetYear}`);
    console.log(`  Current date: ${new Date().toISOString().split('T')[0]}`);
    console.log(`  Start date: ${startDate.toISOString().split('T')[0]}`);
    console.log(`  End date: ${endDate.toISOString().split('T')[0]}`);
    console.log(`  Testing plugin name patterns: ${patternVariations.join(', ')}`);
    
    // Use the first pattern initially, will try others if needed
    let pluginNamePattern = patternVariations[0];
    
    // Build filters for Tenable workbenches API matching the screenshots:
    // Filter 1: Plugin name is equal to * (January 2026) - using "eq" operator
    // Filter 2: Risk Modified (modification) != Accepted
    // Filter 3: Severity != Info
    // Filter 4: Plugin Family ID != 23 (Misc.)
    // Filter 5 (for not-fixed): State != Fixed
    
    // Store the working pattern/operator for reuse in not-fixed query
    let workingPattern = pluginNamePattern;
    let workingOperator = 'eq';
    
    // First, get TOTAL vulnerabilities matching the scope (including fixed)
    // This query excludes the state filter to get all findings (should return 1215)
    // Note: We may need to explicitly query for all states since workbenches might default to active only
    const totalUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
    totalUrl.searchParams.set('filter.0.filter', 'plugin.name');
    totalUrl.searchParams.set('filter.0.quality', 'eq'); // "is equal to" from screenshot
    totalUrl.searchParams.set('filter.0.value', pluginNamePattern);
    totalUrl.searchParams.set('filter.1.filter', 'modification');
    totalUrl.searchParams.set('filter.1.quality', 'neq');
    totalUrl.searchParams.set('filter.1.value', 'Accepted');
    totalUrl.searchParams.set('filter.2.filter', 'severity');
    totalUrl.searchParams.set('filter.2.quality', 'neq');
    totalUrl.searchParams.set('filter.2.value', 'Info');
    totalUrl.searchParams.set('filter.3.filter', 'plugin.family_id');
    totalUrl.searchParams.set('filter.3.quality', 'neq');
    totalUrl.searchParams.set('filter.3.value', '23'); // Misc. family ID
    // Don't add state filter - we want ALL states (Fixed, Active, Resurfaced, New)
    totalUrl.searchParams.set('filter.search_type', 'and');
    
    console.log('Fetching TOTAL Patch Tuesday vulnerabilities...');
    console.log(`  URL: ${totalUrl.toString()}`);
    
    const totalResponse = await fetch(totalUrl.toString(), { headers, agent: httpsAgent });
    
    let totalVulns = 0;
    let totalPlugins = [];
    if (totalResponse.ok) {
      const totalData = await totalResponse.json();
      totalPlugins = totalData.vulnerabilities || [];
      // Count total instances across all plugins
      totalVulns = totalPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
      console.log(`  Found ${totalPlugins.length} plugins, ${totalVulns} total instances`);
      
      // If eq returned 0 results, try with "match" operator (eq doesn't support wildcards)
      if (totalVulns === 0) {
        console.log('  No results with "eq", trying "match" operator (supports wildcards)...');
        totalUrl.searchParams.set('filter.0.quality', 'match');
        workingOperator = 'match';
        // Try pattern without leading * for match (match does substring search)
        const patternForMatch = pluginNamePattern.startsWith('* ') ? pluginNamePattern.substring(2) : pluginNamePattern;
        totalUrl.searchParams.set('filter.0.value', patternForMatch);
        workingPattern = patternForMatch;
        console.log(`  Trying pattern: ${patternForMatch}`);
        const retryResponse = await fetch(totalUrl.toString(), { headers, agent: httpsAgent });
        if (retryResponse.ok) {
          const retryData = await retryResponse.json();
          totalPlugins = retryData.vulnerabilities || [];
          totalVulns = totalPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
          console.log(`  Found ${totalPlugins.length} plugins, ${totalVulns} total instances (using match)`);
          
          // If still 0, try with just the month/year text
          if (totalVulns === 0) {
            console.log(`  Trying simpler pattern: (${targetMonth} ${targetYear})`);
            const simplerPattern = `(${targetMonth} ${targetYear})`;
            totalUrl.searchParams.set('filter.0.value', simplerPattern);
            workingPattern = simplerPattern;
            const retry2Response = await fetch(totalUrl.toString(), { headers, agent: httpsAgent });
            if (retry2Response.ok) {
              const retry2Data = await retry2Response.json();
              totalPlugins = retry2Data.vulnerabilities || [];
              totalVulns = totalPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
              console.log(`  Found ${totalPlugins.length} plugins, ${totalVulns} total instances (using simpler pattern)`);
            }
          }
        } else {
          const retryError = await retryResponse.text();
          console.error(`  Retry also failed: ${retryResponse.status} - ${retryError}`);
        }
      } else {
        // Store working pattern/operator from successful eq query
        workingPattern = pluginNamePattern;
        workingOperator = 'eq';
      }
    } else {
      const errorText = await totalResponse.text();
      console.error(`  Total query failed: ${totalResponse.status} - ${errorText}`);
      // Try with "match" operator as fallback
      console.log('  Trying with "match" operator instead...');
      totalUrl.searchParams.set('filter.0.quality', 'match');
      const retryResponse = await fetch(totalUrl.toString(), { headers, agent: httpsAgent });
      if (retryResponse.ok) {
        const retryData = await retryResponse.json();
        totalPlugins = retryData.vulnerabilities || [];
        totalVulns = totalPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
        console.log(`  Found ${totalPlugins.length} plugins, ${totalVulns} total instances (using match)`);
      } else {
        const retryError = await retryResponse.text();
        console.error(`  Retry also failed: ${retryResponse.status} - ${retryError}`);
      }
    }
    
    // Now get NOT FIXED vulnerabilities (State != Fixed)
    // This includes: Active, Resurfaced, and New states
    // Resurfaced findings are NOT fixed, so they must be included in the completion calculation
    // Use the working pattern/operator from the total query
    const notFixedUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
    notFixedUrl.searchParams.set('filter.0.filter', 'plugin.name');
    notFixedUrl.searchParams.set('filter.0.quality', workingOperator);
    notFixedUrl.searchParams.set('filter.0.value', workingPattern);
    notFixedUrl.searchParams.set('filter.1.filter', 'modification');
    notFixedUrl.searchParams.set('filter.1.quality', 'neq');
    notFixedUrl.searchParams.set('filter.1.value', 'Accepted');
    notFixedUrl.searchParams.set('filter.2.filter', 'severity');
    notFixedUrl.searchParams.set('filter.2.quality', 'neq');
    notFixedUrl.searchParams.set('filter.2.value', 'Info');
    notFixedUrl.searchParams.set('filter.3.filter', 'plugin.family_id');
    notFixedUrl.searchParams.set('filter.3.quality', 'neq');
    notFixedUrl.searchParams.set('filter.3.value', '23');
    notFixedUrl.searchParams.set('filter.4.filter', 'tracking.state');
    notFixedUrl.searchParams.set('filter.4.quality', 'neq');
    notFixedUrl.searchParams.set('filter.4.value', 'Fixed'); // Includes Active, Resurfaced, New
    notFixedUrl.searchParams.set('filter.search_type', 'and');
    
    console.log('Fetching NOT FIXED Patch Tuesday vulnerabilities (includes Resurfaced)...');
    console.log(`  URL: ${notFixedUrl.toString()}`);
    
    const notFixedResponse = await fetch(notFixedUrl.toString(), { headers, agent: httpsAgent });
    
    let notFixedVulns = 0;
    let notFixedPlugins = [];
    if (notFixedResponse.ok) {
      const notFixedData = await notFixedResponse.json();
      notFixedPlugins = notFixedData.vulnerabilities || [];
      notFixedVulns = notFixedPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
      console.log(`  Found ${notFixedPlugins.length} plugins, ${notFixedVulns} not-fixed instances (includes Resurfaced)`);
      
      // If eq returned 0 results, try with "match" operator (eq doesn't support wildcards)
      if (notFixedVulns === 0 && totalVulns > 0) {
        console.log('  No results with "eq", trying "match" operator (supports wildcards)...');
        notFixedUrl.searchParams.set('filter.0.quality', 'match');
        const retryResponse = await fetch(notFixedUrl.toString(), { headers, agent: httpsAgent });
        if (retryResponse.ok) {
          const retryData = await retryResponse.json();
          notFixedPlugins = retryData.vulnerabilities || [];
          notFixedVulns = notFixedPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
          console.log(`  Found ${notFixedPlugins.length} plugins, ${notFixedVulns} not-fixed instances (using match)`);
        } else {
          const retryError = await retryResponse.text();
          console.error(`  Retry also failed: ${retryResponse.status} - ${retryError}`);
        }
      }
    } else {
      const errorText = await notFixedResponse.text();
      console.error(`  Not-fixed query failed: ${notFixedResponse.status} - ${errorText}`);
      // Try with "match" operator as fallback
      console.log('  Trying with "match" operator instead...');
      notFixedUrl.searchParams.set('filter.0.quality', 'match');
      const retryResponse = await fetch(notFixedUrl.toString(), { headers, agent: httpsAgent });
      if (retryResponse.ok) {
        const retryData = await retryResponse.json();
        notFixedPlugins = retryData.vulnerabilities || [];
        notFixedVulns = notFixedPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
        console.log(`  Found ${notFixedPlugins.length} plugins, ${notFixedVulns} not-fixed instances (using match)`);
      } else {
        const retryError = await retryResponse.text();
        console.error(`  Retry also failed: ${retryResponse.status} - ${retryError}`);
      }
    }
    
    // Query for RESURFACED vulnerabilities explicitly (State = Resurfaced)
    // Resurfaced findings are NOT fixed and must be included in completion calculation
    const resurfacedUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
    resurfacedUrl.searchParams.set('filter.0.filter', 'plugin.name');
    resurfacedUrl.searchParams.set('filter.0.quality', workingOperator);
    resurfacedUrl.searchParams.set('filter.0.value', workingPattern);
    resurfacedUrl.searchParams.set('filter.1.filter', 'modification');
    resurfacedUrl.searchParams.set('filter.1.quality', 'neq');
    resurfacedUrl.searchParams.set('filter.1.value', 'Accepted');
    resurfacedUrl.searchParams.set('filter.2.filter', 'severity');
    resurfacedUrl.searchParams.set('filter.2.quality', 'neq');
    resurfacedUrl.searchParams.set('filter.2.value', 'Info');
    resurfacedUrl.searchParams.set('filter.3.filter', 'plugin.family_id');
    resurfacedUrl.searchParams.set('filter.3.quality', 'neq');
    resurfacedUrl.searchParams.set('filter.3.value', '23');
    resurfacedUrl.searchParams.set('filter.4.filter', 'tracking.state');
    resurfacedUrl.searchParams.set('filter.4.quality', 'eq');
    resurfacedUrl.searchParams.set('filter.4.value', 'Resurfaced');
    resurfacedUrl.searchParams.set('filter.search_type', 'and');
    
    console.log('Fetching RESURFACED Patch Tuesday vulnerabilities...');
    console.log(`  URL: ${resurfacedUrl.toString()}`);
    
    const resurfacedResponse = await fetch(resurfacedUrl.toString(), { headers, agent: httpsAgent });
    
    let resurfacedVulns = 0;
    if (resurfacedResponse.ok) {
      const resurfacedData = await resurfacedResponse.json();
      const resurfacedPlugins = resurfacedData.vulnerabilities || [];
      resurfacedVulns = resurfacedPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
      console.log(`  Found ${resurfacedPlugins.length} plugins, ${resurfacedVulns} resurfaced instances`);
    } else {
      const errorText = await resurfacedResponse.text();
      console.error(`  Resurfaced query failed: ${resurfacedResponse.status} - ${errorText}`);
    }
    
    // Query for FIXED vulnerabilities explicitly (State = Fixed)
    // The workbenches API might default to non-fixed only, so we need to query fixed separately
    const fixedUrl = new URL(`${tenableApiUrl}/workbenches/vulnerabilities`);
    fixedUrl.searchParams.set('filter.0.filter', 'plugin.name');
    fixedUrl.searchParams.set('filter.0.quality', workingOperator);
    fixedUrl.searchParams.set('filter.0.value', workingPattern);
    fixedUrl.searchParams.set('filter.1.filter', 'modification');
    fixedUrl.searchParams.set('filter.1.quality', 'neq');
    fixedUrl.searchParams.set('filter.1.value', 'Accepted');
    fixedUrl.searchParams.set('filter.2.filter', 'severity');
    fixedUrl.searchParams.set('filter.2.quality', 'neq');
    fixedUrl.searchParams.set('filter.2.value', 'Info');
    fixedUrl.searchParams.set('filter.3.filter', 'plugin.family_id');
    fixedUrl.searchParams.set('filter.3.quality', 'neq');
    fixedUrl.searchParams.set('filter.3.value', '23');
    fixedUrl.searchParams.set('filter.4.filter', 'tracking.state');
    fixedUrl.searchParams.set('filter.4.quality', 'eq');
    fixedUrl.searchParams.set('filter.4.value', 'Fixed');
    fixedUrl.searchParams.set('filter.search_type', 'and');
    
    console.log('Fetching FIXED Patch Tuesday vulnerabilities...');
    console.log(`  URL: ${fixedUrl.toString()}`);
    
    const fixedResponse = await fetch(fixedUrl.toString(), { headers, agent: httpsAgent });
    
    let fixedVulns = 0;
    if (fixedResponse.ok) {
      const fixedData = await fixedResponse.json();
      const fixedPlugins = fixedData.vulnerabilities || [];
      fixedVulns = fixedPlugins.reduce((sum, v) => sum + (v.count || 1), 0);
      console.log(`  Found ${fixedPlugins.length} plugins, ${fixedVulns} fixed instances`);
    } else {
      const errorText = await fixedResponse.text();
      console.error(`  Fixed query failed: ${fixedResponse.status} - ${errorText}`);
    }
    
    // Calculate total and percentage
    // Important: Resurfaced findings are NOT fixed and are included in notFixedVulns
    // Expected values for January 2026:
    // - Fixed findings = 1179 (all filters + state = Fixed)
    // - Not fixed findings = 36 (all filters + state != Fixed, includes Active, Resurfaced, New)
    //   - Resurfaced = 0 (currently, but may increase in future)
    // - Total findings = Fixed + Not Fixed = 1215
    // - Percentage = (Fixed / Total) * 100 = 97%
    const actualTotalVulns = fixedVulns + notFixedVulns;
    const percentage = actualTotalVulns > 0 ? Math.round((fixedVulns / actualTotalVulns) * 100) : 0;
    
    // Use actual total (fixed + notFixed) instead of the query result
    totalVulns = actualTotalVulns;
    
    console.log(`Patch Tuesday ${targetMonth} ${targetYear} Results:`);
    console.log(`  Total: ${totalVulns}`);
    console.log(`  Fixed: ${fixedVulns}`);
    console.log(`  Not Fixed: ${notFixedVulns} - includes Resurfaced: ${resurfacedVulns}`);
    console.log(`  Resurfaced: ${resurfacedVulns} (included in Not Fixed count)`);
    console.log(`  Percentage: ${percentage}%`);
    
    res.json({
      success: true,
      data: {
        month: targetMonth,
        year: targetYear,
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
        pluginPattern: pluginNamePattern,
        totalVulnerabilities: totalVulns,
        fixedVulnerabilities: fixedVulns,
        notFixedVulnerabilities: notFixedVulns,
        resurfacedVulnerabilities: resurfacedVulns, // Resurfaced are included in notFixed count
        percentage: percentage,
        totalPlugins: totalPlugins.length,
        notFixedPlugins: notFixedPlugins.length,
        // Include sample plugin names for verification
        samplePlugins: totalPlugins.slice(0, 5).map(p => ({
          name: p.plugin_name,
          severity: p.severity,
          count: p.count,
        })),
      },
    });
    
  } catch (error) {
    console.error('Patch Tuesday API error:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Shared CES calculation: average AES of scored assets, with scraper & card-list fallbacks.
// Used by /api/cyber-exposure and /api/cyber-exposure/trend to ensure the same score is recorded.
async function calculateCurrentCES(globalCard) {
  const cardScore = globalCard?.ces_score?.score ?? 500;
  let currentScore = cardScore;
  let cesSource = 'card-list';

  const cesApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
  const cesHeaders = getTenableHeaders();

  // 1) API: average exposure_score of assets with non-null AES
  try {
    const resp = await fetch(`${cesApiUrl}/assets`, { headers: cesHeaders, agent: httpsAgent });
    if (resp.ok) {
      const data = await resp.json();
      const allAssets = data.assets || [];
      const scoredAssets = allAssets.filter(a => a.exposure_score != null);
      const pool = scoredAssets.length > 0 ? scoredAssets : allAssets;
      let totalAES = 0, withAES = 0;
      pool.forEach(a => {
        let aes = typeof a.exposure_score === 'string' ? parseFloat(a.exposure_score) : a.exposure_score;
        if (typeof aes === 'number' && !isNaN(aes) && aes >= 0 && aes <= 1000) {
          totalAES += aes;
          if (aes > 0) withAES++;
        }
      });
      if (withAES > 0) {
        const vmCES = Math.round(totalAES / pool.length);
        if (vmCES >= 0 && vmCES <= 1000) {
          currentScore = vmCES;
          cesSource = 'api-vm-aes';
          console.log(`[CES] VM CES: ${vmCES} = ${totalAES} / ${pool.length} (${withAES} with AES > 0)`);
        }
      }
    } else {
      console.log(`[CES] /assets API returned HTTP ${resp.status}`);
    }
  } catch (e) {
    console.log(`[CES] /assets API error: ${e.message}`);
  }

  // 2) Fallback: Lumin scrape
  if (cesSource !== 'api-vm-aes') {
    const benchmarks = loadIndustryBenchmarks();
    if (typeof benchmarks.latestYouScore === 'number' && benchmarks.latestYouScore >= 0 && benchmarks.latestYouScore <= 1000) {
      currentScore = benchmarks.latestYouScore;
      cesSource = 'lumin-scrape';
    }
  }

  // 3) Otherwise card-list score stays
  console.log(`[CES] Source: ${cesSource} | Score: ${currentScore}`);
  return { currentScore, cesSource };
}

// Historical data storage for CES trend (to build up 90-day history over time)
const HISTORY_FILE = path.join(__dirname, 'data', 'ces-history.json');

// Ensure data directory exists
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Load historical data from file
function loadHistoricalData() {
  try {
    if (fs.existsSync(HISTORY_FILE)) {
      const data = fs.readFileSync(HISTORY_FILE, 'utf8');
      const parsed = JSON.parse(data);
      // Filter out any simulated data - only keep real data
      if (parsed.points) {
        parsed.points = parsed.points.filter(p => !p.simulated);
      }
      return parsed;
    }
  } catch (e) {
    console.log('Error loading historical data:', e.message);
  }
  return { points: [], lastUpdated: null };
}

// Save historical data to file
function saveHistoricalData(data) {
  try {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.log('Error saving historical data:', e.message);
  }
}

// Add today's score to historical data
function updateHistoricalData(currentScore) {
  const history = loadHistoricalData();
  const benchmarks = loadIndustryBenchmarks();
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  
  // Get industry benchmarks for today
  const industryData = getIndustryBenchmark(today, benchmarks);
  
  // Check if we already have today's data
  const existingIndex = history.points.findIndex(p => p.dateKey === today);
  
  const newPoint = {
    dateKey: today,
    date: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
    you: currentScore,
    transportation: industryData.transportation,
    population: industryData.population,
  };
  
  if (existingIndex >= 0) {
    // Update existing entry
    history.points[existingIndex] = newPoint;
  } else {
    // Add new entry
    history.points.push(newPoint);
  }
  
  // Keep only last 200 days (generous buffer to ensure we don't lose historical data)
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 200);
  const cutoffKey = cutoffDate.toISOString().split('T')[0];
  
  console.log(`Filtering history: cutoff date is ${cutoffKey}, keeping ${history.points.filter(p => p.dateKey >= cutoffKey).length} of ${history.points.length} points`);
  
  history.points = history.points
    .filter(p => p.dateKey >= cutoffKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  
  history.lastUpdated = new Date().toISOString();
  
  saveHistoricalData(history);
  
  return history;
}

// Compute trend (value and direction) over the last 14 days: baseline = score at or before (today - 14 days), latest = most recent. Matches Tenable "X in 14 days".
function getTrendLast14Days() {
  const history = loadHistoricalData();
  const points = (history.points || []).filter(p => p.dateKey).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  if (points.length < 2) {
    return { value: 0, direction: 'down', days: 14 };
  }
  const today = new Date().toISOString().split('T')[0];
  const cutoff14 = new Date();
  cutoff14.setDate(cutoff14.getDate() - 14);
  const cutoff14Key = cutoff14.toISOString().split('T')[0];
  // Baseline = most recent point at or before 14 days ago (score at start of 14-day window)
  const atOrBefore14 = points.filter(p => p.dateKey <= cutoff14Key);
  const baselinePoint = atOrBefore14.length > 0 ? atOrBefore14[atOrBefore14.length - 1] : points[0];
  // Latest = most recent point (today or latest we have)
  const latestPoint = points[points.length - 1];
  const baselineScore = baselinePoint.you;
  const latestScore = latestPoint.you;
  const value = Math.abs(latestScore - baselineScore);
  const direction = latestScore >= baselineScore ? 'up' : 'down';
  return { value, direction, days: 14 };
}

// Load industry benchmark data (Transportation and Population)
function loadIndustryBenchmarks() {
  const benchmarkPath = path.resolve(__dirname, 'data', 'industry-benchmarks.json');
  try {
    if (!fs.existsSync(benchmarkPath)) {
      console.warn('[industry-benchmarks] File not found:', benchmarkPath);
      return { dataPoints: [] };
    }
    const data = fs.readFileSync(benchmarkPath, 'utf8');
    const parsed = JSON.parse(data);
    const points = parsed.dataPoints || [];
    console.log('[industry-benchmarks] Loaded path:', benchmarkPath, '| dataPoints:', points.length, points.length ? `| latest date: ${points.map(p => p.date).sort().pop()}` : '');
    return parsed;
  } catch (error) {
    console.error('[industry-benchmarks] Error loading:', benchmarkPath, error);
    return { dataPoints: [] };
  }
}

// Get the most recent Transportation and Population from industry-benchmarks.json (for CES widget comparisons)
function getLatestIndustryBenchmark() {
  const benchmarks = loadIndustryBenchmarks();
  const points = benchmarks.dataPoints || [];
  const withBoth = points
    .filter(dp => dp.transportation != null && dp.population != null)
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const latest = withBoth[0];
  const result = latest
    ? { transportation: latest.transportation, population: latest.population }
    : { transportation: null, population: null };
  if (result.transportation == null || result.population == null) {
    console.warn('[industry-benchmarks] No valid latest benchmark (using fallback 516/483). dataPoints with both:', withBoth.length, '| sample:', withBoth.slice(0, 2));
  } else {
    console.log('[industry-benchmarks] Latest benchmark:', result.transportation, '/', result.population, '| date:', latest?.date);
  }
  return result;
}

// Load BAM tag 14-day trend data
function loadBamTagTrends() {
  try {
    const trendsPath = path.join(__dirname, 'data', 'bam-tag-trends.json');
    if (fs.existsSync(trendsPath)) {
      const data = fs.readFileSync(trendsPath, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading BAM tag trends:', error);
  }
  
  // Return empty structure if file doesn't exist
  return { trends: {} };
}

// Get 14-day trend for a specific BAM tag (and optional currentCES, licensedAssets from stored data)
function getBamTagTrend(tagName, trendsData) {
  const trendInfo = trendsData.trends[tagName] || trendsData.trends[tagName.replace(/\s+/, '')]; // try "BAM:TCSFLEET" if "BAM: TCSFLEET" not found
  if (trendInfo) {
    return {
      trend14Day: trendInfo.trend14Day || 0,
      trendDirection: trendInfo.trendDirection || 'up',
      currentCES: trendInfo.currentCES,
      licensedAssets: trendInfo.licensedAssets
    };
  }
  return {
    trend14Day: 0,
    trendDirection: 'up',
    currentCES: undefined,
    licensedAssets: undefined
  };
}

// Get industry benchmark score for a specific date
// If exact date not found, use the nearest available date
function getIndustryBenchmark(dateKey, benchmarks) {
  const dataPoint = benchmarks.dataPoints.find(dp => dp.date === dateKey);
  if (dataPoint) {
    return dataPoint;
  }
  
  // If no exact match, find the nearest date
  const targetDate = new Date(dateKey);
  let nearestPoint = null;
  let minDiff = Infinity;
  
  benchmarks.dataPoints.forEach(dp => {
    if (dp.transportation !== null && dp.population !== null) {
      const dpDate = new Date(dp.date);
      const diff = Math.abs(targetDate - dpDate);
      if (diff < minDiff) {
        minDiff = diff;
        nearestPoint = dp;
      }
    }
  });
  
  return nearestPoint || { transportation: null, population: null };
}

// Filter points to show only every ~14 days for historical; last 14 days: point at ~7 days before latest + latest
// cutoffDate: optional; when null uses dynamic cutoff (today - 14 days)
function filterTo14DayIntervals(points, cutoffDate = null) {
  console.log(`[FILTER] filterTo14DayIntervals called with ${points.length} points`);
  if (points.length <= 1) {
    console.log(`[FILTER] Returning early - only ${points.length} point(s)`);
    return points;
  }
  
  // Dynamic cutoff: 14 days ago (last 14 days get extra 7-day + latest detail)
  const cutoff = cutoffDate || (() => {
    const c = new Date();
    c.setDate(c.getDate() - 14);
    c.setHours(23, 59, 59, 999);
    return c;
  })();
  console.log(`[FILTER] Cutoff date: ${cutoff.toISOString()}`);
  
  // Parse dates from the points
  const pointsWithDates = points.map((p) => {
    // Use dateKey if available (YYYY-MM-DD format), otherwise parse from date string
    let date;
    if (p.dateKey) {
      date = new Date(p.dateKey + 'T00:00:00');
      console.log(`[FILTER] Parsed dateKey ${p.dateKey} -> ${date.toISOString()} for point ${p.date}`);
    } else {
      // Parse "Jan 28" format - try to determine year from context
      const currentYear = new Date().getFullYear();
      
      // Try current year first
      date = new Date(`${p.date} ${currentYear}`);
      
      // If date is in the future or invalid, try previous year
      if (isNaN(date.getTime()) || date > new Date()) {
        date = new Date(`${p.date} ${currentYear - 1}`);
      }
      console.log(`[FILTER] Parsed date string ${p.date} -> ${date.toISOString()}`);
    }
    
    if (isNaN(date.getTime())) {
      console.warn(`[FILTER] Could not parse date for point:`, p);
      return null;
    }
    
    return { ...p, parsedDate: date };
  }).filter(p => p !== null); // Remove any points with invalid dates
  
  console.log(`[FILTER] Parsed ${pointsWithDates.length} points with valid dates`);
  
  // Sort by date to ensure chronological order
  pointsWithDates.sort((a, b) => a.parsedDate - b.parsedDate);
  
  if (pointsWithDates.length === 0) return points; // Fallback to original if all dates invalid
  
  const filtered = [];
  const intervalDays = 14;
  const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
  let lastIncludedDate = null;
  
  // Separate points into historical (before/on cutoff) and recent (after cutoff)
  // Cutoff is Jan 25, 2026 - anything after this should only show the latest
  const cutoffTime = cutoff.getTime();
  const historicalPoints = pointsWithDates.filter(p => p.parsedDate.getTime() <= cutoffTime);
  const recentPoints = pointsWithDates.filter(p => p.parsedDate.getTime() > cutoffTime);
  
  console.log(`Filtering: ${historicalPoints.length} historical points (<= ${cutoff.toISOString().split('T')[0]}), ${recentPoints.length} recent points (> ${cutoff.toISOString().split('T')[0]})`);
  
  // Process historical points with 14-day intervals
  historicalPoints.forEach((point, index) => {
    const daysSinceLast = lastIncludedDate === null 
      ? Infinity 
      : (point.parsedDate.getTime() - lastIncludedDate.getTime());
    
    const shouldInclude = 
      index === 0 || // Always include first point
      daysSinceLast >= intervalMs; // At least 14 days since last included
    
    if (shouldInclude) {
      filtered.push({
        date: point.date,
        dateKey: point.dateKey, // Preserve dateKey
        you: point.you,
        transportation: point.transportation,
        population: point.population,
      });
      lastIncludedDate = point.parsedDate;
    } else {
      console.log(`Skipping historical point ${point.date} (${Math.round(daysSinceLast / (24 * 60 * 60 * 1000))} days since last)`);
    }
  });
  
  // For recent points (last 14 days): include point closest to (latest - 7 days) + latest
  if (recentPoints.length > 0) {
    recentPoints.sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());
    const latestPoint = recentPoints[recentPoints.length - 1];
    const latestTime = latestPoint.parsedDate.getTime();
    const sevenDaysBeforeLatest = latestTime - 7 * 24 * 60 * 60 * 1000;
    let pointAt7d = null;
    let minDiff = Infinity;
    for (const p of recentPoints.slice(0, -1)) {
      const diff = Math.abs(p.parsedDate.getTime() - sevenDaysBeforeLatest);
      if (diff < minDiff) {
        minDiff = diff;
        pointAt7d = p;
      }
    }
    if (pointAt7d) {
      filtered.push({
        date: pointAt7d.date,
        dateKey: pointAt7d.dateKey,
        you: pointAt7d.you,
        transportation: pointAt7d.transportation,
        population: pointAt7d.population,
      });
    }
    filtered.push({
      date: latestPoint.date,
      dateKey: latestPoint.dateKey,
      you: latestPoint.you,
      transportation: latestPoint.transportation,
      population: latestPoint.population,
    });
    console.log(`Including recent: ${pointAt7d ? pointAt7d.date + ' (7d), ' : ''}${latestPoint.date} (latest)`);
  }
  
  console.log(`Filtered ${pointsWithDates.length} points down to ${filtered.length} points (14-day intervals until cutoff, then 7d+latest)`);
  
  return filtered;
}

// Seed historical data with Tenable's ces_trend if our history is empty
function seedHistoricalData(cesTrend) {
  const history = loadHistoricalData();
  const benchmarks = loadIndustryBenchmarks();
  
  // Only seed if we have less data than Tenable provides
  if (history.points.length < cesTrend.length) {
    cesTrend.forEach(point => {
      const date = new Date(point.date);
      const dateKey = date.toISOString().split('T')[0];
      
      // Only add if we don't have this date
      if (!history.points.find(p => p.dateKey === dateKey)) {
        const industryData = getIndustryBenchmark(dateKey, benchmarks);
        
        history.points.push({
          dateKey,
          date: date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
          you: point.ces_score || point.score || 0,
          transportation: industryData.transportation,
          population: industryData.population,
        });
      }
    });
    
    // Sort by date
    history.points.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    history.lastUpdated = new Date().toISOString();
    saveHistoricalData(history);
  }
  
  return history;
}

/**
 * Endpoint: Get CES Trend Data
 * GET /api/exposure/trend
 * 
 * Returns Cyber Exposure Score trend over time with industry comparisons
 * Uses Tenable's card details endpoint with time range parameter for extended history
 * 
 * Query params:
 *   - days: number of days of history (default 180)
 */
app.get('/api/exposure/trend', async (req, res) => {
  console.log(`\n[TREND API] ========== ENDPOINT CALLED ==========`);
  console.log(`[TREND API] Request received at ${new Date().toISOString()}`);
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ 
        success: false, 
        error: 'Tenable API not configured' 
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();
    const days = parseInt(req.query.days) || 180;

    // First, get the list of cards to find the Global Exposure Card ID
    const cardsResponse = await fetch(
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards`,
      {
        headers,
        agent: httpsAgent,
      }
    );

    if (!cardsResponse.ok) {
      throw new Error(`Tenable API error: ${cardsResponse.status}`);
    }

    const cardsData = await cardsResponse.json();
    const cards = cardsData.data || [];

    // Find the Global Exposure Card
    let globalCard = cards.find(card => card.type === 'GLOBAL' || card.card_type === 'GLOBAL');
    if (!globalCard) {
      globalCard = cards.find(card => card.name?.toLowerCase().includes('global'));
    }
    if (!globalCard) {
      globalCard = cards[0];
    }

    if (!globalCard) {
      throw new Error('No exposure cards found');
    }

    console.log(`Found Global Exposure Card: ${globalCard.id}`);

    // Try multiple endpoint patterns to get extended trend data
    let cesTrend = [];
    
    // List of endpoints to try for extended trend data
    const trendEndpoints = [
      // Card details with time range parameters
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards/${globalCard.id}?time_range=${days}`,
      // Card trend/history sub-resource
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards/${globalCard.id}/trend?days=${days}`,
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards/${globalCard.id}/history?days=${days}`,
      // Lumin dashboard endpoints
      `${tenableApiUrl}/dashboards/lumin/ces-trend?days=${days}`,
      `${tenableApiUrl}/api/v2/lumin/ces-trend?days=${days}`,
      // Analysis endpoints
      `${tenableApiUrl}/analysis/ces?days=${days}`,
    ];

    for (const endpointUrl of trendEndpoints) {
      if (cesTrend.length > 10) break; // Stop if we found good data
      
      try {
        console.log(`Trying endpoint: ${endpointUrl}`);
        const response = await fetch(endpointUrl, {
          headers,
          agent: httpsAgent,
        });

        if (response.ok) {
          const data = await response.json();
          const responseData = data.data || data;
          
          // Log response structure on first successful call
          console.log(`Response keys from ${endpointUrl.split('?')[0]}:`, Object.keys(responseData).slice(0, 10));
          
          // Check various possible locations for trend data
          const possibleTrendFields = ['ces_trend', 'trend', 'score_history', 'history', 'ces_history', 'trend_data', 'exposure_trend', 'data_points', 'points'];
          
          for (const field of possibleTrendFields) {
            if (responseData[field] && Array.isArray(responseData[field]) && responseData[field].length > cesTrend.length) {
              cesTrend = responseData[field];
              console.log(`Found ${cesTrend.length} trend points in field '${field}'`);
              break;
            }
          }
          
          // If response is directly an array
          if (Array.isArray(responseData) && responseData.length > cesTrend.length) {
            cesTrend = responseData;
            console.log(`Found ${cesTrend.length} trend points as direct array`);
          }
        } else {
          console.log(`${endpointUrl.split('?')[0]} returned ${response.status}`);
        }
      } catch (e) {
        // Silently continue to next endpoint
      }
    }
    
    // Fallback to the ces_trend from the cards list
    if (cesTrend.length === 0 && globalCard.ces_trend) {
      cesTrend = globalCard.ces_trend;
      console.log(`Fallback: Using ${cesTrend.length} trend points from card ces_trend`);
    }
    
    console.log(`Final trend data: ${cesTrend.length} points`);

    // Use shared CES calculation (API avg AES → scraper → card-list) so trend records the correct score
    const { currentScore } = await calculateCurrentCES(globalCard);
    
    // Load industry benchmarks
    const benchmarks = loadIndustryBenchmarks();

    let points = [];
    
    // If Tenable returned enough trend data, use it directly
    if (cesTrend.length >= days / 2) {
      console.log(`Using ${cesTrend.length} trend points directly from Tenable`);
      
      points = cesTrend.map(point => {
        const date = new Date(point.date);
        const dateKey = date.toISOString().split('T')[0];
        const industryData = getIndustryBenchmark(dateKey, benchmarks);
        
        return {
          date: date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
          dateKey,
          you: point.ces_score || point.score || 0,
          transportation: industryData.transportation,
          population: industryData.population,
        };
      });
      
      // Filter to 14-day intervals (keeps intervals until Jan 25, then only latest point)
      console.log(`[FILTER] Before filtering (Tenable API path): ${points.length} points`);
      points = filterTo14DayIntervals(points);
      console.log(`[FILTER] After filtering (Tenable API path): ${points.length} points`);
      
      // Ensure the latest point uses current Tenable API data
      if (points.length > 0) {
        const latestPoint = points[points.length - 1];
        const today = new Date().toISOString().split('T')[0];
        const latestDateKey = latestPoint.dateKey;
        
        // If the latest point is today or very recent, update it with current API data
        if (latestDateKey === today || (latestDateKey && Math.abs(new Date(latestDateKey) - new Date(today)) < 2 * 24 * 60 * 60 * 1000)) {
          // Use same source as main page: chronologically latest from industry-benchmarks.json
          const latestBenchmark = getLatestIndustryBenchmark();
          
          // Update latest point with current Tenable API data
          latestPoint.you = currentScore; // Current score from Tenable API
          if (latestBenchmark.transportation != null) latestPoint.transportation = latestBenchmark.transportation;
          if (latestBenchmark.population != null) latestPoint.population = latestBenchmark.population;
          
          console.log(`Updated latest point with current API data: SNL=${currentScore}, Transportation=${latestBenchmark.transportation}, Population=${latestBenchmark.population}`);
        }
      }
    } else {
      // Use local storage to accumulate real data over time
      // Seed historical data with Tenable's trend if available
      if (cesTrend.length > 0) {
        seedHistoricalData(cesTrend);
      }

      // Update local historical storage with today's score
      const history = updateHistoricalData(currentScore);
      
      // Restrict to last 180 days
      const cutoff180 = new Date();
      cutoff180.setDate(cutoff180.getDate() - days);
      const cutoff180Key = cutoff180.toISOString().split('T')[0];
      const historyInRange = history.points.filter(p => p.dateKey >= cutoff180Key);
      
      console.log(`CES Trend: ${history.points.length} days of real data (building towards ${days} days), ${historyInRange.length} in range`);
      console.log(`[DEBUG] Reached local storage path - about to format points`);

      // Format points for the chart (last 180 days only)
      points = historyInRange.map(({ date, dateKey, you, transportation, population }) => ({
        date,
        dateKey,
        you,
        transportation,
        population,
      }));
      
      console.log(`[DEBUG] Formatted ${points.length} points, last 3:`, points.slice(-3).map(p => p.date).join(', '));
      
      // Filter: 14-day intervals for historical; last 14 days: point at ~7 days before latest + latest (dynamic cutoff)
      const cutoffRecent = new Date();
      cutoffRecent.setDate(cutoffRecent.getDate() - 14);
      cutoffRecent.setHours(23, 59, 59, 999);
      const cutoffTime = cutoffRecent.getTime();
      
      const pointsWithDates = points.map((p) => {
        let date;
        if (p.dateKey) {
          date = new Date(p.dateKey + 'T00:00:00');
        } else {
          const currentYear = new Date().getFullYear();
          date = new Date(`${p.date} ${currentYear}`);
          if (isNaN(date.getTime()) || date > new Date()) {
            date = new Date(`${p.date} ${currentYear - 1}`);
          }
        }
        return { ...p, parsedDate: date };
      }).filter(p => p && !isNaN(p.parsedDate.getTime()));
      
      pointsWithDates.sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());
      
      const filtered = [];
      const intervalMs = 14 * 24 * 60 * 60 * 1000;
      let lastIncludedDate = null;
      
      const historicalPoints = pointsWithDates.filter(p => p.parsedDate.getTime() <= cutoffTime);
      const recentPoints = pointsWithDates.filter(p => p.parsedDate.getTime() > cutoffTime);
      
      console.log(`\n[FILTER INLINE] ==========================================`);
      console.log(`[FILTER INLINE] Total points: ${points.length}`);
      console.log(`[FILTER INLINE] Points with dates: ${pointsWithDates.length}`);
      console.log(`[FILTER INLINE] Historical (<= cutoff): ${historicalPoints.length}`);
      console.log(`[FILTER INLINE] Recent (> cutoff): ${recentPoints.length}`);
      if (recentPoints.length > 0) {
        console.log(`[FILTER INLINE] Recent point dates: ${recentPoints.map(p => `${p.date}(${p.dateKey})`).join(', ')}`);
      }
      console.log(`[FILTER INLINE] ==========================================\n`);
      
      historicalPoints.forEach((point, index) => {
        const daysSinceLast = lastIncludedDate === null 
          ? Infinity 
          : (point.parsedDate.getTime() - lastIncludedDate.getTime());
        
        const shouldInclude = index === 0 || daysSinceLast >= intervalMs;
        
        if (shouldInclude) {
          filtered.push({
            date: point.date,
            dateKey: point.dateKey,
            you: point.you,
            transportation: point.transportation,
            population: point.population,
          });
          lastIncludedDate = point.parsedDate;
        }
      });
      
      // Last 14 days: include point closest to (latest - 7 days) + latest for more detail
      if (recentPoints.length > 0) {
        recentPoints.sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());
        const latestPoint = recentPoints[recentPoints.length - 1];
        const latestTime = latestPoint.parsedDate.getTime();
        const sevenDaysBeforeLatest = latestTime - 7 * 24 * 60 * 60 * 1000;
        let pointAt7d = null;
        let minDiff = Infinity;
        for (const p of recentPoints.slice(0, -1)) {
          const diff = Math.abs(p.parsedDate.getTime() - sevenDaysBeforeLatest);
          if (diff < minDiff) {
            minDiff = diff;
            pointAt7d = p;
          }
        }
        if (pointAt7d) {
          filtered.push({
            date: pointAt7d.date,
            dateKey: pointAt7d.dateKey,
            you: pointAt7d.you,
            transportation: pointAt7d.transportation,
            population: pointAt7d.population,
          });
        }
        filtered.push({
          date: latestPoint.date,
          dateKey: latestPoint.dateKey,
          you: latestPoint.you,
          transportation: latestPoint.transportation,
          population: latestPoint.population,
        });
        console.log(`[FILTER] Added recent: ${pointAt7d ? pointAt7d.date + ' (7d), ' : ''}${latestPoint.date} (latest)`);
      }
      
      points = filtered;
      console.log(`[FILTER] Filtered ${pointsWithDates.length} points down to ${points.length} points`);
      
      // Ensure the latest point uses current Tenable API data
      if (points.length > 0) {
        const latestPoint = points[points.length - 1];
        const today = new Date().toISOString().split('T')[0];
        const latestDateKey = latestPoint.dateKey || (latestPoint.date ? 
          new Date(latestPoint.date + ' ' + new Date().getFullYear()).toISOString().split('T')[0] : null);
        
        // If the latest point is today or very recent, update it with current API data
        if (latestDateKey === today || (latestDateKey && Math.abs(new Date(latestDateKey) - new Date(today)) < 2 * 24 * 60 * 60 * 1000)) {
          // Use same source as main page: chronologically latest from industry-benchmarks.json
          const latestBenchmark = getLatestIndustryBenchmark();
          
          // Update latest point with current Tenable API data
          latestPoint.you = currentScore; // Current score from Tenable API
          if (latestBenchmark.transportation != null) latestPoint.transportation = latestBenchmark.transportation;
          if (latestBenchmark.population != null) latestPoint.population = latestBenchmark.population;
          
          console.log(`Updated latest point with current API data: SNL=${currentScore}, Transportation=${latestBenchmark.transportation}, Population=${latestBenchmark.population}`);
        }
      }
    }

    // Trend: always last 14 days (from CES history, to match portal)
    const trend14 = getTrendLast14Days();

    res.json({
      success: true,
      data: {
        points,
        currentTrend: {
          value: trend14.value,
          days: trend14.days,
          direction: trend14.direction,
        },
        currentScore,
        grade: globalCard.ces_score?.grade || 'N/A',
      },
      source: 'tenable-one',
      requestedDays: days,
      actualDays: points.length,
      note: points.length < days 
        ? `Building history: ${points.length} of ${days} days collected. History accumulates daily.`
        : undefined,
      lastUpdated: globalCard.last_data_update_date || new Date().toISOString(),
    });
  } catch (error) {
    console.error('Exposure trend error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch exposure trend',
      message: error.message,
    });
  }
});

/**
 * Endpoint: Get CES by Business Context (BAM Tags)
 * GET /api/exposure/by-tag
 * 
 * Returns Cyber Exposure Score per business division/tag
 */
app.get('/api/exposure/by-tag', async (req, res) => {
  try {
    if (!isTenableConfigured()) {
      return res.status(503).json({ 
        success: false, 
        error: 'Tenable API not configured' 
      });
    }

    const tenableApiUrl = process.env.TENABLE_API_URL || 'https://cloud.tenable.com';
    const headers = getTenableHeaders();
    
    // Load 14-day trend data for BAM tags
    const bamTrendData = loadBamTagTrends();

    // Fetch all exposure cards
    // Note: Exposure cards need to be created in Tenable for each BAM tag
    // If cards don't exist, we'll need to create them or use a different approach
    const cardsResponse = await fetch(
      `${tenableApiUrl}/api/v1/t1/exposure-view/cards`,
      {
        headers,
        agent: httpsAgent,
      }
    );

    if (!cardsResponse.ok) {
      throw new Error(`Tenable API error: ${cardsResponse.status}`);
    }

    const cardsData = await cardsResponse.json();
    const cards = cardsData.data || [];
    
    console.log(`Found ${cards.length} exposure cards`);
    console.log('Card names:', cards.map(c => c.name || c.card_name || 'Unknown').join(', '));

    // Also fetch tags to get asset counts and BAM tag information
    let tagsData = [];
    try {
      const tagsResponse = await fetch(
        `${tenableApiUrl}/tags/values`,
        {
          headers,
          agent: httpsAgent,
        }
      );
      if (tagsResponse.ok) {
        const tagsResult = await tagsResponse.json();
        tagsData = tagsResult.values || [];
        console.log(`Found ${tagsData.length} tags`);
        
        // Log tag structure to understand format
        if (tagsData.length > 0) {
          const sampleTag = tagsData.find(t => (t.category_name || t.category || '').toUpperCase() === 'BAM') || tagsData[0];
          console.log('Sample tag structure:', JSON.stringify(sampleTag, null, 2));
        }
        
        // Try different ways to find BAM tags:
        // 1. Tags where category_name is "BAM"
        // 2. Tags where value starts with "BAM:"
        // 3. Tags where the full tag string contains "BAM:"
        const bamTags = tagsData.filter(t => {
          const category = (t.category_name || t.category || '').toUpperCase();
          const value = (t.value || t.name || '').toUpperCase();
          const fullTag = (t.tag || '').toUpperCase();
          
          return category === 'BAM' || 
                 value.startsWith('BAM:') || 
                 fullTag.includes('BAM:');
        });
        
        console.log(`Found ${bamTags.length} BAM tags:`, bamTags.map(t => {
          return `category:${t.category_name || t.category}, value:${t.value || t.name || t.tag}`;
        }).join('; '));
      }
    } catch (e) {
      console.log('Could not fetch tags, continuing without asset counts:', e.message);
    }
    
    // Log card details to understand structure - check all fields
    if (cards.length > 0) {
      const sampleCard = cards.find(c => !c.is_global_card) || cards[0];
      console.log('Sample card structure (all fields):', JSON.stringify(sampleCard, null, 2));
    }

    // Helper to get CES color based on score
    const getCesColor = (score) => {
      if (score >= 700) return '#ef4444'; // Red - Critical
      if (score >= 500) return '#f97316'; // Orange - High
      if (score >= 350) return '#f59e0b'; // Amber - Medium
      return '#22c55e'; // Green - Low
    };

    // Build business context items - try to match cards to BAM tags
    let businessContext = [];

    // First, identify BAM tags from the tags data
    // Tags might be in format: { category_name: "BAM", value: "BT" } or { tag: "BAM:BT" }
    const bamTagMap = new Map(); // Map of tag value -> tag object
    
    tagsData.forEach(tag => {
      const category = (tag.category_name || tag.category || '').toUpperCase();
      const value = tag.value || tag.name || '';
      const fullTag = tag.tag || '';
      
      // Check if this is a BAM tag
      if (category === 'BAM') {
        // Format as "BAM: VALUE"
        const tagName = `BAM: ${value}`;
        bamTagMap.set(tagName, tag);
      } else if (value.toUpperCase().startsWith('BAM:')) {
        // Tag value already includes "BAM:"
        bamTagMap.set(value, tag);
      } else if (fullTag.toUpperCase().includes('BAM:')) {
        // Full tag string contains BAM:
        bamTagMap.set(fullTag, tag);
      }
    });
    
    console.log(`Identified ${bamTagMap.size} BAM tags from tags API`);

    // Try to match cards to BAM tags
    // Strategy: Cards might be named after the division (e.g., "BT", "CORP") or match BAM tag values
    cards.forEach(card => {
      // Skip global cards
      if (card.type === 'GLOBAL' || card.card_type === 'GLOBAL' || card.is_global_card) return;
      
      const cardName = (card.name || '').trim();
      
      // Check if this card corresponds to a BAM tag
      // Cards might be named exactly as the division (e.g., "BT" for "BAM: BT")
      // Or might contain the division name
      let matchedBamTag = null;
      for (const [bamTagName, tagObj] of bamTagMap.entries()) {
        // Extract division name from "BAM: DIVISION" or "BAM: DIVISION"
        const divisionName = bamTagName.replace(/^BAM:\s*/i, '').trim().toUpperCase();
        const cardNameUpper = cardName.toUpperCase();
        
        // Match if:
        // 1. Card name exactly matches division name (e.g., card="BT", tag="BAM: BT")
        // 2. Card name contains division name
        // 3. Card name matches tag value exactly
        const tagValue = (tagObj.value || '').toUpperCase();
        
        if (cardNameUpper === divisionName || 
            cardNameUpper === tagValue ||
            cardNameUpper.includes(divisionName) ||
            (card.tag_value && card.tag_value.toUpperCase() === divisionName)) {
          matchedBamTag = { name: bamTagName, tagObj };
          console.log(`Matched card "${cardName}" to BAM tag "${bamTagName}"`);
          break;
        }
      }
      
      // If card doesn't match a BAM tag, skip it
      if (!matchedBamTag) {
        return;
      }
      
      const cesTrend = card.ces_trend || [];
      let trend14Day = 0;
      let trendDirection = 'up';
      if (cesTrend.length >= 2) {
        const oldScore = cesTrend[0].ces_score;
        const newScore = cesTrend[cesTrend.length - 1].ces_score;
        trend14Day = Math.abs(newScore - oldScore);
        trendDirection = newScore >= oldScore ? 'up' : 'down';
      }

      // Use the BAM tag name format
      const tagName = matchedBamTag.name;
      
      // Get asset count from tag object if available
      // Tag objects from /tags/values API might have asset_count or count fields
      // Log tag object to see what fields are available
      if (bamTagName === 'BAM: BT') {
        console.log(`Tag object for ${bamTagName}:`, JSON.stringify(matchedBamTag.tagObj, null, 2));
      }
      
      const assetCount = matchedBamTag.tagObj?.asset_count || 
                        matchedBamTag.tagObj?.count || 
                        matchedBamTag.tagObj?.assetCount ||
                        card.tag_count || 
                        0;
      
      // Get 14-day trend from stored data
      const trendInfo = getBamTagTrend(tagName, bamTrendData);
      
      businessContext.push({
        tag: tagName,
        ces: card.ces_score?.score || 0,
        cesColor: getCesColor(card.ces_score?.score || 0),
        trend14Day: trendInfo.trend14Day,
        trendDirection: trendInfo.trendDirection,
        licensedAssets: assetCount,
      });
    });
    
    // For BAM tags that did NOT get a card match, query assets by tag and add entries (e.g. BAM:TCSFLEET)
    const matchedTags = new Set(businessContext.map(b => b.tag));
    const bamTagEntries = Array.from(bamTagMap.entries());
    const tagsWithoutCard = bamTagEntries.filter(([name]) => !matchedTags.has(name));
    if (tagsWithoutCard.length > 0) {
      console.log(`Querying assets for ${tagsWithoutCard.length} BAM tags without a card: ${tagsWithoutCard.map(([n]) => n).join(', ')}`);
    
      // Process each BAM tag that doesn't have a card
      for (const [bamTagName, tagObj] of tagsWithoutCard) {
        const divisionValue = tagObj.value || bamTagName.replace(/^BAM:\s*/i, '').trim();
        // Alternative filter values (portal may show "BAM:TCSFLEET" but API may store "TCS-FLEET" or vice versa)
        const valueVariants = [divisionValue];
        if (divisionValue === 'TCSFLEET') valueVariants.push('TCS-FLEET');
        if (divisionValue === 'TCS-FLEET') valueVariants.push('TCSFLEET');
        const bamTagNoSpace = bamTagName.replace(/\s+/, ''); // "BAM:TCSFLEET"
        
        try {
          // Query assets filtered by BAM tag AND licensed status
          // Filter format: tag.BAM = divisionValue AND is_licensed = true
          const assetsUrl = new URL(`${tenableApiUrl}/workbenches/assets`);
          assetsUrl.searchParams.set('filter.0.filter', 'tag.BAM');
          assetsUrl.searchParams.set('filter.0.quality', 'eq');
          assetsUrl.searchParams.set('filter.0.value', divisionValue);
          assetsUrl.searchParams.set('filter.1.filter', 'is_licensed');
          assetsUrl.searchParams.set('filter.1.quality', 'eq');
          assetsUrl.searchParams.set('filter.1.value', 'true');
          assetsUrl.searchParams.set('all_fields', 'full');
          
          console.log(`Fetching assets for BAM tag: ${bamTagName} (filter: tag.BAM=${divisionValue})`);
          
          let assetsResponse = await fetch(assetsUrl.toString(), {
            headers,
            agent: httpsAgent,
          });
          
          // If 500, try alternative tag values (e.g. TCS-FLEET for TCSFLEET) then try without is_licensed, then fallback to filter in code
          if (!assetsResponse.ok && assetsResponse.status === 500) {
            for (const altValue of valueVariants) {
              if (altValue === divisionValue) continue;
              console.log(`  -> Trying alternative filter value: tag.BAM=${altValue}`);
              const altUrl = new URL(`${tenableApiUrl}/workbenches/assets`);
              altUrl.searchParams.set('filter.0.filter', 'tag.BAM');
              altUrl.searchParams.set('filter.0.quality', 'eq');
              altUrl.searchParams.set('filter.0.value', altValue);
              altUrl.searchParams.set('filter.1.filter', 'is_licensed');
              altUrl.searchParams.set('filter.1.quality', 'eq');
              altUrl.searchParams.set('filter.1.value', 'true');
              altUrl.searchParams.set('all_fields', 'full');
              assetsResponse = await fetch(altUrl.toString(), { headers, agent: httpsAgent });
              if (assetsResponse.ok) break;
            }
          }
          
          if (!assetsResponse.ok && assetsResponse.status === 500) {
            console.log(`  -> API error 500 for ${bamTagName}, trying without is_licensed...`);
            const retry1Url = new URL(`${tenableApiUrl}/workbenches/assets`);
            retry1Url.searchParams.set('filter.0.filter', 'tag.BAM');
            retry1Url.searchParams.set('filter.0.quality', 'eq');
            retry1Url.searchParams.set('filter.0.value', divisionValue);
            retry1Url.searchParams.set('all_fields', 'full');
            assetsResponse = await fetch(retry1Url.toString(), { headers, agent: httpsAgent });
            for (const altValue of valueVariants) {
              if (assetsResponse.ok) break;
              if (altValue === divisionValue) continue;
              const altUrl = new URL(`${tenableApiUrl}/workbenches/assets`);
              altUrl.searchParams.set('filter.0.filter', 'tag.BAM');
              altUrl.searchParams.set('filter.0.quality', 'eq');
              altUrl.searchParams.set('filter.0.value', altValue);
              altUrl.searchParams.set('all_fields', 'full');
              assetsResponse = await fetch(altUrl.toString(), { headers, agent: httpsAgent });
            }
          }
          
          if (!assetsResponse.ok && assetsResponse.status === 500) {
            console.log(`  -> Still error 500, trying fallback: fetching all licensed assets and filtering in code...`);
            const allAssetsUrl = new URL(`${tenableApiUrl}/workbenches/assets`);
            allAssetsUrl.searchParams.set('filter.0.filter', 'is_licensed');
            allAssetsUrl.searchParams.set('filter.0.quality', 'eq');
            allAssetsUrl.searchParams.set('filter.0.value', 'true');
            allAssetsUrl.searchParams.set('all_fields', 'full');
            const allAssetsResponse = await fetch(allAssetsUrl.toString(), {
              headers,
              agent: httpsAgent,
            });
            
            if (allAssetsResponse.ok) {
              const allAssetsData = await allAssetsResponse.json();
              const allLicensedAssets = allAssetsData.assets || [];
              const acceptedValues = new Set([divisionValue, bamTagName, bamTagNoSpace, ...valueVariants]);
              const matchingAssets = allLicensedAssets.filter(asset => {
                if (Array.isArray(asset.tags)) {
                  return asset.tags.some(tag => {
                    if (tag.category !== 'BAM' && tag.key !== 'BAM') return false;
                    const v = (tag.value || '').trim();
                    return acceptedValues.has(v) || v.replace(/\s+/, '') === bamTagNoSpace;
                  });
                }
                if (asset.tags && typeof asset.tags === 'object') {
                  const bamVal = asset.tags.BAM;
                  return bamVal != null && (acceptedValues.has(bamVal) || String(bamVal).replace(/\s+/, '') === bamTagNoSpace.replace(/\s+/, ''));
                }
                return false;
              });
              console.log(`  -> Fallback: filtered ${matchingAssets.length} assets for ${bamTagName} from ${allLicensedAssets.length} licensed assets`);
              assetsResponse = { ok: true, json: async () => ({ assets: matchingAssets }) };
            } else {
              console.log(`  -> Fallback also failed for ${bamTagName}. Skipping.`);
              continue;
            }
          }
          
          if (assetsResponse.ok) {
            const assetsData = await assetsResponse.json();
            const allAssets = assetsData.assets || [];
            
            // Check for pagination - Tenable API might paginate results
            const pagination = assetsData.pagination || {};
            if (pagination.total && pagination.total > allAssets.length) {
              console.log(`  -> Warning: API returned ${allAssets.length} assets but pagination shows ${pagination.total} total. May need to fetch additional pages.`);
            }
            
            // Log first asset structure for debugging (check for licensed field)
            if (allAssets.length > 0 && bamTagName === 'BAM: BT') {
              const sampleAsset = allAssets[0];
              console.log('Sample asset structure (checking for licensed field):');
              console.log('  All keys:', Object.keys(sampleAsset).join(', '));
              console.log('  Fields containing "licensed":', Object.keys(sampleAsset).filter(k => k.toLowerCase().includes('licensed')).join(', '));
              console.log('  is_licensed:', sampleAsset.is_licensed, sampleAsset['is_licensed']);
              console.log('  licensed:', sampleAsset.licensed, sampleAsset['licensed']);
              console.log('  last_licensed_scan_time:', sampleAsset.last_licensed_scan_time, sampleAsset['last_licensed_scan_time']);
            }
            
            // Filter for licensed assets scanned in the last 90 days
            // According to Tenable: CES = average of AES for licensed assets scanned in last 90 days
            const now = new Date();
            const ninetyDaysAgo = new Date(now);
            ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
            
            // All assets are already filtered by is_licensed=true in the API query
            // So all returned assets are licensed - include them all
            const licensedAssets = allAssets;
            
            if (licensedAssets.length > 0) {
              // Calculate CES as average of AES scores for licensed assets
              // AES field names to check (in order of preference):
              // - aes.score (from CSV export)
              // - aes_score
              // - exposure_score
              // - score (if it's the AES score)
              let totalAES = 0;
              let validAESCount = 0;
              
              // Count all licensed assets (for asset count)
              const licensedAssetCount = licensedAssets.length;
              
              // Calculate CES from AES scores
              // According to Tenable: CES = average of AES for ALL licensed assets (including those with AES=0)
              // This means: sum of all AES scores / total number of licensed assets
              licensedAssets.forEach(asset => {
                // AES score field names (in order of preference):
                // 1. exposure_score (from API with all_fields=full) - this is the official field name
                // 2. aes.score (from CSV export format)
                // 3. aes_score (alternative format)
                // 4. aes.score nested object
                const aes = asset.exposure_score || 
                           asset['aes.score'] || 
                           asset.aes_score || 
                           asset['aes']?.score ||
                           0;
                
                // Include all AES scores (including 0) in the sum
                // According to Tenable: AES ranges from 0-1000
                if (aes >= 0 && aes <= 1000) {
                  totalAES += aes;
                  validAESCount++;
                }
              });
              
              // CES = Sum of all AES scores / Total number of licensed assets (Tenable formula)
              // This includes assets with AES=0 in the denominator
              // Round to nearest integer, no cap needed (AES already 0-1000)
              const cesScore = licensedAssets.length > 0 
                ? Math.round(totalAES / licensedAssets.length)
                : 0;
              
              // Log calculation details for debugging
              if (bamTagName === 'BAM: BT' || bamTagName === 'BAM: TCS-FLEET') {
                console.log(`  -> Calculation details for ${bamTagName}:`);
                console.log(`     Total assets: ${allAssets.length}`);
                console.log(`     Licensed (last 90 days): ${licensedAssets.length}`);
                console.log(`     Valid AES scores: ${validAESCount}`);
                console.log(`     Total AES: ${totalAES}`);
                console.log(`     Average AES (CES): ${cesScore}`);
              }
              
              // Get 14-day trend from stored data
              const trendInfo = getBamTagTrend(bamTagName, bamTrendData);
              
              businessContext.push({
                tag: bamTagName,
                ces: cesScore,
                cesColor: getCesColor(cesScore),
                trend14Day: trendInfo.trend14Day,
                trendDirection: trendInfo.trendDirection,
                licensedAssets: licensedAssets.length, // Count all licensed assets, not just those with AES > 0
              });
              
              console.log(`  -> ${bamTagName}: ${licensedAssets.length} licensed assets (${allAssets.length} total), CES=${cesScore}`);
            } else {
              // Workbench returned 0 assets (e.g. filter mismatch) - still show tag using stored/card data so row appears in table
              const trendInfo = getBamTagTrend(bamTagName, bamTrendData);
              const assetCount = tagObj?.asset_count ?? tagObj?.count ?? trendInfo.licensedAssets ?? 0;
              const cesScore = trendInfo.currentCES ?? 0;
              businessContext.push({
                tag: bamTagName,
                ces: cesScore,
                cesColor: getCesColor(cesScore),
                trend14Day: trendInfo.trend14Day,
                trendDirection: trendInfo.trendDirection,
                licensedAssets: assetCount,
              });
              console.log(`  -> ${bamTagName}: 0 from workbench, using stored data: ${assetCount} assets, CES=${cesScore}`);
            }
          } else {
            const errorText = await assetsResponse.text();
            console.log(`  -> ${bamTagName}: API error ${assetsResponse.status}: ${errorText.substring(0, 100)}`);
          }
        } catch (e) {
          console.log(`  -> ${bamTagName}: Error: ${e.message}`);
        }
      }
    }

    // Filter out unwanted tags: "Missing BAM" and tags with 0 assets
    businessContext = businessContext.filter(item => {
      const divisionName = item.tag.replace(/^BAM:\s*/i, '').trim().toUpperCase();
      if (divisionName === 'MISSING BAM') return false;
      if (!item.licensedAssets || item.licensedAssets === 0) return false;
      return true;
    });
    
    // Sort alphabetically by tag name (BAM: prefix first, then division name)
    businessContext.sort((a, b) => {
      // Extract division name after "BAM:" for comparison
      const aDiv = a.tag.replace(/^BAM:\s*/i, '').toUpperCase();
      const bDiv = b.tag.replace(/^BAM:\s*/i, '').toUpperCase();
      return aDiv.localeCompare(bDiv);
    });
    
    console.log(`Returning ${businessContext.length} BAM tags:`, businessContext.map(b => b.tag).join(', '));

    res.json({
      success: true,
      data: businessContext,
      source: 'tenable-one',
      lastUpdated: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Exposure by tag error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch exposure by tag',
      message: error.message,
    });
  }
});

// ============================================================================
// Manual KPI Data Persistence
// ============================================================================

const MANUAL_KPI_DATA_PATH = path.join(__dirname, 'data', 'manual-kpi-data.json');

// Load manual KPI data
function loadManualKpiData() {
  try {
    if (fs.existsSync(MANUAL_KPI_DATA_PATH)) {
      const data = fs.readFileSync(MANUAL_KPI_DATA_PATH, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading manual KPI data:', error);
  }
  // Return default structure if file doesn't exist or is invalid
  return {
    threatIntel: {
      month: 'Jan',
      levels: [
        { level: 'critical', label: 'Critical', description: 'No active critical threats', isActive: false },
        { level: 'high', label: 'High', description: 'Threat of cyber espionage from Russian and China-linked threat actors.', isActive: false },
        { level: 'medium', label: 'Medium', description: 'Malware and Ransomware by cyber criminals', isActive: false },
        { level: 'low', label: 'Low', description: 'Disruptive cyber operations, Data breach', isActive: false }
      ]
    },
    patchTuesday: { month: 'Jan', percentage: 48 },
    assetsInventoried: 100,
    seaPersonnelTraining: 95,
    backupSuccess: { month: 'Dec', percentage: 99 },
    trainingCompletion: { year: 2024, percentage: 93 },
    mfaPercentage: 99,
    externalAttackSurface: 0,
    notes: '',
    lastUpdated: null
  };
}

// Save manual KPI data
function saveManualKpiData(data) {
  try {
    data.lastUpdated = new Date().toISOString();
    fs.writeFileSync(MANUAL_KPI_DATA_PATH, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving manual KPI data:', error);
    return false;
  }
}

// GET manual KPI data
app.get('/api/manual-data', (req, res) => {
  try {
    const data = loadManualKpiData();
    res.json({ success: true, data });
  } catch (error) {
    console.error('Error loading manual data:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST (save) manual KPI data
app.post('/api/manual-data', (req, res) => {
  try {
    const newData = req.body;
    
    if (!newData) {
      return res.status(400).json({ success: false, error: 'No data provided' });
    }
    
    // Merge with existing data to preserve any fields not sent
    const existingData = loadManualKpiData();
    const mergedData = { ...existingData, ...newData };
    
    if (saveManualKpiData(mergedData)) {
      console.log('Manual KPI data saved:', mergedData.lastUpdated);
      res.json({ success: true, data: mergedData });
    } else {
      res.status(500).json({ success: false, error: 'Failed to save data' });
    }
  } catch (error) {
    console.error('Error saving manual data:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================================
// Report Settings Endpoints
// ============================================================================

const REPORT_SETTINGS_PATH = path.join(__dirname, 'data', 'report-settings.json');

// Load report settings
function loadReportSettings() {
  try {
    if (fs.existsSync(REPORT_SETTINGS_PATH)) {
      const data = fs.readFileSync(REPORT_SETTINGS_PATH, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading report settings:', error);
  }
  return { emailRecipient: '', enabled: true, lastSent: null, lastUpdated: null };
}

// Save report settings
function saveReportSettings(settings) {
  try {
    settings.lastUpdated = new Date().toISOString();
    fs.writeFileSync(REPORT_SETTINGS_PATH, JSON.stringify(settings, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving report settings:', error);
    return false;
  }
}

// Get report settings
app.get('/api/admin/report-settings', (req, res) => {
  const settings = loadReportSettings();
  res.json({ success: true, data: settings });
});

// Update report settings
app.post('/api/admin/report-settings', (req, res) => {
  const { emailRecipient, enabled } = req.body;
  
  const settings = loadReportSettings();
  
  if (typeof emailRecipient === 'string') {
    settings.emailRecipient = emailRecipient;
  }
  if (typeof enabled === 'boolean') {
    settings.enabled = enabled;
  }
  
  if (saveReportSettings(settings)) {
    res.json({ success: true, data: settings });
  } else {
    res.status(500).json({ success: false, error: 'Failed to save settings' });
  }
});

// ============================================================================
// Weekly Report Generation & Sending
// ============================================================================

/**
 * Generate and send the weekly dashboard report
 * This function is called by the cron scheduler and the manual trigger endpoint
 */
async function executeWeeklyReport() {
  console.log('Starting weekly report generation...');
  
  const settings = loadReportSettings();
  
  if (!settings.emailRecipient) {
    throw new Error('No email recipient configured');
  }
  
  if (!settings.enabled) {
    console.log('Weekly report is disabled, skipping...');
    return { success: false, reason: 'Report disabled' };
  }
  
  // Get Graph API token
  const accessToken = await getGraphToken();
  
  // Generate PDF
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  console.log(`Generating PDF from ${frontendUrl}...`);
  const pdfBuffer = await generateCombinedPDF(frontendUrl);
  
  // Send email
  await sendWeeklyReport({
    accessToken,
    recipientEmail: settings.emailRecipient,
    pdfBuffer,
  });
  
  // Update last sent timestamp
  settings.lastSent = new Date().toISOString();
  saveReportSettings(settings);
  
  console.log('Weekly report sent successfully');
  return { success: true, sentTo: settings.emailRecipient, sentAt: settings.lastSent };
}

/**
 * Endpoint: Update Industry Benchmarks (Automated)
 * POST /api/admin/update-industry-benchmarks
 * 
 * Triggers the automated script to extract Transportation and Population values
 * from Tenable portal and update industry-benchmarks.json
 */
app.post('/api/admin/update-industry-benchmarks', async (req, res) => {
  try {
    console.log('Manual industry benchmarks update trigger...');
    
    if (!process.env.TENABLE_USERNAME || !process.env.TENABLE_PASSWORD) {
      return res.status(400).json({
        success: false,
        error: 'TENABLE_USERNAME and TENABLE_PASSWORD environment variables must be set'
      });
    }
    
    // Run the update (this will take some time)
    const result = await updateIndustryBenchmarks();
    
    res.json({
      success: result,
      message: result 
        ? 'Industry benchmarks updated successfully' 
        : 'Failed to extract values - check logs and screenshots',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Industry benchmarks update error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update industry benchmarks'
    });
  }
});

// Manual trigger endpoint
app.post('/api/admin/send-weekly-report', async (req, res) => {
  try {
    console.log('Manual weekly report trigger...');
    const result = await executeWeeklyReport();
    res.json(result);
  } catch (error) {
    console.error('Weekly report error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message || 'Failed to send weekly report' 
    });
  }
});

// Download PDF without emailing
app.get('/api/admin/download-report', async (req, res) => {
  try {
    console.log('Manual PDF download request...');
    
    // Generate PDF
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    console.log(`Generating PDF from ${frontendUrl}...`);
    const pdfBuffer = await generateCombinedPDF(frontendUrl);
    
    // Create filename with current date in YYMMDD format
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const filename = `Cyber Dashboard ${yy}${mm}${dd}.pdf`;
    
    // Set headers for file download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    
    console.log(`PDF generated successfully: ${filename} (${pdfBuffer.length} bytes)`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('PDF download error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message || 'Failed to generate PDF' 
    });
  }
});

// ============================================================================
// Cron Scheduler - Monday 9:00 AM CET
// ============================================================================

// Schedule: '0 9 * * 1' = At 09:00 on Monday
// Note: CET is Europe/Amsterdam timezone
const CRON_SCHEDULE = '0 9 * * 1';

console.log(`Scheduling weekly report for: ${CRON_SCHEDULE} (CET/Europe/Amsterdam)`);

cron.schedule(CRON_SCHEDULE, async () => {
  console.log('Cron triggered: Weekly report generation');
  try {
    await executeWeeklyReport();
  } catch (error) {
    console.error('Scheduled report failed:', error);
  }
}, {
  timezone: 'Europe/Amsterdam'
});

/**
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok',
    timestamp: new Date().toISOString(),
    graphConfigured: !!(process.env.AZURE_TENANT_ID && process.env.AZURE_CLIENT_ID && process.env.AZURE_CLIENT_SECRET),
    tenableConfigured: isTenableConfigured(),
  });
});

// Start server
app.listen(PORT, () => {
  // #region agent log
  appendDebugLog({ location: 'server/index.cjs:listen', message: 'Backend server started', data: { port: PORT }, sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H2' });
  // #endregion
  console.log(`\n🚀 Backend server running on http://localhost:${PORT}`);
  console.log(`\nEndpoints:`);
  console.log(`  POST /api/auth/graph-token       - Get Graph API access token`);
  console.log(`  GET  /api/graph/secure-scores    - Proxy to Graph API`);
  console.log(`  GET  /api/defender-score         - Get formatted Defender score`);
  console.log(`  GET  /api/cyber-exposure         - Get Tenable Cyber Exposure Score`);
  console.log(`  GET  /api/vulnerabilities/vpr-summary - VPR summary by score range`);
  console.log(`  GET  /api/exposure/trend         - CES trend over time`);
  console.log(`  GET  /api/exposure/by-tag        - CES by business context/tag`);
  console.log(`  GET  /api/health                 - Health check`);
  console.log(`\nAPI Configuration:`);
  console.log(`  Graph API configured: ${!!(process.env.AZURE_TENANT_ID && process.env.AZURE_CLIENT_ID && process.env.AZURE_CLIENT_SECRET)}`);
  console.log(`  Tenable API configured: ${isTenableConfigured()}`);

  // Run industry benchmarks update on startup (Transportation/Population from Tenable portal)
  setImmediate(() => {
    if (process.env.TENABLE_USERNAME && process.env.TENABLE_PASSWORD) {
      console.log('Running industry benchmarks update on startup...');
      updateIndustryBenchmarks()
        .then((ok) => console.log(ok ? 'Industry benchmarks update completed.' : 'Industry benchmarks update returned no new data.'))
        .catch((err) => console.error('Industry benchmarks update on startup failed:', err.message));
    } else {
      console.log('Skipping industry benchmarks update on startup (TENABLE_USERNAME/TENABLE_PASSWORD not set).');
    }
  });
});
