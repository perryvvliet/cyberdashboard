import { useMemo, useEffect, useRef } from 'react'
import type { CyberExposureScore } from '../../types/dashboard.types'
import './CyberExposureGauge.css'

interface CyberExposureGaugeProps {
  data: CyberExposureScore
}

/**
 * Generate SVG arc path for the gauge
 * Moved outside component to avoid recreation on every render
 */
function generateArc(startPercent: number, endPercent: number, radius: number): string {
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

// Stolt-Nielsen brand colors for gauge zones
const GAUGE_ZONES = [
  { start: 0, end: 33, color: '#009F4D' },    // Low - SN Green
  { start: 33, end: 66, color: '#F2A900' },   // Medium - SN Primrose Yellow
  { start: 66, end: 100, color: '#ef4444' },  // High - Red
] as const

export default function CyberExposureGauge({ data }: CyberExposureGaugeProps) {
  const gaugeRef = useRef<HTMLDivElement>(null)
  
  // Enable transitions after initial render
  useEffect(() => {
    if (gaugeRef.current) {
      // Small delay to ensure initial render completes
      setTimeout(() => {
        gaugeRef.current?.classList.add('initialized')
      }, 50)
    }
  }, [])
  const { current, range, riskLevel, riskRange, trend, comparisons } = data
  
  // Normalize value to 0-100 for positioning
  const normalizedValue = useMemo(() => {
    return ((current - range.min) / (range.max - range.min)) * 100
  }, [current, range])

  // Needle rotation: -90 (left/low) to 90 (right/high)
  const needleRotation = useMemo(() => {
    return (normalizedValue / 100) * 180 - 90
  }, [normalizedValue])

  return (
    <div className="ces-gauge" ref={gaugeRef}>
      <div className="ces-gauge-container">
        <svg viewBox="0 0 200 118" className="ces-gauge-svg">
          {/* Zone arcs */}
          {GAUGE_ZONES.map((zone, index) => (
            <path
              key={index}
              d={generateArc(zone.start, zone.end, 70)}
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
          
          {/* Scale labels */}
          <text x="18" y="110" className="ces-scale-text">LOW</text>
          <text x="182" y="110" className="ces-scale-text" textAnchor="end">HIGH</text>
        </svg>

        {/* Center value display */}
        <div className="ces-center-value">
          <span className="ces-score">{current}</span>
          <span className="ces-risk-level">{riskLevel}</span>
          <span className="ces-risk-range">({riskRange})</span>
        </div>
      </div>

      {/* Trend indicator */}
      <div className={`ces-trend ces-trend-${trend.direction}`}>
        <span className="ces-trend-arrow">{trend.direction === 'up' ? '↑' : '↓'}</span>
        <span>{trend.value} in {trend.days} days</span>
      </div>

      {/* Comparison bars */}
      <div className="ces-comparisons">
        {comparisons.map((comp, index) => (
          <div key={index} className="ces-comparison-item">
            <div 
              className="ces-comparison-bar"
              style={{ backgroundColor: comp.color }}
            />
            <span className="ces-comparison-value">{comp.value}</span>
            <span className="ces-comparison-label">{comp.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
