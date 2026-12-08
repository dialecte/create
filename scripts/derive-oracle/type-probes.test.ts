import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { emitConstantsSource } from '../../src/derive/emit-constants.ts'
import { emitTypesSource } from '../../src/derive/emit-types.ts'
import { emittedFiles } from './check-emitted.ts'
import { OUTSIDE_VALUE_PROBE } from './type-probes.constants.ts'
import { compileWithTsc, compileWithTsgo, typeCheck, typeProbesSource } from './type-probes.ts'

import type { DataTypeData, DefinitionData, TypesData } from '../../src/derive/derive.types.ts'
import type { Compiled } from './type-probes.types.ts'

/** A committed fixture's definition, as its generated file exports it. */
type Generated = { DEFINITION: DefinitionData; TYPES: TypesData }

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/definition/', import.meta.url))
/** The fixtures whose probes are judged: every committed schema, so a new fixture cannot go unprobed. */
const COMMITTED_FIXTURES = Object.keys(
	JSON.parse(readFileSync(join(FIXTURES, '..', 'committed-schemas.json'), 'utf-8')),
)
/** Generous: a probe run spawns tsc, which takes seconds on the larger fixtures. */
const PROBE_TIMEOUT_MS = 600_000

/**
 * The constants and types the emitter writes now for a fixture's committed definition: a committed file may hold an
 * older emitter's output (the constants are checked against the types), the probes judge the current one.
 */
async function derived(fixture: string): Promise<{ constants: string; types: string }> {
	const { DEFINITION, TYPES } = (await import(
		join(FIXTURES, fixture, 'definition.generated.ts')
	)) as Generated
	const { ROOT_ELEMENT } = (await import(join(FIXTURES, fixture, 'constants.generated.ts'))) as {
		ROOT_ELEMENT: string
	}
	const params = { definition: DEFINITION, types: TYPES, root: ROOT_ELEMENT }
	return { constants: emitConstantsSource(params), types: emitTypesSource(params) }
}

async function derivedTypes(fixture: string): Promise<string> {
	return (await derived(fixture)).types
}

/** `types` with `from` written as `to`: a text that is not there is no tamper. */
function replaced(params: { types: string; from: string; to: string }): string {
	const { types, from, to } = params
	assert.ok(types.includes(from), `the types hold no ${from}`)
	return types.replace(from, to)
}

/** A fixture's definition, and the constants and types derived from it, in a folder. */
async function writeFixture(params: {
	folder: string
	fixture: string
	tamper: (types: string) => string
}): Promise<void> {
	const { folder, fixture, tamper } = params
	copyFileSync(
		join(FIXTURES, fixture, 'definition.generated.ts'),
		join(folder, 'definition.generated.ts'),
	)
	const { constants, types } = await derived(fixture)
	writeFileSync(join(folder, 'constants.generated.ts'), constants)
	writeFileSync(join(folder, 'types.generated.ts'), tamper(types))
}

/** A fixture's generated files (constants and types derived) in a scratch folder; `tamper` edits the types file first. */
async function probed(params: {
	fixture: string
	tamper?: (types: string) => string
}): Promise<string> {
	const { fixture, tamper = (types) => types } = params
	const folder = mkdtempSync(join(tmpdir(), `probes-${fixture}-`))
	await writeFixture({ folder, fixture, tamper })
	return folder
}

/** The probes of a committed fixture, read with the root its constants were written for. */
async function fixtureProbes(fixture: string): Promise<string> {
	const { DEFINITION, TYPES } = (await import(
		join(FIXTURES, fixture, 'definition.generated.ts')
	)) as Generated
	const { ROOT_ELEMENT } = (await import(join(FIXTURES, fixture, 'constants.generated.ts'))) as {
		ROOT_ELEMENT: string
	}
	return typeProbesSource({ definition: DEFINITION, types: TYPES, root: ROOT_ELEMENT })
}

/** The probes of a committed fixture, written beside its generated files. */
async function writeProbes(params: { folder: string; fixture: string }): Promise<void> {
	const { folder, fixture } = params
	const probes = await fixtureProbes(fixture)
	writeFileSync(join(folder, 'probes.ts'), probes)
}

describe('type probes', { timeout: PROBE_TIMEOUT_MS }, () => {
	for (const fixture of COMMITTED_FIXTURES) {
		it(`${fixture}: the generated types accept and refuse what the definition says`, async () => {
			const folder = await probed({ fixture })
			try {
				await writeProbes({ folder, fixture: fixture })
				assert.deepEqual(typeCheck({ folders: [folder] }), [])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})
	}

	it('a required attribute the types make optional -> the probe fails', async () => {
		// AttributesA declares `aA: string`, required: made optional, the missing-attribute probe must catch it
		const folder = await probed({
			fixture: 'core-test',
			tamper: (types) => types.replace('\taA: ', '\taA?: '),
		})
		try {
			await writeProbes({ folder, fixture: 'core-test' })
			assert.deepEqual(typeCheck({ folders: [folder] }), [folder])
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a type open to any key -> the unknown-attribute probe fails', async () => {
		const folder = await probed({
			fixture: 'core-test',
			tamper: (types) =>
				types.replace(
					'export type AttributesA = {',
					'export type AttributesA = {\n\t[key: string]: string',
				),
		})
		try {
			await writeProbes({ folder, fixture: 'core-test' })
			assert.deepEqual(typeCheck({ folders: [folder] }), [folder])
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	const unionTampers: Record<string, (types: string) => string> = {
		'an abstract type given a member of its own -> the probe fails': (types) =>
			types.replace(
				'export type AttributesDD_1 =\n',
				'export type AttributesDD_1 =\n\t| { aDD_1: string }\n',
			),
		'a type of another namespace named by its local name (the old hint) -> the probe fails': (
			types,
		) => types.replace("'xsi:type': 'ext:tDD_1A'", "'xsi:type': 'tDD_1A'"),
		'a union not exclusive (a member open to the attributes of another type) -> the probe fails': (
			types,
		) => types.replace("\t'ext:cDD_2'?: string\n\tdDD_2?: undefined\n", "\t'ext:cDD_2'?: string\n"),
		'an own member open to any xsi:type -> the probe fails': (types) =>
			types.replace("'xsi:type'?: 'tDD_2'", "'xsi:type'?: string"),
	}
	for (const [name, tamper] of Object.entries(unionTampers)) {
		it(name, async () => {
			const folder = await probed({ fixture: 'core-test', tamper })
			try {
				const untampered = await derivedTypes('core-test')
				assert.notEqual(
					readFileSync(join(folder, 'types.generated.ts'), 'utf-8'),
					untampered,
					'the tamper changed nothing',
				)
				await writeProbes({ folder, fixture: 'core-test' })
				assert.deepEqual(typeCheck({ folders: [folder] }), [folder])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})
	}

	it('tsgo -> the verdicts of tsc: a fixture passes, a tampered one fails', async () => {
		const sound = await probed({ fixture: 'torture' })
		const broken = await probed({
			fixture: 'core-test',
			tamper: (types) => types.replace("'xsi:type'?: 'tDD_2'", "'xsi:type'?: string"),
		})
		try {
			await writeProbes({ folder: sound, fixture: 'torture' })
			await writeProbes({ folder: broken, fixture: 'core-test' })
			for (const compile of [compileWithTsc, compileWithTsgo]) {
				assert.deepEqual(typeCheck({ folders: [sound, broken], compile }), [broken], compile.name)
			}
		} finally {
			rmSync(sound, { recursive: true, force: true })
			rmSync(broken, { recursive: true, force: true })
		}
	})

	it('folders whose names prefix one another -> only the failing one', async () => {
		const root = mkdtempSync(join(tmpdir(), 'probes-prefix-'))
		try {
			const [ok, broken] = [join(root, '1'), join(root, '10')]
			for (const [folder, tamper] of [
				[ok, (types: string) => types],
				[broken, (types: string) => types.replace('\taA: ', '\taA?: ')],
			] as const) {
				mkdirSync(folder)
				await writeFixture({ folder, fixture: 'core-test', tamper })
				await writeProbes({ folder, fixture: 'core-test' })
			}
			assert.deepEqual(typeCheck({ folders: [ok, broken] }), [broken])
		} finally {
			rmSync(root, { recursive: true, force: true })
		}
	})

	it('a schema whose elements hold no child -> its files and probes type-check (no per-parent probe to import)', () => {
		const definition: DefinitionData = {
			Root: {
				parents: [],
				global: true,
				attributes: { sequence: ['a'], details: { a: { required: true } } },
				children: { sequence: [], details: {} },
			},
		}
		const folder = mkdtempSync(join(tmpdir(), 'probes-leaf-'))
		try {
			writeFileSync(
				join(folder, 'definition.generated.ts'),
				'export const DEFINITION = {}\nexport const TYPES = {}\n',
			)
			for (const [name, text] of Object.entries(emittedFiles({ definition, types: {} }) ?? {}))
				writeFileSync(join(folder, name), text)
			assert.deepEqual(typeCheck({ folders: [folder] }), [])
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	})

	it('a batch tsc cannot hold (it crashes) -> split until each folder is judged, only the failing one reported', () => {
		const folders = ['/f/a', '/f/b', '/f/c', '/f/d', '/f/e']
		const compiled: number[] = []
		/** Crashes on more than two folders, like tsc out of memory; reports an error in folder c. */
		function compile(batch: readonly string[]): Compiled {
			compiled.push(batch.length)
			if (batch.length > 2) return { outcome: 'crashed', output: '' }
			return batch.includes('/f/c')
				? { outcome: 'failed', output: '/f/c/probes.ts(1,1): error TS1: wrong' }
				: { outcome: 'passed', output: '' }
		}
		assert.deepEqual(typeCheck({ folders, compile }), ['/f/c'])
		assert.ok(compiled.every((size) => size <= 5))
	})
})

/** A probe's place in the probes source: whether the line above it expects a refusal. */
type ProbeFound = { readonly refused: boolean }

/** The probe of `attributes` on `target` in a probes source, `undefined` when none is written. */
function probeOf(params: {
	source: string
	target: string
	attributes: Readonly<Record<string, string>>
}): ProbeFound | undefined {
	const { source, target, attributes } = params
	const written = Object.entries(attributes)
		.map(([name, value]) => `${JSON.stringify(name)}: ${JSON.stringify(value)}`)
		.join(', ')
	const lines = source.split('\n')
	const index = lines.findIndex(
		(line) =>
			line.startsWith('export const probe') && line.endsWith(`: ${target} = { ${written} }`),
	)
	if (index === -1) return undefined
	return { refused: (lines[index - 1] ?? '').startsWith('// @ts-expect-error') }
}

describe('type probes of the value sets', { timeout: PROBE_TIMEOUT_MS }, () => {
	/** The probes of the closed-values fixture, whose attributes each hold one kind of value set. */
	async function closedValuesProbes(): Promise<string> {
		const { DEFINITION, TYPES } = (await import(
			join(FIXTURES, 'closed-values', 'definition.generated.ts')
		)) as Generated
		const { ROOT_ELEMENT } = (await import(
			join(FIXTURES, 'closed-values', 'constants.generated.ts')
		)) as { ROOT_ELEMENT: string }
		return typeProbesSource({ definition: DEFINITION, types: TYPES, root: ROOT_ELEMENT })
	}

	/** The fixture's folder with its probes; `tamper` edits the derived types first. */
	async function closedValuesFolder(tamper: (types: string) => string): Promise<string> {
		const folder = await probed({ fixture: 'closed-values', tamper })
		const probes = await closedValuesProbes()
		writeFileSync(join(folder, 'probes.ts'), probes)
		return folder
	}

	/** A tamper of the closed-values types must make the probes fail. */
	async function assertCaught(tamper: (types: string) => string): Promise<void> {
		const folder = await closedValuesFolder(tamper)
		try {
			assert.deepEqual(typeCheck({ folders: [folder] }), [folder])
		} finally {
			rmSync(folder, { recursive: true, force: true })
		}
	}

	const outside = { aString: OUTSIDE_VALUE_PROBE }

	it('the oracle -> imports neither typedAttributes, closedValues, enumerated nor the emitter', () => {
		const oracle = fileURLToPath(new URL('./', import.meta.url))
		const forbidden =
			/from\s+'[^']*(typed-attributes|emit-types)[^']*'|\b(closedValues|enumerated|typedAttributes)\b/
		const seen = new Set<string>()
		const queue = [join(oracle, 'type-probes.ts')]
		const offending: string[] = []
		while (queue.length > 0) {
			const file = queue.pop() ?? ''
			if (seen.has(file)) continue
			seen.add(file)
			const source = readFileSync(file, 'utf-8')
			// a comment may name them: only code is judged
			const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
			if (forbidden.test(code)) offending.push(file)
			for (const [, target] of code.matchAll(/from\s+'(\.\/[^']+\.ts)'/g)) {
				queue.push(join(oracle, target ?? ''))
			}
		}
		assert.deepEqual(offending, [])
		assert.ok(seen.size >= 2, 'the oracle modules were not followed')
	})

	it('a closed attribute -> a probe accepting each literal of its set', async () => {
		const source = await closedValuesProbes()
		const target = 'AttributesMap["EnumString"]'
		assert.deepEqual(probeOf({ source, target, attributes: { aString: 'red' } }), {
			refused: false,
		})
		assert.deepEqual(probeOf({ source, target, attributes: { aString: 'green' } }), {
			refused: false,
		})
	})

	it('a closed attribute -> a probe refusing a value outside its set', async () => {
		const source = await closedValuesProbes()
		assert.deepEqual(
			probeOf({ source, target: 'AttributesMap["EnumString"]', attributes: outside }),
			{
				refused: true,
			},
		)
	})

	it('a closed union attribute -> every literal of the union accepted, a value outside refused', async () => {
		const source = await closedValuesProbes()
		const target = 'AttributesMap["Union"]'
		for (const aUnion of ['red', 'green', 'blue']) {
			assert.deepEqual(probeOf({ source, target, attributes: { aUnion } }), { refused: false })
		}
		assert.deepEqual(probeOf({ source, target, attributes: { aUnion: OUTSIDE_VALUE_PROBE } }), {
			refused: true,
		})
	})

	it('a fixed attribute -> its literal accepted, a value outside refused', async () => {
		const source = await closedValuesProbes()
		const target = 'AttributesMap["FixedString"]'
		assert.deepEqual(probeOf({ source, target, attributes: { aFixedString: 'green' } }), {
			refused: false,
		})
		assert.deepEqual(
			probeOf({ source, target, attributes: { aFixedString: OUTSIDE_VALUE_PROBE } }),
			{ refused: true },
		)
	})

	it('an open attribute with hints -> a probe accepting any string, the outside value included', async () => {
		const source = await closedValuesProbes()
		assert.deepEqual(
			probeOf({
				source,
				target: 'AttributesMap["EnumInteger"]',
				attributes: { aInteger: OUTSIDE_VALUE_PROBE },
			}),
			{ refused: false },
		)
	})

	it('an attribute a wildcard opens on a declaration that does not declare it -> any string accepted there', async () => {
		const source = await closedValuesProbes()
		assert.deepEqual(
			probeOf({
				source,
				target: 'AttributesMap["WildFixed"]',
				attributes: { mode: OUTSIDE_VALUE_PROBE },
			}),
			{ refused: false },
		)
	})

	it('an attribute a wildcard on its own declaration leaves closed -> a value outside refused', async () => {
		const source = await closedValuesProbes()
		assert.deepEqual(
			probeOf({
				source,
				target: 'AttributesMap["WildOnDeclaring"]',
				attributes: { mode: OUTSIDE_VALUE_PROBE },
			}),
			{ refused: true },
		)
	})

	it('a tag declared several ways, every declaration closed -> its set closed on the tag and under each parent', async () => {
		const source = await closedValuesProbes()
		for (const target of [
			'AttributesMap["AllClosed"]',
			'AttributesByParent["PartOne"]["AllClosed"]',
			'AttributesByParent["PartTwo"]["AllClosed"]',
		]) {
			assert.deepEqual(probeOf({ source, target, attributes: { mode: OUTSIDE_VALUE_PROBE } }), {
				refused: true,
			})
		}
		assert.deepEqual(
			probeOf({ source, target: 'AttributesMap["AllClosed"]', attributes: { mode: 'amber' } }),
			{ refused: false },
		)
	})

	it('a closed attribute printed open -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "aString?: 'red' | 'green'\n",
				to: "aString?: 'red' | 'green' | (string & {})\n",
			}),
		)
	})

	it('an open attribute printed closed -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "aInteger?: '1' | '2' | (string & {})\n",
				to: "aInteger?: '1' | '2'\n",
			}),
		)
	})

	it('a literal dropped from a closed attribute -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({ types, from: "aString?: 'red' | 'green'\n", to: "aString?: 'red'\n" }),
		)
	})

	it('a literal added to a closed attribute -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "aString?: 'red' | 'green'\n",
				to: "aString?: 'red' | 'green' | 'purple'\n",
			}),
		)
	})

	it('a set closed on a tag declared several ways printed open -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "export type AttributesAllClosed = {\n\tmode?: 'red' | 'green' | 'amber' | 'blue'\n",
				to: "export type AttributesAllClosed = {\n\tmode?: 'red' | 'green' | 'amber' | 'blue' | (string & {})\n",
			}),
		)
	})

	it('a set a wildcard opens printed closed -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "export type AttributesWildUntyped = {\n\tmode?: 'red' | 'green' | 'blue' | (string & {})\n",
				to: "export type AttributesWildUntyped = {\n\tmode?: 'red' | 'green' | 'blue'\n",
			}),
		)
	})

	it('a fixed value a wildcard opens printed as its literal alone -> the probes fail', async () => {
		await assertCaught((types) =>
			replaced({
				types,
				from: "export type AttributesWildFixed = {\n\tmode?: 'F' | (string & {})\n",
				to: "export type AttributesWildFixed = {\n\tmode?: 'F'\n",
			}),
		)
	})
})

describe(
	'type probes of the value sets, written in a definition',
	{ timeout: PROBE_TIMEOUT_MS },
	() => {
		const NAMESPACE = { prefix: '', uri: 'urn:probe' }
		const NO_CONTENT = { sequence: [], details: {} }
		function choices(...enumeration: string[]): DataTypeData {
			return { builtin: 'token', facets: { enumeration } }
		}

		/**
		 * A root holding `Shape`, which may name `tSub`: one member closed, one string. `required`: the root's attribute
		 * and the member's are required (a probe must then write a value of their sets); otherwise optional, so a tamper
		 * is judged by the closedness probes alone.
		 */
		function definitionOf(required: boolean): { definition: DefinitionData; types: TypesData } {
			const requiredFlag = required ? { required: true as const } : {}
			return {
				definition: {
					Root: {
						namespace: NAMESPACE,
						global: true,
						parents: [],
						attributes: {
							sequence: ['kind'],
							details: { kind: { ...requiredFlag, type: choices('a', 'b') } },
						},
						children: { sequence: ['Shape'], details: {} },
					},
					Shape: {
						namespace: NAMESPACE,
						parents: ['Root'],
						attributes: { sequence: ['mode'], details: { mode: { type: choices('a', 'b') } } },
						children: NO_CONTENT,
						type: '{urn:probe}tShape',
						variants: ['{urn:probe}tSub'],
					},
				},
				types: {
					'{urn:probe}tSub': {
						attributes: {
							sequence: ['mode', 'need'],
							details: {
								// open with hints: a union with a member that is no enumeration
								mode: { type: { union: [choices('a', 'b'), { builtin: 'string' }] } },
								need: { ...requiredFlag, type: choices('c', 'd') },
							},
						},
						children: NO_CONTENT,
					},
				},
			}
		}

		/** The files and probes written for the definition, `tamper` editing the types; the failing folders. */
		function failing(params: { required: boolean; tamper: (typesFile: string) => string }): {
			folder: string
			folders: string[]
		} {
			const { required, tamper } = params
			const folder = mkdtempSync(join(tmpdir(), 'probes-memory-'))
			const files = emittedFiles(definitionOf(required)) ?? {}
			for (const [name, text] of Object.entries(files)) {
				writeFileSync(join(folder, name), name === 'types.generated.ts' ? tamper(text) : text)
			}
			writeFileSync(join(folder, 'definition.generated.ts'), 'export const DEFINITION = {}\n')
			return { folder, folders: typeCheck({ folders: [folder] }) }
		}

		it('a required closed attribute, on a tag and on an xsi:type member -> each probed with a value of its set', () => {
			const { folder, folders } = failing({ required: true, tamper: (text) => text })
			try {
				const probes = readFileSync(join(folder, 'probes.ts'), 'utf-8')
				assert.ok(
					/"kind": "(a|b)"/.test(probes),
					'no probe gives the tag attribute a value of its set',
				)
				assert.ok(
					/"need": "(c|d)"/.test(probes),
					'no probe gives the member attribute a value of its set',
				)
				assert.deepEqual(folders, [])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})

		it('a union on xsi:type with a closed member -> a literal added to the closed member fails the probes', () => {
			const { folder, folders } = failing({
				required: false,
				tamper: (text) =>
					replaced({
						types: text,
						from: "'xsi:type'?: 'tShape'\n\tmode?: 'a' | 'b'\n",
						to: "'xsi:type'?: 'tShape'\n\tmode?: 'a' | 'b' | 'z'\n",
					}),
			})
			try {
				assert.deepEqual(folders, [folder])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})

		it('a union on xsi:type whose tSub member holds an open attribute with hints -> tSub printed closed fails the probes', () => {
			const { folder, folders } = failing({
				required: false,
				tamper: (text) =>
					replaced({
						types: text,
						from: "'xsi:type': 'tSub'\n\tmode?: 'a' | 'b' | (string & {})\n",
						to: "'xsi:type': 'tSub'\n\tmode?: 'a' | 'b'\n",
					}),
			})
			try {
				assert.deepEqual(folders, [folder])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})

		it('a union on xsi:type with a closed member -> the closed member printed open fails the probes', () => {
			const { folder, folders } = failing({
				required: false,
				tamper: (text) =>
					replaced({
						types: text,
						from: "'xsi:type'?: 'tShape'\n\tmode?: 'a' | 'b'\n",
						to: "'xsi:type'?: 'tShape'\n\tmode?: 'a' | 'b' | (string & {})\n",
					}),
			})
			try {
				assert.deepEqual(folders, [folder])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})

		it('a union on xsi:type with a closed member -> a literal dropped from the closed tSub member fails the probes', () => {
			const { folder, folders } = failing({
				required: false,
				tamper: (text) => replaced({ types: text, from: "need?: 'c' | 'd'", to: "need?: 'c'" }),
			})
			try {
				assert.deepEqual(folders, [folder])
			} finally {
				rmSync(folder, { recursive: true, force: true })
			}
		})
	},
)
