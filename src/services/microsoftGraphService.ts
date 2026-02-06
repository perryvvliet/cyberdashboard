/**
 * Microsoft Graph API Service
 * 
 * This service connects to Microsoft Graph API to fetch security data.
 * Documentation: https://learn.microsoft.com/en-us/graph/api/resources/securescore?view=graph-rest-1.0
 * 
 * Prerequisites:
 * 1. Azure AD App Registration with Microsoft Graph API permissions:
 *    - SecurityEvents.Read.All (for Secure Score)
 * 2. Configure environment variables:
 *    - VITE_AZURE_TENANT_ID
 *    - VITE_AZURE_CLIENT_ID
 *    - VITE_AZURE_CLIENT_SECRET (for backend/server-side auth)
 */

// Microsoft Graph API endpoints
const GRAPH_API_URL = 'https://graph.microsoft.com/v1.0'
const GRAPH_SECURITY_URL = `${GRAPH_API_URL}/security`

// Types based on Microsoft Graph API response
export interface GraphSecureScore {
  id: string
  azureTenantId: string
  activeUserCount: number
  createdDateTime: string
  currentScore: number
  maxScore: number
  licensedUserCount: number
  enabledServices: string[]
  averageComparativeScores: AverageComparativeScore[]
  controlScores: ControlScore[]
}

export interface AverageComparativeScore {
  basis: string // e.g., "TotalSeats", "Industry"
  averageScore: number
  deviceScore?: number
  dataScore?: number
  identityScore?: number
  infrastructureScore?: number
  appScore?: number
}

export interface ControlScore {
  controlCategory: string
  controlName: string
  description: string
  score: number
  scoreInPercentage?: number
  on?: Date
}

export interface SecureScoreResult {
  percentage: number
  currentScore: number
  maxScore: number
  target: number
  similarSize: number
  industryAverage: number
  lastUpdated: string
}

// Token storage (in production, use proper token management)
let accessToken: string | null = null
let tokenExpiry: Date | null = null

/**
 * Get access token for Microsoft Graph API
 * 
 * For production, implement proper OAuth 2.0 flow:
 * - For user-delegated: Use MSAL.js with interactive login
 * - For app-only: Use client credentials flow (server-side)
 */
async function getAccessToken(): Promise<string> {
  // Check if we have a valid cached token
  if (accessToken && tokenExpiry && new Date() < tokenExpiry) {
    return accessToken
  }

  // In a real implementation, you would:
  // Option 1: Use MSAL.js for browser-based auth
  // Option 2: Call your backend which handles client credentials flow
  
  const tenantId = import.meta.env.VITE_AZURE_TENANT_ID
  const clientId = import.meta.env.VITE_AZURE_CLIENT_ID
  
  if (!tenantId || !clientId) {
    throw new Error(
      'Microsoft Graph API credentials not configured. ' +
      'Please set VITE_AZURE_TENANT_ID and VITE_AZURE_CLIENT_ID environment variables.'
    )
  }

  // For development/demo: Call backend endpoint that handles auth
  // Your backend should implement the client credentials flow
  const backendAuthUrl = import.meta.env.VITE_GRAPH_AUTH_URL || '/api/auth/graph-token'
  
  try {
    const response = await fetch(backendAuthUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, clientId }),
    })

    if (!response.ok) {
      throw new Error(`Auth failed: ${response.status}`)
    }

    const data = await response.json()
    accessToken = data.access_token
    tokenExpiry = new Date(Date.now() + (data.expires_in - 60) * 1000) // Subtract 60s buffer
    
    return accessToken!
  } catch (error) {
    console.error('Failed to get Graph API access token:', error)
    throw error
  }
}

/**
 * Fetch Secure Score from Microsoft Graph API
 * 
 * This function uses the backend proxy to fetch data securely.
 * The backend handles authentication and token management.
 * 
 * API Endpoint: GET /api/defender-score (proxied through backend)
 */
export async function getSecureScore(): Promise<SecureScoreResult> {
  try {
    // Use the backend proxy endpoint
    const response = await fetch('/api/defender-score', {
      headers: {
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`)
    }

    const result = await response.json()
    
    if (!result.success) {
      throw new Error(result.error || 'Failed to fetch secure score')
    }

    const data = result.data

    return {
      percentage: data.percentage,
      currentScore: data.currentScore,
      maxScore: data.maxScore,
      target: data.target || 60,
      similarSize: data.similarSize || 0,
      industryAverage: data.industryAverage || 0,
      lastUpdated: data.lastUpdated || new Date().toISOString(),
    }
  } catch (error) {
    console.error('Failed to fetch Secure Score:', error)
    throw error
  }
}

/**
 * Fetch Secure Score directly from Graph API (requires token)
 * Use this when you have a valid access token
 */
export async function getSecureScoreWithToken(accessToken: string): Promise<SecureScoreResult> {
  try {
    const response = await fetch(
      `${GRAPH_SECURITY_URL}/secureScores?$top=1&$orderby=createdDateTime desc`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    )

    if (!response.ok) {
      throw new Error(`Graph API Error: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()
    const scores: GraphSecureScore[] = data.value

    if (!scores || scores.length === 0) {
      throw new Error('No secure score data available')
    }

    const latestScore = scores[0]
    
    // Calculate percentage (currentScore / maxScore * 100)
    const percentage = Math.round((latestScore.currentScore / latestScore.maxScore) * 100)
    
    // Find "similar size" comparison (TotalSeats basis)
    const sizeComparison = latestScore.averageComparativeScores.find(
      c => c.basis === 'TotalSeats' || c.basis === 'SeatCategory'
    )
    const similarSize = sizeComparison 
      ? Math.round((sizeComparison.averageScore / latestScore.maxScore) * 100)
      : 0

    // Find industry comparison
    const industryComparison = latestScore.averageComparativeScores.find(
      c => c.basis === 'Industry'
    )
    const industryAverage = industryComparison
      ? Math.round((industryComparison.averageScore / latestScore.maxScore) * 100)
      : 0

    return {
      percentage,
      currentScore: latestScore.currentScore,
      maxScore: latestScore.maxScore,
      target: 60,
      similarSize,
      industryAverage,
      lastUpdated: latestScore.createdDateTime,
    }
  } catch (error) {
    console.error('Failed to fetch Secure Score from Microsoft Graph:', error)
    throw error
  }
}

/**
 * Fetch Secure Score history for trend analysis
 * 
 * API Endpoint: GET /security/secureScores
 * Returns up to 90 days of historical data
 */
export async function getSecureScoreHistory(days: number = 30): Promise<GraphSecureScore[]> {
  try {
    const token = await getAccessToken()
    
    const response = await fetch(
      `${GRAPH_SECURITY_URL}/secureScores?$top=${days}&$orderby=createdDateTime desc`,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    )

    if (!response.ok) {
      throw new Error(`Graph API Error: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()
    return data.value || []
  } catch (error) {
    console.error('Failed to fetch Secure Score history:', error)
    throw error
  }
}

/**
 * Fetch detailed control scores
 * Shows which security controls are enabled/disabled and their scores
 */
export async function getSecureScoreControlProfiles(): Promise<ControlScore[]> {
  try {
    const token = await getAccessToken()
    
    const response = await fetch(
      `${GRAPH_SECURITY_URL}/secureScoreControlProfiles`,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    )

    if (!response.ok) {
      throw new Error(`Graph API Error: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()
    return data.value || []
  } catch (error) {
    console.error('Failed to fetch control profiles:', error)
    throw error
  }
}

/**
 * Mock function for development/testing
 * Returns sample data when Graph API is not configured
 */
export function getMockSecureScore(): SecureScoreResult {
  return {
    percentage: 75,
    currentScore: 45.5,
    maxScore: 60.67,
    target: 60,
    similarSize: 44,
    industryAverage: 52,
    lastUpdated: new Date().toISOString(),
  }
}

/**
 * Check if Microsoft Graph API is configured
 */
export function isGraphApiConfigured(): boolean {
  return !!(
    import.meta.env.VITE_AZURE_TENANT_ID &&
    import.meta.env.VITE_AZURE_CLIENT_ID
  )
}
