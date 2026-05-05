import * as Y from 'yjs'

export interface FileMeta {
  path: string
  deletedAt?: number
  deleted?: boolean
  mtime?: number
  device?: string
}

export function getMetaMap(ydoc: Y.Doc): Y.Map<FileMeta> {
  return ydoc.getMap<FileMeta>('meta')
}

export function getIdToTextMap(ydoc: Y.Doc): Y.Map<Y.Text> {
  return ydoc.getMap<Y.Text>('idToText')
}
