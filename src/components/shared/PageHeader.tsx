/**
 * Shared PageHeader component
 * Provides consistent header styling across all pages
 * 
 * Usage:
 * - Simple header (like Dashboard):
 *   <PageHeader title="My Page" date={currentDate} />
 * 
 * - Header with meta content (like DetailedView):
 *   <PageHeader title="My Page" date={currentDate}>
 *     <span className="cache-age">Cached 5m ago</span>
 *     <button onClick={handleRefresh}>↻ Refresh</button>
 *     <button onClick={() => navigate('/')}>← Back</button>
 *   </PageHeader>
 */

import StoltNielsenLogo from './StoltNielsenLogo'
import './PageHeader.css'

interface PageHeaderProps {
  /** The main title displayed in the header */
  title: string
  /** Formatted date string to display */
  date: string
  /** Optional subtitle or data source note */
  subtitle?: string
  /** Optional children to render in the header-meta area (buttons, cache info, etc.) */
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
