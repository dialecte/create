import type { DeclarationData, ElementData } from '../../src/derive/derive.types.ts'

/** What one `tsc` run over a batch of folders gives: its verdict, and its diagnostics to place in the folders. */
export type Compiled = {
	readonly outcome: 'passed' | 'failed' | 'crashed'
	readonly output: string
}

/** Type-checks a batch of folders: `tsc --strict` by default, a stand-in in tests. */
export type Compile = (folders: readonly string[]) => Compiled

/**
 * One probe line: an object of `attributes` the type accepts, or refuses (`refused`, why); or `assignable`, the
 * property type an attribute is printed with checked against the literals of its closed set.
 */
export type Probe =
	| { readonly attributes: Readonly<Record<string, string>>; readonly refused?: string }
	| { readonly assignable: AssignableProbe }

/** The property `name` of a member, read off the attribute type, must take no value but `values`. */
export type AssignableProbe = {
	readonly name: string
	readonly values: readonly string[]
	readonly member: MemberSelection
}

/**
 * How a member is read off a union on `xsi:type`: the whole type (no union), the member written with a literal
 * (`extract`), or the own member - every member but those of the type literals (`exclude`).
 */
export type MemberSelection =
	| { readonly kind: 'whole' }
	| { readonly kind: 'extract'; readonly literal: string }
	| { readonly kind: 'exclude'; readonly literals: readonly string[] }

/**
 * One member of an attribute type: the attributes it has, the declarations of a tag declared several ways its
 * values are read from (none for a declaration or a type), the `xsi:type` it is written with (none: absent).
 */
export type Member = {
	readonly attributes: ElementData['attributes']
	readonly declarations: readonly DeclarationData[]
	readonly xsiType?: string
}

/** The values the oracle reads an attribute takes: closed, a document may write no other; open, hints only. */
export type ValueSet = { readonly values: readonly string[]; readonly closed: boolean }
