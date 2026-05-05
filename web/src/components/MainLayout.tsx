import { useState, useCallback } from 'react'
import * as Y from 'yjs'
import type YSyncProvider from 'y-partyserver/provider'
import type { ConnectConfig, ViewMode, ConnectionStatus } from '../types'
import { useFileList } from '../hooks/useFileList'
import { useYText } from '../hooks/useYText'
import { FileTree } from './FileTree'
import { Editor } from './Editor'
import { Preview } from './Preview'
import { Toolbar } from './Toolbar'
import { putFile, deleteFile } from '../lib/api'

interface Props {
  config: ConnectConfig
  ydoc: Y.Doc
  provider: InstanceType<typeof YSyncProvider> | null
  status: ConnectionStatus
  onDisconnect: () => void
}

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting:   'Connecting',
  syncing:      'Syncing',
  connected:    'Live',
  disconnected: 'Offline',
  error:        'Error',
}

function StatusBadge({ status }: { status: ConnectionStatus }) {
  return (
    <div className={`status-badge status-${status}`}>
      <div className="status-dot" />
      {STATUS_LABELS[status]}
    </div>
  )
}

export function MainLayout({ config, ydoc, status, onDisconnect }: Props) {
  const [activeFileId,   setActiveFileId]   = useState<string | null>(null)
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null)
  const [viewMode,       setViewMode]       = useState<ViewMode>('split')

  const files = useFileList(ydoc)
  const yText = useYText(ydoc, activeFileId)

  const handleSelectFile = useCallback((fileId: string, path: string) => {
    setActiveFileId(fileId)
    setActiveFilePath(path)
  }, [])

  const handleNewFile = useCallback(async (path: string) => {
    try {
      await putFile(config, path, '')
      // File appears in tree automatically via meta map observation
    } catch (err) {
      console.error('Failed to create file:', err)
    }
  }, [config])

  const handleDeleteFile = useCallback(async () => {
    if (!activeFilePath) return
    const ok = window.confirm(`Delete "${activeFilePath}"?\nThis will remove it from all devices.`)
    if (!ok) return
    try {
      await deleteFile(config, activeFilePath)
      setActiveFileId(null)
      setActiveFilePath(null)
    } catch (err) {
      console.error('Failed to delete file:', err)
    }
  }, [activeFilePath, config])

  const showEditor  = !!yText && (viewMode === 'source' || viewMode === 'split')
  const showPreview = !!yText && (viewMode === 'preview' || viewMode === 'split')

  return (
    <div className="app-layout">
      <header className="header">
        <span className="header-title">YAOS</span>
        <span className="header-vault" title={config.vaultId}>{config.vaultId}</span>
        <div className="header-spacer" />
        <StatusBadge status={status} />
        <button className="btn btn-ghost" onClick={onDisconnect}>Disconnect</button>
      </header>

      <div className="main-content">
        <aside className="sidebar">
          <FileTree
            files={files}
            activeFileId={activeFileId}
            onSelectFile={handleSelectFile}
            onNewFile={handleNewFile}
          />
        </aside>

        <div className="editor-pane">
          <Toolbar
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            filePath={activeFilePath}
            onDelete={handleDeleteFile}
          />

          <div className="editor-and-preview">
            {!activeFileId && (
              <div className="empty-pane">Select a file to start editing</div>
            )}
            {activeFileId && !yText && (
              <div className="empty-pane">Syncing file…</div>
            )}
            {showEditor  && <Editor  yText={yText} key={activeFileId!} />}
            {showPreview && <Preview yText={yText} key={`p-${activeFileId}`} />}
          </div>
        </div>
      </div>
    </div>
  )
}
