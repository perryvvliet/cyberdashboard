/**
 * Cache settings utilities
 * Shared between ManualDataEntry (configuration) and DetailedView (usage)
 */

const CACHE_SETTINGS_KEY = 'detailedViewCacheSettings'

// Default cache TTL: 2 hours in minutes
export const DEFAULT_CACHE_TTL_MINUTES = 120

export interface CacheSettings {
  ttlMinutes: number
}

/**
 * Get cache settings from localStorage
 */
export function getCacheSettings(): CacheSettings {
  try {
    const stored = localStorage.getItem(CACHE_SETTINGS_KEY)
    if (stored) {
      const settings = JSON.parse(stored)
      if (typeof settings.ttlMinutes === 'number' && settings.ttlMinutes > 0) {
        return settings
      }
    }
  } catch (error) {
    console.warn('Failed to read cache settings:', error)
  }
  return { ttlMinutes: DEFAULT_CACHE_TTL_MINUTES }
}

/**
 * Save cache settings to localStorage
 */
export function saveCacheSettings(settings: CacheSettings): void {
  try {
    localStorage.setItem(CACHE_SETTINGS_KEY, JSON.stringify(settings))
  } catch (error) {
    console.warn('Failed to save cache settings:', error)
  }
}

/**
 * Get cache TTL in milliseconds
 */
export function getCacheTTLMs(): number {
  const settings = getCacheSettings()
  return settings.ttlMinutes * 60 * 1000
}

/**
 * Format minutes as human-readable duration
 */
export function formatTTL(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (remainingMinutes === 0) {
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  return `${hours}h ${remainingMinutes}m`
}
