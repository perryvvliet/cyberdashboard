// API Configuration
// These endpoints can be configured via environment variables
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'
const DATALAKE_API_URL = import.meta.env.VITE_DATALAKE_API_URL || `${API_BASE_URL}/datalake`
const MANUAL_DATA_API_URL = import.meta.env.VITE_MANUAL_DATA_API_URL || `${API_BASE_URL}/manual`

interface ApiConfig {
  baseUrl: string
  headers?: Record<string, string>
  timeout?: number
}

const defaultConfig: ApiConfig = {
  baseUrl: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
}

// Generic API client
class ApiClient {
  private config: ApiConfig

  constructor(config: Partial<ApiConfig> = {}) {
    this.config = { ...defaultConfig, ...config }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.config.baseUrl}${endpoint}`
    
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout)

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          ...this.config.headers,
          ...options.headers,
        },
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${response.statusText}`)
      }

      return await response.json()
    } catch (error) {
      clearTimeout(timeoutId)
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Request timeout')
      }
      throw error
    }
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'GET' })
  }

  async post<T>(endpoint: string, data: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async put<T>(endpoint: string, data: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' })
  }
}

// Create API client instances
export const datalakeApi = new ApiClient({ baseUrl: DATALAKE_API_URL })
export const manualDataApi = new ApiClient({ baseUrl: MANUAL_DATA_API_URL })

// Export configuration for use in other services
export { API_BASE_URL, DATALAKE_API_URL, MANUAL_DATA_API_URL }
export type { ApiConfig }
