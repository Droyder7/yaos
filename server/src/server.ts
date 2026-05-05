import * as Y from "yjs";
import { YServer } from "y-partyserver";
import { runSerialized, runSingleFlight } from "./asyncConcurrency";
import { ChunkedDocStore } from "./chunkedDocStore";
import { readRoomMeta, type RoomMeta, writeRoomMeta } from "./roomMeta";
import {
	createSnapshot,
	hasSnapshotForDay,
	type SnapshotResult,
} from "./snapshot";
import {
	appendTraceEntry,
	listRecentTraceEntries,
	prepareTraceEntryForStorage,
	type TraceEntry as StoredTraceEntry,
} from "./traceStore";
import { applyDiffToYText } from "./diff";

const MAX_DEBUG_TRACE_EVENTS = 200;
const JOURNAL_COMPACT_MAX_ENTRIES = 50;
const JOURNAL_COMPACT_MAX_BYTES = 1 * 1024 * 1024;
const TRACE_DEBUG_LIMIT = 100;
const LOG_PREFIX = "[yaos-sync:server]";

interface ServerTraceEntry extends StoredTraceEntry {}

interface ServerEnv {
	YAOS_BUCKET?: R2Bucket;
}

/** Metadata stored per file ID in the CRDT meta map. */
interface FileMeta {
	path: string;
	deletedAt?: number;
	deleted?: boolean;
	mtime?: number;
	device?: string;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.byteLength !== b.byteLength) return false;
	for (let i = 0; i < a.byteLength; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

export class VaultSyncServer extends YServer {
	static options = {
		hibernate: true,
	};

	private documentLoaded = false;
	private loadPromise: Promise<void> | null = null;
	private roomIdHint: string | null = null;
	private chunkedDocStore: ChunkedDocStore | null = null;
	private saveChain: Promise<void> = Promise.resolve();
	private snapshotMaybeChain: Promise<void> = Promise.resolve();
	private lastSavedStateVector: Uint8Array | null = null;
	private roomMeta: RoomMeta | null = null;

	async onLoad(): Promise<void> {
		await this.ensureDocumentLoaded();
	}

	async onSave(): Promise<void> {
		await this.ensureDocumentLoaded();
		const baseStateVector = this.lastSavedStateVector;
		const persistedStateVector = Y.encodeStateVector(this.document);
		if (baseStateVector && equalBytes(baseStateVector, persistedStateVector)) {
			return;
		}
		const delta = baseStateVector
			? Y.encodeStateAsUpdate(this.document, baseStateVector)
			: Y.encodeStateAsUpdate(this.document);
		if (delta.byteLength === 0) {
			return;
		}
		await this.enqueueSave(delta, persistedStateVector);
		await this.syncRoomMetaFromDocument();
	}

	async fetch(request: Request): Promise<Response> {
		this.captureRoomIdHint(request);

		const url = new URL(request.url);
		if (request.method === "GET" && url.pathname === "/__yaos/meta") {
			return json({
				roomId: this.getRoomId(),
				meta: await this.readRoomMetaCheap(),
			});
		}

		if (request.method === "GET" && url.pathname === "/__yaos/document") {
			await this.ensureDocumentLoaded();
			return new Response(Y.encodeStateAsUpdate(this.document), {
				headers: {
					"Content-Type": "application/octet-stream",
					"Cache-Control": "no-store",
				},
			});
		}

		if (request.method === "GET" && url.pathname === "/__yaos/debug") {
			const recent = await listRecentTraceEntries(this.ctx.storage, TRACE_DEBUG_LIMIT);
			return json({
				roomId: this.getRoomId(),
				recent,
			});
		}

		if (request.method === "POST" && url.pathname === "/__yaos/trace") {
			let body: { event?: string; data?: Record<string, unknown> } = {};
			try {
				body = await request.json();
			} catch {
				return json({ error: "invalid json" }, 400);
			}

			if (!body.event || typeof body.event !== "string") {
				return json({ error: "missing event" }, 400);
			}

			await this.recordTrace(body.event, body.data ?? {});
			return json({ ok: true });
		}

		if (request.method === "POST" && url.pathname === "/__yaos/snapshot-maybe") {
			await this.ensureDocumentLoaded();
			let body: { device?: string } = {};
			try {
				body = await request.json();
			} catch {
				body = {};
			}
			return json(await this.createDailySnapshotMaybe(body.device));
		}

		// ----------------------------------------------------------------
		// Web-app REST API (used by external web clients)
		// ----------------------------------------------------------------

		// GET /__yaos/files
		// Returns { files: [{ path, fileId, mtime? }] } for all active markdown files.
		if (request.method === "GET" && url.pathname === "/__yaos/files") {
			await this.ensureDocumentLoaded();
			const files: Array<{ path: string; fileId: string; mtime?: number }> = [];
			const meta = this.document.getMap<FileMeta>("meta");
			meta.forEach((m, fileId) => {
				if (m.deletedAt != null || m.deleted === true) return;
				if (typeof m.path === "string" && m.path.length > 0) {
					files.push({ path: m.path, fileId, mtime: m.mtime });
				}
			});
			return json({ files });
		}

		// GET /__yaos/file?path=X
		// Returns { path, fileId, content, mtime? } for the active file at path.
		if (request.method === "GET" && url.pathname === "/__yaos/file") {
			await this.ensureDocumentLoaded();
			const path = url.searchParams.get("path");
			if (!path) return json({ error: "missing path" }, 400);
			const { fileId, text } = this.resolveFileByPath(path);
			if (!fileId || !text) return json({ error: "not found" }, 404);
			const meta = this.document.getMap<FileMeta>("meta");
			const m = meta.get(fileId);
			return json({ path, fileId, content: text.toJSON(), mtime: m?.mtime });
		}

		// POST /__yaos/file
		// Body: { path, content, device? }
		// Applies a fast-diff to the existing Y.Text (safe write) or creates a new file.
		if (request.method === "POST" && url.pathname === "/__yaos/file") {
			await this.ensureDocumentLoaded();
			let body: { path?: string; content?: string; device?: string } = {};
			try {
				body = await request.json();
			} catch {
				return json({ error: "invalid json" }, 400);
			}
			if (!body.path || typeof body.content !== "string") {
				return json({ error: "missing path or content" }, 400);
			}
			const normalizedPath = this.normalizePath(body.path);
			const { fileId, text } = this.resolveFileByPath(normalizedPath);
			if (!fileId || !text) {
				this.webAppCreateFile(normalizedPath, body.content, body.device);
				return json({ ok: true, created: true });
			}
			const oldContent = text.toJSON();
			applyDiffToYText(text, oldContent, body.content, "web-app");
			const meta = this.document.getMap<FileMeta>("meta");
			const m = meta.get(fileId);
			if (m) {
				meta.set(fileId, {
					...m,
					mtime: Date.now(),
					...(body.device ? { device: body.device } : {}),
				});
			}
			return json({ ok: true, created: false });
		}

		// DELETE /__yaos/file?path=X[&device=Y]
		// Tombstone-deletes the file at the given path.
		if (request.method === "DELETE" && url.pathname === "/__yaos/file") {
			await this.ensureDocumentLoaded();
			const path = url.searchParams.get("path");
			const device = url.searchParams.get("device") ?? undefined;
			if (!path) return json({ error: "missing path" }, 400);
			const normalizedPath = this.normalizePath(path);
			const { fileId } = this.resolveFileByPath(normalizedPath);
			if (!fileId) return json({ error: "not found" }, 404);
			const meta = this.document.getMap<FileMeta>("meta");
			meta.set(fileId, {
				path: normalizedPath,
				deletedAt: Date.now(),
				...(device ? { device } : {}),
			});
			return json({ ok: true });
		}

		await this.ensureDocumentLoaded();
		return super.fetch(request);
	}

	private async ensureDocumentLoaded(): Promise<void> {
		if (this.documentLoaded) return;
		const gate = { inFlight: this.loadPromise };
		const run = runSingleFlight(gate, async () => {
			if (this.documentLoaded) return;

			const state = await this.getChunkedDocStore().loadState();
			if (state.checkpoint) {
				Y.applyUpdate(this.document, state.checkpoint);
			}
			for (const update of state.journalUpdates) {
				Y.applyUpdate(this.document, update);
			}

			this.lastSavedStateVector = (
				state.checkpointStateVector && state.journalUpdates.length === 0
			)
				? state.checkpointStateVector.slice()
				: Y.encodeStateVector(this.document);
			this.documentLoaded = true;
			await this.syncRoomMetaFromDocument();
			await this.recordTrace("checkpoint-load", {
				hasCheckpoint: state.checkpoint !== null,
				checkpointStateVectorBytes: state.checkpointStateVector?.byteLength ?? 0,
				journalEntryCount: state.journalStats.entryCount,
				journalBytes: state.journalStats.totalBytes,
				replayMode:
					state.checkpoint !== null && state.journalUpdates.length > 0
						? "checkpoint+journal"
						: state.checkpoint !== null
							? "checkpoint-only"
							: state.journalUpdates.length > 0
								? "journal-only"
								: "empty",
			});
		});
		this.loadPromise = gate.inFlight;
		try {
			await run;
		} finally {
			this.loadPromise = gate.inFlight;
		}
	}

	private getChunkedDocStore(): ChunkedDocStore {
		if (!this.chunkedDocStore) {
			this.chunkedDocStore = new ChunkedDocStore(this.ctx.storage);
		}
		return this.chunkedDocStore;
	}

	private enqueueSave(delta: Uint8Array, persistedStateVector: Uint8Array): Promise<void> {
		const run = this.saveChain.then(async () => {
			const store = this.getChunkedDocStore();
			const journalStats = await store.appendUpdate(delta);
			if (
				journalStats.entryCount > JOURNAL_COMPACT_MAX_ENTRIES
				|| journalStats.totalBytes > JOURNAL_COMPACT_MAX_BYTES
			) {
				const checkpointUpdate = Y.encodeStateAsUpdate(this.document);
				const checkpointStateVector = Y.encodeStateVector(this.document);
				await store.rewriteCheckpoint(checkpointUpdate, checkpointStateVector);
				await this.recordTrace("checkpoint-fallback-triggered", {
					reason: "journal-compaction-threshold-exceeded",
					journalEntryCount: journalStats.entryCount,
					journalBytes: journalStats.totalBytes,
					maxJournalEntries: JOURNAL_COMPACT_MAX_ENTRIES,
					maxJournalBytes: JOURNAL_COMPACT_MAX_BYTES,
					note: "clients behind compaction boundary may require checkpoint-based catchup",
				});
				this.lastSavedStateVector = checkpointStateVector;
				return;
			}
			this.lastSavedStateVector = persistedStateVector;
		});
		this.saveChain = run.catch(() => undefined);
		return run;
	}

	private async readRoomMetaCheap(): Promise<RoomMeta | null> {
		const stored = await readRoomMeta(this.ctx.storage);
		if (stored) {
			this.roomMeta = stored;
		}
		if (this.documentLoaded) {
			const liveSchemaVersion = this.currentSchemaVersion();
			if (!this.roomMeta || this.roomMeta.schemaVersion !== liveSchemaVersion) {
				const nextMeta: RoomMeta = {
					schemaVersion: liveSchemaVersion,
					updatedAt: new Date().toISOString(),
				};
				this.roomMeta = nextMeta;
				void this.syncRoomMetaFromDocument();
			}
		}
		return this.roomMeta;
	}

	private currentSchemaVersion(): number | null {
		const stored = this.document.getMap("sys").get("schemaVersion");
		if (typeof stored === "number" && Number.isInteger(stored) && stored >= 0) {
			return stored;
		}
		return null;
	}

	private async syncRoomMetaFromDocument(): Promise<void> {
		const nextSchemaVersion = this.currentSchemaVersion();
		if (this.roomMeta && this.roomMeta.schemaVersion === nextSchemaVersion) {
			return;
		}
		const nextMeta: RoomMeta = {
			schemaVersion: nextSchemaVersion,
			updatedAt: new Date().toISOString(),
		};
		try {
			await writeRoomMeta(this.ctx.storage, nextMeta);
			this.roomMeta = nextMeta;
		} catch (err) {
			console.error(`${LOG_PREFIX} room meta persist failed:`, err);
		}
	}

	private async createDailySnapshotMaybe(
		triggeredBy?: string,
	): Promise<SnapshotResult> {
		const serialized = { chain: this.snapshotMaybeChain };
		const run = runSerialized(
			serialized,
			async () => {
				const bucket = (this.env as ServerEnv).YAOS_BUCKET;
				if (!bucket) {
					return {
						status: "unavailable",
						reason: "R2 bucket not configured",
					} satisfies SnapshotResult;
				}

				const currentDay = new Date().toISOString().slice(0, 10);
				if (await hasSnapshotForDay(this.getRoomId(), currentDay, bucket)) {
					return {
						status: "noop",
						reason: `Snapshot already taken today (${currentDay})`,
					} satisfies SnapshotResult;
				}

				const index = await createSnapshot(
					this.document,
					this.getRoomId(),
					bucket,
					triggeredBy,
				);
				return {
					status: "created",
					snapshotId: index.snapshotId,
					index,
				} satisfies SnapshotResult;
			},
		);
		this.snapshotMaybeChain = serialized.chain;
		return await run;
	}

	private async recordTrace(
		event: string,
		data: Record<string, unknown>,
	): Promise<void> {
		const entry = prepareTraceEntryForStorage({
			...data,
			ts: new Date().toISOString(),
			event,
			roomId: this.getRoomId(),
		}) as ServerTraceEntry;

		console.debug(JSON.stringify({
			source: "yaos-sync/server",
			...entry,
		}));

		try {
			await appendTraceEntry(this.ctx.storage, entry, MAX_DEBUG_TRACE_EVENTS);
		} catch (err) {
			console.error(`${LOG_PREFIX} trace persist failed:`, err);
		}
	}

	// ----------------------------------------------------------------
	// Web-app helpers
	// ----------------------------------------------------------------

	/** Normalize a vault-relative path: forward slashes, no leading/trailing slash. */
	private normalizePath(path: string): string {
		return path
			.replace(/\\/g, "/")
			.replace(/\/+/g, "/")
			.replace(/^\//, "")
			.replace(/\/$/, "");
	}

	/**
	 * Find the active fileId and Y.Text for a given vault-relative path.
	 * Checks the v2 meta map first (authoritative), then falls back to the
	 * legacy v1 pathToId map.
	 */
	private resolveFileByPath(path: string): { fileId: string | null; text: Y.Text | null } {
		const meta = this.document.getMap<FileMeta>("meta");
		const idToText = this.document.getMap<Y.Text>("idToText");
		let foundFileId: string | null = null;

		// v2: iterate meta to find the active entry with a matching path.
		meta.forEach((m, fileId) => {
			if (foundFileId) return;
			if (m.deletedAt != null || m.deleted === true) return;
			const mPath = typeof m.path === "string" ? this.normalizePath(m.path) : "";
			if (mPath === path) {
				foundFileId = fileId;
			}
		});

		// v1 fallback: check legacy pathToId map.
		if (!foundFileId) {
			const pathToId = this.document.getMap<string>("pathToId");
			const v1Id = pathToId.get(path) ?? null;
			if (v1Id) {
				const m = meta.get(v1Id);
				if (!m || (m.deletedAt == null && m.deleted !== true)) {
					foundFileId = v1Id;
				}
			}
		}

		const text = foundFileId ? (idToText.get(foundFileId) ?? null) : null;
		return { fileId: foundFileId, text };
	}

	/** Create a new file entry in the Y.Doc (called when PUT targets a non-existent path). */
	private webAppCreateFile(path: string, content: string, device?: string): void {
		const fileId = this.generateWebAppFileId();
		const ytext = new Y.Text();
		const meta = this.document.getMap<FileMeta>("meta");
		const idToText = this.document.getMap<Y.Text>("idToText");
		this.document.transact(() => {
			ytext.insert(0, content);
			idToText.set(fileId, ytext);
			meta.set(fileId, {
				path,
				mtime: Date.now(),
				...(device ? { device } : {}),
			});
		});
	}

	/** Generate a random base64url fileId (~12 chars, 9 bytes of entropy). */
	private generateWebAppFileId(): string {
		const bytes = new Uint8Array(9);
		crypto.getRandomValues(bytes);
		return btoa(String.fromCharCode(...bytes))
			.replace(/\+/g, "-")
			.replace(/\//g, "_")
			.replace(/=/g, "");
	}

	private getRoomId(): string {
		try {
			const candidate = (this as unknown as { name?: unknown }).name;
			if (typeof candidate === "string" && candidate.length > 0) {
				return candidate;
			}
		} catch {
			// Some workerd runtimes can throw while accessing `.name` before set-name.
		}
		return this.roomIdHint ?? "unknown";
	}

	private captureRoomIdHint(request: Request): void {
		const headerRoom = request.headers.get("x-partykit-room");
		if (headerRoom && headerRoom.length > 0) {
			this.roomIdHint = headerRoom;
		}
	}
}

export default VaultSyncServer;
