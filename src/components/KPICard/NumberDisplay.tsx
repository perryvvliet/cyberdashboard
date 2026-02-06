import './NumberDisplay.css'

interface NumberDisplayProps {
  value: number | string
  label?: string
  sublabel?: string
  target?: number | string
  status?: 'success' | 'warning' | 'danger' | 'neutral'
  size?: 'small' | 'medium' | 'large'
}

export default function NumberDisplay({
  value,
  label,
  sublabel,
  target,
  status = 'neutral',
  size = 'medium',
}: NumberDisplayProps) {
  const sizeClasses = {
    small: 'number-small',
    medium: 'number-medium',
    large: 'number-large',
  }

  return (
    <div className={`number-display ${sizeClasses[size]}`}>
      <div className={`number-value status-${status}`}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
      {label && <div className="number-label">{label}</div>}
      {sublabel && <div className="number-sublabel">{sublabel}</div>}
      {target !== undefined && (
        <div className="number-target">Target = {target}</div>
      )}
    </div>
  )
}
