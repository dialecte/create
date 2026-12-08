import { STRING_DERIVED_BUILTINS } from './typed-attributes.constants.ts'

import type {
	AttributeData,
	AttributeWildcardData,
	DataTypeData,
	DeclarationData,
	DeclaredValues,
	ElementData,
	NamespaceData,
} from './derive.types.ts'

/**
 * The attributes an attribute type offers for an element, its declaration, or a tag declared several ways - what
 * the generated types and the attribute skeletons are both made of: its own attributes; for a tag declared several
 * ways, the values its declarations accept (`declaredValues`) where the union (lenient) types none, and open
 * values where a declaration's wildcard admits an attribute it does not declare. `xsi:type` is not one of
 * them: the types it may name make a union of attribute types (`attributeShape`).
 */
export function typedAttributes(content: ElementData | DeclarationData): ElementData['attributes'] {
	const declarations = 'declarations' in content ? Object.values(content.declarations ?? {}) : []
	return withDeclaredValues({ content, declarations })
}

/**
 * The values a datatype enumerates: its own enumeration, else those its union members enumerate (hints - the type
 * stays open). A qualified name's values are written `{uri}local`, never what a document holds: none.
 */
export function enumerated(datatype: DataTypeData | undefined): readonly string[] {
	if (datatype === undefined || holdsQualifiedNames(datatype)) return []
	if (datatype.facets?.enumeration !== undefined) return datatype.facets.enumeration
	return [...new Set((datatype.union ?? []).flatMap(enumerated))]
}

/**
 * The values a datatype closes to, or undefined when it stays open: none for no datatype, a `list` or qualified
 * names (their written form depends on prefixes); an enumeration closes only over a string-derived built-in (no
 * built-in, or a list built-in such as NMTOKENS, stays open) and only when not empty; a union closes when every
 * member closes (recursively), its literals deduplicated in member order, the first occurrence kept.
 */
export function closedValues(datatype: DataTypeData | undefined): readonly string[] | undefined {
	if (datatype === undefined || holdsQualifiedNames(datatype)) return undefined
	const enumeration = datatype.facets?.enumeration
	if (enumeration !== undefined) {
		const closes =
			datatype.builtin !== undefined &&
			STRING_DERIVED_BUILTINS.has(datatype.builtin) &&
			enumeration.length > 0
		return closes ? enumeration : undefined
	}
	const members = datatype.union
	if (members === undefined || members.length === 0) return undefined
	const closed = members.map(closedValues)
	if (closed.some((values) => values === undefined)) return undefined
	return [...new Set(closed.flatMap((values) => values ?? []))]
}

/** Whether the datatype's values are, or hold, qualified names: their written form depends on prefixes. */
function holdsQualifiedNames(datatype: DataTypeData): boolean {
	if (datatype.builtin === 'QName' || datatype.builtin === 'NOTATION') return true
	if (datatype.list !== undefined) return holdsQualifiedNames(datatype.list)
	return (datatype.union ?? []).some(holdsQualifiedNames)
}

/**
 * The tag level's attributes, each its declarations give values the tag level does not state (`declaredValues`):
 * one it types no value of takes the values its declarations accept, closed when every one carrying it closes
 * them; one a wildcard of a declaration not declaring it opens - typed, fixed or untyped at the tag level - takes
 * its own values and theirs, open. Stored only when there are values.
 */
function withDeclaredValues(params: {
	content: ElementData | DeclarationData
	declarations: readonly DeclarationData[]
}): ElementData['attributes'] {
	const { content, declarations } = params
	const details: Record<string, AttributeData> = { ...content.attributes.details }
	for (const name of content.attributes.sequence) {
		const attribute = content.attributes.details[name] ?? {}
		const declaredValues = declaredValuesOf({ name, attribute, declarations })
		if (declaredValues !== undefined && declaredValues.values.length > 0) {
			details[name] = { ...attribute, declaredValues }
		}
	}
	return { ...content.attributes, details }
}

/**
 * What a tag level's attribute takes from its declarations, or undefined when its own type stands: a wildcard
 * opening it gives its own values and the declarations' as hints; untyped and unfixed, the values they accept.
 */
function declaredValuesOf(params: {
	name: string
	attribute: AttributeData
	declarations: readonly DeclarationData[]
}): DeclaredValues | undefined {
	const { name, attribute, declarations } = params
	const accepted = acceptedValues({ name, declarations })
	const untyped = attribute.type === undefined && attribute.fixed === undefined
	if (openedByWildcard({ name, namespace: attribute.namespace, declarations })) {
		const own = untyped ? [] : valuesOf({ attribute })
		return { values: [...new Set([...own, ...accepted.values])], closed: false }
	}
	return untyped ? accepted : undefined
}

/**
 * The values the declarations carrying an attribute accept for it - each one's fixed value, else what it closes
 * to, else what it enumerates as hints - deduplicated, the first occurrence kept; closed when every one carrying it
 * closes its values (a non-empty fixed value, a closed datatype).
 */
function acceptedValues(params: {
	name: string
	declarations: readonly DeclarationData[]
}): DeclaredValues {
	const { name, declarations } = params
	const carrying = declarations.flatMap((declaration) => {
		const attribute = declaration.attributes.details[name]
		return attribute === undefined ? [] : [attribute]
	})
	const values = carrying.flatMap((attribute) => valuesOf({ attribute }))
	const closed = carrying.every((attribute) => closes({ attribute }))
	return { values: [...new Set(values)], closed }
}

/** An attribute's values: its fixed one (none when empty), else those its datatype closes to, else its hints. */
function valuesOf(params: { attribute: AttributeData }): readonly string[] {
	const { attribute } = params
	if (attribute.fixed !== undefined) return attribute.fixed === '' ? [] : [attribute.fixed]
	return closedValues(attribute.type) ?? enumerated(attribute.type)
}

/** Whether an attribute admits no value but its own: a non-empty fixed value, or a closed datatype. */
function closes(params: { attribute: AttributeData }): boolean {
	const { attribute } = params
	if (attribute.fixed !== undefined) return attribute.fixed !== ''
	return closedValues(attribute.type) !== undefined
}

/**
 * Whether a declaration not declaring the attribute has a wildcard admitting it: a valid document may then give
 * it any value there. A wildcard on a declaration declaring it changes nothing (its declared type governs it).
 */
export function openedByWildcard(params: {
	name: string
	namespace: NamespaceData | undefined
	declarations: readonly DeclarationData[]
}): boolean {
	const { name, namespace, declarations } = params
	return declarations.some((declaration) => {
		const wildcard = declaration.attributes.any
		return (
			declaration.attributes.details[name] === undefined &&
			wildcard !== undefined &&
			admitsAttribute({ wildcard, namespace })
		)
	})
}

/**
 * Whether an attribute wildcard admits the attribute: its namespace URI (`''` for an unprefixed key, the key's
 * namespace for `prefix:local`) is in the wildcard's `namespace` list, or, without that list, not in its
 * `notNamespace` one. `processContents` is not read.
 */
export function admitsAttribute(params: {
	wildcard: AttributeWildcardData
	namespace: NamespaceData | undefined
}): boolean {
	const { wildcard, namespace } = params
	const uri = namespace?.uri ?? ''
	if (wildcard.namespace !== undefined) return wildcard.namespace.includes(uri)
	return !(wildcard.notNamespace ?? []).includes(uri)
}
