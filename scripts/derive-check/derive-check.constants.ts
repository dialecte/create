import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { DialecteLocation } from './derive-check.types.ts'

/** This repository's root. */
export const CREATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** The folder holding the sibling repositories; DIALECTE_ROOT overrides it (a worktree of create lives elsewhere). */
export const DIALECTE_ROOT = resolve(process.env.DIALECTE_ROOT ?? resolve(CREATE_ROOT, '..'))

/** Each dialecte: its package root and the folder of its generated definition. */
export const DIALECTES: Readonly<Record<string, DialecteLocation>> = {
	'core-test': { packageRoot: 'core', folder: 'src/test/generated' },
	scl: { packageRoot: 'scl', folder: 'src/v2019C1/definition' },
	nsd: { packageRoot: 'nsd', folder: 'src/v2017A/definition' },
	'plc-v1': { packageRoot: 'plc', folder: 'src/v1/definition' },
	'plc-tc6': { packageRoot: 'plc', folder: 'src/tc6-v201/definition' },
}
