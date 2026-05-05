import { useState, useEffect } from 'react'
import * as Y from 'yjs'
import { getIdToTextMap } from '../lib/schema'

export function useYText(ydoc: Y.Doc | null, fileId: string | null): Y.Text | null {
  const [yText, setYText] = useState<Y.Text | null>(null)

  useEffect(() => {
    if (!ydoc || !fileId) {
      setYText(null)
      return
    }

    const idToText = getIdToTextMap(ydoc)

    const update = () => {
      setYText(idToText.get(fileId) ?? null)
    }

    update()
    idToText.observe(update)

    return () => {
      idToText.unobserve(update)
    }
  }, [ydoc, fileId])

  return yText
}
