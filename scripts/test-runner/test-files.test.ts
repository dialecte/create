import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { filesOf, scopedRunOf } from './test-files.ts'

import type { Environment, ScopedRun } from './test-files.types.ts'

const ALL = ['src/**/*.test.ts', 'scripts/**/*.test.ts']

let root = ''
let scratch = ''

/** A gate environment whose changed file names the paths given. */
function gate(name: string, changed: readonly string[]): Environment {
	const changedFile = join(scratch, `${name}.changed`)
	writeFileSync(changedFile, changed.map((path) => `${path}\0`).join(''))
	return {
		DIALECTE_GATE_BASE: 'base-sha',
		DIALECTE_GATE_TREE: 'tree-sha',
		DIALECTE_GATE_CHANGED: changedFile,
		DIALECTE_GATE_SELECTION: join(scratch, `${name}.selection.json`),
	}
}

/** A run's files and node options. */
function filesAndOptions(run: ScopedRun): Pick<ScopedRun, 'files' | 'nodeOptions'> {
	return { files: run.files, nodeOptions: run.nodeOptions }
}

/** A run's files, and what its selection selected out of how many changed paths. */
function filesAndSelected(run: ScopedRun) {
	return { files: run.files, selected: run.selection?.selected, changed: run.selection?.changed }
}

before(() => {
	// a package of its own: a source, its test, a test no change names, a Python file
	root = mkdtempSync(join(tmpdir(), 'test-files-root-'))
	scratch = mkdtempSync(join(tmpdir(), 'test-files-gate-'))
	mkdirSync(join(root, 'src'))
	mkdirSync(join(root, 'python'))
	writeFileSync(join(root, 'src/a.ts'), 'export const a = 1\n')
	writeFileSync(join(root, 'src/a.test.ts'), "import { it } from 'node:test'\nit('a', () => {})\n")
	writeFileSync(join(root, 'src/b.test.ts'), "import { it } from 'node:test'\nit('b', () => {})\n")
	writeFileSync(join(root, 'python/x.py'), 'x = 1\n')
	writeFileSync(join(root, 'package.json'), '{"type":"module"}\n')
})

after(() => {
	rmSync(root, { recursive: true, force: true })
	rmSync(scratch, { recursive: true, force: true })
})

describe('filesOf', () => {
	it('scoped with no gate selection in the environment -> the all globs', () => {
		const { DIALECTE_GATE_SELECTION: _none, ...partial } = gate('no-selection', ['src/a.ts'])
		assert.deepEqual(filesOf({ mode: 'scoped', paths: [], environment: partial, root }), ALL)
	})

	it('scoped with an empty environment -> the all globs', () => {
		assert.deepEqual(filesOf({ mode: 'scoped', paths: [], environment: {}, root }), ALL)
	})

	it('scoped under the gate -> the selected test files', () => {
		assert.deepEqual(
			filesOf({
				mode: 'scoped',
				paths: [],
				environment: gate('selected', ['src/a.ts', 'python/x.py']),
				root,
			}),
			['src/a.test.ts'],
		)
	})

	it('scoped with file words under the gate -> those files', () => {
		assert.deepEqual(
			filesOf({
				mode: 'scoped',
				paths: ['src/b.test.ts', '--no-file-parallelism'],
				environment: gate('words', ['src/a.ts', 'python/x.py']),
				root,
			}),
			['src/b.test.ts'],
		)
	})
})

describe('scopedRunOf', () => {
	it('no gate environment -> every test file, no selection to write', () => {
		assert.deepEqual(scopedRunOf({ words: [], environment: {}, root }), {
			files: ALL,
			nodeOptions: [],
			selection: undefined,
		})
	})

	it('a first run under the gate -> the selected files in parallel, the selection with its tests and its paths left to CI', () => {
		assert.deepEqual(
			scopedRunOf({ words: [], environment: gate('first', ['src/a.ts', 'python/x.py']), root }),
			{
				files: ['src/a.test.ts'],
				nodeOptions: [],
				selection: {
					schema: 1,
					base: 'base-sha',
					tree: 'tree-sha',
					changed: 2,
					selected: [{ id: 'tests', reasons: ['src/a.test.ts'] }],
					skipped: [{ id: 'left-to-ci', reason: 'python/x.py' }],
				},
			},
		)
	})

	it('nothing selected under the gate -> no file to run, the selection with nothing selected', () => {
		assert.deepEqual(
			filesAndSelected(
				scopedRunOf({ words: [], environment: gate('empty', ['python/x.py']), root }),
			),
			{ files: [], selected: [], changed: 1 },
		)
	})

	it('a rerun with --no-file-parallelism and no file words -> the scoped selection, one at a time', () => {
		assert.deepEqual(
			filesAndOptions(
				scopedRunOf({
					words: ['--no-file-parallelism'],
					environment: gate('rerun-bare', ['src/a.ts', 'python/x.py']),
					root,
				}),
			),
			{ files: ['src/a.test.ts'], nodeOptions: ['--test-concurrency=1'] },
		)
	})

	it('a rerun with file words -> those files, one at a time', () => {
		assert.deepEqual(
			filesAndOptions(
				scopedRunOf({
					words: ['src/b.test.ts', '--no-file-parallelism'],
					environment: gate('rerun-words', ['src/a.ts', 'python/x.py']),
					root,
				}),
			),
			{ files: ['src/b.test.ts'], nodeOptions: ['--test-concurrency=1'] },
		)
	})

	it('a rerun with or without file words -> the same selection as the first run', () => {
		const environment = gate('same', ['src/a.ts', 'python/x.py'])
		const selection = {
			schema: 1,
			base: 'base-sha',
			tree: 'tree-sha',
			changed: 2,
			selected: [{ id: 'tests', reasons: ['src/a.test.ts'] }],
			skipped: [{ id: 'left-to-ci', reason: 'python/x.py' }],
		}
		assert.deepEqual(
			[
				scopedRunOf({ words: [], environment, root }).selection,
				scopedRunOf({ words: ['--no-file-parallelism'], environment, root }).selection,
				scopedRunOf({ words: ['src/b.test.ts', '--no-file-parallelism'], environment, root })
					.selection,
			],
			[selection, selection, selection],
		)
	})
})
