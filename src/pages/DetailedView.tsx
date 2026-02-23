import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { VulnerabilityTable } from '../components/VulnerabilityTable'
import { TrendChart } from '../components/TrendChart'
import { BusinessContextTable } from '../components/BusinessContextTable'
import { PageHeader } from '../components/shared'
import { mockDetailedViewData } from '../data/mockData'
import { formatDate } from '../utils/dateUtils'
import { getCacheTTLMs, getCacheSettings, formatTTL } from '../utils/cacheSettings'
import type { VulnerabilityRating, TrendData, BusinessContextItem } from '../types/dashboard.types'
import './DetailedView.css'

// Cache key for localStorage
const CACHE_KEY = 'detailedViewCache'

// Cache interface
interface CachedData {
  timestamp: number
  vprData: VulnerabilityRating[]
  trendData: TrendData
  businessContext: BusinessContextItem[]
}

// Consolidated loading/error state interface
interface ApiLoadingState {
  vpr: { loading: boolean; error: string | null }
  trend: { loading: boolean; error: string | null }
  business: { loading: boolean; error: string | null }
}

/**
 * Check if cached data is still valid based on configured TTL
 */
function getCachedData(): CachedData | null {
  try {
    const cached = localStorage.getItem(CACHE_KEY)
    if (!cached) return null
    
    const data: CachedData = JSON.parse(cached)
    const age = Date.now() - data.timestamp
    const ttlMs = getCacheTTLMs() // Get configured TTL
    
    // Check if cache is still valid
    if (age < ttlMs) {
      return data
    }
    
    // Cache expired, remove it
    console.log(`Cache expired (age: ${Math.round(age / 60000)}min, TTL: ${Math.round(ttlMs / 60000)}min)`)
    localStorage.removeItem(CACHE_KEY)
    return null
  } catch (error) {
    console.warn('Failed to read cache:', error)
    localStorage.removeItem(CACHE_KEY)
    return null
  }
}

/**
 * Save data to cache with current timestamp
 */
function setCachedData(vprData: VulnerabilityRating[], trendData: TrendData, businessContext: BusinessContextItem[]): void {
  try {
    const cacheData: CachedData = {
      timestamp: Date.now(),
      vprData,
      trendData,
      businessContext,
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cacheData))
  } catch (error) {
    console.warn('Failed to save cache:', error)
  }
}

/**
 * Get cache age in human-readable format
 */
function getCacheAge(timestamp: number): string {
  const ageMs = Date.now() - timestamp
  const minutes = Math.floor(ageMs / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m ago`
}

export default function DetailedView() {
  const currentDate = formatDate(new Date())
  const navigate = useNavigate()
  
  // State for data - start with empty arrays to avoid showing mock data
  const [vprData, setVprData] = useState<VulnerabilityRating[]>([])
  const [trendData, setTrendData] = useState<TrendData>({ points: [], currentTrend: { value: 0, days: 0, direction: 'up' } })
  const [businessContext, setBusinessContext] = useState<BusinessContextItem[]>([])
  
  // Cache metadata
  const [cacheTimestamp, setCacheTimestamp] = useState<number | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  
  // Consolidated loading/error states
  const [apiState, setApiState] = useState<ApiLoadingState>({
    vpr: { loading: true, error: null },
    trend: { loading: true, error: null },
    business: { loading: true, error: null },
  })

  /**
   * Fetch fresh data from API and update cache.
   * When skipServerCache is true (e.g. during Refresh), do not apply server-cached data so the
   * chart keeps showing current data until live API results arrive (avoids flashing stale Feb 06 trend).
   */
  const fetchFreshData = useCallback(async (controller: AbortController, options?: { skipServerCache?: boolean }) => {
    const skipServerCache = options?.skipServerCache === true

    // First, try to load server-side cached data (for initial load only — skip during Refresh)
    if (!skipServerCache) {
      try {
        const cachedResponse = await fetch('/api/detailed-view/cached', { signal: controller.signal })
        const cachedResult = await cachedResponse.json()
        
        if (controller.signal.aborted) return

        if (cachedResult.success && cachedResult.data) {
          if (cachedResult.data.vulnerabilityRatings?.length > 0) {
            setVprData(cachedResult.data.vulnerabilityRatings)
            setApiState(prev => ({ ...prev, vpr: { ...prev.vpr, loading: false } }))
          }
          if (cachedResult.data.trendData?.points?.length > 0) {
            setTrendData(cachedResult.data.trendData)
            setApiState(prev => ({ ...prev, trend: { ...prev.trend, loading: false } }))
          }
          if (cachedResult.data.businessContext?.length > 0) {
            setBusinessContext(cachedResult.data.businessContext)
            setApiState(prev => ({ ...prev, business: { ...prev.business, loading: false } }))
          }
        }
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          console.warn('Failed to load server cached data:', error)
        }
      }
    }

    // Fetch all live data in parallel for efficiency
    const [vprResult, trendResult, businessResult] = await Promise.allSettled([
      fetch('/api/vulnerabilities/vpr-summary', { signal: controller.signal }).then(r => r.json()),
      fetch('/api/exposure/trend?days=180', { signal: controller.signal }).then(r => r.json()),
      fetch('/api/exposure/by-tag', { signal: controller.signal }).then(r => r.json()),
    ])

    if (controller.signal.aborted) return

    let newVprData = vprData
    let newTrendData = trendData
    let newBusinessContext = businessContext

    // Process VPR data
    if (vprResult.status === 'fulfilled' && vprResult.value.success && vprResult.value.data) {
      newVprData = vprResult.value.data
      setVprData(newVprData)
      setApiState(prev => ({ ...prev, vpr: { loading: false, error: null } }))
    } else {
      console.warn('VPR fetch failed')
      setApiState(prev => {
        if (prev.vpr.loading) {
          newVprData = mockDetailedViewData.vulnerabilityRatings
          setVprData(newVprData)
          return { ...prev, vpr: { loading: false, error: 'Using sample data' } }
        }
        return { ...prev, vpr: { ...prev.vpr, loading: false } }
      })
    }

    // Process Trend data
    if (trendResult.status === 'fulfilled' && trendResult.value.success && trendResult.value.data) {
      newTrendData = {
        points: trendResult.value.data.points,
        currentTrend: trendResult.value.data.currentTrend,
      }
      setTrendData(newTrendData)
      setApiState(prev => ({ ...prev, trend: { loading: false, error: null } }))
    } else {
      console.warn('Trend fetch failed')
      setApiState(prev => {
        if (prev.trend.loading) {
          newTrendData = mockDetailedViewData.trendData
          setTrendData(newTrendData)
          return { ...prev, trend: { loading: false, error: 'Using sample data' } }
        }
        return { ...prev, trend: { ...prev.trend, loading: false } }
      })
    }

    // Process Business Context data
    if (businessResult.status === 'fulfilled' && businessResult.value.success && businessResult.value.data) {
      newBusinessContext = businessResult.value.data
      setBusinessContext(newBusinessContext)
      setApiState(prev => ({ ...prev, business: { loading: false, error: null } }))
    } else {
      console.warn('Business context fetch failed')
      setApiState(prev => {
        if (prev.business.loading) {
          newBusinessContext = mockDetailedViewData.businessContext
          setBusinessContext(newBusinessContext)
          return { ...prev, business: { loading: false, error: 'Using sample data' } }
        }
        return { ...prev, business: { ...prev.business, loading: false } }
      })
    }

    // Save to localStorage cache
    setCachedData(newVprData, newTrendData, newBusinessContext)
    setCacheTimestamp(Date.now())
  }, [vprData, trendData, businessContext])

  // Load cached data or fetch fresh on mount
  useEffect(() => {
    const controller = new AbortController()

    async function loadData() {
      // Check localStorage cache first
      const cached = getCachedData()
      
      if (cached) {
        // Use cached data - no API calls needed
        console.log('Using cached detailed view data from', getCacheAge(cached.timestamp))
        setVprData(cached.vprData)
        setTrendData(cached.trendData)
        setBusinessContext(cached.businessContext)
        setCacheTimestamp(cached.timestamp)
        setApiState({
          vpr: { loading: false, error: null },
          trend: { loading: false, error: null },
          business: { loading: false, error: null },
        })
        return
      }

      // No valid cache - fetch fresh data
      console.log('No valid cache found, fetching fresh data...')
      await fetchFreshData(controller)
    }

    loadData()

    return () => controller.abort()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Handle manual refresh button click.
   * Triggers industry benchmarks update (Transportation/Population) in the background, then refetches data.
   */
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true)
    setApiState({
      vpr: { loading: true, error: null },
      trend: { loading: true, error: null },
      business: { loading: true, error: null },
    })
    
    // Clear existing cache
    localStorage.removeItem(CACHE_KEY)
    // Clear main dashboard cache so CES (Transportation/Population) refetches when user returns
    localStorage.removeItem('dashboardCache')
    
    // Trigger industry benchmarks update in background (Tenable portal scrape for Transportation/Population)
    fetch('/api/admin/update-industry-benchmarks', { method: 'POST' }).catch(() => {})
    
    const controller = new AbortController()
    try {
      await fetchFreshData(controller, { skipServerCache: true })
    } finally {
      setIsRefreshing(false)
    }
  }, [fetchFreshData])

  return (
    <div className="detailed-view">
      <PageHeader title="Cybersecurity Dashboard Vulnerability Details" date={currentDate}>
        {cacheTimestamp && (
          <span className="cache-age" title={`Cache TTL: ${formatTTL(getCacheSettings().ttlMinutes)}`}>
            Cached {getCacheAge(cacheTimestamp)} (TTL: {formatTTL(getCacheSettings().ttlMinutes)})
          </span>
        )}
        <button 
          className="refresh-btn" 
          onClick={handleRefresh}
          disabled={isRefreshing}
          title="Refresh data from Tenable (ignores 2-hour cache)"
        >
          {isRefreshing ? '↻ Refreshing...' : '↻ Refresh'}
        </button>
        <button className="back-btn" onClick={() => navigate('/')}>
          ← Back to Dashboard
        </button>
      </PageHeader>

      <main className="detailed-content">
        {/* Vulnerability Priority Rating Table */}
        <section className="detail-section">
          <div className="section-header">
            <h3 className="section-title">SLA Progress: Vulnerability Age</h3>
            <div className="section-status">
              {apiState.vpr.loading && <span className="loading-indicator">Loading...</span>}
              {apiState.vpr.error && <span className="data-source-note">{apiState.vpr.error}</span>}
              {!apiState.vpr.loading && !apiState.vpr.error && (
                <span className="data-source-note">
                  {cacheTimestamp ? 'Cached from Tenable' : 'Live from Tenable'}
                </span>
              )}
            </div>
          </div>
          <VulnerabilityTable ratings={vprData} />
        </section>

        {/* Trend Chart and Business Context Table side by side */}
        <div className="detail-row">
          <section className="detail-section detail-section-chart">
            <div className="section-header">
              <h3 className="section-title">Tenable Cyber Exposure Score Trend</h3>
              <div className="section-status">
                {apiState.trend.loading && <span className="loading-indicator">Loading...</span>}
                {apiState.trend.error && <span className="data-source-note">{apiState.trend.error}</span>}
                {!apiState.trend.loading && !apiState.trend.error && (
                  <span className="data-source-note">
                    {cacheTimestamp ? 'Cached from Tenable' : 'Live from Tenable'}
                  </span>
                )}
              </div>
            </div>
            <TrendChart 
              data={trendData}
            />
          </section>

          <section className="detail-section detail-section-table">
            <div className="section-header">
              <h3 className="section-title">Cyber Exposure Score by Business Context/Tag</h3>
              <div className="section-status">
                {apiState.business.loading && <span className="loading-indicator">Loading...</span>}
                {apiState.business.error && <span className="data-source-note">{apiState.business.error}</span>}
                {!apiState.business.loading && !apiState.business.error && (
                  <span className="data-source-note">
                    {cacheTimestamp ? 'Cached from Tenable' : 'Live from Tenable'}
                  </span>
                )}
              </div>
            </div>
            <BusinessContextTable 
              items={businessContext}
            />
          </section>
        </div>
      </main>
    </div>
  )
}
