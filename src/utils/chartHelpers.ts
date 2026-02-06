/**
 * Chart configuration helpers for the cybersecurity dashboard
 */

// Color configurations for different risk levels
export const riskColors = {
  critical: '#b91c1c',
  high: '#dc2626',
  medium: '#f59e0b',
  low: '#22c55e',
  neutral: '#6b7280',
}

// Gradient colors for gauges
export const gaugeGradients = {
  danger: ['#ef4444', '#f87171'],
  warning: ['#f59e0b', '#fbbf24'],
  success: ['#22c55e', '#4ade80'],
  info: ['#0284c7', '#38bdf8'],
}

// Get color based on percentage and target
export function getPercentageColor(value: number, target: number = 100): string {
  const ratio = value / target
  if (ratio >= 0.95) return riskColors.low
  if (ratio >= 0.80) return '#84cc16' // Lime
  if (ratio >= 0.60) return riskColors.medium
  if (ratio >= 0.40) return '#f97316' // Orange
  return riskColors.high
}

// Get color based on score (higher is worse)
export function getScoreColor(score: number, maxScore: number = 1000): string {
  const ratio = score / maxScore
  if (ratio >= 0.65) return riskColors.high
  if (ratio >= 0.35) return riskColors.medium
  return riskColors.low
}

// Standard gauge zone configurations
export const standardGaugeZones = {
  // For metrics where higher is better (e.g., training completion)
  percentage: [
    { min: 0, max: 50, color: '#ef4444' },
    { min: 50, max: 75, color: '#eab308' },
    { min: 75, max: 90, color: '#84cc16' },
    { min: 90, max: 100, color: '#22c55e' },
  ],
  // For risk scores where lower is better
  riskScore: [
    { min: 0, max: 25, color: '#22c55e' },
    { min: 25, max: 50, color: '#eab308' },
    { min: 50, max: 75, color: '#f97316' },
    { min: 75, max: 100, color: '#ef4444' },
  ],
}

// Format number with K/M suffixes
export function formatNumber(value: number): string {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}K`
  }
  return value.toString()
}

// Format percentage
export function formatPercentage(value: number, decimals: number = 0): string {
  return `${value.toFixed(decimals)}%`
}

// Calculate trend direction based on comparison
export function calculateTrend(current: number, previous: number): 'up' | 'down' | 'stable' {
  const diff = current - previous
  if (Math.abs(diff) < 0.01) return 'stable'
  return diff > 0 ? 'up' : 'down'
}

// Generate chart color with opacity
export function withOpacity(color: string, opacity: number): string {
  // Handle hex colors
  if (color.startsWith('#')) {
    const hex = color.slice(1)
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${opacity})`
  }
  return color
}

// Chart.js common options
export const commonChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false,
    },
    tooltip: {
      enabled: true,
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      titleFont: {
        size: 12,
        weight: 'bold' as const,
      },
      bodyFont: {
        size: 11,
      },
      padding: 10,
      cornerRadius: 4,
    },
  },
}

// Line chart options for trend charts
export const trendChartOptions = {
  ...commonChartOptions,
  plugins: {
    ...commonChartOptions.plugins,
    legend: {
      display: true,
      position: 'bottom' as const,
      labels: {
        usePointStyle: true,
        padding: 20,
        font: {
          size: 12,
        },
      },
    },
  },
  scales: {
    x: {
      grid: {
        display: false,
      },
      ticks: {
        font: {
          size: 10,
        },
      },
    },
    y: {
      grid: {
        color: 'rgba(0, 0, 0, 0.05)',
      },
      ticks: {
        font: {
          size: 11,
        },
      },
    },
  },
  interaction: {
    mode: 'nearest' as const,
    axis: 'x' as const,
    intersect: false,
  },
}
