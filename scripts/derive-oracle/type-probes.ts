/**
 * The type-level half of the oracle: per element (and per parent, where a child is declared there), a probe that
 * the generated attribute type accepts the required attributes alone, refuses an object missing one, and refuses an
 * attribute the element does not have; per attribute whose values it reads closed, every literal accepted, a value
 * outside refused and the printed property type no wider than the literals; per attribute open with values, a value
 * outside accepted. `@ts-expect-error` turns a refusal that does not happen into an error, so one `tsc --strict`
 * over the generated files and their probes judges them all.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, sep } from 'node:path'

import { attributeNames, declarationUnder, storedLiterals, variantsOf } from './derive-oracle.ts'
import {
	OUTSIDE_VALUE_PROBE,
	QUALIFIED_NAME_BUILTINS,
	STRICTEST,
	STRING_BUILTINS,
	TSC,
	TSGO,
	UNKNOWN,
} from './type-probes.constants.ts'

import type {
	AttributeData,
	AttributeWildcardData,
	DataTypeData,
	DeclarationData,
	DefinitionData,
	ElementData,
	TypesData,
} from '../../src/derive/derive.types.ts'
import type {
	AssignableProbe,
	Compile,
	Compiled,
	Member,
	MemberSelection,
	Probe,
	ValueSet,
} from './type-probes.types.ts'

/** `probes.ts` for a dialecte whose generated files sit beside it: one probe per line, its label in a comment. */
export function typeProbesSource(params: {
	definition: DefinitionData
	types: TypesData
	root: string
}): string {
	const { definition, types, root } = params
	const literalOf = storedLiterals({ definition, types, root })
	const tags = Object.keys(definition).sort()
	const probes = tags.flatMap((tag) => [
		{ target: `AttributesMap[${JSON.stringify(tag)}]`, content: definition[tag] },
		...(definition[tag]?.children.sequence ?? [])
			.filter((child) => child in definition)
			.map((child) => ({
				target: `AttributesByParent[${JSON.stringify(tag)}][${JSON.stringify(child)}]`,
				content: declarationUnder({ definition, parent: tag, child }),
			})),
	])
	// only the maps a probe reads: the per-parent one exists only where an element holds another
	const maps = ['AttributesByParent', 'AttributesMap'].filter((map) =>
		probes.some(({ target }) => target.startsWith(`${map}[`)),
	)
	const header = [
		'// Type probes of the generated attribute types - written by the derive oracle, never committed',
		...(maps.length > 0 ? [`import type { ${maps.join(', ')} } from './types.generated'`] : []),
		'',
	]
	const written = probes.flatMap(({ target, content }) =>
		content === undefined
			? []
			: probesOf({ content, types, literalOf }).map((probe) => ({ target, probe })),
	)
	const lines = written.flatMap(({ target, probe }, index) => probeLines({ target, probe, index }))
	return `${[...header, ...lines].join('\n')}\n`
}

/** A probe's lines: its `@ts-expect-error` comment when it must be refused, then its declaration. */
function probeLines(params: { target: string; probe: Probe; index: number }): string[] {
	const { target, probe, index } = params
	if ('assignable' in probe) {
		const { name, values, member } = probe.assignable
		const property = `NonNullable<${selected({ target, member })}[${JSON.stringify(name)}]>`
		const expected = values.map((value) => JSON.stringify(value)).join(' | ')
		return [`export const probe${index}: ${expected} = null as unknown as ${property}`]
	}
	const declaration = `export const probe${index}: ${target} = ${literal(probe.attributes)}`
	return probe.refused === undefined
		? [declaration]
		: [`// @ts-expect-error ${probe.refused}`, declaration]
}

/** The type of a member of `target`: the whole type, or one member of its union on `xsi:type`. */
function selected(params: { target: string; member: MemberSelection }): string {
	const { target, member } = params
	if (member.kind === 'whole') return target
	if (member.kind === 'extract') {
		return `Extract<${target}, { 'xsi:type': ${JSON.stringify(member.literal)} }>`
	}
	const literals = member.literals.map((value) => JSON.stringify(value)).join(' | ')
	return `Exclude<${target}, { 'xsi:type': ${literals} }>`
}

/**
 * The folders whose files and probes do not type-check, judged in as few `tsc --strict` runs as tsc can hold: a batch
 * it crashes on (out of memory, on large schemas) is split in halves until each folder is judged.
 */
export function typeCheck(params: { folders: readonly string[]; compile?: Compile }): string[] {
	const { folders, compile = compileWithTsc } = params
	if (folders.length === 0) return []
	const { outcome, output } = compile(folders)
	if (outcome === 'passed') return []
	if (outcome === 'crashed') {
		if (folders.length === 1) return [...folders]
		const half = Math.ceil(folders.length / 2)
		return [
			...typeCheck({ folders: folders.slice(0, half), compile }),
			...typeCheck({ folders: folders.slice(half), compile }),
		].sort()
	}
	// a folder by its whole name: `…/1` must not claim the errors of `…/10`
	const failing = folders.filter((folder) => output.includes(`${folder}${sep}`))
	// a diagnostic tsc does not place in a folder (an option, a global) fails them all
	return failing.length > 0 ? [...failing].sort() : [...folders].sort()
}

/** `tsc` with the heap large schemas need: the compiler a dialecte's consumers build with. */
export function compileWithTsc(folders: readonly string[]): Compiled {
	return compileWith({ command: ['node', '--max-old-space-size=4096', TSC], folders })
}

/**
 * `tsgo`, TypeScript's native compiler (preview): the same verdicts as `tsc` on the corpus, several times faster - what
 * the corpus and fuzz tiers check with. `--ignoreConfig`: the files are named, no `tsconfig.json` is read.
 */
export function compileWithTsgo(folders: readonly string[]): Compiled {
	return compileWith({ command: [TSGO, '--ignoreConfig'], folders })
}

/** One compiler run over every `.ts` file of the folders; a run it does not finish (a signal, an abort) is a crash. */
function compileWith(params: { command: readonly string[]; folders: readonly string[] }): Compiled {
	const { command, folders } = params
	const [program = 'node', ...args] = command
	const files = folders.flatMap((folder) =>
		readdirSync(folder)
			.filter((file) => file.endsWith('.ts'))
			.map((file) => join(folder, file)),
	)
	const run = spawnSync(program, [...args, ...STRICTEST, ...files], {
		encoding: 'utf-8',
		maxBuffer: 256 * 1024 * 1024,
	})
	if (run.status === 0) return { outcome: 'passed', output: run.stdout }
	// both report diagnostics with 1 or 2; anything else did not finish
	if (run.status === 1 || run.status === 2) return { outcome: 'failed', output: run.stdout }
	return { outcome: 'crashed', output: run.stdout ?? '' }
}

/**
 * Per member of the type - the element's own attributes, and where it may name a type one member per type, its
 * `xsi:type` set: accepted, the required attributes alone; refused, one of them missing, and an attribute it lacks;
 * the value probes of each attribute. Where it may name a type: refused, a type it may not name; and for an abstract
 * type, its own attributes without one.
 */
function probesOf(params: {
	content: ElementData | DeclarationData
	types: TypesData
	literalOf: (clark: string) => string | undefined
}): Probe[] {
	const { content, types, literalOf } = params
	const variants = variantsOf({ content, literalOf }).flatMap(({ clark, literal }) => {
		const type = types[clark]
		return type === undefined
			? []
			: [{ attributes: type.attributes, declarations: [], xsiType: literal }]
	})
	const declarations = 'declarations' in content ? Object.values(content.declarations ?? {}) : []
	const own: Member = { attributes: content.attributes, declarations }
	if (variants.length === 0) {
		return memberProbes({ member: own, unionKeys: [], variantLiterals: [] })
	}
	const unionKeys = attributeNames({ content, types, literalOf })
	const variantLiterals = variants.map(({ xsiType }) => xsiType)
	const [first] = variants
	return [
		...(content.abstractType
			? [{ attributes: requiredOf(own), refused: 'an abstract type names another' }]
			: memberProbes({ member: own, unionKeys, variantLiterals })),
		...variants.flatMap((member) => memberProbes({ member, unionKeys, variantLiterals })),
		...(first === undefined
			? []
			: [
					{
						attributes: { ...requiredOf(first), 'xsi:type': UNKNOWN },
						refused: 'a type it may not name',
					},
				]),
	]
}

/**
 * A member's probes; in a union (`unionKeys`, every key of it), also an attribute only another member has, refused by
 * type - every member lists the union's keys, those it lacks as `?: undefined`.
 */
function memberProbes(params: {
	member: Member
	unionKeys: readonly string[]
	variantLiterals: readonly string[]
}): Probe[] {
	const { member, unionKeys, variantLiterals } = params
	const union = unionKeys.length > 0
	const named: Record<string, string> =
		member.xsiType === undefined ? {} : { 'xsi:type': member.xsiType }
	const required: Record<string, string> = { ...requiredOf(member), ...named }
	const [first] = Object.keys(requiredOf(member))
	const { [first ?? '']: _missing, ...withoutFirst } = required
	// no unknown-attribute probe where it cannot hold: an attribute wildcard (the type is closed on purpose), or no
	// attribute at all outside a union - TypeScript's empty object type `{}` takes any object (an X3 item: refuse it
	// at the write parameter, where `keyof` is not read)
	const closed = !('any' in member.attributes)
	const probesUnknown = closed && (union || member.attributes.sequence.length > 0)
	const foreign = unionKeys.find(
		(key) => key !== 'xsi:type' && !member.attributes.sequence.includes(key),
	)
	return [
		{ attributes: required },
		...(first === undefined ? [] : [{ attributes: withoutFirst, refused: `${first} is required` }]),
		...(probesUnknown
			? [{ attributes: { ...required, [UNKNOWN]: '' }, refused: 'an attribute it does not have' }]
			: []),
		...(closed && foreign !== undefined
			? [{ attributes: { ...required, [foreign]: '' }, refused: 'an attribute of another type' }]
			: []),
		...valueProbes({
			member,
			required,
			selection: selectionOf({ member, union, variantLiterals }),
		}),
	]
}

/** How the member is read off its attribute type: alone, or out of the union on `xsi:type`. */
function selectionOf(params: {
	member: Member
	union: boolean
	variantLiterals: readonly string[]
}): MemberSelection {
	const { member, union, variantLiterals } = params
	if (!union) return { kind: 'whole' }
	if (member.xsiType !== undefined) return { kind: 'extract', literal: member.xsiType }
	return { kind: 'exclude', literals: variantLiterals }
}

/**
 * The value probes of a member's attributes, each beside the required ones: closed, every literal accepted, a value
 * outside refused, and the printed property no wider than the literals; open with values, a value outside accepted.
 */
function valueProbes(params: {
	member: Member
	required: Readonly<Record<string, string>>
	selection: MemberSelection
}): Probe[] {
	const { member, required, selection } = params
	return member.attributes.sequence.flatMap((name) => {
		const { values, closed } = valueSetOf({ member, name })
		const outside = { attributes: { ...required, [name]: OUTSIDE_VALUE_PROBE } }
		if (!closed) return values.length === 0 ? [] : [outside]
		const assignable: AssignableProbe = { name, values, member: selection }
		return [
			...values.map((value) => ({ attributes: { ...required, [name]: value } })),
			{ ...outside, refused: `${name} takes no value outside its set` },
			{ assignable },
		]
	})
}

/** The attributes required, each with a value its set takes: its fixed one, else the first of its set, else ''. */
function requiredOf(member: Member): Record<string, string> {
	const { attributes } = member
	return Object.fromEntries(
		attributes.sequence
			.filter((name) => attributes.details[name]?.required === true)
			.map((name) => [
				name,
				attributes.details[name]?.fixed ?? valueSetOf({ member, name }).values[0] ?? '',
			]),
	)
}

/**
 * The values a member's attribute takes, read from the schema data alone. A tag declared several ways: an attribute
 * a wildcard of a declaration not declaring it admits is open, its own values and those of its declarations as
 * hints; one its tag level neither types nor fixes takes the union of the declarations carrying it, closed when each
 * of them closes it. Otherwise its own: a fixed value closes it to that value, else its datatype says.
 */
function valueSetOf(params: { member: Member; name: string }): ValueSet {
	const { member, name } = params
	const attribute = member.attributes.details[name] ?? {}
	const { declarations } = member
	const untyped = attribute.type === undefined && attribute.fixed === undefined
	if (declarations.length === 0) return attributeSet({ attribute })
	const carrying = declarations.flatMap((declaration) => {
		const found = declaration.attributes.details[name]
		return found === undefined ? [] : [declarationSet({ attribute: found })]
	})
	const fromDeclarations = unique(carrying.flatMap(({ values }) => values))
	if (wildcardOpens({ name, attribute, declarations })) {
		const own = untyped ? [] : attributeSet({ attribute }).values
		return { values: unique([...own, ...fromDeclarations]), closed: false }
	}
	if (!untyped) return attributeSet({ attribute })
	return {
		values: fromDeclarations,
		closed: carrying.length > 0 && carrying.every((set) => set.closed),
	}
}

/** An attribute's own values: a non-empty fixed value alone, closed; else (an empty fixed one too) its datatype's. */
function attributeSet(params: { attribute: AttributeData }): ValueSet {
	const { attribute } = params
	if (attribute.fixed !== undefined && attribute.fixed !== '') {
		return { values: [attribute.fixed], closed: true }
	}
	return datatypeSet(attribute.type)
}

/** What one declaration of a tag accepts for an attribute it carries: an empty fixed value accepts nothing named. */
function declarationSet(params: { attribute: AttributeData }): ValueSet {
	const { attribute } = params
	if (attribute.fixed === '') return { values: [], closed: false }
	return attributeSet({ attribute })
}

/**
 * The values a datatype takes: an enumeration over a string built-in closes to its values (over another built-in, or
 * none, it lists hints); a union closes when each member closes, its values those of its members, first kept; a list,
 * a qualified name or no datatype stays open (a list keeps the values its own enumeration lists, as hints).
 */
function datatypeSet(datatype: DataTypeData | undefined): ValueSet {
	if (datatype === undefined || holdsQualifiedNames(datatype)) return { values: [], closed: false }
	const enumeration = datatype.facets?.enumeration
	if (enumeration !== undefined) {
		const closed =
			datatype.list === undefined &&
			datatype.builtin !== undefined &&
			STRING_BUILTINS.has(datatype.builtin) &&
			enumeration.length > 0
		return { values: enumeration, closed }
	}
	const members = (datatype.union ?? []).map(datatypeSet)
	if (datatype.list !== undefined || members.length === 0) return { values: [], closed: false }
	return {
		values: unique(members.flatMap(({ values }) => values)),
		closed: members.every(({ closed }) => closed),
	}
}

/** Whether a datatype's values are, or hold, qualified names. */
function holdsQualifiedNames(datatype: DataTypeData): boolean {
	if (datatype.builtin !== undefined && QUALIFIED_NAME_BUILTINS.has(datatype.builtin)) return true
	if (datatype.list !== undefined && holdsQualifiedNames(datatype.list)) return true
	return (datatype.union ?? []).some(holdsQualifiedNames)
}

/**
 * Whether a declaration not declaring the attribute holds a wildcard admitting it: the namespace URI of the attribute
 * (none unprefixed, else its own) in the wildcard's `namespace` list, or, without one, not in `notNamespace`.
 */
function wildcardOpens(params: {
	name: string
	attribute: AttributeData
	declarations: readonly DeclarationData[]
}): boolean {
	const { name, attribute, declarations } = params
	const uri = name.includes(':') ? (attribute.namespace?.uri ?? '') : ''
	return declarations.some(
		(declaration) =>
			declaration.attributes.details[name] === undefined &&
			declaration.attributes.any !== undefined &&
			admits({ wildcard: declaration.attributes.any, uri }),
	)
}

/** Whether an attribute wildcard admits an attribute of namespace `uri`: its `namespace` list names it, or its `notNamespace` list does not. */
function admits(params: { wildcard: AttributeWildcardData; uri: string }): boolean {
	const { wildcard, uri } = params
	if (wildcard.namespace !== undefined) return wildcard.namespace.includes(uri)
	return !(wildcard.notNamespace ?? []).includes(uri)
}

/** The values once each, in first-seen order. */
function unique(values: readonly string[]): string[] {
	return [...new Set(values)]
}

function literal(attributes: Readonly<Record<string, string>>): string {
	const entries = Object.entries(attributes).map(
		([name, value]) => `${JSON.stringify(name)}: ${JSON.stringify(value)}`,
	)
	return `{ ${entries.join(', ')} }`
}
