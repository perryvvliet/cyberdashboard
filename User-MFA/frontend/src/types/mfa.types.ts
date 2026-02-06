export interface MFAPersonaBreakdown {
  group: string;
  amount: number;
  mfaEnrolled: number;
  noMFA: number;
}

export interface MFAPersona {
  name: string;
  dynamicGroups: string[];
  amount: number;
  mitigation: string;
  mfaEnrolled: number;
  mfaEnrolledDisplay?: number | string;
  noMFA: number;
  noMFADisplay?: number | string;
  status: number;
  statusColor: 'green' | 'yellow' | 'red';
  breakdown?: MFAPersonaBreakdown[];
  auditMode?: boolean;
}

export interface MFAStatusData {
  totalAccounts: number;
  personas: MFAPersona[];
  totalRemaining: {
    mfaEnrolled: number;
    noMFA: number;
    status: number;
  };
}

export interface MFAMitigationRow {
  mitigations: string;
  mitigated: number;
  notMitigated: number;
}

export interface MFAMitigationsGroup {
  id: string;
  name: string;
  personaName?: string;
}
