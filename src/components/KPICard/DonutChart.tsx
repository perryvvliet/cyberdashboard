import { useMemo } from 'react'
import './DonutChart.css'

interface DonutChartProps {
  percentage: number
  target?: number
  sla?: number
  label?: string
  sublabel?: string
  color?: string
  size?: 'small' | 'medium' | 'large'
  showTarget?: boolean
  showSLA?: boolean
}

function getColorByPercentage(percentage: number, target: number = 100): string {
  // Red when percentage is below 50% (absolute)
  if (percentage < 50) return '#ef4444' // Red
  
  // Green only when target is fully achieved (Stolt-Nielsen Green)
  if (percentage >= target) return '#009F4D' // SN Green
  
  // Amber for everything between 50% and target (Stolt-Nielsen Primrose Yellow)
  return '#F2A900' // SN Primrose Yellow
}

export default function DonutChart({
  percentage,
  target = 100,
  sla,
  label,
  sublabel,
  color,
  size = 'medium',
  showTarget = true,
  showSLA = false,
}: DonutChartProps) {
  // Use SLA as target for color calculation if SLA is provided and showSLA is true
  const effectiveTarget = showSLA && sla !== undefined ? sla : target
  const chartColor = color || getColorByPercentage(percentage, effectiveTarget)
  
  // SVG circle parameters
  const sizeConfig = {
    small: { size: 80, strokeWidth: 10, fontSize: '1rem' },
    medium: { size: 110, strokeWidth: 14, fontSize: '1.4rem' },
    large: { size: 140, strokeWidth: 18, fontSize: '1.75rem' },
  }
  
  const config = sizeConfig[size]
  const radius = (config.size - config.strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  
  // Calculate stroke dash for the percentage
  // Add a proportional gap to make near-100% values more visible
  const strokeDasharray = useMemo(() => {
    const clampedPercentage = Math.min(100, Math.max(0, percentage))
    let visualPercentage = clampedPercentage
    
    // If between 95-99%, scale down proportionally to ensure visible gap
    // 99% -> 97.5% visual (2.5% gap)
    // 97% -> 94% visual (6% gap)  
    // 95% -> 91% visual (9% gap)
    if (clampedPercentage >= 95 && clampedPercentage < 100) {
      // Scale: the closer to 100, the smaller the reduction
      // At 99%: reduce by 1.5%, at 95%: reduce by 4%
      const reductionFactor = 4 - ((clampedPercentage - 95) / 4) * 2.5
      visualPercentage = clampedPercentage - reductionFactor
    }
    
    const filled = (visualPercentage / 100) * circumference
    return `${filled} ${circumference - filled}`
  }, [percentage, circumference])

  return (
    <div className={`donut-chart donut-${size}`}>
      <div 
        className="donut-svg-container"
        style={{ width: config.size, height: config.size }}
      >
        <svg 
          viewBox={`0 0 ${config.size} ${config.size}`}
          className="donut-svg"
        >
          {/* Background circle - darker gray for better visibility of incomplete portion */}
          <circle
            cx={config.size / 2}
            cy={config.size / 2}
            r={radius}
            fill="none"
            stroke="#d1d5db"
            strokeWidth={config.strokeWidth}
          />
          
          {/* Progress circle - butt linecap for clearer gap visibility */}
          <circle
            cx={config.size / 2}
            cy={config.size / 2}
            r={radius}
            fill="none"
            stroke={chartColor}
            strokeWidth={config.strokeWidth}
            strokeDasharray={strokeDasharray}
            strokeLinecap="butt"
            transform={`rotate(-90 ${config.size / 2} ${config.size / 2})`}
            className="donut-progress"
          />
        </svg>
        
        {/* Center percentage */}
        <div className="donut-center">
          <span className="donut-percentage" style={{ fontSize: config.fontSize }}>
            {Math.round(percentage)}%
          </span>
        </div>
      </div>
      
      {label && <div className="donut-label">{label}</div>}
      {sublabel && <div className="donut-sublabel">{sublabel}</div>}
      {showTarget && target !== undefined && (
        <div className="donut-info">Target: {target}%</div>
      )}
      {showSLA && sla !== undefined && (
        <div className="donut-info">SLA = {sla}%</div>
      )}
    </div>
  )
}
