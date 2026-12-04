import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { scopedSelection, selectionFileOf } from './scoped-selection.ts'

import type { ScopedSelection } from './scoped-selection.types.ts'

/** An existence check over the paths given. */
function existing(...paths: string[]): (path: string) => boolean {
	const present = new Set(paths)
	return (path) => present.has(path)
}

/** The selection with its skipped paths sorted, for a comparison that ignores their order. */
function withSkippedSorted(selection: ScopedSelection): ScopedSelection {
	return { selected: selection.selected, skipped: [...selection.skipped].sort() }
}

describe('scopedSelection', () => {
	it('a changed test file under src that exists -> selected', () => {
		assert.deepEqual(
			scopedSelection({ changed: ['src/cli/a.test.ts'], exists: existing('src/cli/a.test.ts') }),
			{ selected: ['src/cli/a.test.ts'], skipped: [] },
		)
	})

	it('a changed test file under scripts that exists -> selected', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['scripts/test-runner/b.test.ts'],
				exists: existing('scripts/test-runner/b.test.ts'),
			}),
			{ selected: ['scripts/test-runner/b.test.ts'], skipped: [] },
		)
	})

	it('a changed test file that no longer exists -> skipped, left to CI', () => {
		assert.deepEqual(scopedSelection({ changed: ['src/cli/gone.test.ts'], exists: existing() }), {
			selected: [],
			skipped: ['src/cli/gone.test.ts'],
		})
	})

	it('a changed test file outside src and scripts -> skipped, left to CI', () => {
		assert.deepEqual(
			scopedSelection({ changed: ['other/c.test.ts'], exists: existing('other/c.test.ts') }),
			{ selected: [], skipped: ['other/c.test.ts'] },
		)
	})

	it('a changed source file with a sibling test -> the sibling test selected', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['src/cli/a.ts'],
				exists: existing('src/cli/a.ts', 'src/cli/a.test.ts'),
			}),
			{ selected: ['src/cli/a.test.ts'], skipped: [] },
		)
	})

	it('a changed constants file with a sibling test -> the sibling test selected', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['scripts/test-runner/a.constants.ts'],
				exists: existing('scripts/test-runner/a.constants.ts', 'scripts/test-runner/a.test.ts'),
			}),
			{ selected: ['scripts/test-runner/a.test.ts'], skipped: [] },
		)
	})

	it('a changed types file with a sibling test -> the sibling test selected', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['src/derive/a.types.ts'],
				exists: existing('src/derive/a.types.ts', 'src/derive/a.test.ts'),
			}),
			{ selected: ['src/derive/a.test.ts'], skipped: [] },
		)
	})

	it('a changed source outside src and scripts beside a test -> skipped, left to CI', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['other/a.ts'],
				exists: existing('other/a.ts', 'other/a.test.ts'),
			}),
			{ selected: [], skipped: ['other/a.ts'] },
		)
	})

	it('a deleted source whose sibling test exists -> the sibling test selected', () => {
		assert.deepEqual(
			scopedSelection({ changed: ['src/cli/a.ts'], exists: existing('src/cli/a.test.ts') }),
			{ selected: ['src/cli/a.test.ts'], skipped: [] },
		)
	})

	it('a changed source file with no sibling test -> skipped, left to CI', () => {
		assert.deepEqual(
			scopedSelection({ changed: ['src/cli/lonely.ts'], exists: existing('src/cli/lonely.ts') }),
			{ selected: [], skipped: ['src/cli/lonely.ts'] },
		)
	})

	it('a changed fixture file -> skipped, left to CI, even beside a test of its stem', () => {
		const fixture = 'scripts/test-runner/fixtures/passing-suite.fixture.ts'
		assert.deepEqual(scopedSelection({ changed: [fixture], exists: () => true }), {
			selected: [],
			skipped: [fixture],
		})
	})

	it('changed Python, template, xsd, workflow and doc paths -> all skipped, left to CI', () => {
		const changed = [
			'python/x.py',
			'templates/package.json',
			'schemas/a.xsd',
			'.github/workflows/ci.yml',
			'README.md',
		]
		assert.deepEqual(withSkippedSorted(scopedSelection({ changed, exists: () => true })), {
			selected: [],
			skipped: [...changed].sort(),
		})
	})

	it('a test file and its source both changed -> the test selected once', () => {
		assert.deepEqual(
			scopedSelection({
				changed: ['src/cli/a.ts', 'src/cli/a.test.ts', 'src/cli/a.constants.ts'],
				exists: existing('src/cli/a.ts', 'src/cli/a.test.ts', 'src/cli/a.constants.ts'),
			}),
			{ selected: ['src/cli/a.test.ts'], skipped: [] },
		)
	})

	it('test files changed in any order -> the selected files sorted', () => {
		const files = ['src/z.test.ts', 'scripts/m.test.ts', 'src/a.test.ts']
		assert.deepEqual(scopedSelection({ changed: files, exists: existing(...files) }).selected, [
			'scripts/m.test.ts',
			'src/a.test.ts',
			'src/z.test.ts',
		])
	})
})

describe('selectionFileOf', () => {
	it('a selection with files and paths left to CI -> one tests id naming the files, one left-to-ci id naming the paths, changed counted', () => {
		assert.deepEqual(
			selectionFileOf({
				base: 'b1',
				tree: 't1',
				changed: ['src/a.ts', 'python/x.py', 'README.md'],
				selection: { selected: ['src/a.test.ts'], skipped: ['python/x.py', 'README.md'] },
			}),
			{
				schema: 1,
				base: 'b1',
				tree: 't1',
				changed: 3,
				selected: [{ id: 'tests', reasons: ['src/a.test.ts'] }],
				skipped: [{ id: 'left-to-ci', reason: 'python/x.py, README.md' }],
			},
		)
	})

	it('nothing selected and nothing left to CI -> both lists empty, changed counted', () => {
		assert.deepEqual(
			selectionFileOf({
				base: 'b1',
				tree: 't1',
				changed: [],
				selection: { selected: [], skipped: [] },
			}),
			{ schema: 1, base: 'b1', tree: 't1', changed: 0, selected: [], skipped: [] },
		)
	})
})
