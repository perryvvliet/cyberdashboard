import { useState, useEffect } from 'react'
import { getMFAMitigations, saveMFAMitigations } from '../../services/mfaApi'
import type { MFAMitigationRow, MFAMitigationsGroup } from '../../types/mfa.types'
import './MFAMitigationsEntry.css'

export const MITIGATION_OPTIONS = [
  'MFA',
  'Strong password in PAM',
  'Login disabled',
  'Login restricted to trusted locations',
  'To be analyzed',
] as const

interface MFAMitigationsEntryProps {
  isOpen: boolean
  onClose: () => void
  groups: MFAMitigationsGroup[]
  onSave: (data: Record<string, MFAMitigationRow>) => void
}

export default function MFAMitigationsEntry({
  isOpen,
  onClose,
  groups,
  onSave,
}: MFAMitigationsEntryProps) {
  const [data, setData] = useState<Record<string, MFAMitigationRow>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || groups.length === 0) return
    setLoading(true)
    setError(null)
    getMFAMitigations()
      .then((res) => {
        const raw = res.data || {}
        const next: Record<string, MFAMitigationRow> = {}
        groups.forEach((g) => {
          const existing = raw[g.id]
          next[g.id] = {
            mitigations: existing?.mitigations ?? '',
            mitigated: typeof existing?.mitigated === 'number' ? existing.mitigated : 0,
            notMitigated: typeof existing?.notMitigated === 'number' ? existing.notMitigated : 0,
          }
        })
        setData(next)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load mitigations')
        setData({})
      })
      .finally(() => setLoading(false))
  }, [isOpen, groups])

  const updateGroup = (groupId: string, field: keyof MFAMitigationRow, value: string | number) => {
    setData((prev) => {
      const row = prev[groupId] ?? { mitigations: '', mitigated: 0, notMitigated: 0 }
      if (field === 'mitigations') {
        return { ...prev, [groupId]: { ...row, mitigations: value as string } }
      }
      const num = typeof value === 'number' ? value : parseInt(String(value), 10)
      if (field === 'mitigated') {
        return { ...prev, [groupId]: { ...row, mitigated: isNaN(num) ? 0 : Math.max(0, num) } }
      }
      return { ...prev, [groupId]: { ...row, notMitigated: isNaN(num) ? 0 : Math.max(0, num) } }
    })
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const payload: Record<string, { mitigations?: string; mitigated?: number; notMitigated?: number }> = {}
      Object.entries(data).forEach(([id, row]) => {
        payload[id] = {
          mitigations: row.mitigations,
          mitigated: row.mitigated,
          notMitigated: row.notMitigated,
        }
      })
      await saveMFAMitigations(payload)
      onSave(data)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="mfa-mitigations-overlay" onClick={onClose}>
      <div className="mfa-mitigations-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mfa-mitigations-header">
          <h2 className="mfa-mitigations-title">Mitigations (manual input)</h2>
          <button type="button" className="mfa-mitigations-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="mfa-mitigations-body">
          {loading && <div className="mfa-mitigations-loading">Loading…</div>}
          {error && <div className="mfa-mitigations-error">{error}</div>}
          {!loading && groups.length > 0 && (
            <div className="mfa-mitigations-table-wrap">
              <table className="mfa-mitigations-table">
                <thead>
                  <tr>
                    <th>Personas</th>
                    <th>Group</th>
                    <th>Mitigations</th>
                    <th>Mitigated</th>
                    <th>Not mitigated</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const row = data[g.id] ?? { mitigations: '', mitigated: 0, notMitigated: 0 }
                    return (
                      <tr key={g.id}>
                        <td className="mfa-mitigations-persona">{g.personaName ?? '—'}</td>
                        <td className="mfa-mitigations-group-name">{g.name}</td>
                        <td>
                          <select
                            className="mfa-mitigations-select"
                            value={row.mitigations}
                            onChange={(e) => updateGroup(g.id, 'mitigations', e.target.value)}
                          >
                            <option value="">—</option>
                            {MITIGATION_OPTIONS.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            className="mfa-mitigations-num"
                            value={row.mitigated}
                            onChange={(e) => updateGroup(g.id, 'mitigated', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            className="mfa-mitigations-num"
                            value={row.notMitigated}
                            onChange={(e) => updateGroup(g.id, 'notMitigated', e.target.value)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="mfa-mitigations-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
