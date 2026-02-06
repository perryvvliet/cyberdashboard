import { ReactNode } from 'react'
import './KPICard.css'

interface KPICardProps {
  title: string
  subtitle?: string
  children: ReactNode
  className?: string
  onClick?: () => void
}

export default function KPICard({
  title,
  subtitle,
  children,
  className = '',
  onClick,
}: KPICardProps) {
  return (
    <div 
      className={`kpi-card ${className} ${onClick ? 'kpi-card-clickable' : ''}`}
      onClick={onClick}
    >
      <div className="kpi-card-header">
        <h3 className="kpi-card-title">{title}</h3>
        {subtitle && <span className="kpi-card-subtitle">{subtitle}</span>}
      </div>
      <div className="kpi-card-content">
        {children}
      </div>
    </div>
  )
}
