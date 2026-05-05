import { useState, useEffect } from 'react'
import * as Y from 'yjs'
import YSyncProvider from 'y-partyserver/provider'
import type { ConnectionStatus } from '../types'

export interface VaultConnection {
  ydoc: Y.Doc | null
  provider: InstanceType<typeof YSyncProvider> | null
  status: ConnectionStatus
  error: string | null
}

export function useVaultConnection(
  host: string,
  vaultId: string,
  token: string,
  enabled: boolean,
): VaultConnection {
  const [ydoc, setYdoc] = useState<Y.Doc | null>(null)
  const [provider, setProvider] = useState<InstanceType<typeof YSyncProvider> | null>(null)
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !host || !vaultId || !token) {
      setYdoc(null)
      setProvider(null)
      return
    }

    const doc = new Y.Doc()
    const prov = new YSyncProvider(host, vaultId, doc, {
      prefix: `/vault/sync/${encodeURIComponent(vaultId)}`,
      params: { token, schemaVersion: '2' },
      connect: true,
    })

    setYdoc(doc)
    setProvider(prov)
    setStatus('connecting')
    setError(null)

    const onStatus = (e: { status: string }) => {
      if (e.status === 'connected') setStatus('syncing')
      else if (e.status === 'disconnected') setStatus('disconnected')
      else if (e.status === 'connecting') setStatus('connecting')
    }

    const onSync = (synced: boolean) => {
      if (synced) setStatus('connected')
    }

    // __YPS: frames carry fatal auth errors from the server
    const onCustomMessage = (msg: string) => {
      try {
        const raw = typeof msg === 'string' && msg.startsWith('__YPS:') ? msg.slice(6) : msg
        const data = JSON.parse(raw) as { type?: string; code?: string }
        if (data.type === 'error') {
          setError(data.code ?? 'auth_error')
          setStatus('error')
        }
      } catch { /* ignore malformed frames */ }
    }

    prov.on('status', onStatus)
    prov.on('sync', onSync)
    prov.on('custom-message', onCustomMessage)

    return () => {
      prov.off('status', onStatus)
      prov.off('sync', onSync)
      prov.off('custom-message', onCustomMessage)
      prov.disconnect()
      doc.destroy()
      setYdoc(null)
      setProvider(null)
    }
  }, [enabled, host, vaultId, token])

  return { ydoc, provider, status, error }
}
