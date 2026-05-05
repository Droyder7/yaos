/**
 * Character-level diff utility for applying text changes to a Y.Text as
 * targeted inserts/deletes rather than a wholesale replace.
 *
 * Ported from src/sync/diff.ts — preserves CRDT history and cursor positions.
 * Used by the web-app REST write endpoint (POST /__yaos/file).
 */
import diff from "fast-diff";
import * as Y from "yjs";

/**
 * Compute a character diff between `oldText` and `newText`, then apply it
 * to the Y.Text as a series of targeted operations in a single transaction.
 */
export function applyDiffToYText(
	ytext: Y.Text,
	oldText: string,
	newText: string,
	origin: string,
): void {
	if (oldText === newText) return;

	const segments = diff(oldText, newText) as Array<[-1 | 0 | 1, string]>;
	if (segments.length === 0) return;

	ytext.doc?.transact(() => {
		let cursor = 0;
		for (const [kind, text] of segments) {
			if (text.length === 0) continue;
			switch (kind) {
				case 0:  // equal — advance cursor only
					cursor += text.length;
					break;
				case -1: // delete
					ytext.delete(cursor, text.length);
					break;
				case 1:  // insert
					ytext.insert(cursor, text);
					cursor += text.length;
					break;
			}
		}
	}, origin);
}
