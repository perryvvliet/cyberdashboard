// Threat Intelligence Types
export interface ThreatLevel {
  level: 'critical' | 'high' | 'medium' | 'low';
  label: string;
  description: string;
  isActive: boolean;
}

export interface ThreatIntelData {
  title: string;
  month: string;
  levels: ThreatLevel[];
}

// Cyber Exposure Score Types
export interface CyberExposureScore {
  current: number;
  range: { min: number; max: number };
  riskLevel: 'Low' | 'Medium Risk' | 'High';
  riskRange: string;
  trend: {
    value: number;
    days: number;
    direction: 'up' | 'down';
  };
  comparisons: {
    label: string;
    value: number;
    color: string;
  }[];
}

// Defender Score Types
export interface DefenderScore {
  percentage: number;
  target: number;
  similarSize: number;
}

// Training Completion Types
export interface TrainingCompletion {
  percentage: number;
  target: number;
  year: number;
  description: string;
}

// MFA Usage Types (dashboard tile only; MFA details live in User-MFA app)
export interface MFAUsage {
  percentage: number;
  target: number;
}

// External Attack Surface Types
export interface ExternalAttackSurface {
  count: number;
  target: number;
  description: string;
}

// Patch Tuesday Types
export interface PatchTuesday {
  percentage: number;
  sla: number;
  month: string;
  totalVulnerabilities?: number;
  fixedVulnerabilities?: number;
  notFixedVulnerabilities?: number;
}

// Assets Inventoried Types
export interface AssetsInventoried {
  percentage: number;
  target: number;
}

// Sea Personnel Training Types
export interface SeaPersonnelTraining {
  percentage: number;
  target: number;
  description: string;
}

// Backup Success Types
export interface BackupSuccess {
  percentage: number;
  sla: number;
  month: string;
}

// Vulnerability Priority Rating Types
export interface VulnerabilityRating {
  ratingRange: string;
  ratingLabel: string;
  color: string;
  meetingSLA: number;
  notMeetingSLA: number;
  lastWeek: {
    meetingSLA: number;
    notMeetingSLA: number;
  };
}

// Trend Data Types
export interface TrendDataPoint {
  date: string;
  dateKey?: string; // YYYY-MM-DD for time-scale positioning
  you: number;
  transportation: number;
  population: number;
}

export interface TrendData {
  points: TrendDataPoint[];
  currentTrend: {
    value: number;
    days: number;
    direction: 'up' | 'down';
  };
}

// Business Context Types
export interface BusinessContextItem {
  tag: string;
  ces: number;
  cesColor: string;
  trend14Day: number;
  trendDirection: 'up' | 'down';
  licensedAssets: number;
}

// Dashboard Data Aggregate
export interface DashboardData {
  threatIntel: ThreatIntelData;
  cyberExposure: CyberExposureScore;
  defenderScore: DefenderScore;
  trainingCompletion: TrainingCompletion;
  mfaUsage: MFAUsage;
  externalAttackSurface: ExternalAttackSurface;
  patchTuesday: PatchTuesday;
  assetsInventoried: AssetsInventoried;
  seaPersonnelTraining: SeaPersonnelTraining;
  backupSuccess: BackupSuccess;
}

// Detailed View Data
export interface DetailedViewData {
  vulnerabilityRatings: VulnerabilityRating[];
  trendData: TrendData;
  businessContext: BusinessContextItem[];
}

// API Response Types
export interface ApiResponse<T> {
  data: T;
  success: boolean;
  error?: string;
  timestamp: string;
}

// Manual Data Entry Types
export interface ManualDataEntry {
  kpiId: string;
  value: number | string;
  notes?: string;
  updatedBy: string;
  updatedAt: string;
}
