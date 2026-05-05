import type { ConnectConfig } from '../types'

function authHeaders(token: string, extra: Record<string, string> = {}): HeadersInit {
  return { Authorization: `Bearer ${token}`, ...extra }
}

export async function checkCapabilities(host: string): Promise<{
  claimed: boolean
  serverVersion: string
  authMode: string
}> {
  const res = await fetch(`${host}/api/capabilities`)
  if (!res.ok) throw new Error(`Server unreachable (${res.status})`)
  return res.json()
}

export async function putFile(
  cfg: ConnectConfig,
  path: string,
  content: string,
): Promise<{ ok: boolean; created: boolean }> {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  const res = await fetch(`${cfg.host}/vault/${cfg.vaultId}/files/${encoded}`, {
    method: 'PUT',
    headers: authHeaders(cfg.token, { 'X-YAOS-Device': 'yaos-web' }),
    body: content,
  })
  if (!res.ok) throw new Error(`Write failed (${res.status})`)
  return res.json()
}

export async function deleteFile(
  cfg: ConnectConfig,
  path: string,
): Promise<{ ok: boolean }> {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  const res = await fetch(`${cfg.host}/vault/${cfg.vaultId}/files/${encoded}`, {
    method: 'DELETE',
    headers: authHeaders(cfg.token, { 'X-YAOS-Device': 'yaos-web' }),
  })
  if (!res.ok) throw new Error(`Delete failed (${res.status})`)
  return res.json()
}
