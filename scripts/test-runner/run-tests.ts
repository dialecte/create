/**
 * `node scripts/test-runner/run-tests.ts all|fast|full|files <path>...|scoped [<path>...] [--no-file-parallelism]`:
 * create's TypeScript tests under `node --test`, failing on every failure node reports. Node 24 prints a suite whose
 * `describe` callback throws as failing, then exits 0 with `# fail 0`; the TAP stream still says `not ok`, so this
 * runner reads it.
 * - `all`: every test of `src` and `scripts` (`npm run test:ts`);
 * - `fast` / `full`: the derive and oracle tests the TypeScript mutation gate runs on a mutant - `fast` without the
 *   two `tsc --strict` suites, `full` with them;
 * - `files`: the paths given;
 * - `scoped`: the gate's scoped step - the tests the changed paths touch, the selection written at
 *   `DIALECTE_GATE_SELECTION`; without the gate, everything; file words replace the files to run, and
 *   `--no-file-parallelism` runs them one at a time.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GATE_ENV } from './scoped-selection.constants.ts'
import { filesOf, scopedRunOf } from './test-files.ts'

function main(): number {
	const [mode = '', ...words] = process.argv.slice(2)
	const environment = process.env
	const root = process.cwd()
	if (mode !== 'scoped')
		return runNodeTest({
			files: filesOf({ mode, paths: words, environment, root }),
			nodeOptions: [],
		})
	const run = scopedRunOf({ words, environment, root })
	const selectionPath = environment[GATE_ENV.selection]
	if (run.selection !== undefined && selectionPath !== undefined)
		writeFileSync(selectionPath, `${JSON.stringify(run.selection, null, '\t')}\n`)
	if (run.files.length === 0) {
		process.stdout.write(
			`run-tests: nothing selected (${run.selection?.changed ?? 0} paths changed, left to CI)\n`,
		)
		return 0
	}
	return runNodeTest({ files: run.files, nodeOptions: run.nodeOptions })
}

function runNodeTest(params: { files: readonly string[]; nodeOptions: readonly string[] }): number {
	const { files, nodeOptions } = params
	const scratch = mkdtempSync(join(tmpdir(), 'run-tests-'))
	const tap = join(scratch, 'report.tap')
	try {
		// the readable report for people, the TAP one for the verdict
		const run = spawnSync(
			'node',
			[
				'--test',
				...nodeOptions,
				'--test-reporter=spec',
				'--test-reporter-destination=stdout',
				'--test-reporter=tap',
				`--test-reporter-destination=${tap}`,
				...files,
			],
			// a run of its own, even started from inside a test: no parent test context
			{ cwd: process.cwd(), stdio: 'inherit', env: withoutTestContext() },
		)
		const notOk = readFileSync(tap, 'utf-8')
			.split('\n')
			.filter((line) => /^\s*not ok\b/.test(line))
		if (notOk.length > 0 && run.status === 0) {
			process.stderr.write(
				`run-tests: node reported success, its TAP says otherwise:\n${notOk.join('\n')}\n`,
			)
		}
		return notOk.length > 0 ? 1 : (run.status ?? 1)
	} finally {
		rmSync(scratch, { recursive: true, force: true })
	}
}

function withoutTestContext(): NodeJS.ProcessEnv {
	const { NODE_TEST_CONTEXT: _parent, ...env } = process.env
	return env
}

process.exit(main())
