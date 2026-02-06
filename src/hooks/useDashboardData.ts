import { useState, useEffect, useCallback } from 'react'
import type { DashboardData, DetailedViewData } from '../types/dashboard.types'
import { mockDashboardData, mockDetailedViewData } from '../data/mockData'

// For development, use mock data
// In production, this will fetch from actual APIs
const USE_MOCK_DATA = import.meta.env.VITE_USE_MOCK_DATA !== 'false'

interface UseDashboardDataResult {
  data: DashboardData | null
  loading: boolean
  error: Error | null
  refetch: () => Promise<void>
}

interface UseDetailedViewDataResult {
  data: DetailedViewData | null
  loading: boolean
  error: Error | null
  refetch: () => Promise<void>
}

/**
 * Hook to fetch and manage main dashboard data
 */
export function useDashboardData(): UseDashboardDataResult {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      if (USE_MOCK_DATA) {
        // Simulate API delay
        await new Promise(resolve => setTimeout(resolve, 500))
        setData(mockDashboardData)
      } else {
        // In production, fetch from actual APIs
        // Import and use the datalake/manual services here
        const { getCyberExposureScore, getDefenderScore } = await import('../services/datalakeService')
        const { getThreatIntel } = await import('../services/manualDataService')

        // Fetch data in parallel (MFA tile uses mock/manual data; MFA details are in User-MFA app)
        const [cyberExposure, defender, threatIntel] = await Promise.all([
          getCyberExposureScore(),
          getDefenderScore(),
          getThreatIntel(),
        ])

        // Combine responses into DashboardData
        setData({
          ...mockDashboardData, // Use mock for non-implemented endpoints
          cyberExposure: cyberExposure.data,
          defenderScore: defender.data,
          mfaUsage: mockDashboardData.mfaUsage,
          threatIntel: threatIntel.data,
        })
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch data'))
      // Fallback to mock data on error in development
      if (import.meta.env.DEV) {
        setData(mockDashboardData)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  return { data, loading, error, refetch: fetchData }
}

/**
 * Hook to fetch and manage detailed view data
 */
export function useDetailedViewData(): UseDetailedViewDataResult {
  const [data, setData] = useState<DetailedViewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      if (USE_MOCK_DATA) {
        // Simulate API delay
        await new Promise(resolve => setTimeout(resolve, 500))
        setData(mockDetailedViewData)
      } else {
        // In production, fetch from actual APIs
        const { getVulnerabilityRatings, getTrendData } = await import('../services/datalakeService')

        const [vulnerabilities, trends] = await Promise.all([
          getVulnerabilityRatings(),
          getTrendData(),
        ])

        setData({
          ...mockDetailedViewData, // Use mock for non-implemented endpoints
          vulnerabilityRatings: vulnerabilities.data,
          trendData: trends.data,
        })
      }
    } catch (err) {
      console.error('Failed to fetch detailed view data:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch data'))
      // Fallback to mock data on error in development
      if (import.meta.env.DEV) {
        setData(mockDetailedViewData)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  return { data, loading, error, refetch: fetchData }
}

/**
 * Hook to manage manual data updates
 */
export function useManualDataUpdate() {
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const updateKPI = useCallback(async (kpiId: string, value: number | string, notes?: string) => {
    setUpdating(true)
    setError(null)

    try {
      if (!USE_MOCK_DATA) {
        const { updateManualKPI } = await import('../services/manualDataService')
        await updateManualKPI({
          kpiId,
          value,
          notes,
          updatedBy: 'current-user', // Replace with actual user
          updatedAt: new Date().toISOString(),
        })
      }
      // In mock mode, just log the update
      console.log('Updated KPI:', { kpiId, value, notes })
    } catch (err) {
      console.error('Failed to update KPI:', err)
      setError(err instanceof Error ? err : new Error('Failed to update KPI'))
      throw err
    } finally {
      setUpdating(false)
    }
  }, [])

  return { updateKPI, updating, error }
}
