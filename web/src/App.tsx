import { useState, useCallback } from 'react'
import type { ConnectConfig } from './types'
import { ConnectScreen } from './components/ConnectScreen'
import { MainLayout } from './components/MainLayout'
import { useVaultConnection } from './hooks/useVaultConnection'

const CONFIG_KEY = 'yaos-web-config'

function loadConfig(): ConnectConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    return raw ? (JSON.parse(raw) as ConnectConfig) : null
  } catch {
    return null
  }
}

export default function App() {
  const [config, setConfig] = useState<ConnectConfig | null>(loadConfig)

  const { ydoc, provider, status, error } = useVaultConnection(
    config?.host ?? '',
    config?.vaultId ?? '',
    config?.token ?? '',
    config !== null,
  )

  const handleConnect = useCallback((cfg: ConnectConfig) => {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg))
    setConfig(cfg)
  }, [])

  const handleDisconnect = useCallback(() => {
    localStorage.removeItem(CONFIG_KEY)
    setConfig(null)
  }, [])

  if (!config || status === 'error') {
    return <ConnectScreen onConnect={handleConnect} error={error} />
  }

  if (!ydoc) {
    return <div className="loading-screen">Initializing…</div>
  }

  return (
    <MainLayout
      config={config}
      ydoc={ydoc}
      provider={provider}
      status={status}
      onDisconnect={handleDisconnect}
    />
  )
}
