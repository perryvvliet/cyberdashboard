/**
 * Shared date formatting utilities
 * Extracted to avoid duplication across Dashboard and DetailedView
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
] as const

const MONTH_ABBREV_MAP: Record<string, string> = {
  'Jan': 'January',
  'Feb': 'February',
  'Mar': 'March',
  'Apr': 'April',
  'May': 'May',
  'Jun': 'June',
  'Jul': 'July',
  'Aug': 'August',
  'Sep': 'September',
  'Oct': 'October',
  'Nov': 'November',
  'Dec': 'December',
}

/**
 * Format date as "January 26, 2026"
 */
export function formatDate(date: Date): string {
  const month = MONTHS[date.getMonth()]
  const day = date.getDate()
  const year = date.getFullYear()
  return `${month} ${day}, ${year}`
}

/**
 * Convert month abbreviation to full month name
 * @param abbrev - Month abbreviation like "Jan" or "Jan."
 * @returns Full month name like "January"
 */
export function formatMonth(abbrev: string): string {
  // Remove trailing period if present and look up full name
  const cleanAbbrev = abbrev.replace('.', '')
  return MONTH_ABBREV_MAP[cleanAbbrev] || abbrev
}

/**
 * Get current date formatted for display
 */
export function getCurrentFormattedDate(): string {
  return formatDate(new Date())
}
