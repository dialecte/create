import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { deriveRoot } from './derive-root.ts'
import { emitConstantsSource } from './emit-constants.ts'
import { emitTypesSource } from './emit-types.ts'

// The tags of `closed-values.xsd` declared several ways (the same tag under PartOne, PartTwo and
// PartThree, each declaring it differently): the definition committed for it is derived into types
// and constants, and the line written for an attribute inside the type of its tag (or of its tag under
// one parent) is read back. A closed type prints its literals alone; open hints print them followed by
// `(string & {})`; anything else prints `string`.
const CREATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FOLDER = join(CREATE_ROOT, 'test/fixtures/definition/closed-values')

const { DEFINITION, TYPES } = await import(
	pathToFileURL(join(FOLDER, 'definition.generated.ts')).href
)
const root = deriveRoot({ definition: DEFINITION })
const typesSource = emitTypesSource({ definition: DEFINITION, types: TYPES, root })
const constantsSource = emitConstantsSource({ definition: DEFINITION, types: TYPES, root })

/** The type an attribute is written as inside the named exported type: the text after its key on its line. */
function lineIn(params: { typeName: string; attribute: string }): string {
	const { typeName, attribute } = params
	const lines = typesSource.split('\n')
	const start = lines.indexOf(`export type ${typeName} = {`)
	assert.notEqual(start, -1, `${typeName}: no such type`)
	const end = lines.indexOf('}', start)
	const found = lines
		.slice(start + 1, end)
		.map((line) => line.trim())
		.filter((line) => line.startsWith(`${attribute}?: `) || line.startsWith(`${attribute}: `))
	assert.equal(
		found.length,
		1,
		`${typeName}.${attribute}: expected one line, found ${found.length}`,
	)
	const line = found[0] ?? ''
	return line.slice(line.indexOf(': ') + 2)
}

/** The wildcard of the declaration of a tag that does not declare the attribute. */
function wildcardWithout(params: { tag: string; attribute: string }): unknown {
	const { tag, attribute } = params
	const found = Object.values<{ attributes: { sequence: string[]; any?: unknown } }>(
		DEFINITION[tag].declarations,
	).filter((declaration) => !declaration.attributes.sequence.includes(attribute))
	assert.equal(found.length, 1, `${tag}: expected one declaration without ${attribute}`)
	return found[0]?.attributes.any
}

const OPEN = '(string & {})'
// the wildcard `##any` as the definition records it
const ANY = { notNamespace: [], processContents: 'lax' }
// deriving the whole fixture happens at import; a case itself is quick, this only keeps a slow machine from cutting one
const TEST_TIMEOUT_MS = 60_000

describe(
	'an attribute of a tag declared several ways whose tag level types no value of it',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('every declaration carrying it closed (enumerations, one fixed) -> closed union of their values', () => {
			assert.equal(
				lineIn({ typeName: 'AttributesAllClosed', attribute: 'mode' }),
				"'red' | 'green' | 'amber' | 'blue'",
			)
		})
		it('one declaration carrying it untyped -> open hints', () => {
			assert.equal(
				lineIn({ typeName: 'AttributesOneUntyped', attribute: 'mode' }),
				`'red' | 'green' | ${OPEN}`,
			)
		})
		it('one declaration carrying it with an integer enumeration -> open hints', () => {
			assert.equal(
				lineIn({ typeName: 'AttributesOneInteger', attribute: 'mode' }),
				`'red' | 'green' | '1' | '2' | ${OPEN}`,
			)
		})
		it('a declaration without it and without a wildcard -> ignored: closed union of the others', () => {
			assert.equal(
				lineIn({ typeName: 'AttributesAbsent', attribute: 'mode' }),
				"'red' | 'green' | 'blue'",
			)
		})
		it('a ##any wildcard on a declaration that declares it, the others closed -> closed', () => {
			assert.deepEqual(
				Object.values<{ attributes: { any?: unknown } }>(
					DEFINITION.WildOnDeclaring.declarations,
				).map((declaration) => declaration.attributes.any),
				[ANY, undefined],
			)
			assert.equal(
				lineIn({ typeName: 'AttributesWildOnDeclaring', attribute: 'mode' }),
				"'red' | 'green' | 'blue'",
			)
		})
	},
)

describe(
	'an attribute of a tag declared several ways whose tag level types it',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('the tag level typing it -> its own type, unchanged', () => {
			assert.equal(lineIn({ typeName: 'AttributesTagTyped', attribute: 'mode' }), "'red' | 'green'")
		})
		it('an untyped attribute on the one declaration carrying it -> unchanged: string', () => {
			assert.equal(lineIn({ typeName: 'AttributesTagTyped', attribute: 'extra' }), 'string')
		})
		it('an attribute no declaration differs on -> no per-parent type of its own', () => {
			assert.ok(!typesSource.includes('AttributesTagTypedInPartTwo'))
		})
		it('a tag declared once with a ##any wildcard and an enumerated attribute -> stays closed', () => {
			assert.equal(lineIn({ typeName: 'AttributesOnce', attribute: 'mode' }), "'red' | 'green'")
		})
		it('every declaration carrying it fixed to the empty value -> unchanged: string', () => {
			assert.deepEqual(DEFINITION.FixedEmptyMany.attributes.details.mode, { fixed: '' })
			assert.equal(lineIn({ typeName: 'AttributesFixedEmptyMany', attribute: 'mode' }), 'string')
		})
		it('one declaration fixing it to the empty value, another to a value -> that value as hint, open', () => {
			const fixeds = Object.values<{ attributes: { details: { mode: unknown } } }>(
				DEFINITION.FixedMixed.declarations,
			).map((declaration) => declaration.attributes.details.mode)
			assert.deepEqual(DEFINITION.FixedMixed.attributes.details.mode, {})
			assert.deepEqual(fixeds, [{ fixed: '' }, { fixed: 'v' }])
			assert.equal(lineIn({ typeName: 'AttributesFixedMixed', attribute: 'mode' }), `'v' | ${OPEN}`)
		})
	},
)

describe(
	'a declaration without the attribute whose wildcard admits it, the tag level leaving it untyped',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('a ##any wildcard -> open hints', () => {
			assert.deepEqual(DEFINITION.WildUntyped.attributes.details.mode, {})
			assert.deepEqual(wildcardWithout({ tag: 'WildUntyped', attribute: 'mode' }), ANY)
			assert.equal(
				lineIn({ typeName: 'AttributesWildUntyped', attribute: 'mode' }),
				`'red' | 'green' | 'blue' | ${OPEN}`,
			)
		})
	},
)

describe(
	'a declaration without the attribute whose ##any wildcard admits it, the tag level typing it with an enumeration',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('the tag level type -> open hints', () => {
			assert.deepEqual(DEFINITION.WildTyped.attributes.details.mode, {
				type: { builtin: 'string', facets: { enumeration: ['red', 'green'] } },
			})
			assert.deepEqual(wildcardWithout({ tag: 'WildTyped', attribute: 'mode' }), ANY)
			assert.equal(
				lineIn({ typeName: 'AttributesWildTyped', attribute: 'mode' }),
				`'red' | 'green' | ${OPEN}`,
			)
		})
		it('the declaration carrying it gets a per-parent type of its own, closed', () => {
			assert.equal(
				lineIn({ typeName: 'AttributesWildTypedInPartOne', attribute: 'mode' }),
				"'red' | 'green'",
			)
		})
		it('the declaration carrying it gets its own entry in the by-parent constants', () => {
			assert.ok(
				constantsSource.includes(
					"WildTyped: { mode: '' as string } as AttributesWildTypedInPartOne,",
				),
			)
		})
	},
)

describe(
	'a declaration without the attribute whose ##any wildcard admits it, the tag level fixing it',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('the tag level type -> its fixed literal open to others', () => {
			assert.deepEqual(DEFINITION.WildFixed.attributes.details.mode, { fixed: 'F' })
			assert.deepEqual(wildcardWithout({ tag: 'WildFixed', attribute: 'mode' }), ANY)
			assert.equal(lineIn({ typeName: 'AttributesWildFixed', attribute: 'mode' }), `'F' | ${OPEN}`)
		})
		it('the declaration carrying it gets a per-parent type of its own, its fixed literal', () => {
			assert.equal(lineIn({ typeName: 'AttributesWildFixedInPartOne', attribute: 'mode' }), "'F'")
		})
		it('the declaration carrying it gets its own entry in the by-parent constants', () => {
			assert.ok(
				constantsSource.includes(
					"WildFixed: { mode: '' as string } as AttributesWildFixedInPartOne,",
				),
			)
		})
	},
)

describe(
	'a declaration without the attribute whose wildcard names the namespaces it admits',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('a ##local wildcard admits an unprefixed attribute -> open hints', () => {
			assert.deepEqual(wildcardWithout({ tag: 'WildLocal', attribute: 'mode' }), {
				namespace: [''],
				processContents: 'lax',
			})
			assert.equal(
				lineIn({ typeName: 'AttributesWildLocal', attribute: 'mode' }),
				`'red' | 'green' | ${OPEN}`,
			)
		})
		it('a ##other wildcard admits no unprefixed attribute -> stays closed', () => {
			assert.deepEqual(wildcardWithout({ tag: 'WildOther', attribute: 'mode' }), {
				notNamespace: ['', 'urn:dialecte:closed-values'],
				processContents: 'lax',
			})
			assert.equal(
				lineIn({ typeName: 'AttributesWildOther', attribute: 'mode' }),
				"'red' | 'green'",
			)
		})
		it('a wildcard naming another namespace only -> stays closed', () => {
			assert.deepEqual(wildcardWithout({ tag: 'WildElsewhere', attribute: 'mode' }), {
				namespace: ['urn:dialecte:elsewhere'],
				processContents: 'lax',
			})
			assert.equal(
				lineIn({ typeName: 'AttributesWildElsewhere', attribute: 'mode' }),
				"'red' | 'green'",
			)
		})
		it('a prefixed attribute under a skip wildcard listing its namespace -> open hints', () => {
			assert.deepEqual(wildcardWithout({ tag: 'WildPrefixed', attribute: 'ext:flag' }), {
				namespace: ['urn:dialecte:closed-values-ext'],
				processContents: 'skip',
			})
			assert.equal(
				lineIn({ typeName: 'AttributesWildPrefixed', attribute: "'ext:flag'" }),
				`'on' | 'off' | ${OPEN}`,
			)
		})
	},
)
