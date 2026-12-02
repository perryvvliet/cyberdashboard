import type { BusinessContextItem } from '../../types/dashboard.types'
import './BusinessContextTable.css'

interface BusinessContextTableProps {
  items: BusinessContextItem[]
  title?: string
}

export default function BusinessContextTable({ items, title: _title }: BusinessContextTableProps) {
  return (
    <div className="business-context-table-container">
      <table className="business-context-table">
        <thead>
          <tr>
            {/* Column order matches Tenable: Tags | CES | Licensed Assets | 14 DAY CES TREND */}
            <th className="bct-th">Tags</th>
            <th className="bct-th">CES</th>
            <th className="bct-th">Licensed Assets</th>
            <th className="bct-th">14 DAY CES TREND</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={index} className="bct-row">
              <td className="bct-td bct-tag">
                <a href="#" className="bct-tag-link">{item.tag}</a>
              </td>
              <td className="bct-td">
                <span 
                  className="bct-ces-badge"
                  style={{ backgroundColor: item.cesColor }}
                >
                  {item.ces}
                </span>
              </td>
              <td className="bct-td bct-assets">{item.licensedAssets.toLocaleString()}</td>
              <td className="bct-td">
                <span className={`bct-trend trend-${item.trendDirection}`}>
                  <span className="trend-arrow">
                    {item.trendDirection === 'up' ? '↑' : '↓'}
                  </span>
                  {item.trend14Day}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
