import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

type Step = { name?: string; run?: string; scoped?: boolean }

function readPackage(): { dialecte?: { gate?: { hook?: Step[]; fast?: Step[] } } } {
	return JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8'))
}

function commandLines(url: URL): string[] {
	return readFileSync(url, 'utf-8')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith('#'))
}

describe('gate lists', () => {
	it('the hook gate list -> holds exactly the unscoped check and the scoped rules steps', () => {
		const hook = readPackage().dialecte?.gate?.hook
		assert.ok(Array.isArray(hook), 'dialecte.gate.hook is declared as an array')
		const steps = hook.map((step) => `${step.run} scoped=${step.scoped === true}`).sort()
		assert.deepEqual(steps, ['dialecte rules scoped=true', 'npm run check scoped=false'])
	})

	it('the fast gate list -> runs only check, skills, the scoped TS tests and rules', () => {
		const fast = readPackage().dialecte?.gate?.fast
		assert.ok(Array.isArray(fast), 'dialecte.gate.fast is declared as an array')
		const steps = fast.map((step) => `${step.run} scoped=${step.scoped === true}`).sort()
		assert.deepEqual(steps, [
			'dialecte rules scoped=true',
			'node scripts/test-runner/run-tests.ts scoped scoped=true',
			'npm run check scoped=false',
			'npm run skills:check scoped=false',
		])
	})

	it('the pre-commit hook -> runs only the hook test command', () => {
		const lines = commandLines(new URL('../../.husky/pre-commit', import.meta.url))
		assert.deepEqual(lines, ['npm run test:hook'])
	})
})
