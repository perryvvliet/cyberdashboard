import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { KPICard, SemiCircularGauge, DonutChart, NumberDisplay } from '../components/KPICard'
import { ThreatIntelList } from '../components/ThreatIntelList'
import { CyberExposureGauge } from '../components/CyberExposureGauge'
import { ManualDataEntry, ManualFormData } from '../components/ManualDataEntry'
import { PageHeader } from '../components/shared'
import { mockDashboardData } from '../data/mockData'
import { getDefenderScore, getCyberExposureScore, getPatchTuesday } from '../services/datalakeService'
import { formatDate, formatMonth } from '../utils/dateUtils'
import { getCacheTTLMs, getCacheSettings, formatTTL } from '../utils/cacheSettings'
import type { DashboardData, CyberExposureScore, DefenderScore } from '../types/dashboard.types'
import './Dashboard.css'

// Cache key for localStorage
const DASHBOARD_CACHE_KEY = 'dashboardCache'

// Cache interface for dashboard data
interface DashboardCachedData {
  timestamp: number
  cyberExposure: CyberExposureScore
  defenderScore: DefenderScore
}

/**
 * Get cached dashboard data if still valid
 */
function getDashboardCachedData(): DashboardCachedData | null {
  try {
    const cached = localStorage.getItem(DASHBOARD_CACHE_KEY)
    if (!cached) return null
    
    const data: DashboardCachedData = JSON.parse(cached)
    const age = Date.now() - data.timestamp
    const ttlMs = getCacheTTLMs()
    
    if (age < ttlMs) {
      return data
    }
    
    console.log(`Dashboard cache expired (age: ${Math.round(age / 60000)}min, TTL: ${Math.round(ttlMs / 60000)}min)`)
    localStorage.removeItem(DASHBOARD_CACHE_KEY)
    return null
  } catch (error) {
    console.warn('Failed to read dashboard cache:', error)
    localStorage.removeItem(DASHBOARD_CACHE_KEY)
    return null
  }
}

/**
 * Save dashboard data to cache
 */
function setDashboardCachedData(cyberExposure: CyberExposureScore, defenderScore: DefenderScore): void {
  try {
    const cacheData: DashboardCachedData = {
      timestamp: Date.now(),
      cyberExposure,
      defenderScore,
    }
    localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify(cacheData))
  } catch (error) {
    console.warn('Failed to save dashboard cache:', error)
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

// Consolidated loading/error state interface for better state management
interface ApiLoadingState {
  ces: { loading: boolean; error: string | null }
  defender: { loading: boolean; error: string | null }
}

export default function Dashboard() {
  const navigate = useNavigate()
  const currentDate = formatDate(new Date())
  const [isManualEntryOpen, setIsManualEntryOpen] = useState(false)
  const [data, setData] = useState<DashboardData>(mockDashboardData)
  
  // Consolidated loading/error states for live API data
  const [apiState, setApiState] = useState<ApiLoadingState>({
    ces: { loading: true, error: null },
    defender: { loading: true, error: null },
  })
  
  // Track if we've loaded cached data to prevent initial animation
  const [hasCachedData, setHasCachedData] = useState({ ces: false, defender: false })
  
  // Cache timestamp for display
  const [cacheTimestamp, setCacheTimestamp] = useState<number | null>(null)
  
  // Manual refresh (clear cache + refetch CES & Defender)
  const [isRefreshing, setIsRefreshing] = useState(false)
  
  // Manual data for the form
  const [manualFormData, setManualFormData] = useState<ManualFormData | null>(null)
  
  // AbortController ref for cleanup
  const abortControllerRef = useRef<AbortController | null>(null)

  // Helper to update manual data in dashboard state
  // Note: Patch Tuesday percentage is only applied from manual data if we don't have live API data
  const applyManualData = useCallback((savedData: ManualFormData) => {
    setData(prev => {
      // Only use manual Patch Tuesday percentage if we don't have live API data
      // (totalVulnerabilities is only set when API succeeds)
      const hasLivePatchTuesdayData = prev.patchTuesday.totalVulnerabilities !== undefined
      
      return {
        ...prev,
        threatIntel: {
          ...prev.threatIntel,
          month: formatMonth(savedData.threatIntel?.month || 'Jan'),
          levels: savedData.threatIntel?.levels || prev.threatIntel.levels,
        },
        patchTuesday: {
          ...prev.patchTuesday,
          // Only use manual month/percentage if we don't have live API data
          month: hasLivePatchTuesdayData ? prev.patchTuesday.month : formatMonth(savedData.patchTuesday?.month || 'Jan'),
          percentage: hasLivePatchTuesdayData ? prev.patchTuesday.percentage : (savedData.patchTuesday?.percentage ?? prev.patchTuesday.percentage),
        },
        assetsInventoried: {
          ...prev.assetsInventoried,
          percentage: savedData.assetsInventoried ?? prev.assetsInventoried.percentage,
        },
        seaPersonnelTraining: {
          ...prev.seaPersonnelTraining,
          percentage: savedData.seaPersonnelTraining ?? prev.seaPersonnelTraining.percentage,
        },
        backupSuccess: {
          ...prev.backupSuccess,
          month: formatMonth(savedData.backupSuccess?.month || 'Dec'),
          percentage: savedData.backupSuccess?.percentage ?? prev.backupSuccess.percentage,
        },
        trainingCompletion: {
          ...prev.trainingCompletion,
          year: savedData.trainingCompletion?.year ?? prev.trainingCompletion.year,
          percentage: savedData.trainingCompletion?.percentage ?? prev.trainingCompletion.percentage,
        },
        mfaUsage: {
          ...prev.mfaUsage,
          percentage: savedData.mfaPercentage ?? prev.mfaUsage.percentage,
        },
        externalAttackSurface: {
          ...prev.externalAttackSurface,
          count: savedData.externalAttackSurface ?? prev.externalAttackSurface.count,
        },
      }
    })
  }, [])

  // Fetch fresh data from APIs and save to cache
  const fetchFreshApiData = useCallback(async (controller: AbortController) => {
    // Fetch all live API data in parallel
    const [cesResult, defenderResult, patchResult] = await Promise.allSettled([
      getCyberExposureScore(),
      getDefenderScore(),
      getPatchTuesday(),
    ])

    if (controller.signal.aborted) return

    let newCyberExposure = data.cyberExposure
    let newDefenderScore = data.defenderScore

    // Process Cyber Exposure Score
    if (cesResult.status === 'fulfilled' && cesResult.value.success && cesResult.value.data) {
      newCyberExposure = cesResult.value.data
      setData(prev => ({ ...prev, cyberExposure: newCyberExposure }))
      setHasCachedData(prev => ({ ...prev, ces: true }))
      setApiState(prev => ({ ...prev, ces: { loading: false, error: null } }))
      console.log('Cyber Exposure Score fetched from API:', newCyberExposure)
    } else {
      setApiState(prev => ({ ...prev, ces: { loading: false, error: 'Failed to load live data' } }))
      console.error('Failed to fetch Cyber Exposure Score')
    }

    // Process Defender Score
    if (defenderResult.status === 'fulfilled' && defenderResult.value.success && defenderResult.value.data) {
      const defenderData = defenderResult.value.data
      newDefenderScore = {
        percentage: defenderData.percentage,
        target: defenderData.target,
        similarSize: defenderData.similarSize,
      }
      setData(prev => ({ ...prev, defenderScore: newDefenderScore }))
      setHasCachedData(prev => ({ ...prev, defender: true }))
      setApiState(prev => ({ ...prev, defender: { loading: false, error: null } }))
      console.log('Defender Score fetched from API:', defenderData)
    } else {
      setApiState(prev => ({ ...prev, defender: { loading: false, error: 'Failed to load live data' } }))
      console.error('Failed to fetch Defender Score')
    }

    // Process Patch Tuesday (always overrides manual data when API succeeds)
    if (patchResult.status === 'fulfilled' && patchResult.value.success && patchResult.value.data) {
      const patchData = patchResult.value.data
      setData(prev => ({
        ...prev,
        patchTuesday: {
          ...prev.patchTuesday,
          month: formatMonth(patchData.month),
          percentage: patchData.percentage,
          totalVulnerabilities: patchData.totalVulnerabilities,
          fixedVulnerabilities: patchData.fixedVulnerabilities,
          notFixedVulnerabilities: patchData.notFixedVulnerabilities,
        },
      }))
      console.log('Patch Tuesday fetched from API:', patchData)
    } else {
      console.error('Failed to fetch Patch Tuesday from API, using manual data')
    }

    // Save CES and Defender scores to localStorage cache
    setDashboardCachedData(newCyberExposure, newDefenderScore)
    setCacheTimestamp(Date.now())
  }, [data.cyberExposure, data.defenderScore])

  /** Clear dashboard cache and refetch CES + Defender (e.g. to refresh Transportation/Population from industry-benchmarks). */
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true)
    localStorage.removeItem(DASHBOARD_CACHE_KEY)
    setCacheTimestamp(null)
    setApiState(prev => ({
      ...prev,
      ces: { loading: true, error: null },
      defender: { loading: true, error: null },
    }))
    const controller = new AbortController()
    try {
      await fetchFreshApiData(controller)
    } finally {
      setIsRefreshing(false)
    }
  }, [fetchFreshApiData])

  // Consolidated initial data loading with localStorage cache check
  useEffect(() => {
    const controller = new AbortController()
    abortControllerRef.current = controller

    async function loadInitialData() {
      // First, check localStorage cache for CES and Defender scores
      const localCache = getDashboardCachedData()
      
      if (localCache) {
        // Use cached data for initial paint
        console.log('Using cached dashboard data from', getCacheAge(localCache.timestamp))
        setData(prev => ({
          ...prev,
          cyberExposure: localCache.cyberExposure,
          defenderScore: localCache.defenderScore,
        }))
        setHasCachedData({ ces: true, defender: true })
        setApiState({
          ces: { loading: false, error: null },
          defender: { loading: false, error: null },
        })
        setCacheTimestamp(localCache.timestamp)

        // Refetch CES in background so Transportation/Population stay current (industry-benchmarks.json)
        getCyberExposureScore()
          .then((res) => {
            if (controller.signal.aborted) return
            if (res.success && res.data) {
              setData(prev => ({ ...prev, cyberExposure: res.data }))
              setDashboardCachedData(res.data, localCache.defenderScore)
              setCacheTimestamp(Date.now())
            }
          })
          .catch(() => {})
        
        // Still fetch Patch Tuesday fresh (not cached)
        try {
          const patchResult = await getPatchTuesday()
          if (controller.signal.aborted) return
          
          if (patchResult.success && patchResult.data) {
            setData(prev => ({
              ...prev,
              patchTuesday: {
                ...prev.patchTuesday,
                month: formatMonth(patchResult.data.month),
                percentage: patchResult.data.percentage,
                totalVulnerabilities: patchResult.data.totalVulnerabilities,
                fixedVulnerabilities: patchResult.data.fixedVulnerabilities,
                notFixedVulnerabilities: patchResult.data.notFixedVulnerabilities,
              },
            }))
          }
        } catch (error) {
          console.error('Failed to fetch Patch Tuesday:', error)
        }
      } else {
        // No valid localStorage cache - fetch fresh data
        console.log('No valid dashboard cache, fetching fresh data...')
        
        // Show server cache quickly while fetching
        try {
          const cachedResponse = await fetch('/api/dashboard/cached', { signal: controller.signal })
            .then(r => r.json())
            .catch(() => null)

          if (controller.signal.aborted) return

          if (cachedResponse?.success && cachedResponse?.data) {
            const cached = cachedResponse.data
            if (cached.cyberExposure) {
              setData(prev => ({ ...prev, cyberExposure: cached.cyberExposure }))
              setHasCachedData(prev => ({ ...prev, ces: true }))
            }
            if (cached.defenderScore) {
              setData(prev => ({
                ...prev,
                defenderScore: cached.defenderScore,
              }))
              setHasCachedData(prev => ({ ...prev, defender: true }))
            }
          } else {
            setTimeout(() => setHasCachedData({ ces: true, defender: true }), 100)
          }
        } catch (error) {
          if ((error as Error).name !== 'AbortError') {
            console.warn('Failed to load server cached data:', error)
            setTimeout(() => setHasCachedData({ ces: true, defender: true }), 100)
          }
        }

        // Fetch fresh API data
        await fetchFreshApiData(controller)
      }

      // Always load manual data
      try {
        const manualResponse = await fetch('/api/manual-data', { signal: controller.signal })
          .then(r => r.json())
          .catch(() => null)

        if (controller.signal.aborted) return

        if (manualResponse?.success && manualResponse?.data) {
          setManualFormData(manualResponse.data)
          applyManualData(manualResponse.data)
          console.log('Loaded persisted manual data:', manualResponse.data.lastUpdated)
        }
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          console.warn('Failed to load manual data:', error)
        }
      }
    }

    loadInitialData()

    return () => controller.abort()
  }, [applyManualData]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleManualDataSave = async (formData: ManualFormData) => {
    // Update the dashboard data with the form values
    setData(prev => ({
      ...prev,
      threatIntel: {
        ...prev.threatIntel,
        month: formatMonth(formData.threatIntel.month),
        levels: formData.threatIntel.levels,
      },
      patchTuesday: {
        ...prev.patchTuesday,
        month: formatMonth(formData.patchTuesday.month),
        percentage: formData.patchTuesday.percentage,
      },
      assetsInventoried: {
        ...prev.assetsInventoried,
        percentage: formData.assetsInventoried,
      },
      seaPersonnelTraining: {
        ...prev.seaPersonnelTraining,
        percentage: formData.seaPersonnelTraining,
      },
      backupSuccess: {
        ...prev.backupSuccess,
        month: formatMonth(formData.backupSuccess.month),
        percentage: formData.backupSuccess.percentage,
      },
      trainingCompletion: {
        ...prev.trainingCompletion,
        year: formData.trainingCompletion.year,
        percentage: formData.trainingCompletion.percentage,
      },
      mfaUsage: {
        ...prev.mfaUsage,
        percentage: formData.mfaPercentage,
      },
      externalAttackSurface: {
        ...prev.externalAttackSurface,
        count: formData.externalAttackSurface,
      },
    }))
    
    // Persist data to the server
    try {
      const response = await fetch('/api/manual-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      })
      
      const result = await response.json()
      
      if (result.success) {
        console.log('Manual data saved to server:', result.data.lastUpdated)
        setManualFormData(formData)
      } else {
        throw new Error(result.error || 'Failed to save data')
      }
    } catch (error) {
      console.error('Error saving manual data:', error)
      throw error // Re-throw so the form can show the error
    }
  }

  // Gauge zones for Defender score (higher is better, target 60%) - SN Brand Colors
  const defenderZones = [
    { min: 0, max: 30, color: '#ef4444' },   // Red - poor
    { min: 30, max: 60, color: '#f97316' },  // Orange - below target
    { min: 60, max: 100, color: '#009F4D' }, // SN Green - at or above target
  ]

  return (
    <div className="dashboard">
      <PageHeader title="Cybersecurity Dashboard" date={currentDate}>
        <button
          type="button"
          className="refresh-btn"
          onClick={handleRefresh}
          disabled={isRefreshing}
          title="Refresh Cyber Exposure and Defender scores (clears cache)"
        >
          {isRefreshing ? '↻ Refreshing...' : '↻ Refresh'}
        </button>
      </PageHeader>

      <div className="dashboard-content">
        <main className="dashboard-grid">
        {/* Row 1: Key Security Metrics (4 cards, Threat Intel spans 3 columns) */}
        
        {/* 1. Cyber Exposure Score */}
        <KPICard 
          title="Cyber Exposure Score"
          subtitle={
            apiState.ces.loading 
              ? 'Loading...' 
              : apiState.ces.error 
                ? apiState.ces.error 
                : cacheTimestamp 
                  ? `Cached ${getCacheAge(cacheTimestamp)} (TTL: ${formatTTL(getCacheSettings().ttlMinutes)})`
                  : 'Live from Tenable.io'
          }
          onClick={() => navigate('/details')}
        >
          {hasCachedData.ces ? (
            <CyberExposureGauge data={data.cyberExposure} />
          ) : (
            <div style={{ height: '118px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="loading-indicator">Loading...</span>
            </div>
          )}
        </KPICard>

        {/* 2. Defender 365 Secure Score */}
        <KPICard 
          title="Defender 365 Secure Score"
          subtitle={
            apiState.defender.loading 
              ? 'Loading...' 
              : apiState.defender.error 
                ? apiState.defender.error 
                : cacheTimestamp 
                  ? `Cached ${getCacheAge(cacheTimestamp)}`
                  : 'Live from Microsoft Graph'
          }
        >
          {hasCachedData.defender ? (
            <>
              <SemiCircularGauge
                value={data.defenderScore.percentage}
                zones={defenderZones}
                target={data.defenderScore.target}
              />
              <div className="score-comparisons">
                <div className="score-comparison-item">
                  <div className="score-comparison-bar" style={{ backgroundColor: '#06b6d4' }} />
                  <span className="score-comparison-value">{data.defenderScore.percentage}%</span>
                  <span className="score-comparison-label">You</span>
                </div>
                <div className="score-comparison-item">
                  <div className="score-comparison-bar" style={{ backgroundColor: '#1e40af' }} />
                  <span className="score-comparison-value">{data.defenderScore.similarSize}%</span>
                  <span className="score-comparison-label">Similar Size</span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ height: '150px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="loading-indicator">Loading...</span>
            </div>
          )}
        </KPICard>

        {/* 3. External Attack Surface */}
        <KPICard title="External Attack Surface">
          <NumberDisplay
            value={data.externalAttackSurface.count}
            label={data.externalAttackSurface.description}
            target={data.externalAttackSurface.target}
            status={data.externalAttackSurface.count === 0 ? 'success' : 'danger'}
            size="large"
          />
        </KPICard>

        {/* 4. External Threat Intel (wide card - spans 2 columns) */}
        <KPICard 
          title={`${data.threatIntel.title} ${data.threatIntel.month}`}
          className="kpi-card-wide"
        >
          <ThreatIntelList levels={data.threatIntel.levels} size="large" />
        </KPICard>

        {/* Row 2: Compliance & Training Metrics (5 donut charts) */}

        {/* 5. Patch Tuesday */}
        <KPICard 
          title={`Patch Tuesday ${data.patchTuesday.month}`}
          subtitle={data.patchTuesday.totalVulnerabilities !== undefined ? 'Live from Tenable.io' : undefined}
        >
          <DonutChart
            percentage={data.patchTuesday.percentage}
            sla={data.patchTuesday.sla}
            showSLA
            showTarget={false}
          />
          {data.patchTuesday.totalVulnerabilities !== undefined && (
            <div style={{ marginTop: '8px' }}>
              <div className="donut-info"><strong>Total:</strong> {data.patchTuesday.totalVulnerabilities.toLocaleString()} vulnerabilities</div>
              <div className="donut-info"><strong>Fixed:</strong> {data.patchTuesday.fixedVulnerabilities?.toLocaleString() || 0} vulnerabilities</div>
              <div className="donut-info"><strong>Not Fixed:</strong> {data.patchTuesday.notFixedVulnerabilities?.toLocaleString() || 0} vulnerabilities</div>
            </div>
          )}
        </KPICard>

        {/* 6. Backup Success */}
        <KPICard title={`Backup success ${data.backupSuccess.month}`}>
          <DonutChart
            percentage={data.backupSuccess.percentage}
            sla={data.backupSuccess.sla}
            showSLA
            showTarget={false}
          />
        </KPICard>

        {/* 7. Users with MFA – tile kept; opens User-MFA app (manual data only) */}
        <KPICard 
          title="Users with MFA"
          onClick={() => {
            const mfaAppUrl = import.meta.env.VITE_USER_MFA_APP_URL || 'http://localhost:5174'
            window.open(mfaAppUrl, '_blank')
          }}
        >
          <DonutChart
            percentage={data.mfaUsage.percentage}
            target={data.mfaUsage.target}
          />
        </KPICard>

        {/* 8. Cybersecurity Awareness Training */}
        <KPICard title={`Cybersecurity Awareness Training ${data.trainingCompletion.year}`}>
          <DonutChart
            percentage={data.trainingCompletion.percentage}
            target={data.trainingCompletion.target}
          />
        </KPICard>

        {/* 9. Cybersecurity Training Sea Personnel */}
        <KPICard title="Cybersecurity Training Sea Personnel">
          <DonutChart
            percentage={data.seaPersonnelTraining.percentage}
            target={data.seaPersonnelTraining.target}
          />
          <div className="kpi-extra-info">
            {data.seaPersonnelTraining.description}
          </div>
        </KPICard>
      </main>

        <footer className="dashboard-footer">
          <button 
            className="edit-data-btn"
            onClick={() => setIsManualEntryOpen(true)}
          >
            Edit Manual Data
          </button>
          <button 
            className="view-details-btn"
            onClick={() => navigate('/details')}
          >
            View Detailed Analysis →
          </button>
        </footer>
      </div>

      {/* Manual Data Entry Modal */}
      <ManualDataEntry
        isOpen={isManualEntryOpen}
        onClose={() => setIsManualEntryOpen(false)}
        onSave={handleManualDataSave}
        initialData={manualFormData || undefined}
      />
    </div>
  )
}
