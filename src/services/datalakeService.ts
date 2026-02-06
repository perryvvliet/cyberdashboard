import { datalakeApi } from './api'
import { 
  getSecureScore, 
  getMockSecureScore, 
  isGraphApiConfigured 
} from './microsoftGraphService'
import {
  getCyberExposureScore as getTenableCyberExposureScore,
  getMockCyberExposureScore,
} from './tenableService'
import type {
  CyberExposureScore,
  DefenderScore,
  VulnerabilityRating,
  TrainingCompletion,
  TrendData,
  ExternalAttackSurface,
  PatchTuesday,
  AssetsInventoried,
  BackupSuccess,
  ApiResponse,
} from '../types/dashboard.types'

// Datalake Service - Functions to fetch data from internal datalake APIs
// These functions will connect to your actual datalake endpoints

/**
 * Fetch Cyber Exposure Score from Tenable.io API
 * 
 * This function attempts to fetch from Tenable.io API via the backend proxy.
 * If Tenable is not configured, falls back to mock data.
 */
export async function getCyberExposureScore(): Promise<ApiResponse<CyberExposureScore>> {
  try {
    console.log('Fetching Cyber Exposure Score from Tenable.io API...')
    return await getTenableCyberExposureScore()
  } catch (error) {
    console.warn('Failed to fetch from Tenable API, using mock data:', error)
    
    // Return mock data as fallback
    const mockData = getMockCyberExposureScore()
    return {
      success: true,
      data: mockData,
      timestamp: new Date().toISOString(),
    }
  }
}

/**
 * Fetch Defender 365 Secure Score
 * 
 * This function attempts to fetch from Microsoft Graph API first.
 * If Graph API is not configured, falls back to datalake or mock data.
 */
export async function getDefenderScore(): Promise<ApiResponse<DefenderScore>> {
  try {
    // Check if Microsoft Graph API is configured
    if (isGraphApiConfigured()) {
      console.log('Fetching Defender Score from Microsoft Graph API...')
      const graphScore = await getSecureScore()
      
      return {
        success: true,
        data: {
          percentage: graphScore.percentage,
          target: graphScore.target,
          similarSize: graphScore.similarSize,
        },
        timestamp: new Date().toISOString(),
      }
    }
    
    // Fallback to datalake API
    console.log('Graph API not configured, trying datalake...')
    return await datalakeApi.get<ApiResponse<DefenderScore>>('/defender-score')
  } catch (error) {
    console.warn('Failed to fetch from API, using mock data:', error)
    
    // Return mock data as fallback
    const mockScore = getMockSecureScore()
    return {
      success: true,
      data: {
        percentage: mockScore.percentage,
        target: mockScore.target,
        similarSize: mockScore.similarSize,
      },
      timestamp: new Date().toISOString(),
    }
  }
}

/**
 * Fetch Vulnerability Priority Ratings
 */
export async function getVulnerabilityRatings(): Promise<ApiResponse<VulnerabilityRating[]>> {
  try {
    return await datalakeApi.get<ApiResponse<VulnerabilityRating[]>>('/vulnerability-ratings')
  } catch (error) {
    console.error('Failed to fetch vulnerability ratings:', error)
    throw error
  }
}

/**
 * Fetch Training Completion metrics
 */
export async function getTrainingCompletion(): Promise<ApiResponse<TrainingCompletion>> {
  try {
    return await datalakeApi.get<ApiResponse<TrainingCompletion>>('/training-completion')
  } catch (error) {
    console.error('Failed to fetch training completion:', error)
    throw error
  }
}

/**
 * Fetch historical trend data
 */
export async function getTrendData(): Promise<ApiResponse<TrendData>> {
  try {
    return await datalakeApi.get<ApiResponse<TrendData>>('/trend-data')
  } catch (error) {
    console.error('Failed to fetch trend data:', error)
    throw error
  }
}

/**
 * Fetch External Attack Surface data
 */
export async function getExternalAttackSurface(): Promise<ApiResponse<ExternalAttackSurface>> {
  try {
    return await datalakeApi.get<ApiResponse<ExternalAttackSurface>>('/external-attack-surface')
  } catch (error) {
    console.error('Failed to fetch external attack surface:', error)
    throw error
  }
}

/**
 * Fetch Patch Tuesday metrics from Tenable API
 * 
 * This function fetches Patch Tuesday completion percentage from Tenable
 * by querying vulnerabilities matching the Patch Tuesday filters.
 */
export async function getPatchTuesday(): Promise<ApiResponse<PatchTuesday>> {
  try {
    // Call backend API endpoint that queries Tenable
    const response = await fetch('/api/patch-tuesday')
    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`)
    }
    const result = await response.json()
    
    if (result.success && result.data) {
      // Map backend response to frontend format
      return {
        success: true,
        data: {
          percentage: result.data.percentage,
          sla: 100, // Target is 100% completion
          month: result.data.month.substring(0, 3), // "January" -> "Jan"
          totalVulnerabilities: result.data.totalVulnerabilities,
          fixedVulnerabilities: result.data.fixedVulnerabilities,
          notFixedVulnerabilities: result.data.notFixedVulnerabilities,
        },
        timestamp: new Date().toISOString(),
      }
    }
    
    throw new Error('Invalid response format')
  } catch (error) {
    console.error('Failed to fetch patch tuesday data:', error)
    throw error
  }
}

/**
 * Fetch Assets Inventoried data
 */
export async function getAssetsInventoried(): Promise<ApiResponse<AssetsInventoried>> {
  try {
    return await datalakeApi.get<ApiResponse<AssetsInventoried>>('/assets-inventoried')
  } catch (error) {
    console.error('Failed to fetch assets inventoried:', error)
    throw error
  }
}

/**
 * Fetch Backup Success metrics
 */
export async function getBackupSuccess(): Promise<ApiResponse<BackupSuccess>> {
  try {
    return await datalakeApi.get<ApiResponse<BackupSuccess>>('/backup-success')
  } catch (error) {
    console.error('Failed to fetch backup success:', error)
    throw error
  }
}
