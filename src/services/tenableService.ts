/**
 * Tenable.io API Service
 * 
 * This service connects to the backend to fetch Tenable.io data.
 * The backend handles authentication with Tenable API keys.
 * 
 * Documentation: https://developer.tenable.com/reference/navigate
 */

import type { CyberExposureScore, ApiResponse } from '../types/dashboard.types'

/**
 * Fetch Cyber Exposure Score from Tenable.io via backend proxy
 * 
 * API Endpoint: GET /api/cyber-exposure (proxied through backend)
 */
export async function getCyberExposureScore(): Promise<ApiResponse<CyberExposureScore>> {
  try {
    const response = await fetch('/api/cyber-exposure', {
      headers: {
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`)
    }

    const result = await response.json()
    
    if (!result.success) {
      throw new Error(result.error || 'Failed to fetch cyber exposure score')
    }

    return {
      success: true,
      data: {
        current: result.data.current,
        range: result.data.range,
        riskLevel: result.data.riskLevel,
        riskRange: result.data.riskRange,
        trend: result.data.trend,
        comparisons: result.data.comparisons,
      },
      timestamp: result.data.lastUpdated || new Date().toISOString(),
    }
  } catch (error) {
    console.error('Failed to fetch Cyber Exposure Score:', error)
    throw error
  }
}

/**
 * Mock function for development/testing
 * Returns sample data when Tenable API is not configured
 */
export function getMockCyberExposureScore(): CyberExposureScore {
  return {
    current: 564,
    range: { min: 0, max: 1000 },
    riskLevel: 'Medium Risk',
    riskRange: '350-649',
    trend: {
      value: 143,
      days: 14,
      direction: 'up',
    },
    comparisons: [
      { label: 'You', value: 564, color: '#06b6d4' },
      { label: 'Transportation', value: 516, color: '#0284c7' },
      { label: 'Population', value: 483, color: '#1e40af' },
    ],
  }
}

/**
 * Check if Tenable API is configured (based on backend health check)
 */
export async function isTenableConfigured(): Promise<boolean> {
  try {
    const response = await fetch('/api/health')
    if (!response.ok) return false
    
    const data = await response.json()
    return data.tenableConfigured === true
  } catch {
    return false
  }
}
