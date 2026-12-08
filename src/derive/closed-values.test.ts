import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { deriveRoot } from './derive-root.ts'
import { emitTypesSource } from './emit-types.ts'

// One attribute per datatype of `closed-values.xsd`, each on its own element: the definition committed
// for it is derived into types and the line written for each attribute is read back, so a case names
// the datatype it holds and the type it is written as. A closed type prints its literals alone; open
// hints print them followed by `(string & {})`; anything else prints `string`.
const CREATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FOLDER = join(CREATE_ROOT, 'test/fixtures/definition/closed-values')

const { DEFINITION, TYPES } = await import(
	pathToFileURL(join(FOLDER, 'definition.generated.ts')).href
)
const source = emitTypesSource({
	definition: DEFINITION,
	types: TYPES,
	root: deriveRoot({ definition: DEFINITION }),
})

/** The type an attribute is written as: the text after its key on its single line. */
function lineOf(attribute: string): string {
	const found = source
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith(`${attribute}?: `) || line.startsWith(`${attribute}: `))
	assert.equal(found.length, 1, `${attribute}: expected one line, found ${found.length}`)
	const line = found[0] ?? ''
	return line.slice(line.indexOf(': ') + 2)
}

const OPEN = '(string & {})'
// deriving the whole fixture happens at import; a case itself is quick, this only keeps a slow machine from cutting one
const TEST_TIMEOUT_MS = 60_000

describe(
	'an attribute typed by an enumeration on a string-derived builtin',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('an enumeration on string -> closed: its literals only', () => {
			assert.equal(lineOf('aString'), "'red' | 'green'")
		})
		it('an enumeration on normalizedString -> closed: its literals only', () => {
			assert.equal(lineOf('aNormalizedString'), "'red' | 'green'")
		})
		it('an enumeration on token -> closed: its literals only', () => {
			assert.equal(lineOf('aToken'), "'red' | 'green'")
		})
		it('an enumeration on language -> closed: its literals only', () => {
			assert.equal(lineOf('aLanguage'), "'en' | 'fr'")
		})
		it('an enumeration on Name -> closed: its literals only', () => {
			assert.equal(lineOf('aName'), "'red' | 'green'")
		})
		it('an enumeration on NCName -> closed: its literals only', () => {
			assert.equal(lineOf('aNCName'), "'red' | 'green'")
		})
		it('an enumeration on NMTOKEN -> closed: its literals only', () => {
			assert.equal(lineOf('aNMTOKEN'), "'red' | 'green'")
		})
		it('an enumeration on ID -> closed: its literals only', () => {
			assert.equal(lineOf('aID'), "'red' | 'green'")
		})
		it('an enumeration on IDREF -> closed: its literals only', () => {
			assert.equal(lineOf('aIDREF'), "'red' | 'green'")
		})
		it('an enumeration on ENTITY -> closed: its literals only', () => {
			assert.equal(lineOf('aENTITY'), "'red' | 'green'")
		})
	},
)

describe(
	'an attribute typed by an enumeration that is not on a string-derived builtin',
	{ timeout: TEST_TIMEOUT_MS },
	() => {
		it('an enumeration on integer -> open hints', () => {
			assert.equal(lineOf('aInteger'), `'1' | '2' | ${OPEN}`)
		})
		it('an enumeration on decimal -> open hints', () => {
			assert.equal(lineOf('aDecimal'), `'1.5' | '2.5' | ${OPEN}`)
		})
		it('an enumeration on anyURI -> open hints', () => {
			assert.equal(lineOf('aAnyURI'), `'urn:a' | 'urn:b' | ${OPEN}`)
		})
		it('an enumeration on a restricted union with no builtin -> open hints', () => {
			assert.equal(lineOf('aUnionBase'), `'red' | 'blue' | ${OPEN}`)
		})
		it('an enumeration on QName -> unchanged: string', () => {
			assert.equal(lineOf('aQName'), 'string')
		})
	},
)

describe('an attribute typed by a union', { timeout: TEST_TIMEOUT_MS }, () => {
	it('a union whose every member is closed -> closed, literals deduplicated', () => {
		assert.equal(lineOf('aUnion'), "'red' | 'green' | 'blue'")
	})
	it('a nested union whose every leaf is closed -> closed, literals deduplicated', () => {
		assert.equal(lineOf('aUnionNested'), "'red' | 'green' | 'blue' | 'amber'")
	})
	it('a union with a pattern-only member -> open hints', () => {
		assert.equal(lineOf('aUnionPattern'), `'red' | 'green' | ${OPEN}`)
	})
	it('a union of a string enumeration and a list of a string enumeration -> open hints', () => {
		assert.equal(lineOf('aUnionList'), `'red' | 'green' | ${OPEN}`)
	})
	it('a union with a builtin int member -> open hints', () => {
		assert.equal(lineOf('aUnionInt'), `'red' | 'green' | ${OPEN}`)
	})
})

describe('an attribute typed by a list', { timeout: TEST_TIMEOUT_MS }, () => {
	it('a list of a string enumeration -> unchanged: string', () => {
		assert.equal(lineOf('aList'), 'string')
	})
	it('a list type restricted by an enumeration -> unchanged: open hints', () => {
		assert.equal(lineOf('aListEnum'), `'red green' | 'green' | ${OPEN}`)
	})
	it('a type restricting NMTOKENS with an enumeration -> unchanged: open hints', () => {
		const written = DEFINITION.NmtokensEnum.attributes.details.aNmtokensEnum.type
		assert.deepEqual(written, {
			builtin: 'NMTOKENS',
			facets: { enumeration: ['red', 'green blue'] },
		})
		assert.equal(lineOf('aNmtokensEnum'), `'red' | 'green blue' | ${OPEN}`)
	})
	it('an NMTOKENS attribute -> unchanged: string', () => {
		assert.equal(lineOf('aNmtokens'), 'string')
	})
})

describe('an attribute with a fixed value', { timeout: TEST_TIMEOUT_MS }, () => {
	it('a fixed value with a string enumeration -> its literal', () => {
		assert.equal(lineOf('aFixedString'), "'green'")
	})
	it('a fixed value with a decimal enumeration -> its literal', () => {
		assert.equal(lineOf('aFixedDecimal'), "'2.0'")
	})
	it('a fixed value on a boolean -> its literal', () => {
		assert.equal(lineOf('aFixedBoolean'), "'true'")
	})
	it('a fixed empty value -> unchanged: string', () => {
		assert.equal(lineOf('aFixedEmpty'), 'string')
	})
})
