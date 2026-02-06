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
            <th className="bct-th">Tags</th>
            <th className="bct-th">CES</th>
            <th className="bct-th">14 DAY CES TREND</th>
            <th className="bct-th">Licensed Assets</th>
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
              <td className="bct-td">
                <span className={`bct-trend trend-${item.trendDirection}`}>
                  <span className="trend-arrow">
                    {item.trendDirection === 'up' ? '↑' : '↓'}
                  </span>
                  {item.trend14Day}
                </span>
              </td>
              <td className="bct-td bct-assets">{item.licensedAssets.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
