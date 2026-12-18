import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { DEFAULT_CORE_VERSION } from './index.constants.ts'

const TEMPLATE_ROOT = new URL('../../templates/dialecte/', import.meta.url)

function templateText(path: string): string {
	return readFileSync(new URL(path, TEMPLATE_ROOT), 'utf-8')
}

describe('the generated package and core', () => {
	it("the template's package.json -> core is a peer dependency at the generated range and a dev dependency, not a plain dependency", () => {
		const manifest = JSON.parse(templateText('package.json')) as Record<string, unknown>
		const peer = manifest.peerDependencies as Record<string, string> | undefined
		const dev = manifest.devDependencies as Record<string, string>
		assert.equal(peer?.['@dialecte/core'], '__coreVersion__')
		assert.equal(dev['@dialecte/core'], '__coreVersion__')
		assert.equal(manifest.dependencies, undefined)
	})

	it("the template's hydrated types -> declare ExtendedQuery and ExtendedTransaction over the module type, as ExtendedDocument", () => {
		const text = templateText('src/__version__/config/hydrated.types.ts')
		assert.match(
			text,
			/export type ExtendedQuery<[^>]*GenericCustomModules extends Core\.ExtensionModules = Record<never, never>,?\s*> = Core\.ExtendedQuery<Config, __DialecteName__Modules & GenericCustomModules>/,
		)
		assert.match(
			text,
			/export type ExtendedTransaction<[^>]*GenericCustomModules extends Core\.ExtensionModules = Record<never, never>,?\s*> = Core\.ExtendedTransaction<\s*Config,\s*__DialecteName__Modules & GenericCustomModules\s*>/,
		)
	})

	it('the default core version -> ^0.24.0', () => {
		assert.equal(DEFAULT_CORE_VERSION, '^0.24.0')
	})
})
