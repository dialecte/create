import type { SelectionFile } from './scoped-selection.types.ts'

/** The environment a run reads, passed in (never `process.env` read inside). */
export type Environment = Readonly<Record<string, string | undefined>>

/** What a `scoped` run hands to `node --test`, and the selection it writes (none outside the gate). */
export interface ScopedRun {
	/** The test files (or globs) to run; empty: start no `node --test`. */
	files: string[]
	/** The node options the words turn on (`--test-concurrency=1` on a serial rerun). */
	nodeOptions: string[]
	/** The selection file to write at `DIALECTE_GATE_SELECTION`; undefined outside the gate. */
	selection: SelectionFile | undefined
}
