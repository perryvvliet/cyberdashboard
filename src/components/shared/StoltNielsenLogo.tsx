/**
 * Shared Stolt-Nielsen Logo component
 * Used across Dashboard and DetailedView headers
 */

interface StoltNielsenLogoProps {
  className?: string
}

export default function StoltNielsenLogo({ className = 'company-logo' }: StoltNielsenLogoProps) {
  return (
    <img 
      src="/SN_LOGO_3.png" 
      alt="Stolt-Nielsen" 
      className={className} 
    />
  )
}
