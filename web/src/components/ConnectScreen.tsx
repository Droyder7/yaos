import { useState, type FormEvent } from 'react'
import type { ConnectConfig } from '../types'
import { checkCapabilities } from '../lib/api'

interface Props {
  onConnect: (cfg: ConnectConfig) => void
  error?: string | null
}

export function ConnectScreen({ onConnect, error }: Props) {
  const [host, setHost] = useState('https://')
  const [vaultId, setVaultId] = useState('')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const displayError = error ?? localError

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    setLoading(true)

    const cleanHost    = host.trim().replace(/\/$/, '')
    const cleanVaultId = vaultId.trim()
    const cleanToken   = token.trim()

    if (!cleanHost.startsWith('http')) {
      setLocalError('Server URL must start with https://')
      setLoading(false)
      return
    }

    try {
      const caps = await checkCapabilities(cleanHost)
      if (!caps.claimed) {
        setLocalError('Server is not configured. Visit /setup to initialize it first.')
        setLoading(false)
        return
      }
      onConnect({ host: cleanHost, vaultId: cleanVaultId, token: cleanToken })
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Cannot reach server')
      setLoading(false)
    }
  }

  return (
    <div className="connect-screen">
      <div className="connect-card">
        <h1>Connect to Vault</h1>

        {displayError && (
          <div className="alert alert-error">{displayError}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="host">Server URL</label>
            <input
              id="host"
              type="url"
              value={host}
              onChange={e => setHost(e.target.value)}
              placeholder="https://my-worker.workers.dev"
              required
              autoFocus
            />
          </div>

          <div className="form-group">
            <label htmlFor="vaultId">Vault ID</label>
            <input
              id="vaultId"
              type="text"
              value={vaultId}
              onChange={e => setVaultId(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="token">Auth Token</label>
            <input
              id="token"
              type="password"
              value={token}
              onChange={e => setToken(e.target.value)}
              placeholder="Your sync token"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Checking server…' : 'Connect'}
          </button>
        </form>
      </div>
    </div>
  )
}
