import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { compileWithTsc, typeProbesSource } from '../derive-oracle/type-probes.ts'
import {
	DIAGNOSTIC,
	DIAGNOSTIC_WITHOUT_FILE,
	GENERATED_FILES,
	PROBES_FILE,
} from './probe-dialecte.constants.ts'

import type { Diagnostic, FailingProbe, GeneratedDefinition } from './probe-dialecte.types.ts'

/**
 * The probes of a dialecte's committed generated files that fail: the files are copied to a fresh temporary folder
 * (the dialecte's own folder is never written), probes for the root its `ROOT_ELEMENT` names are written beside
 * them, one compile judges them, and each diagnostic is mapped to its probe by line. A diagnostic outside the probes
 * (a committed file that does not compile) is returned too, at line 0, `probe` naming where it is.
 */
export function probeDialecte(params: { folder: string }): FailingProbe[] {
	const { folder } = params
	// dialecte-allow bare-tmpdir: a local proof script, its folder removed in the finally below, so nothing outlives the run
	const scratch = mkdtempSync(join(tmpdir(), 'probe-dialecte-'))
	try {
		return probeIn({ folder, scratch })
	} finally {
		rmSync(scratch, { recursive: true, force: true })
	}
}

/** The failing probes of the dialecte in `folder`, judged on a copy in `scratch`. */
function probeIn(params: { folder: string; scratch: string }): FailingProbe[] {
	const { folder, scratch } = params
	for (const file of GENERATED_FILES) copyFileSync(join(folder, file), join(scratch, file))
	const load = createRequire(import.meta.url)
	const definition: unknown = load(join(scratch, 'definition.generated.ts'))
	const constants: unknown = load(join(scratch, 'constants.generated.ts'))
	if (!isGeneratedDefinition(definition) || definition.TYPES === undefined) {
		throw new Error(`${folder}: its definition exports no DEFINITION and TYPES`)
	}
	const root = rootElementOf(constants)
	if (root === undefined) throw new Error(`${folder}: its constants export no ROOT_ELEMENT`)
	const source = typeProbesSource({
		definition: definition.DEFINITION,
		types: definition.TYPES,
		root,
	})
	writeFileSync(join(scratch, PROBES_FILE), source)
	const { outcome, output } = compileWithTsc([scratch])
	if (outcome === 'crashed') throw new Error(`${folder}: tsc did not finish the probes\n${output}`)
	if (outcome === 'passed') return []
	const failing = failingProbes({
		diagnostics: diagnosticsOf({ output }),
		lines: source.split('\n'),
	})
	// a compile that failed is never clean: when no diagnostic placed itself, the raw tsc output is the failure
	return failing.length > 0 ? failing : [{ line: 0, probe: 'tsc', message: output }]
}

/** The diagnostics of a tsc output; a message tsc continues on indented lines keeps them. */
export function diagnosticsOf(params: { output: string }): Diagnostic[] {
	const { output } = params
	return output.split('\n').reduce<Diagnostic[]>((diagnostics, text) => {
		const found = DIAGNOSTIC.exec(text)
		if (found !== null) {
			const [, file = '', line = '0', , message = ''] = found
			return [...diagnostics, { file, line: Number(line), message }]
		}
		const unplaced = DIAGNOSTIC_WITHOUT_FILE.exec(text)
		if (unplaced !== null)
			return [...diagnostics, { file: '', line: 0, message: unplaced[1] ?? '' }]
		const last = diagnostics.at(-1)
		if (last === undefined || !text.startsWith(' ')) return diagnostics
		return [...diagnostics.slice(0, -1), { ...last, message: `${last.message}\n${text}` }]
	}, [])
}

/**
 * Each diagnostic's probe, once per probe, by line: a diagnostic on a probe's declaration line, or on the comment
 * line just above it (an unused `@ts-expect-error`), is that probe's. One outside the probes file keeps its place.
 */
export function failingProbes(params: {
	diagnostics: readonly Diagnostic[]
	lines: readonly string[]
}): FailingProbe[] {
	const { diagnostics, lines } = params
	const byLine = new Map<number, FailingProbe>()
	const outside: FailingProbe[] = []
	for (const { file, line, message } of diagnostics) {
		if (file === '') {
			// no file carries it (an option, a missing global): it fails the compile, so it is reported, never dropped
			outside.push({ line: 0, probe: 'tsc', message })
			continue
		}
		if (basename(file) !== PROBES_FILE) {
			outside.push({ line: 0, probe: `${basename(file)}(${line})`, message })
			continue
		}
		const commented = (lines[line - 1] ?? '').startsWith('//') && line < lines.length
		const probeLine = commented ? line + 1 : line
		const known = byLine.get(probeLine)
		byLine.set(probeLine, {
			line: probeLine,
			probe: lines[probeLine - 1] ?? '',
			message: known === undefined ? message : `${known.message}\n${message}`,
		})
	}
	return [...outside, ...[...byLine.values()].sort((one, other) => one.line - other.line)]
}

/** Whether a loaded `definition.generated` module exports a `DEFINITION` (its `TYPES` is checked by the caller). */
function isGeneratedDefinition(value: unknown): value is GeneratedDefinition {
	return typeof value === 'object' && value !== null && 'DEFINITION' in value
}

/** The `ROOT_ELEMENT` a constants module exports, `undefined` when it exports none. */
function rootElementOf(constants: unknown): string | undefined {
	if (typeof constants !== 'object' || constants === null || !('ROOT_ELEMENT' in constants)) {
		return undefined
	}
	return typeof constants.ROOT_ELEMENT === 'string' ? constants.ROOT_ELEMENT : undefined
}
