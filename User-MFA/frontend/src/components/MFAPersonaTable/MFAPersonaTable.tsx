import type { MFAPersona } from '../../types/mfa.types'
import './MFAPersonaTable.css'

interface MFAPersonaTableProps {
  personas: MFAPersona[]
  totalAccounts?: number
  totalRemaining?: {
    mfaEnrolled: number
    noMFA: number
    status: number
  }
}

function getStatusColorClass(color: 'green' | 'yellow' | 'red'): string {
  return `mfa-status-${color}`
}

function formatNumber(value: number | string | undefined): string {
  if (value === undefined || value === null) return '0'
  if (typeof value === 'string') return value
  return value.toLocaleString()
}

export default function MFAPersonaTable({ personas, totalAccounts, totalRemaining }: MFAPersonaTableProps) {
  return (
    <div className="mfa-persona-table-container">
      <table className="mfa-persona-table">
        <thead>
          <tr>
            <th className="mfa-th">Personas</th>
            <th className="mfa-th">Dynamic Group</th>
            <th className="mfa-th">Amount</th>
            <th className="mfa-th">Mitigation</th>
            <th className="mfa-th">MFA Enrolled</th>
            <th className="mfa-th">NO MFA</th>
            <th className="mfa-th">Status</th>
          </tr>
        </thead>
        <tbody>
          <tr className="mfa-row mfa-row-total">
            <td className="mfa-td" colSpan={2}>
              <strong>Total account in Azure</strong>
            </td>
            <td className="mfa-td mfa-amount">
              {totalAccounts ? totalAccounts.toLocaleString() : personas.reduce((sum, p) => sum + p.amount, 0).toLocaleString()}
            </td>
            <td className="mfa-td" colSpan={4}>
              Including disabled accounts
            </td>
          </tr>

          {personas.map((persona, index) => (
            <tr key={index} className="mfa-row">
              <td className="mfa-td mfa-persona-name">{persona.name}</td>
              <td className="mfa-td mfa-groups">{persona.dynamicGroups.join(', ')}</td>
              <td className={`mfa-td mfa-amount ${getStatusColorClass(persona.statusColor)}`}>
                {persona.breakdown ? (
                  <div className="mfa-breakdown">
                    {persona.breakdown.map((bd, idx) => (
                      <div key={idx} className="mfa-breakdown-item">
                        {formatNumber(bd.amount)}
                      </div>
                    ))}
                  </div>
                ) : (
                  formatNumber(persona.amount)
                )}
              </td>
              <td className={`mfa-td mfa-mitigation ${getStatusColorClass(persona.statusColor)}`}>
                {persona.mitigation}
              </td>
              <td className={`mfa-td mfa-mfa-enrolled ${getStatusColorClass(persona.statusColor)}`}>
                {persona.breakdown ? (
                  <div className="mfa-breakdown">
                    {persona.breakdown.map((bd, idx) => (
                      <div key={idx} className="mfa-breakdown-item">
                        {formatNumber(bd.mfaEnrolled)}
                      </div>
                    ))}
                  </div>
                ) : (
                  formatNumber(persona.mfaEnrolledDisplay ?? persona.mfaEnrolled)
                )}
              </td>
              <td className={`mfa-td mfa-no-mfa ${persona.noMFA > 0 ? 'mfa-status-red' : ''}`}>
                {persona.breakdown ? (
                  <div className="mfa-breakdown">
                    {persona.breakdown.map((bd, idx) => (
                      <div key={idx} className={`mfa-breakdown-item ${bd.noMFA > 0 ? 'mfa-status-red' : ''}`}>
                        {formatNumber(bd.noMFA)}
                      </div>
                    ))}
                  </div>
                ) : (
                  formatNumber(persona.noMFADisplay ?? persona.noMFA)
                )}
              </td>
              <td className={`mfa-td mfa-status ${getStatusColorClass(persona.statusColor)}`}>
                {persona.auditMode ? (
                  <span className="mfa-audit-mode">Audit rule</span>
                ) : (
                  `${persona.status}%`
                )}
              </td>
            </tr>
          ))}

          {totalRemaining && (
            <tr className="mfa-row mfa-row-total">
              <td className="mfa-td" colSpan={2}>
                <strong>Total remaining</strong>
              </td>
              <td className="mfa-td" colSpan={2}>
                Should be 0
              </td>
              <td className="mfa-td mfa-mfa-enrolled">
                {formatNumber(totalRemaining.mfaEnrolled)}
              </td>
              <td className={`mfa-td mfa-no-mfa ${totalRemaining.noMFA > 0 ? 'mfa-status-red' : ''}`}>
                {formatNumber(totalRemaining.noMFA)}
              </td>
              <td className={`mfa-td mfa-status ${getStatusColorClass(totalRemaining.status === 100 ? 'green' : totalRemaining.status >= 50 ? 'yellow' : 'red')}`}>
                {totalRemaining.status}%
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
