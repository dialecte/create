import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The value the type probes write to a closed attribute to see it refused (an open one with values accepts it): no schema value holds a NUL. */
export const OUTSIDE_VALUE_PROBE = '\u0000closed-probe'

/**
 * The oracle's own reading of which built-in types hold plain strings: an enumeration over one of them lists every
 * value a document may write (over any other built-in, a value has other spellings, so the list is hints).
 */
export const STRING_BUILTINS: ReadonlySet<string> = new Set([
	'string',
	'normalizedString',
	'token',
	'language',
	'Name',
	'NCName',
	'NMTOKEN',
	'ID',
	'IDREF',
	'ENTITY',
])

/** The built-in types whose values are qualified names: their written form depends on the prefixes in scope. */
export const QUALIFIED_NAME_BUILTINS: ReadonlySet<string> = new Set(['QName', 'NOTATION'])

const CREATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** The `tsc` a dialecte's consumers build with. */
export const TSC = join(CREATE_ROOT, 'node_modules', 'typescript', 'bin', 'tsc')

/** `tsgo`, TypeScript's native compiler (preview). */
export const TSGO = join(CREATE_ROOT, 'node_modules', '.bin', 'tsgo')

/** The strictest options a consumer may turn on, as the fixtures' type-check uses. */
export const STRICTEST: readonly string[] = [
	'--noEmit',
	'--strict',
	'--target',
	'ES2022',
	'--module',
	'ESNext',
	'--moduleResolution',
	'Bundler',
	'--noUnusedLocals',
	'--noUnusedParameters',
	'--exactOptionalPropertyTypes',
	'--noUncheckedIndexedAccess',
	'--noPropertyAccessFromIndexSignature',
]

/** A key no schema declares: what the unknown-attribute probe writes. */
export const UNKNOWN = 'dialecte-probe-unknown'
