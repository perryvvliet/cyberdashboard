import type { ThreatLevel } from '../../types/dashboard.types'
import './ThreatIntelList.css'

interface ThreatIntelListProps {
  levels: ThreatLevel[]
  size?: 'normal' | 'large'
}

export default function ThreatIntelList({ levels, size = 'normal' }: ThreatIntelListProps) {
  return (
    <div className={`threat-table-container ${size === 'large' ? 'threat-table-large' : ''}`}>
      <table className="threat-table">
        <thead>
          <tr>
            <th className="threat-table-header">Category</th>
            <th className="threat-table-header">Threats</th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level, index) => (
            <tr 
              key={index} 
              className={`threat-table-row ${level.isActive ? 'threat-row-active' : ''}`}
            >
              <td className="threat-table-cell threat-category-cell">
                <span className={`threat-badge threat-badge-${level.level}`}>
                  {level.label}
                </span>
              </td>
              <td className="threat-table-cell threat-desc-cell">
                {level.description}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
