import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

function readPackage(): { scripts?: Record<string, string> } {
	return JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8'))
}

/** Split ci.yml into top-level blocks; comment and blank lines are dropped. */
function readWorkflowBlocks(): Record<string, string[]> {
	const lines = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf-8')
		.split('\n')
		.filter((line) => line.trim() !== '' && !line.trim().startsWith('#'))
	const blocks: Record<string, string[]> = {}
	let current: string[] | undefined
	for (const line of lines) {
		const key = /^([A-Za-z_][\w-]*):/.exec(line)?.[1]
		if (key !== undefined) {
			current = []
			blocks[key] = current
		} else current?.push(line)
	}
	return blocks
}

/** Lines of the two-space-indent entry `key:` inside a block, up to the next two-space entry. */
function readEntry(block: string[], key: string): string[] | undefined {
	const start = block.findIndex((line) => line.trimEnd() === `  ${key}:`)
	if (start === -1) return undefined
	const rest = block.slice(start + 1)
	const end = rest.findIndex((line) => /^ {2}\S/.test(line))
	return end === -1 ? rest : rest.slice(0, end)
}

function readList(lines: string[], key: string): string[] {
	const start = lines.findIndex((line) => line.trim() === `${key}:`)
	if (start === -1) return []
	const indent = /^ */.exec(lines[start])?.[0].length ?? 0
	const items: string[] = []
	for (const line of lines.slice(start + 1)) {
		const lineIndent = /^ */.exec(line)?.[0].length ?? 0
		if (lineIndent <= indent) break
		const item = /^\s*-\s+(\S+)\s*$/.exec(line)?.[1]
		if (item !== undefined) items.push(item)
	}
	return items
}

describe('ci first', () => {
	it('ci.yml on block -> has a merge_group trigger and a pull_request trigger limited to main', () => {
		const on = readWorkflowBlocks().on
		assert.ok(on, 'ci.yml has a top-level on: block')
		assert.ok(
			on.some((line) => line.trimEnd() === '  merge_group:'),
			'on: holds a merge_group trigger',
		)
		const pullRequest = readEntry(on, 'pull_request')
		assert.ok(pullRequest, 'on: holds a pull_request trigger')
		assert.deepEqual(readList(pullRequest, 'branches'), ['main'])
	})

	it('ci.yml jobs block -> has a ci-ok job needing every other job and nothing else', () => {
		const jobs = readWorkflowBlocks().jobs
		assert.ok(jobs, 'ci.yml has a top-level jobs: block')
		const names = jobs
			.map((line) => /^ {2}([\w-]+):\s*$/.exec(line)?.[1])
			.filter((name): name is string => name !== undefined)
		assert.ok(names.includes('ci-ok'), 'jobs: holds a ci-ok job')
		const ciOk = readEntry(jobs, 'ci-ok') ?? []
		const needs = readList(ciOk, 'needs').sort()
		const others = names.filter((name) => name !== 'ci-ok').sort()
		assert.ok(others.length > 0, 'jobs: holds other jobs')
		assert.deepEqual(needs, others)
	})

	it('package.json prepublishOnly -> vendors the wheels and requires the built cli, no build', () => {
		const prepublish = readPackage().scripts?.prepublishOnly
		assert.equal(prepublish, 'npm run vendor && test -f dist/cli/index.js')
	})
})
