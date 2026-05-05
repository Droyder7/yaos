/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Type shim for y-partyserver/provider.
 * The runtime export is the browser-side Y.js provider that connects to
 * a y-partyserver Durable Object via WebSocket.
 */
declare module 'y-partyserver/provider' {
  import * as Y from 'yjs'

  interface YSyncProviderOptions {
    /** Full path prefix for the WebSocket URL, e.g. "/vault/sync/{vaultId}" */
    prefix?: string
    /** Query params appended to the WebSocket URL */
    params?: Record<string, string>
    connect?: boolean
    maxBackoffTime?: number
  }

  export default class YSyncProvider {
    awareness: any
    constructor(host: string, room: string, doc: Y.Doc, options?: YSyncProviderOptions)
    connect(): void
    disconnect(): void
    destroy(): void
    on(event: string, handler: (...args: any[]) => void): this
    off(event: string, handler: (...args: any[]) => void): this
  }
}
