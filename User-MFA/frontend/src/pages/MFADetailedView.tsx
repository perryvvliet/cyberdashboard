import { useState, useEffect, useMemo } from 'react'
import { getMFAStatus, getMFAGroups, getMFAMitigations, getGroupMfaCount } from '../services/mfaApi'
import MFAPersonaTable from '../components/MFAPersonaTable'
import { MFAMitigationsEntry } from '../components/MFAMitigationsEntry'
import { PageHeader } from '../components/shared'
import { formatDate } from '../utils/dateUtils'
import type { MFAMitigationRow, MFAMitigationsGroup, MFAStatusData } from '../types/mfa.types'
import './MFADetailedView.css'

const DASHBOARD_URL = import.meta.env.VITE_DASHBOARD_URL || 'http://localhost:5173'

export default function MFADetailedView() {
  const currentDate = formatDate(new Date())

  const [mfaData, setMfaData] = useState<MFAStatusData | null>(null)
  const [groupsData, setGroupsData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [loadingGroups, setLoadingGroups] = useState(false)
  const [refreshingGroups, setRefreshingGroups] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showGroups, setShowGroups] = useState(true)
  const [mitigationsOpen, setMitigationsOpen] = useState(false)
  const [mitigationsData, setMitigationsData] = useState<Record<string, MFAMitigationRow>>({})
  const [groupMfaCounts, setGroupMfaCounts] = useState<Record<string, { totalMembers: number; mfaEnabledCount: number }>>({})

  useEffect(() => {
    async function fetchGroups() {
      try {
        setLoadingGroups(false)
        const groups = await getMFAGroups()
        setGroupsData(groups)
      } catch (err) {
        console.error('Failed to fetch MFA groups:', err)
        const errorMessage = err instanceof Error ? err.message : 'Unknown error'
        setError(`Failed to load groups: ${errorMessage}. Please check the server console for details.`)
      }
    }
    fetchGroups()
  }, [])

  const mfaGroupsList: MFAMitigationsGroup[] = useMemo(() => {
    if (!groupsData?.personas?.length) return []
    const byId = new Map<string, MFAMitigationsGroup>()
    groupsData.personas.forEach((p: { personaName: string; groups?: { id: string; name: string }[] }) => {
      p.groups?.forEach((g: { id: string; name: string }) => {
        if (!byId.has(g.id)) byId.set(g.id, { id: g.id, name: g.name, personaName: p.personaName })
      })
    })
    return Array.from(byId.values())
  }, [groupsData?.personas])

  const ALL_EMPLOYEES_GROUP_ID = 'f510e525-139f-4567-947d-547ec53d4d33'
  useEffect(() => {
    if (!groupsData?.personas?.length) return
    getGroupMfaCount(ALL_EMPLOYEES_GROUP_ID)
      .then((res) => {
        if (res.success && res.data) {
          setGroupMfaCounts((prev) => ({
            ...prev,
            [res.data.groupId]: {
              totalMembers: res.data.totalMembers,
              mfaEnabledCount: res.data.mfaEnabledCount,
            },
          }))
        }
      })
      .catch(() => {})
  }, [groupsData?.personas])

  useEffect(() => {
    if (mfaGroupsList.length === 0) return
    getMFAMitigations()
      .then((res) => {
        const raw = res.data || {}
        const next: Record<string, MFAMitigationRow> = {}
        mfaGroupsList.forEach((g) => {
          const existing = raw[g.id]
          next[g.id] = {
            mitigations: existing?.mitigations ?? '',
            mitigated: typeof existing?.mitigated === 'number' ? existing.mitigated : 0,
            notMitigated: typeof existing?.notMitigated === 'number' ? existing.notMitigated : 0,
          }
        })
        setMitigationsData(next)
      })
      .catch(() => setMitigationsData({}))
  }, [mfaGroupsList])

  const refreshGroups = async () => {
    try {
      setRefreshingGroups(true)
      setError(null)
      const groups = await getMFAGroups(true)
      setGroupsData(groups)
    } catch (err) {
      console.error('Failed to refresh MFA groups:', err)
      const errorMessage = err instanceof Error ? err.message : 'Unknown error'
      setError(`Failed to refresh groups: ${errorMessage}. Please check the server console for details.`)
    } finally {
      setRefreshingGroups(false)
    }
  }

  const fetchMFAStatus = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await getMFAStatus()
      if (response.success && response.data) {
        setMfaData(response.data)
        setError(null)
        setShowGroups(false)
      } else {
        throw new Error('Failed to fetch MFA status')
      }
    } catch (err) {
      console.error('Failed to fetch MFA status:', err)
      const errorMessage = err instanceof Error ? err.message : 'Unknown error'
      setError(`Failed to load MFA data: ${errorMessage}. Please check the server console for details.`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="detailed-view">
      <PageHeader title="Users with MFA" date={currentDate} subtitle="Live from Azure AD">
        <button
          type="button"
          className="mfa-settings-btn"
          onClick={() => setMitigationsOpen(true)}
          title="Edit mitigations (manual input)"
          aria-label="Edit mitigations"
        >
          Settings
        </button>
        <a className="back-btn" href={DASHBOARD_URL} rel="noopener noreferrer">
          Back to Dashboard
        </a>
      </PageHeader>

      {mfaGroupsList.length > 0 && (
        <MFAMitigationsEntry
          isOpen={mitigationsOpen}
          onClose={() => setMitigationsOpen(false)}
          groups={mfaGroupsList}
          onSave={setMitigationsData}
        />
      )}

      <div className="detailed-content">
        {showGroups && (
          <div className="detail-section">
            <div className="mfa-table-container">
              {loadingGroups && <div className="loading-indicator">Loading groups...</div>}
              {error && <div className="error-message">{error}</div>}
              {!loadingGroups && groupsData && (
                <div>
                  <div className="mfa-table-header-row">
                    <div className="mfa-table-headers">
                      <div className="mfa-table-header-cell mfa-table-header-cell--personas">Personas</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--group">EntraID Group</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--members">Members</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--mfa">MFA enabled</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--mitigations">Mitigations</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--mitigated">Mitigated</div>
                      <div className="mfa-table-header-cell mfa-table-header-cell--not-mitigated">Not mitigated</div>
                    </div>
                    <div className="mfa-table-actions">
                      <button className="btn-secondary btn-small" onClick={refreshGroups} disabled={refreshingGroups}>
                        {refreshingGroups ? 'Refreshing...' : 'Refresh Groups'}
                      </button>
                      <button className="btn-primary btn-small" onClick={fetchMFAStatus} disabled={loading}>
                        {loading ? 'Loading...' : 'Load Full MFA Data'}
                      </button>
                    </div>
                  </div>
                  <div className="mfa-table-body">
                    <table className="mfa-table">
                      <thead>
                        <tr>
                          <th>Personas</th>
                          <th>EntraID Group</th>
                          <th>Members</th>
                          <th>MFA enabled</th>
                          <th>Mitigations</th>
                          <th>Mitigated</th>
                          <th>Not mitigated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupsData.personas && groupsData.personas.map((persona: any, pIndex: number) => (
                          <tr key={pIndex} className="mfa-table-row">
                            <td className="mfa-table-cell mfa-table-cell--personas">{persona.personaName}</td>
                            <td className="mfa-table-cell mfa-table-cell--group">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={gIndex} className="mfa-group-item">
                                      {group.name}
                                      {!group.found && <span className="mfa-not-found">(not found)</span>}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-no-data">
                                  {persona.expectedGroupNames && persona.expectedGroupNames.length > 0
                                    ? persona.expectedGroupNames.join(', ')
                                    : 'No groups'}
                                </span>
                              )}
                            </td>
                            <td className="mfa-table-cell mfa-table-cell--members">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={gIndex} className="mfa-group-item">
                                      {group.error ? (
                                        <span className="mfa-permission-denied" title={group.error}>
                                          Permission denied
                                        </span>
                                      ) : group.found && group.memberCount > 0 ? (
                                        <span>{group.memberCount.toLocaleString()}</span>
                                      ) : (
                                        <span className="mfa-dash">-</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-dash">-</span>
                              )}
                            </td>
                            <td className="mfa-table-cell mfa-table-cell--mfa">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={group.id ?? gIndex} className="mfa-group-item">
                                      {groupMfaCounts[group.id] != null ? (
                                        <span>
                                          {groupMfaCounts[group.id].mfaEnabledCount.toLocaleString()} /{' '}
                                          {groupMfaCounts[group.id].totalMembers.toLocaleString()}
                                        </span>
                                      ) : (
                                        <span className="mfa-dash">—</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-dash">—</span>
                              )}
                            </td>
                            <td className="mfa-table-cell mfa-table-cell--mitigations">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={group.id ?? gIndex} className="mfa-group-item">
                                      {mitigationsData[group.id]?.mitigations || '—'}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-dash">—</span>
                              )}
                            </td>
                            <td className="mfa-table-cell mfa-table-cell--mitigated">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={group.id ?? gIndex} className="mfa-group-item">
                                      {mitigationsData[group.id]?.mitigated != null
                                        ? mitigationsData[group.id].mitigated
                                        : '—'}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-dash">—</span>
                              )}
                            </td>
                            <td className="mfa-table-cell mfa-table-cell--not-mitigated">
                              {persona.groups && persona.groups.length > 0 ? (
                                <div>
                                  {persona.groups.map((group: any, gIndex: number) => (
                                    <div key={group.id ?? gIndex} className="mfa-group-item">
                                      {mitigationsData[group.id]?.notMitigated != null
                                        ? mitigationsData[group.id].notMitigated
                                        : '—'}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="mfa-dash">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mfa-summary">
                    <strong>Summary:</strong> {groupsData.summary.foundGroups} found, {groupsData.summary.notFoundGroups} not found,{' '}
                    {groupsData.summary.totalMembers.toLocaleString()} total members
                    {groupsData.totalAzureUsers > 0 && (
                      <span className="mfa-summary-azure">
                        <strong>Total users in Azure AD:</strong> {groupsData.totalAzureUsers.toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {!showGroups && loading && <div className="loading-indicator">Loading MFA status data...</div>}
        {!showGroups && error && <div className="error-message">{error}</div>}
        {!showGroups && !loading && !error && mfaData && (
          <div className="detail-section">
            <div className="section-header">
              <h2 className="section-title">MFA Compliance by Persona</h2>
            </div>
            <div className="section-content">
              <MFAPersonaTable
                personas={mfaData.personas}
                totalAccounts={mfaData.totalAccounts}
                totalRemaining={mfaData.totalRemaining}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
