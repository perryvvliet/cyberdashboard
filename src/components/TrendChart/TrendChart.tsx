import { useMemo } from 'react'
import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line } from 'react-chartjs-2'
import type { TrendData, TrendDataPoint } from '../../types/dashboard.types'
import './TrendChart.css'

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  {
    id: 'xTicksFromData',
    afterBuildTicks: (chart: unknown, args: { scale?: { id: string; ticks: { value: number }[] } }, _options: unknown) => {
      const scale = args.scale
      if (!scale || scale.id !== 'x') return
      const chartData = (chart as { data?: { datasets?: { data?: { x: number }[] }[] } }).data
      const data = chartData?.datasets?.[0]?.data
      if (!data?.length) return
      const xValues = data.map((d) => d.x).filter((x) => Number.isFinite(x))
      const unique = [...new Set(xValues)].sort((a, b) => a - b)
      scale.ticks = unique.map((value) => ({ value }))
    },
  }
)

/** Parse point to timestamp for time-based x-axis (7-day point at half distance of 14-day) */
function pointToX(p: TrendDataPoint): number {
  if (p.dateKey) return new Date(p.dateKey + 'T00:00:00').getTime()
  const year = new Date().getFullYear()
  let d = new Date(p.date + ' ' + year)
  if (isNaN(d.getTime()) || d > new Date()) d = new Date(p.date + ' ' + (year - 1))
  return d.getTime()
}

interface TrendChartProps {
  data: TrendData
  title?: string
}

// Get color based on CES score zone
function getScoreColor(score: number): string {
  if (score < 350) return '#22c55e' // Low risk - Green
  if (score < 650) return '#f59e0b' // Medium risk - Amber
  return '#ef4444' // High risk - Red
}

// Get risk level label
function getRiskLevel(score: number): string {
  if (score < 350) return 'Low Risk'
  if (score < 650) return 'Medium Risk'
  return 'High Risk'
}

export default function TrendChart({ data }: TrendChartProps) {
  const { points, currentTrend } = data
  
  // Check if we're in print mode (URL parameter ?print=true)
  const isPrintMode = typeof window !== 'undefined' && 
    new URLSearchParams(window.location.search).get('print') === 'true'

  // Memoize derived scores to avoid recalculation on every render
  const { currentScore, transportationScore, populationScore, currentColor, riskLevel } = useMemo(() => {
    const current = points.length > 0 ? points[points.length - 1].you : 0
    const transportation = points.length > 0 ? points[points.length - 1].transportation : 0
    const population = points.length > 0 ? points[points.length - 1].population : 0
    return {
      currentScore: current,
      transportationScore: transportation,
      populationScore: population,
      currentColor: getScoreColor(current),
      riskLevel: getRiskLevel(current),
    }
  }, [points])

  // Memoize point colors and data transformations to avoid recreation on every render
  const { pointColors, dataWithX, snlData, transportationData, populationData } = useMemo(() => {
    const colors = points.map(p => getScoreColor(p.you))
    const withX = points.map(p => ({ x: pointToX(p), y: p.you }))
    const snl = points.map(p => ({ x: pointToX(p), y: p.you }))
    const transportation = points.map(p => ({ x: pointToX(p), y: p.transportation }))
    const population = points.map(p => ({ x: pointToX(p), y: p.population }))
    return {
      pointColors: colors,
      dataWithX: withX,
      snlData: snl,
      transportationData: transportation,
      populationData: population,
    }
  }, [points])

  // Memoize chart data to avoid recreating the entire object on every render
  const chartData = useMemo(() => ({
    datasets: [
      {
        label: 'SNL',
        data: snlData,
        // Use segment coloring - color each segment based on the score at that point
        segment: {
          borderColor: (ctx: any) => {
            const index = ctx.p0DataIndex
            const score = points[index]?.you || 0
            return getScoreColor(score)
          },
          backgroundColor: (ctx: any) => {
            const index = ctx.p0DataIndex
            const score = points[index]?.you || 0
            const color = getScoreColor(score)
            if (color === '#22c55e') return 'rgba(34, 197, 94, 0.15)'
            if (color === '#f59e0b') return 'rgba(245, 158, 11, 0.15)'
            return 'rgba(239, 68, 68, 0.15)'
          },
        },
        borderColor: currentColor,
        backgroundColor: 'rgba(245, 158, 11, 0.1)',
        borderWidth: 3,
        tension: 0.3,
        fill: true,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: pointColors,
        pointBorderColor: pointColors,
      },
      {
        label: 'Transportation',
        data: transportationData,
        borderColor: '#0284c7',
        backgroundColor: 'transparent',
        borderWidth: 2,
        tension: 0.3,
        fill: false,
        pointRadius: 3,
        pointHoverRadius: 5,
      },
      {
        label: 'Population',
        data: populationData,
        borderColor: '#1e40af',
        backgroundColor: 'transparent',
        borderWidth: 2,
        tension: 0.3,
        fill: false,
        pointRadius: 3,
        pointHoverRadius: 5,
      },
    ],
  }), [snlData, transportationData, populationData, points, currentColor, pointColors])

  // Memoize chart options
  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    // Disable animations in print mode for PDF generation
    animation: isPrintMode ? false : {},
    plugins: {
      legend: {
        position: 'bottom' as const,
        labels: {
          usePointStyle: true,
          padding: 20,
          font: {
            size: 12,
          },
          // Custom legend to use dynamic color for SNL
          generateLabels: (chart: any) => {
            const datasets = chart.data.datasets
            return datasets.map((dataset: any, i: number) => ({
              text: dataset.label,
              fillStyle: i === 0 ? currentColor : dataset.borderColor, // Use dynamic color for SNL (index 0)
              strokeStyle: i === 0 ? currentColor : dataset.borderColor,
              lineWidth: dataset.borderWidth,
              hidden: !chart.isDatasetVisible(i),
              datasetIndex: i,
              pointStyle: 'circle',
            }))
          },
        },
      },
      title: {
        display: false,
      },
      tooltip: {
        mode: 'index' as const,
        intersect: false,
        callbacks: {
          title: (items: unknown[]) => {
            const raw = (items[0] as { raw?: { x?: number } })?.raw
            const x = raw?.x
            if (x != null && Number.isFinite(x)) return new Date(x).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
            return ''
          },
        },
      },
    },
    scales: {
      x: {
        type: 'linear' as const,
        min: dataWithX.length > 0 ? Math.min(...dataWithX.map(d => d.x)) : undefined,
        max: dataWithX.length > 0 ? Math.max(...dataWithX.map(d => d.x)) : undefined,
        grid: {
          display: false,
        },
        ticks: {
          font: { size: 10 },
          callback: (value: number | string) => {
            const v = typeof value === 'number' ? value : Number(value)
            if (!Number.isFinite(v)) return ''
            return new Date(v).toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
          },
        },
      },
      y: {
        min: 0,
        max: 1000,
        grid: {
          color: 'rgba(0, 0, 0, 0.05)',
        },
        ticks: {
          stepSize: 250,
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
  }), [isPrintMode, currentColor, dataWithX])

  return (
    <div className="trend-chart-container">
      <div className={`trend-indicator trend-${currentTrend.direction}`}>
        SNL Trend: <span className="trend-arrow">{currentTrend.direction === 'up' ? '↑' : '↓'}</span>
        {currentTrend.value} in {currentTrend.days} days
      </div>
      
      <div className="trend-chart-wrapper">
        <div className="score-badges-overlay">
          <div 
            className="risk-level-badge"
            style={{ backgroundColor: currentColor }}
          >
            SNL: {riskLevel} ({currentScore})
          </div>
          <div className="score-badge score-badge-transportation">
            Transportation: {transportationScore}
          </div>
          <div className="score-badge score-badge-population">
            Population: {populationScore}
          </div>
        </div>
        <Line data={chartData} options={options} />
      </div>
    </div>
  )
}
