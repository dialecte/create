/** The selection file's schema, as the gate reads it. */
export const SELECTION_SCHEMA = 1

/** The one selected id: the test files the change touches. */
export const SELECTED_ID = 'tests'

/** The one skipped id: the changed paths no TS test here covers, left to CI. */
export const SKIPPED_ID = 'left-to-ci'

/** Between the paths of the skipped entry's reason. */
export const SKIPPED_SEPARATOR = ', '

/** The folders whose test files the scoped step may select. */
export const TEST_FOLDERS = ['src/', 'scripts/']

/** The gate's environment variables of a scoped step. */
export const GATE_ENV = {
	base: 'DIALECTE_GATE_BASE',
	tree: 'DIALECTE_GATE_TREE',
	changed: 'DIALECTE_GATE_CHANGED',
	selection: 'DIALECTE_GATE_SELECTION',
} as const

/** The word the gate appends to a serial rerun, and the node option it turns on. */
export const NO_FILE_PARALLELISM = '--no-file-parallelism'
export const SERIAL_NODE_OPTION = '--test-concurrency=1'

/** What `all` runs: every test of `src` and `scripts`. */
export const ALL_GLOBS = ['src/**/*.test.ts', 'scripts/**/*.test.ts']

/** Between the paths of the gate's changed file. */
export const CHANGED_SEPARATOR = '\0'

/** The suffix of a test file. */
export const TEST_SUFFIX = '.test.ts'

/** The suffix of a fixture file: never a test, never mapped to one. */
export const FIXTURE_SUFFIX = '.fixture.ts'

/** The suffixes of a source file mapped to its sibling `<stem>.test.ts`, the longest first. */
export const SOURCE_SUFFIXES = ['.constants.ts', '.types.ts', '.ts']

/** The suites that type-check with tsc: the slow ones `fast` leaves out. */
export const TYPE_CHECKING = ['fixtures-type-check.test.ts', 'type-probes.test.ts']

/** The folders whose tests the TypeScript mutation gate runs (`fast` / `full`). */
export const GATED_FOLDERS = ['src/derive', 'scripts/derive-oracle']

/** The runner's usage, said on an unknown mode. */
export const USAGE =
	'usage: run-tests.ts all|fast|full|files <path>...|scoped [<path>...] [--no-file-parallelism]'

/** The separator npm puts before appended words: never a file word. */
export const WORDS_SEPARATOR = '--'
