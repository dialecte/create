/** The generated files of a dialecte the probes compile with: the types they read, and what those import. */
export const GENERATED_FILES: readonly string[] = [
	'definition.generated.ts',
	'constants.generated.ts',
	'types.generated.ts',
]

/** The file the probes are written to, beside the copied generated files. */
export const PROBES_FILE = 'probes.ts'

/** A tsc diagnostic line: `<file>(<line>,<column>): error <code>: <message>`. */
export const DIAGNOSTIC = /^(.+)\((\d+),(\d+)\): error (.*)$/

/** A tsc diagnostic line no file carries (an option, a missing global type): `error <code>: <message>`. */
export const DIAGNOSTIC_WITHOUT_FILE = /^error (TS.*)$/
