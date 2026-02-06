/**
 * User-MFA API client – talks to User-MFA backend (default http://localhost:3002)
 */

const getBaseUrl = (): string => {
  const env = import.meta.env.VITE_MFA_API_URL
  if (env) return env.replace(/\/?$/, '')
  if (typeof window !== 'undefined' && window.location?.port === '5174') {
    return 'http://localhost:3002'
  }
  return ''
}

export async function getMFAGroups(refresh: boolean = false): Promise<any> {
  const base = getBaseUrl()
  const url = base ? `${base}/mfa/groups${refresh ? '?refresh=true' : ''}` : `/mfa/groups${refresh ? '?refresh=true' : ''}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`API Error: ${response.status} ${response.statusText}`)
  const result = await response.json()
  if (result.success && result.data) return result.data
  throw new Error(result.error || 'Invalid response format')
}

export async function getMFAStatus(): Promise<{ success: boolean; data: import('../types/mfa.types').MFAStatusData }> {
  const base = getBaseUrl()
  const url = base ? `${base}/mfa/status` : '/mfa/status'
  const response = await fetch(url)
  if (!response.ok) {
    const errorText = await response.text()
    let errorMessage = `API Error: ${response.status} ${response.statusText}`
    try {
      const errorJson = JSON.parse(errorText)
      if (errorJson.error) errorMessage = errorJson.error
    } catch {
      if (errorText) errorMessage = errorText
    }
    throw new Error(errorMessage)
  }
  const result = await response.json()
  if (result.success && result.data) return result
  throw new Error(result.error || 'Invalid response')
}

export async function getMFAMitigations(): Promise<{
  success: boolean
  data: Record<string, { mitigations?: string; mitigated?: number; notMitigated?: number }>
}> {
  const base = getBaseUrl()
  const url = base ? `${base}/mfa/mitigations` : '/mfa/mitigations'
  const response = await fetch(url)
  if (!response.ok) throw new Error(`API Error: ${response.status}`)
  const result = await response.json()
  if (result.success && result.data != null) return result
  throw new Error(result.error || 'Invalid response')
}

export async function saveMFAMitigations(
  data: Record<string, { mitigations?: string; mitigated?: number; notMitigated?: number }>
): Promise<{ success: boolean; data: Record<string, { mitigations?: string; mitigated?: number; notMitigated?: number }> }> {
  const base = getBaseUrl()
  const url = base ? `${base}/mfa/mitigations` : '/mfa/mitigations'
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error(`API Error: ${response.status}`)
  const result = await response.json()
  if (result.success && result.data != null) return result
  throw new Error(result.error || 'Invalid response')
}

export async function getGroupMfaCount(
  groupId: string
): Promise<{
  success: boolean
  data: { groupId: string; groupName: string; totalMembers: number; mfaEnabledCount: number }
}> {
  const base = getBaseUrl()
  const url = base ? `${base}/mfa/groups/${encodeURIComponent(groupId)}/mfa-count` : `/mfa/groups/${encodeURIComponent(groupId)}/mfa-count`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`API Error: ${response.status}`)
  const result = await response.json()
  if (result.success && result.data != null) return result
  throw new Error(result.error || 'Invalid response')
}
