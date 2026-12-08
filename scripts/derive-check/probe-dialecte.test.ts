import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { emitConstantsSource } from '../../src/derive/emit-constants.ts'
import { emitTypesSource } from '../../src/derive/emit-types.ts'
import { OUTSIDE_VALUE_PROBE } from '../derive-oracle/type-probes.constants.ts'
import { typeProbesSource } from '../derive-oracle/type-probes.ts'
import { diagnosticsOf, failingProbes, probeDialecte } from './probe-dialecte.ts'

import type { DefinitionData, TypesData } from '../../src/derive/derive.types.ts'

type Generated = { DEFINITION: DefinitionData; TYPES: TypesData }

const CREATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FIXTURES = join(CREATE_ROOT, 'test/fixtures/definition')
const DERIVE_CHECK = join(CREATE_ROOT, 'scripts/derive-check/derive-check.ts')
/** The fixtures whose committed files are probed: every committed schema. */
const COMMITTED_FIXTURES = Object.keys(
	JSON.parse(readFileSync(join(CREATE_ROOT, 'test/fixtures/committed-schemas.json'), 'utf-8')),
)
/** Generous: a probe run spawns tsc, which takes seconds on the larger fixtures. */
const PROBE_TIMEOUT_MS = 600_000

/**
 * A fixture's definition with the constants and types the emitter writes for it now, formatted the way the fixture
 * is (its own formatter configuration): the files of a dialecte whose committed output is in step with its
 * definition - a committed fixture file may hold an older emitter's output until it is regenerated.
 */
async function writeDialecte(params: {
	folder: string
	fixture: string
	tamper?: (types: string) => string
}): Promise<void> {
	const { folder, fixture, tamper = (types) => types } = params
	const source = join(FIXTURES, fixture)
	const { DEFINITION, TYPES } = (await import(join(source, 'definition.generated.ts'))) as Generated
	const { ROOT_ELEMENT } = (await import(join(source, 'constants.generated.ts'))) as {
		ROOT_ELEMENT: string
	}
	const params2 = { definition: DEFINITION, types: TYPES, root: ROOT_ELEMENT }
	copyFileSync(join(source, '.oxfmtrc.json'), join(folder, '.oxfmtrc.json'))
	copyFileSync(join(source, 'definition.generated.ts'), join(folder, 'definition.generated.ts'))
	writeFileSync(join(folder, 'constants.generated.ts'), emitConstantsSource(params2))
	writeFileSync(join(folder, 'types.generated.ts'), emitTypesSource(params2))
	const run = spawnSync(
		join(CREATE_ROOT, 'node_modules', '.bin', 'oxfmt'),
		['constants.generated.ts', 'types.generated.ts'],
		{ cwd: folder, encoding: 'utf-8' },
	)
	assert.equal(run.status, 0, run.stderr)
	writeFileSync(
		join(folder, 'types.generated.ts'),
		tamper(readFileSync(join(folder, 'types.generated.ts'), 'utf-8')),
	)
}

/** `types` with `from` written as `to`: a text that is not there is no tamper. */
function replaced(params: { types: string; from: string; to: string }): string {
	const { types, from, to } = params
	assert.ok(types.includes(from), `the types hold no ${from}`)
	return types.replace(from, to)
}

/** Every file of a folder by name, with its content. */
function contentsOf(folder: string): Record<string, string> {
	return Object.fromEntries(
		readdirSync(folder)
			.sort()
			.map((name) => [name, readFileSync(join(folder, name), 'utf-8')]),
	)
}

/** The 1-based lines of every probe of `attribute` set to the outside value in the probes the oracle writes for a fixture. */
async function outsideProbeLines(params: {
	fixture: string
	attribute: string
}): Promise<number[]> {
	const { fixture, attribute } = params
	const source = join(FIXTURES, fixture)
	const { DEFINITION, TYPES } = (await import(join(source, 'definition.generated.ts'))) as Generated
	const { ROOT_ELEMENT } = (await import(join(source, 'constants.generated.ts'))) as {
		ROOT_ELEMENT: string
	}
	const lines = typeProbesSource({
		definition: DEFINITION,
		types: TYPES,
		root: ROOT_ELEMENT,
	}).split('\n')
	const written = `${JSON.stringify(attribute)}: ${JSON.stringify(OUTSIDE_VALUE_PROBE)}`
	const found = lines.flatMap((line, index) =>
		line.startsWith('export const probe') && line.includes(written) ? [index + 1] : [],
	)
	assert.ok(found.length > 0, `no probe writes ${written}`)
	return found
}

describe('probeDialecte', { timeout: PROBE_TIMEOUT_MS }, () => {
	for (const fixture of COMMITTED_FIXTURES) {
		it(`${fixture}: a copy of its definition with freshly emitted files -> no failing probe`, async () => {
			const folder = mkdtempSync(join(tmpdir(), `probe-dialecte-${fixture}-`))
			try {
				await writeDialecte({ folder, fixture })
				assert.deepEqual(probeDialecte({ folder }), [])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})
	}

	it('the dialecte folder -> read only: every file holds the same content after the probe, and no file is added', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-readonly-'))
		try {
			await writeDialecte({ folder, fixture: 'closed-values' })
			const before = contentsOf(folder)
			assert.deepEqual(probeDialecte({ folder }), [])
			assert.deepEqual(contentsOf(folder), before)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a closed attribute the types file opens -> its probes returned as failing, each by its own declaration line', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-opened-'))
		try {
			await writeDialecte({
				folder,
				fixture: 'closed-values',
				tamper: (types) =>
					replaced({
						types,
						from: "aString?: 'red' | 'green'\n",
						to: "aString?: 'red' | 'green' | (string & {})\n",
					}),
			})
			// the refused probe's unused `@ts-expect-error` is reported on the comment line above it: it maps to the probe
			const outside = `"aString": ${JSON.stringify(OUTSIDE_VALUE_PROBE)}`
			const lines = await outsideProbeLines({ fixture: 'closed-values', attribute: 'aString' })
			assert.deepEqual(
				probeDialecte({ folder })
					.filter(({ probe }) => probe.includes(outside))
					.map((failing) => ({
						line: failing.line,
						declaration: failing.probe.startsWith('export const probe'),
					})),
				lines.map((line) => ({ line, declaration: true })),
				'each outside-value probe of aString is reported once, on its own line (not the comment line above it)',
			)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a literal the types file adds to a closed attribute -> its probes returned as failing', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-added-'))
		try {
			await writeDialecte({
				folder,
				fixture: 'closed-values',
				tamper: (types) =>
					replaced({
						types,
						from: "aString?: 'red' | 'green'\n",
						to: "aString?: 'red' | 'green' | 'purple'\n",
					}),
			})
			assert.ok(
				probeDialecte({ folder }).some(({ probe }) => probe.includes('"aString"')),
				'no failing probe of aString',
			)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a literal the types file drops from a closed attribute -> its probe returned as failing', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-dropped-'))
		try {
			await writeDialecte({
				folder,
				fixture: 'closed-values',
				tamper: (types) =>
					replaced({ types, from: "aString?: 'red' | 'green'\n", to: "aString?: 'red'\n" }),
			})
			assert.ok(
				probeDialecte({ folder }).some(({ probe }) => probe.includes('"aString": "green"')),
				'no failing probe of aString: green',
			)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a committed types file that does not compile -> a failing entry at line 0 naming the file', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-broken-'))
		try {
			await writeDialecte({
				folder,
				fixture: 'closed-values',
				tamper: (types) => `${types}\nexport const broken: number = 'not a number'\n`,
			})
			assert.ok(
				probeDialecte({ folder }).some(
					({ line, probe }) => line === 0 && probe.startsWith('types.generated.ts('),
				),
				'no failing entry at line 0 names types.generated.ts',
			)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('an open attribute the types file closes -> its probes returned as failing', async () => {
		const folder = mkdtempSync(join(tmpdir(), 'probe-dialecte-closed-'))
		try {
			await writeDialecte({
				folder,
				fixture: 'closed-values',
				tamper: (types) =>
					replaced({
						types,
						from: "aInteger?: '1' | '2' | (string & {})\n",
						to: "aInteger?: '1' | '2'\n",
					}),
			})
			assert.ok(
				probeDialecte({ folder }).some(({ probe }) => probe.includes('"aInteger"')),
				'no failing probe of aInteger',
			)
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})
})

describe('derive-check probes each dialecte', { timeout: PROBE_TIMEOUT_MS }, () => {
	/** `derive-check` on the core test dialecte of a scratch workspace holding a copy of the fixture. */
	async function deriveCheck(tamper: (types: string) => string): Promise<{
		status: number | null
		stdout: string
	}> {
		const workspace = mkdtempSync(join(tmpdir(), 'derive-check-probes-'))
		try {
			const folder = join(workspace, 'core', 'src', 'test', 'generated')
			mkdirSync(folder, { recursive: true })
			await writeDialecte({ folder, fixture: 'core-test', tamper })
			copyFileSync(join(folder, '.oxfmtrc.json'), join(workspace, 'core', '.oxfmtrc.json'))
			const run = spawnSync('node', [DERIVE_CHECK, 'core-test'], {
				encoding: 'utf-8',
				env: { ...process.env, DIALECTE_ROOT: workspace },
			})
			return { status: run.status, stdout: run.stdout }
		} finally {
			rmSync(workspace, { recursive: true, force: true })
		}
	}

	/** The failing count of the `core-test probes: <n> failing` line; `undefined` when there is no such line. */
	function failingCount(stdout: string): number | undefined {
		const found = /^core-test probes: (\d+) failing$/m.exec(stdout)
		return found?.[1] === undefined ? undefined : Number(found[1])
	}

	it('a dialecte whose committed files agree with its definition -> `core-test probes: 0 failing`, exit 0', async () => {
		const { status, stdout } = await deriveCheck((types) => types)
		assert.deepEqual([status, failingCount(stdout)], [0, 0], stdout)
	})

	it('a dialecte whose types file a probe refuses -> `core-test probes: <n> failing`, n at least 1, each failing probe listed as `    line <n>: <probe>`, exit 1', async () => {
		const { status, stdout } = await deriveCheck((types) =>
			replaced({
				types,
				from: "\tbA?: 'x' | 'y' | 'z'\n",
				to: "\tbA?: 'x' | 'y' | 'z' | (string & {})\n",
			}),
		)
		const count = failingCount(stdout)
		assert.ok((count ?? 0) >= 1, stdout)
		// the outside-value probe of the opened attribute, with the element's required attribute
		assert.ok(/^ {4}line \d+: export const probe\d+: .*"aA".*"bA"/m.test(stdout), stdout)
		assert.equal(status, 1)
	})
})

describe('tsc output -> failing entries', () => {
	/** The probes source of a compile: line 2 is a probe, line 1 the comment above it. */
	const PROBES = ['// @ts-expect-error', 'export const probe1 = 1', 'export const probe2 = 2']

	/** The failing entries of a whole tsc output over `PROBES`. */
	function entriesOf(output: string) {
		return failingProbes({ diagnostics: diagnosticsOf({ output }), lines: PROBES })
	}

	it('a failed compile whose only line is a diagnostic no file carries -> an entry at line 0 naming it', () => {
		const entries = entriesOf("error TS2318: Cannot find global type 'Array'.\n")
		assert.ok(
			entries.some(({ line, message }) => line === 0 && message.includes('TS2318')),
			JSON.stringify(entries),
		)
	})

	it('a failed output with one located probe diagnostic and one that no file carries -> both reported', () => {
		const entries = entriesOf(
			[
				"/tmp/scratch/probes.ts(2,14): error TS2322: Type 'number' is not assignable to type 'string'.",
				"error TS2318: Cannot find global type 'Array'.",
				'',
			].join('\n'),
		)
		assert.ok(
			entries.some(({ line, message }) => line === 2 && message.includes('TS2322')),
			`the located probe is missing: ${JSON.stringify(entries)}`,
		)
		assert.ok(
			entries.some(({ line, message }) => line === 0 && message.includes('TS2318')),
			`the diagnostic no file carries is missing: ${JSON.stringify(entries)}`,
		)
	})
})
