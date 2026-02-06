import { useMemo } from 'react'
import './SemiCircularGauge.css'

interface GaugeZone {
  min: number
  max: number
  color: string
}

interface SemiCircularGaugeProps {
  value: number
  min?: number
  max?: number
  target?: number
  label?: string
  sublabel?: string
  zones?: GaugeZone[]
  valueFormat?: 'number' | 'percentage'
}

// Stolt-Nielsen brand colors for gauge zones
const defaultZones: GaugeZone[] = [
  { min: 0, max: 25, color: '#ef4444' },      // Red
  { min: 25, max: 50, color: '#f97316' },     // Orange
  { min: 50, max: 75, color: '#F2A900' },     // SN Primrose Yellow
  { min: 75, max: 100, color: '#009F4D' },    // SN Green
]

export default function SemiCircularGauge({
  value,
  min = 0,
  max = 100,
  target,
  label,
  sublabel,
  zones = defaultZones,
  valueFormat = 'percentage',
}: SemiCircularGaugeProps) {
  // Normalize value to 0-100 range
  const normalizedValue = useMemo(() => {
    const clamped = Math.max(min, Math.min(max, value))
    return ((clamped - min) / (max - min)) * 100
  }, [value, min, max])

  // Calculate needle rotation (-90 = left, 90 = right)
  const needleRotation = useMemo(() => {
    return (normalizedValue / 100) * 180 - 90
  }, [normalizedValue])

  // Generate arc path - same approach as CyberExposureGauge
  const generateArc = (startPercent: number, endPercent: number, radius: number) => {
    const startAngle = (startPercent / 100) * 180 - 180
    const endAngle = (endPercent / 100) * 180 - 180
    
    const startRad = (startAngle * Math.PI) / 180
    const endRad = (endAngle * Math.PI) / 180
    
    const cx = 100
    const cy = 100
    
    const x1 = cx + radius * Math.cos(startRad)
    const y1 = cy + radius * Math.sin(startRad)
    const x2 = cx + radius * Math.cos(endRad)
    const y2 = cy + radius * Math.sin(endRad)
    
    const largeArc = endPercent - startPercent > 50 ? 1 : 0
    
    return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`
  }

  const displayValue = valueFormat === 'percentage' 
    ? `${Math.round(value)}%` 
    : value.toLocaleString()

  return (
    <div className="semi-gauge">
      <div className="semi-gauge-chart">
        <svg viewBox="0 0 200 118" className="semi-gauge-svg">
          {/* Zone arcs - using same approach as CyberExposureGauge */}
          {zones.map((zone, index) => (
            <path
              key={index}
              d={generateArc(zone.min, zone.max, 70)}
              fill="none"
              stroke={zone.color}
              strokeWidth="18"
              strokeLinecap="butt"
            />
          ))}
          
          {/* Triangular Needle */}
          <g transform={`translate(100, 100) rotate(${needleRotation})`} opacity="0.7">
            <polygon 
              points="0,-55 -4,0 4,0" 
              fill="#1f2937"
            />
            <circle cx="0" cy="0" r="6" fill="#1f2937" />
          </g>
          
          {/* Scale labels - positioned lower with gap from gauge */}
          <text x="20" y="110" className="semi-gauge-scale-label" textAnchor="middle">
            {min}
          </text>
          <text x="180" y="110" className="semi-gauge-scale-label" textAnchor="middle">
            {max}
          </text>
        </svg>
        
        {/* Center value */}
        <div className="semi-gauge-value-container">
          <span className="semi-gauge-value">{displayValue}</span>
          {sublabel && <span className="semi-gauge-sublabel">{sublabel}</span>}
        </div>
      </div>
      
      {label && <div className="semi-gauge-label">{label}</div>}
      {target !== undefined && (
        <div className="semi-gauge-target">Target: {target}%</div>
      )}
    </div>
  )
}
