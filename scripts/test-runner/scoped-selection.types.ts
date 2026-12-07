/** What the scoped step selects from the changed paths. */
export interface ScopedSelection {
	/** The test files to run, sorted, each once. */
	selected: string[]
	/** The changed paths no test here covers, left to CI. */
	skipped: string[]
}

/** The selection file a scoped step writes at `DIALECTE_GATE_SELECTION` (the gate's scoped-step contract). */
export interface SelectionFile {
	schema: 1
	base: string
	tree: string
	/** How many changed paths were judged. */
	changed: number
	selected: { id: string; reasons: string[] }[]
	skipped: { id: string; reason: string }[]
}
