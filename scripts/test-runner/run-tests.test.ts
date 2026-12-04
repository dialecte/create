import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const RUNNER = fileURLToPath(new URL('./run-tests.ts', import.meta.url))
/** A fixture suite of this folder, by file name. */
function fixture(name: string): string {
	return fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
}

describe('run-tests', () => {
	it('a suite that throws while it is built -> the run fails (node --test alone exits 0)', () => {
		const run = spawnSync('node', [RUNNER, 'files', fixture('broken-suite.fixture.ts')], {
			encoding: 'utf-8',
		})
		assert.notEqual(run.status, 0)
	})

	it('passing suites -> the run passes', () => {
		const run = spawnSync('node', [RUNNER, 'files', fixture('passing-suite.fixture.ts')], {
			encoding: 'utf-8',
		})
		assert.equal(run.status, 0)
	})
})

describe('run-tests scoped', () => {
	// a package made at test time: nothing committed gains a test that exists only for the runner's tests
	let tree = ''
	let scratch = ''

	before(() => {
		tree = mkdtempSync(join(tmpdir(), 'run-tests-tree-'))
		scratch = mkdtempSync(join(tmpdir(), 'run-tests-gate-'))
		mkdirSync(join(tree, 'src'))
		mkdirSync(join(tree, 'python'))
		writeFileSync(join(tree, 'src/a.ts'), 'export const a = 1\n')
		writeFileSync(
			join(tree, 'src/a.test.ts'),
			"import { it } from 'node:test'\nit('a passes', () => {})\n",
		)
		writeFileSync(join(tree, 'python/x.py'), 'x = 1\n')
		writeFileSync(join(tree, 'package.json'), '{"type":"module"}\n')
	})

	after(() => {
		rmSync(tree, { recursive: true, force: true })
		rmSync(scratch, { recursive: true, force: true })
	})

	/** The runner's `scoped` run on the fixture tree, under a gate of its own whose changed file names the paths. */
	function scopedRun(name: string, changed: readonly string[]) {
		const changedFile = join(scratch, `${name}.changed`)
		const selectionFile = join(scratch, `${name}.selection.json`)
		writeFileSync(changedFile, changed.map((path) => `${path}\0`).join(''))
		// never the gate's own variables (a gate --fast running this test) nor a parent test context
		const inherited = Object.fromEntries(
			Object.entries(process.env).filter(
				([key]) => !key.startsWith('DIALECTE_GATE_') && key !== 'NODE_TEST_CONTEXT',
			),
		)
		const run = spawnSync('node', [RUNNER, 'scoped'], {
			cwd: tree,
			encoding: 'utf-8',
			env: {
				...inherited,
				DIALECTE_GATE_BASE: 'base-sha',
				DIALECTE_GATE_TREE: 'tree-sha',
				DIALECTE_GATE_CHANGED: changedFile,
				DIALECTE_GATE_SELECTION: selectionFile,
			},
		})
		return { run, selectionFile }
	}

	it('a changed source beside its test and a changed Python file -> the test runs and passes, the selection written', () => {
		const { run, selectionFile } = scopedRun('touched', ['src/a.ts', 'python/x.py'])
		assert.equal(run.status, 0, `${run.stdout}${run.stderr}`)
		assert.ok(existsSync(selectionFile), 'the selection file is written')
		const selection = JSON.parse(readFileSync(selectionFile, 'utf-8'))
		assert.deepEqual(
			{
				schema: selection.schema,
				base: selection.base,
				tree: selection.tree,
				changed: selection.changed,
				reasons: selection.selected[0]?.reasons,
			},
			{
				schema: 1,
				base: 'base-sha',
				tree: 'tree-sha',
				changed: 2,
				reasons: ['src/a.test.ts'],
			},
		)
		assert.deepEqual(selection.skipped, [{ id: 'left-to-ci', reason: 'python/x.py' }])
		assert.match(run.stdout, /ℹ pass 1\b/)
	})

	it('only a changed Python file -> exit 0, the selection with nothing selected, no test run', () => {
		const { run, selectionFile } = scopedRun('empty', ['python/x.py'])
		assert.equal(run.status, 0, `${run.stdout}${run.stderr}`)
		assert.ok(existsSync(selectionFile), 'the selection file is written')
		const selection = JSON.parse(readFileSync(selectionFile, 'utf-8'))
		assert.deepEqual(
			{ selected: selection.selected, changed: selection.changed },
			{ selected: [], changed: 1 },
		)
		assert.doesNotMatch(run.stdout, /ℹ tests \d/)
	})
})
