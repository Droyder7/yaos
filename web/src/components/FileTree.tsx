import { useState, type KeyboardEvent } from 'react'
import type { FileEntry } from '../types'

interface Props {
  files: FileEntry[]
  activeFileId: string | null
  onSelectFile: (fileId: string, path: string) => void
  onNewFile: (path: string) => void
}

interface Group {
  folder: string
  items: FileEntry[]
}

function groupFiles(files: FileEntry[]): Group[] {
  const map = new Map<string, FileEntry[]>()
  for (const file of files) {
    const slash  = file.path.lastIndexOf('/')
    const folder = slash >= 0 ? file.path.slice(0, slash) : ''
    const arr    = map.get(folder) ?? []
    arr.push(file)
    map.set(folder, arr)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === '') return -1
      if (b === '') return 1
      return a.localeCompare(b)
    })
    .map(([folder, items]) => ({
      folder,
      items: items.sort((a, b) => {
        const aName = a.path.slice(a.path.lastIndexOf('/') + 1)
        const bName = b.path.slice(b.path.lastIndexOf('/') + 1)
        return aName.localeCompare(bName)
      }),
    }))
}

function fileName(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function FileTree({ files, activeFileId, onSelectFile, onNewFile }: Props) {
  const [creating, setCreating] = useState(false)
  const [newPath, setNewPath]   = useState('')

  const groups = groupFiles(files)

  const commitNew = () => {
    const p = newPath.trim()
    if (p) {
      onNewFile(p.endsWith('.md') ? p : `${p}.md`)
    }
    setCreating(false)
    setNewPath('')
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter')  { commitNew(); return }
    if (e.key === 'Escape') { setCreating(false); setNewPath('') }
  }

  return (
    <>
      <div className="sidebar-header">
        <span className="sidebar-header-label">Files</span>
        <button
          className="btn btn-ghost"
          style={{ padding: '0.125rem 0.5rem', fontSize: '1.1rem', lineHeight: 1 }}
          onClick={() => setCreating(true)}
          title="New file"
        >
          +
        </button>
      </div>

      <div className="sidebar-scroll">
        {creating && (
          <input
            className="new-file-input"
            autoFocus
            placeholder="folder/note.md"
            value={newPath}
            onChange={e => setNewPath(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={commitNew}
          />
        )}

        {groups.length === 0 && !creating && (
          <p className="sidebar-empty">No files yet.<br />Click + to create one.</p>
        )}

        {groups.map(({ folder, items }) => (
          <div key={folder || '__root__'} className="folder-group">
            {folder && (
              <div className="folder-label">
                <span>▸</span>
                {folder}
              </div>
            )}
            {items.map(file => (
              <div
                key={file.fileId}
                className={[
                  'file-item',
                  folder ? '' : 'root-level',
                  file.fileId === activeFileId ? 'is-active' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => onSelectFile(file.fileId, file.path)}
                title={file.path}
              >
                {fileName(file.path)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
