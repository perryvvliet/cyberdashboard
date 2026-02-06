import { useState, useEffect } from 'react'
import type { ThreatLevel } from '../../types/dashboard.types'
import { getCacheSettings, saveCacheSettings, formatTTL, DEFAULT_CACHE_TTL_MINUTES } from '../../utils/cacheSettings'
import './ManualDataEntry.css'

interface ManualDataEntryProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: ManualFormData) => Promise<void>
  initialData?: ManualFormData
}

export interface ManualFormData {
  threatIntel: {
    month: string
    levels: ThreatLevel[]
  }
  patchTuesday: {
    month: string
    percentage: number
  }
  assetsInventoried: number
  seaPersonnelTraining: number
  backupSuccess: {
    month: string
    percentage: number
  }
  trainingCompletion: {
    year: number
    percentage: number
  }
  mfaPercentage: number
  externalAttackSurface: number
  notes: string
}

const defaultFormData: ManualFormData = {
  threatIntel: {
    month: 'Jan',
    levels: [
      { level: 'critical', label: 'Critical', description: 'No active critical threats', isActive: false },
      { level: 'high', label: 'High', description: 'Threat of cyber espionage from Russian and China-linked threat actors.', isActive: false },
      { level: 'medium', label: 'Medium', description: 'Malware and Ransomware by cyber criminals', isActive: false },
      { level: 'low', label: 'Low', description: 'Disruptive cyber operations, Data breach', isActive: false },
    ],
  },
  patchTuesday: {
    month: 'Jan',
    percentage: 48,
  },
  assetsInventoried: 100,
  seaPersonnelTraining: 95,
  backupSuccess: {
    month: 'Dec',
    percentage: 99,
  },
  trainingCompletion: {
    year: 2024,
    percentage: 93,
  },
  mfaPercentage: 99,
  externalAttackSurface: 0,
  notes: '',
}

export default function ManualDataEntry({
  isOpen,
  onClose,
  onSave,
  initialData = defaultFormData,
}: ManualDataEntryProps) {
  const [formData, setFormData] = useState<ManualFormData>(initialData)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatingCache, setUpdatingCache] = useState(false)
  const [cacheUpdateMessage, setCacheUpdateMessage] = useState<string | null>(null)
  
  // Cache settings state
  const [cacheTTLMinutes, setCacheTTLMinutes] = useState(DEFAULT_CACHE_TTL_MINUTES)
  const [cacheTTLSaved, setCacheTTLSaved] = useState(false)
  
  // Report settings state
  const [reportEmail, setReportEmail] = useState('')
  const [reportEnabled, setReportEnabled] = useState(true)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportMessage, setReportMessage] = useState<string | null>(null)
  const [sendingReport, setSendingReport] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  // Load report settings and cache settings when modal opens
  useEffect(() => {
    if (isOpen) {
      // Load report settings from server
      fetch('/api/admin/report-settings')
        .then(r => r.json())
        .then(result => {
          if (result.success && result.data) {
            setReportEmail(result.data.emailRecipient || '')
            setReportEnabled(result.data.enabled ?? true)
          }
        })
        .catch(console.error)
      
      // Load cache settings from localStorage
      const cacheSettings = getCacheSettings()
      setCacheTTLMinutes(cacheSettings.ttlMinutes)
      setCacheTTLSaved(false)
    }
  }, [isOpen])

  // Sync form data when initialData changes (e.g., after loading from server)
  useEffect(() => {
    if (initialData) {
      setFormData(initialData)
    }
  }, [initialData])

  if (!isOpen) return null

  const handleThreatIntelMonthChange = (month: string) => {
    setFormData(prev => ({
      ...prev,
      threatIntel: {
        ...prev.threatIntel,
        month,
      },
    }))
  }

  const handleThreatDescriptionChange = (level: string, description: string) => {
    setFormData(prev => ({
      ...prev,
      threatIntel: {
        ...prev.threatIntel,
        levels: prev.threatIntel.levels.map(l =>
          l.level === level ? { ...l, description } : l
        ),
      },
    }))
  }

  const handleNumberChange = (field: keyof ManualFormData, value: string) => {
    const numValue = parseInt(value, 10)
    if (!isNaN(numValue) && numValue >= 0) {
      setFormData(prev => ({ ...prev, [field]: numValue }))
    }
  }

  const handlePatchTuesdayChange = (field: 'month' | 'percentage', value: string) => {
    if (field === 'percentage') {
      const numValue = parseInt(value, 10)
      if (!isNaN(numValue) && numValue >= 0) {
        setFormData(prev => ({
          ...prev,
          patchTuesday: { ...prev.patchTuesday, percentage: numValue }
        }))
      }
    } else {
      setFormData(prev => ({
        ...prev,
        patchTuesday: { ...prev.patchTuesday, month: value }
      }))
    }
  }

  const handleBackupSuccessChange = (field: 'month' | 'percentage', value: string) => {
    if (field === 'percentage') {
      const numValue = parseInt(value, 10)
      if (!isNaN(numValue) && numValue >= 0) {
        setFormData(prev => ({
          ...prev,
          backupSuccess: { ...prev.backupSuccess, percentage: numValue }
        }))
      }
    } else {
      setFormData(prev => ({
        ...prev,
        backupSuccess: { ...prev.backupSuccess, month: value }
      }))
    }
  }

  const handleTrainingCompletionChange = (field: 'year' | 'percentage', value: string) => {
    const numValue = parseInt(value, 10)
    if (!isNaN(numValue) && numValue >= 0) {
      setFormData(prev => ({
        ...prev,
        trainingCompletion: { ...prev.trainingCompletion, [field]: numValue }
      }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)

    try {
      await onSave(formData)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save data')
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateCache = async () => {
    setUpdatingCache(true)
    setCacheUpdateMessage(null)
    setError(null)

    try {
      const response = await fetch('/api/admin/update-cached-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      })

      const result = await response.json()

      if (result.success) {
        const lastUpdated = result.lastUpdated 
          ? new Date(result.lastUpdated).toLocaleString() 
          : 'just now'
        setCacheUpdateMessage(`Cache updated successfully at ${lastUpdated}`)
        
        // Clear Dashboard localStorage cache so it refetches fresh data
        localStorage.removeItem('dashboardCache')
        localStorage.removeItem('detailedViewCache')
        
        // Reload the page after a short delay to show the success message
        setTimeout(() => {
          window.location.reload()
        }, 1500)
        
        // Clear success message after 5 seconds (won't fire if page reloads first)
        setTimeout(() => setCacheUpdateMessage(null), 5000)
      } else {
        throw new Error(result.error || 'Failed to update cache')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cached data')
      setCacheUpdateMessage(null)
    } finally {
      setUpdatingCache(false)
    }
  }

  const handleSaveReportSettings = async () => {
    setReportLoading(true)
    setReportMessage(null)

    try {
      const response = await fetch('/api/admin/report-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          emailRecipient: reportEmail,
          enabled: reportEnabled,
        }),
      })

      const result = await response.json()

      if (result.success) {
        setReportMessage('Report settings saved successfully')
        setTimeout(() => setReportMessage(null), 5000)
      } else {
        throw new Error(result.error || 'Failed to save settings')
      }
    } catch (err) {
      setReportMessage(err instanceof Error ? err.message : 'Failed to save report settings')
    } finally {
      setReportLoading(false)
    }
  }

  const handleSendReportNow = async () => {
    if (!reportEmail) {
      setReportMessage('Please enter an email address first')
      return
    }

    setSendingReport(true)
    setReportMessage(null)

    try {
      const response = await fetch('/api/admin/send-weekly-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      })

      const result = await response.json()

      if (result.success) {
        setReportMessage('Report sent successfully!')
        setTimeout(() => setReportMessage(null), 5000)
      } else {
        throw new Error(result.error || 'Failed to send report')
      }
    } catch (err) {
      setReportMessage(err instanceof Error ? err.message : 'Failed to send report')
    } finally {
      setSendingReport(false)
    }
  }

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true)
    setReportMessage(null)

    try {
      const response = await fetch('/api/admin/download-report')
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to generate PDF')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      // Filename in YYMMDD format
      const now = new Date()
      const yy = String(now.getFullYear()).slice(-2)
      const mm = String(now.getMonth() + 1).padStart(2, '0')
      const dd = String(now.getDate()).padStart(2, '0')
      a.download = `Cyber Dashboard ${yy}${mm}${dd}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)

      setReportMessage('PDF downloaded successfully!')
      setTimeout(() => setReportMessage(null), 5000)
    } catch (err) {
      setReportMessage(err instanceof Error ? err.message : 'Failed to download PDF')
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Update Manual KPI Data</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit} className="manual-form">
          {/* Top Row KPIs (manually entered) */}
          <section className="form-section">
            <h3 className="form-section-title">Top Row KPIs</h3>
            <p className="form-section-note">Note: Cyber Exposure Score and Defender 365 Score are fetched from APIs</p>

            {/* External Attack Surface */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">External Attack Surface</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Count</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    value={formData.externalAttackSurface}
                    onChange={e => handleNumberChange('externalAttackSurface', e.target.value)}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* External Threat Intelligence Section */}
          <section className="form-section">
            <h3 className="form-section-title">External Threat Intelligence</h3>
            
            <div className="form-group">
              <label className="form-label">Month</label>
              <select
                className="form-input"
                value={formData.threatIntel.month}
                onChange={e => handleThreatIntelMonthChange(e.target.value)}
              >
                <option value="Jan">January</option>
                <option value="Feb">February</option>
                <option value="Mar">March</option>
                <option value="Apr">April</option>
                <option value="May">May</option>
                <option value="Jun">June</option>
                <option value="Jul">July</option>
                <option value="Aug">August</option>
                <option value="Sep">September</option>
                <option value="Oct">October</option>
                <option value="Nov">November</option>
                <option value="Dec">December</option>
              </select>
            </div>

            {formData.threatIntel.levels.map(level => (
              <div key={level.level} className="form-group">
                <label className="form-label">
                  <span className={`threat-badge threat-${level.level}`} style={{ marginRight: '8px' }}>
                    {level.label}
                  </span>
                  Threats
                </label>
                <textarea
                  className="form-textarea"
                  value={level.description}
                  onChange={e => handleThreatDescriptionChange(level.level, e.target.value)}
                  rows={2}
                />
              </div>
            ))}
          </section>

          {/* Bottom Row Donut KPIs Section */}
          <section className="form-section">
            <h3 className="form-section-title">Bottom Row KPIs (Donut Charts)</h3>

            {/* 1. Patch Tuesday */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">1. Patch Tuesday</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Month</label>
                  <select
                    className="form-input"
                    value={formData.patchTuesday.month}
                    onChange={e => handlePatchTuesdayChange('month', e.target.value)}
                  >
                    <option value="Jan">January</option>
                    <option value="Feb">February</option>
                    <option value="Mar">March</option>
                    <option value="Apr">April</option>
                    <option value="May">May</option>
                    <option value="Jun">June</option>
                    <option value="Jul">July</option>
                    <option value="Aug">August</option>
                    <option value="Sep">September</option>
                    <option value="Oct">October</option>
                    <option value="Nov">November</option>
                    <option value="Dec">December</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Achieved SLA (%)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    max="100"
                    value={formData.patchTuesday.percentage}
                    onChange={e => handlePatchTuesdayChange('percentage', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 2. Backup Success */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">2. Backup Success</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Month</label>
                  <select
                    className="form-input"
                    value={formData.backupSuccess.month}
                    onChange={e => handleBackupSuccessChange('month', e.target.value)}
                  >
                    <option value="Jan">January</option>
                    <option value="Feb">February</option>
                    <option value="Mar">March</option>
                    <option value="Apr">April</option>
                    <option value="May">May</option>
                    <option value="Jun">June</option>
                    <option value="Jul">July</option>
                    <option value="Aug">August</option>
                    <option value="Sep">September</option>
                    <option value="Oct">October</option>
                    <option value="Nov">November</option>
                    <option value="Dec">December</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Achieved SLA (%)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    max="100"
                    value={formData.backupSuccess.percentage}
                    onChange={e => handleBackupSuccessChange('percentage', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 3. Users with MFA */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">3. Users with MFA</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Percentage (%)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    max="100"
                    value={formData.mfaPercentage}
                    onChange={e => handleNumberChange('mfaPercentage', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 4. Cybersecurity Awareness Training */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">4. Cybersecurity Awareness Training</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Year</label>
                  <input
                    type="number"
                    className="form-input"
                    min="2020"
                    max="2030"
                    value={formData.trainingCompletion.year}
                    onChange={e => handleTrainingCompletionChange('year', e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Percentage (%)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    max="100"
                    value={formData.trainingCompletion.percentage}
                    onChange={e => handleTrainingCompletionChange('percentage', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 5. Sea Personnel Training */}
            <div className="form-subsection">
              <h4 className="form-subsection-title">5. Cybersecurity Training Sea Personnel</h4>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Achieved Percentage (%)</label>
                  <input
                    type="number"
                    className="form-input"
                    min="0"
                    max="100"
                    value={formData.seaPersonnelTraining}
                    onChange={e => handleNumberChange('seaPersonnelTraining', e.target.value)}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Notes Section */}
          <section className="form-section">
            <h3 className="form-section-title">Notes</h3>
            <div className="form-group">
              <textarea
                className="form-textarea"
                placeholder="Add any notes about this update..."
                value={formData.notes}
                onChange={e => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                rows={3}
              />
            </div>
          </section>

          {error && (
            <div className="form-error">{error}</div>
          )}

          {cacheUpdateMessage && (
            <div className="form-success" style={{ 
              padding: '12px', 
              backgroundColor: '#d1fae5', 
              color: '#065f46', 
              borderRadius: '4px',
              marginBottom: '16px'
            }}>
              {cacheUpdateMessage}
            </div>
          )}

          {/* Cache Update Section */}
          <section className="form-section" style={{ borderTop: '2px solid #e5e7eb', paddingTop: '16px', marginTop: '24px' }}>
            <h3 className="form-section-title">Detailed View Cache Settings</h3>
            <p className="form-section-note" style={{ fontSize: '0.875rem', color: '#6b7280', marginBottom: '12px' }}>
              Configure how long the Detailed View data is cached before automatically refreshing from Tenable.
            </p>
            
            {/* Cache TTL Setting */}
            <div className="form-group">
              <label className="form-label">Cache Duration</label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="number"
                  className="form-input"
                  min="5"
                  max="1440"
                  value={cacheTTLMinutes}
                  onChange={e => {
                    const value = parseInt(e.target.value, 10)
                    if (!isNaN(value) && value >= 5 && value <= 1440) {
                      setCacheTTLMinutes(value)
                      setCacheTTLSaved(false)
                    }
                  }}
                  style={{ width: '100px' }}
                />
                <span style={{ color: '#6b7280', fontSize: '0.875rem' }}>minutes</span>
                <span style={{ color: '#9ca3af', fontSize: '0.75rem', marginLeft: '8px' }}>
                  ({formatTTL(cacheTTLMinutes)})
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    saveCacheSettings({ ttlMinutes: cacheTTLMinutes })
                    setCacheTTLSaved(true)
                    setTimeout(() => setCacheTTLSaved(false), 3000)
                  }}
                  style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: '0.75rem' }}
                >
                  {cacheTTLSaved ? '✓ Saved' : 'Save'}
                </button>
              </div>
              <p style={{ fontSize: '0.75rem', color: '#9ca3af', marginTop: '4px' }}>
                Valid range: 5 - 1440 minutes (5 min to 24 hours). Default: 120 minutes (2 hours).
              </p>
            </div>

            {/* Quick presets */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: '#6b7280', alignSelf: 'center' }}>Quick set:</span>
              {[
                { label: '30 min', value: 30 },
                { label: '1 hour', value: 60 },
                { label: '2 hours', value: 120 },
                { label: '4 hours', value: 240 },
                { label: '8 hours', value: 480 },
              ].map(preset => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => {
                    setCacheTTLMinutes(preset.value)
                    saveCacheSettings({ ttlMinutes: preset.value })
                    setCacheTTLSaved(true)
                    setTimeout(() => setCacheTTLSaved(false), 3000)
                  }}
                  style={{
                    padding: '4px 8px',
                    fontSize: '0.7rem',
                    border: cacheTTLMinutes === preset.value ? '2px solid #009F4D' : '1px solid #d1d5db',
                    borderRadius: '4px',
                    background: cacheTTLMinutes === preset.value ? '#ecfdf5' : '#fff',
                    color: cacheTTLMinutes === preset.value ? '#009F4D' : '#374151',
                    cursor: 'pointer',
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            
            <button 
              type="button" 
              className="btn btn-secondary" 
              onClick={handleUpdateCache}
              disabled={updatingCache}
              style={{ width: '100%' }}
            >
              {updatingCache ? 'Updating Cache...' : 'Force Refresh Cache from Tenable Now'}
            </button>
          </section>

          {/* Weekly Report Settings Section */}
          <section className="form-section" style={{ borderTop: '2px solid #e5e7eb', paddingTop: '16px', marginTop: '24px' }}>
            <h3 className="form-section-title">Weekly PDF Report</h3>
            <p className="form-section-note" style={{ fontSize: '0.875rem', color: '#6b7280', marginBottom: '12px' }}>
              Configure automatic PDF report generation. A 2-page PDF of the dashboards will be emailed every Monday at 9:00 AM CET.
            </p>
            
            <div className="form-group">
              <label className="form-label">Report Email Recipient</label>
              <input
                type="email"
                className="form-input"
                placeholder="email@example.com"
                value={reportEmail}
                onChange={e => setReportEmail(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={reportEnabled}
                  onChange={e => setReportEnabled(e.target.checked)}
                  style={{ width: '18px', height: '18px' }}
                />
                <span className="form-label" style={{ margin: 0 }}>Enable weekly report</span>
              </label>
            </div>

            {reportMessage && (
              <div style={{ 
                padding: '12px', 
                backgroundColor: reportMessage.includes('success') ? '#d1fae5' : '#fef2f2', 
                color: reportMessage.includes('success') ? '#065f46' : '#991b1b', 
                borderRadius: '4px',
                marginBottom: '12px',
                fontSize: '0.875rem'
              }}>
                {reportMessage}
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                style={{ flex: 1 }}
              >
                {downloadingPdf ? 'Generating...' : 'Download PDF'}
              </button>
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={handleSaveReportSettings}
                disabled={reportLoading}
                style={{ flex: 1 }}
              >
                {reportLoading ? 'Saving...' : 'Save Settings'}
              </button>
              <button 
                type="button" 
                className="btn btn-primary" 
                onClick={handleSendReportNow}
                disabled={sendingReport || !reportEmail}
                style={{ flex: 1 }}
              >
                {sendingReport ? 'Sending...' : 'Send Report Now'}
              </button>
            </div>
          </section>

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
