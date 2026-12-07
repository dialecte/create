/**
 * The files `run-tests.ts` hands to `node --test`, per mode. Runs nothing when imported; reads the environment it is
 * given, never `process.env`; checks a file's existence against the `root` given (the cwd of a scoped run).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
	ALL_GLOBS,
	CHANGED_SEPARATOR,
	GATE_ENV,
	GATED_FOLDERS,
	NO_FILE_PARALLELISM,
	SERIAL_NODE_OPTION,
	TEST_SUFFIX,
	TYPE_CHECKING,
	USAGE,
	WORDS_SEPARATOR,
} from './scoped-selection.constants.ts'
import { scopedSelection, selectionFileOf } from './scoped-selection.ts'

import type { Environment, ScopedRun } from './test-files.types.ts'

/** The test files (or globs) of a mode: `all`, `fast`, `full`, `files <path>...`, `scoped [<path>...]`. */
export function filesOf(params: {
	mode: string
	paths: readonly string[]
	environment: Environment
	root: string
}): string[] {
	const { mode, paths, environment, root } = params
	if (mode === 'files') return [...paths]
	if (mode === 'all') return [...ALL_GLOBS]
	if (mode === 'scoped') return scopedRunOf({ words: paths, environment, root }).files
	if (mode !== 'fast' && mode !== 'full') throw new Error(USAGE)
	return GATED_FOLDERS.flatMap((folder) =>
		readdirSync(join(root, folder))
			.filter((file) => file.endsWith(TEST_SUFFIX))
			.filter((file) => mode === 'full' || !TYPE_CHECKING.includes(file))
			.map((file) => join(folder, file)),
	)
}

/** A `scoped` run: under the gate, the selection of the changed paths (or the file words given); else everything. */
export function scopedRunOf(params: {
	words: readonly string[]
	environment: Environment
	root: string
}): ScopedRun {
	const { words, environment, root } = params
	const nodeOptions = words.includes(NO_FILE_PARALLELISM) ? [SERIAL_NODE_OPTION] : []
	const fileWords = words.filter((word) => word !== NO_FILE_PARALLELISM && word !== WORDS_SEPARATOR)
	if (environment[GATE_ENV.selection] === undefined)
		return {
			files: fileWords.length > 0 ? fileWords : [...ALL_GLOBS],
			nodeOptions,
			selection: undefined,
		}
	const changed = readFileSync(gateValueOf({ environment, name: GATE_ENV.changed }), 'utf-8')
		.split(CHANGED_SEPARATOR)
		.filter((path) => path.length > 0)
	const selection = scopedSelection({ changed, exists: (path) => existsSync(join(root, path)) })
	return {
		// file words (the gate's serial rerun) replace the files to run, never the selection written
		files: fileWords.length > 0 ? fileWords : selection.selected,
		nodeOptions,
		selection: selectionFileOf({
			base: gateValueOf({ environment, name: GATE_ENV.base }),
			tree: gateValueOf({ environment, name: GATE_ENV.tree }),
			changed,
			selection,
		}),
	}
}

/** A gate variable the scoped step needs under the gate; its absence is the gate's error, said by name. */
function gateValueOf(params: { environment: Environment; name: string }): string {
	const value = params.environment[params.name]
	if (value === undefined)
		throw new Error(`run-tests scoped: ${params.name} is not set under the gate`)
	return value
}
