/**
 * The scoped TS test step's selection: which test files a change touches, and the selection file the gate reads.
 * Pure: the changed paths and an existence check in, the selection out.
 */
import {
	FIXTURE_SUFFIX,
	SELECTED_ID,
	SELECTION_SCHEMA,
	SKIPPED_ID,
	SKIPPED_SEPARATOR,
	SOURCE_SUFFIXES,
	TEST_FOLDERS,
	TEST_SUFFIX,
} from './scoped-selection.constants.ts'

import type { ScopedSelection, SelectionFile } from './scoped-selection.types.ts'

/** The test files the changed paths select (sorted, each once), and the paths left to CI. */
export function scopedSelection(params: {
	changed: readonly string[]
	exists: (path: string) => boolean
}): ScopedSelection {
	const { changed, exists } = params
	const selected = new Set<string>()
	const skipped = new Set<string>()
	for (const path of changed) {
		const test = testOf({ path, exists })
		if (test === undefined) skipped.add(path)
		else selected.add(test)
	}
	return { selected: [...selected].sort(), skipped: [...skipped] }
}

/** The selection file of a scoped run: one `tests` id naming the selected files, one `left-to-ci` id naming the rest. */
export function selectionFileOf(params: {
	base: string
	tree: string
	changed: readonly string[]
	selection: ScopedSelection
}): SelectionFile {
	const { base, tree, changed, selection } = params
	return {
		schema: SELECTION_SCHEMA,
		base,
		tree,
		changed: changed.length,
		selected:
			selection.selected.length > 0 ? [{ id: SELECTED_ID, reasons: [...selection.selected] }] : [],
		skipped:
			selection.skipped.length > 0
				? [{ id: SKIPPED_ID, reason: selection.skipped.join(SKIPPED_SEPARATOR) }]
				: [],
	}
}

/** The test file a changed path selects: itself when a test that exists, its sibling test for a source; else none. */
function testOf(params: { path: string; exists: (path: string) => boolean }): string | undefined {
	const { path, exists } = params
	if (!TEST_FOLDERS.some((folder) => path.startsWith(folder))) return undefined
	if (path.endsWith(FIXTURE_SUFFIX)) return undefined
	if (path.endsWith(TEST_SUFFIX)) return exists(path) ? path : undefined
	const suffix = SOURCE_SUFFIXES.find((source) => path.endsWith(source))
	if (suffix === undefined) return undefined
	const sibling = `${path.slice(0, -suffix.length)}${TEST_SUFFIX}`
	return exists(sibling) ? sibling : undefined
}
