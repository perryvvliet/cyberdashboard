import StoltNielsenLogo from './StoltNielsenLogo'
import './PageHeader.css'

interface PageHeaderProps {
  title: string
  date: string
  subtitle?: string
  children?: React.ReactNode
}

export default function PageHeader({ title, date, subtitle, children }: PageHeaderProps) {
  const hasMetaContent = children || subtitle

  return (
    <header className="page-header">
      <div className="header-left">
        <h1 className="page-title">{title}</h1>
        {hasMetaContent ? (
          <div className="header-meta">
            <span className="header-date">{date}</span>
            {subtitle && <span className="header-subtitle">{subtitle}</span>}
            {children}
          </div>
        ) : (
          <span className="header-date">{date}</span>
        )}
      </div>
      <StoltNielsenLogo />
    </header>
  )
}
