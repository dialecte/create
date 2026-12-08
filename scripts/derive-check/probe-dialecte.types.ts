import type { DefinitionData, TypesData } from '../../src/derive/derive.types.ts'

/**
 * A probe of a dialecte's committed types that tsc did not judge as the probe says: `line` is its line in the probes
 * file (1-based), `probe` the text of its declaration line, `message` the diagnostic. A diagnostic on the comment
 * line just above a probe (an unused `@ts-expect-error`) belongs to that probe.
 */
export type FailingProbe = {
	readonly line: number
	readonly probe: string
	readonly message: string
}

/** One tsc diagnostic: the file it is in (as tsc writes it), its 1-based line, its message. */
export type Diagnostic = {
	readonly file: string
	readonly line: number
	readonly message: string
}

/** What a dialecte's `definition.generated.ts` exports that the probes are written from. */
export type GeneratedDefinition = {
	readonly DEFINITION: DefinitionData
	readonly TYPES?: TypesData
}
