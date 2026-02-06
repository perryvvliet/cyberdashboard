import { manualDataApi } from './api'
import type {
  ThreatIntelData,
  ManualDataEntry,
  SeaPersonnelTraining,
  ApiResponse,
} from '../types/dashboard.types'

// Manual Data Service - Functions for manually entered data
// These endpoints handle data that needs to be entered manually

/**
 * Get current threat intelligence data
 */
export async function getThreatIntel(): Promise<ApiResponse<ThreatIntelData>> {
  try {
    return await manualDataApi.get<ApiResponse<ThreatIntelData>>('/threat-intel')
  } catch (error) {
    console.error('Failed to fetch threat intel:', error)
    throw error
  }
}

/**
 * Update threat intelligence data
 */
export async function updateThreatIntel(data: ThreatIntelData): Promise<ApiResponse<ThreatIntelData>> {
  try {
    return await manualDataApi.put<ApiResponse<ThreatIntelData>>('/threat-intel', data)
  } catch (error) {
    console.error('Failed to update threat intel:', error)
    throw error
  }
}

/**
 * Get all manually entered KPI data
 */
export async function getManualData(): Promise<ApiResponse<ManualDataEntry[]>> {
  try {
    return await manualDataApi.get<ApiResponse<ManualDataEntry[]>>('/kpis')
  } catch (error) {
    console.error('Failed to fetch manual data:', error)
    throw error
  }
}

/**
 * Update a manually entered KPI
 */
export async function updateManualKPI(entry: ManualDataEntry): Promise<ApiResponse<ManualDataEntry>> {
  try {
    return await manualDataApi.put<ApiResponse<ManualDataEntry>>(`/kpis/${entry.kpiId}`, entry)
  } catch (error) {
    console.error('Failed to update manual KPI:', error)
    throw error
  }
}

/**
 * Create a new manual KPI entry
 */
export async function createManualKPI(entry: Omit<ManualDataEntry, 'updatedAt'>): Promise<ApiResponse<ManualDataEntry>> {
  try {
    return await manualDataApi.post<ApiResponse<ManualDataEntry>>('/kpis', entry)
  } catch (error) {
    console.error('Failed to create manual KPI:', error)
    throw error
  }
}

/**
 * Delete a manual KPI entry
 */
export async function deleteManualKPI(kpiId: string): Promise<ApiResponse<void>> {
  try {
    return await manualDataApi.delete<ApiResponse<void>>(`/kpis/${kpiId}`)
  } catch (error) {
    console.error('Failed to delete manual KPI:', error)
    throw error
  }
}

/**
 * Get Sea Personnel Training data (manually entered)
 */
export async function getSeaPersonnelTraining(): Promise<ApiResponse<SeaPersonnelTraining>> {
  try {
    return await manualDataApi.get<ApiResponse<SeaPersonnelTraining>>('/sea-personnel-training')
  } catch (error) {
    console.error('Failed to fetch sea personnel training:', error)
    throw error
  }
}

/**
 * Update Sea Personnel Training data
 */
export async function updateSeaPersonnelTraining(data: SeaPersonnelTraining): Promise<ApiResponse<SeaPersonnelTraining>> {
  try {
    return await manualDataApi.put<ApiResponse<SeaPersonnelTraining>>('/sea-personnel-training', data)
  } catch (error) {
    console.error('Failed to update sea personnel training:', error)
    throw error
  }
}

/**
 * Batch update multiple manual KPIs
 */
export async function batchUpdateManualKPIs(entries: ManualDataEntry[]): Promise<ApiResponse<ManualDataEntry[]>> {
  try {
    return await manualDataApi.put<ApiResponse<ManualDataEntry[]>>('/kpis/batch', entries)
  } catch (error) {
    console.error('Failed to batch update manual KPIs:', error)
    throw error
  }
}
