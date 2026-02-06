import type {
  DashboardData,
  DetailedViewData,
  ThreatLevel,
} from '../types/dashboard.types'

// Mock threat levels data
const threatLevels: ThreatLevel[] = [
  {
    level: 'critical',
    label: 'Critical',
    description: 'No active critical threats',
    isActive: false,
  },
  {
    level: 'high',
    label: 'High',
    description: 'Threat of cyber espionage from Russian and China-linked threat actors. Phishing attacks and Financial fraud by criminals.',
    isActive: false,
  },
  {
    level: 'medium',
    label: 'Medium',
    description: 'Malware and Ransomware by cyber criminals, DDOS threat by hacktivists',
    isActive: false,
  },
  {
    level: 'low',
    label: 'Low',
    description: 'Disruptive cyber operations, Data breach and web defacement by hacktivists',
    isActive: false,
  },
]

// Dashboard mock data
export const mockDashboardData: DashboardData = {
  threatIntel: {
    title: 'External Threat Intel',
    month: 'January',
    levels: threatLevels,
  },
  cyberExposure: {
    current: 564,
    range: { min: 0, max: 1000 },
    riskLevel: 'Medium Risk',
    riskRange: '350-649',
    trend: {
      value: 143,
      days: 14,
      direction: 'up',
    },
    comparisons: [
      { label: 'You', value: 564, color: '#06b6d4' },
      { label: 'Transportation', value: 516, color: '#0284c7' },
      { label: 'Population', value: 483, color: '#1e40af' },
    ],
  },
  defenderScore: {
    percentage: 75,
    target: 60,
    similarSize: 44,
  },
  trainingCompletion: {
    percentage: 85,
    target: 100,
    year: 2025,
    description: 'Target = 100% of employees',
  },
  mfaUsage: {
    percentage: 97,
    target: 100,
  },
  externalAttackSurface: {
    count: 0,
    target: 0,
    description: 'External assets at high risk',
  },
  patchTuesday: {
    percentage: 48,
    sla: 100,
    month: 'January',
  },
  assetsInventoried: {
    percentage: 100,
    target: 100,
  },
  seaPersonnelTraining: {
    percentage: 95,
    target: 100,
    description: 'Received training in last 36 m.',
  },
  backupSuccess: {
    percentage: 99,
    sla: 99,
    month: 'December',
  },
}

// Detailed view mock data
export const mockDetailedViewData: DetailedViewData = {
  vulnerabilityRatings: [
    {
      ratingRange: '9.0-10',
      ratingLabel: 'Critical',
      color: '#b91c1c',
      meetingSLA: 322,
      notMeetingSLA: 225,
      lastWeek: { meetingSLA: 2, notMeetingSLA: 214 },
    },
    {
      ratingRange: '7.0-8.9',
      ratingLabel: 'High',
      color: '#dc2626',
      meetingSLA: 597,
      notMeetingSLA: 68,
      lastWeek: { meetingSLA: 178, notMeetingSLA: 44 },
    },
    {
      ratingRange: '4.0-6.9',
      ratingLabel: 'Medium',
      color: '#f59e0b',
      meetingSLA: 459,
      notMeetingSLA: 790,
      lastWeek: { meetingSLA: 382, notMeetingSLA: 891 },
    },
    {
      ratingRange: '0-3.9',
      ratingLabel: 'Low',
      color: '#22c55e',
      meetingSLA: 237,
      notMeetingSLA: 412,
      lastWeek: { meetingSLA: 150, notMeetingSLA: 549 },
    },
  ],
  trendData: {
    points: [
      { date: 'Jul 22', you: 50, transportation: 380, population: 400 },
      { date: 'Aug 05', you: 350, transportation: 390, population: 410 },
      { date: 'Aug 19', you: 380, transportation: 400, population: 420 },
      { date: 'Sep 02', you: 400, transportation: 390, population: 415 },
      { date: 'Sep 16', you: 380, transportation: 385, population: 410 },
      { date: 'Sep 30', you: 350, transportation: 380, population: 405 },
      { date: 'Oct 14', you: 320, transportation: 375, population: 400 },
      { date: 'Oct 28', you: 450, transportation: 400, population: 420 },
      { date: 'Nov 11', you: 480, transportation: 420, population: 440 },
      { date: 'Nov 25', you: 460, transportation: 430, population: 445 },
      { date: 'Dec 09', you: 500, transportation: 450, population: 460 },
      { date: 'Dec 23', you: 520, transportation: 470, population: 480 },
      { date: 'Jan 06', you: 540, transportation: 490, population: 500 },
      { date: 'Jan 20', you: 564, transportation: 516, population: 483 },
    ],
    currentTrend: {
      value: 143,
      days: 14,
      direction: 'up',
    },
  },
  businessContext: [
    { tag: 'Your Organization', ces: 564, cesColor: '#f59e0b', trend14Day: 143, trendDirection: 'up', licensedAssets: 846 },
    { tag: 'BAM:BT', ces: 467, cesColor: '#f59e0b', trend14Day: 224, trendDirection: 'up', licensedAssets: 201 },
    { tag: 'BAM:CORP', ces: 460, cesColor: '#f59e0b', trend14Day: 229, trendDirection: 'up', licensedAssets: 10 },
    { tag: 'BAM:SHVN', ces: 470, cesColor: '#f59e0b', trend14Day: 140, trendDirection: 'up', licensedAssets: 46 },
    { tag: 'BAM:ST', ces: 567, cesColor: '#f97316', trend14Day: 280, trendDirection: 'up', licensedAssets: 23 },
    { tag: 'BAM:STC', ces: 528, cesColor: '#f97316', trend14Day: 63, trendDirection: 'up', licensedAssets: 28 },
    { tag: 'BAM:SSF', ces: 633, cesColor: '#f97316', trend14Day: 73, trendDirection: 'up', licensedAssets: 13 },
    { tag: 'BAM:TCS', ces: 441, cesColor: '#f59e0b', trend14Day: 201, trendDirection: 'up', licensedAssets: 59 },
    { tag: 'BAM:TCS-FLEET', ces: 687, cesColor: '#ef4444', trend14Day: 109, trendDirection: 'up', licensedAssets: 431 },
  ],
}
