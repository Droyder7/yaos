import { useState, useEffect } from 'react'
import * as Y from 'yjs'
import type { FileEntry } from '../types'
import { getMetaMap } from '../lib/schema'

export function useFileList(ydoc: Y.Doc | null): FileEntry[] {
  const [files, setFiles] = useState<FileEntry[]>([])

  useEffect(() => {
    if (!ydoc) {
      setFiles([])
      return
    }

    const meta = getMetaMap(ydoc)

    const recompute = () => {
      const active: FileEntry[] = []
      meta.forEach((m, fileId) => {
        if (m.deletedAt != null || m.deleted === true) return
        if (typeof m.path === 'string' && m.path.length > 0) {
          active.push({ path: m.path, fileId, mtime: m.mtime })
        }
      })
      active.sort((a, b) => a.path.localeCompare(b.path))
      setFiles(active)
    }

    recompute()
    meta.observeDeep(recompute)

    return () => {
      meta.unobserveDeep(recompute)
    }
  }, [ydoc])

  return files
}
