/** The built-in types whose values are plain strings: an enumeration over one of them lists every value it accepts. */
export const STRING_DERIVED_BUILTINS: ReadonlySet<string> = new Set([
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
