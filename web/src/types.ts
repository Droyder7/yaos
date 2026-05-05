export interface ConnectConfig {
  host: string    // e.g. "https://my-worker.workers.dev"
  vaultId: string // vault UUID
  token: string   // Bearer token
}

export interface FileEntry {
  path: string
  fileId: string
  mtime?: number
}

export type ViewMode = 'source' | 'preview' | 'split'

export type ConnectionStatus =
  | 'connecting'
  | 'syncing'
  | 'connected'
  | 'disconnected'
  | 'error'
