import React from 'react'

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, error: null }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info.componentStack)
  }

  render() {
    if (this.state.hasError && this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: 'system-ui', maxWidth: 600, margin: '24px auto' }}>
          <h1 style={{ color: '#b91c1c', marginBottom: 8 }}>Something went wrong</h1>
          <pre style={{ background: '#fef2f2', padding: 16, overflow: 'auto', fontSize: 14 }}>
            {this.state.error.message}
          </pre>
          <p style={{ color: '#6b7280', fontSize: 14 }}>Check the browser console for details.</p>
        </div>
      )
    }
    return this.props.children
  }
}
