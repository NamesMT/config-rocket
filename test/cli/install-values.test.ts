import type { RocketConfig } from '~/rocket/config'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { consola } from 'consola'
import { strToU8, zipSync } from 'fflate'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackFromUint8 } from '~/cli/unpack'

let cwd: string
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'rocket-values-'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(cwd, { recursive: true, force: true })
})

function install(config: RocketConfig, files: Record<string, string> = {}) {
  const entries = Object.entries({ 'rocket.config.json5': JSON.stringify(config), ...files })
  return unpackFromUint8(zipSync(Object.fromEntries(entries.map(([name, text]) => [name, strToU8(text)]))), { cwd })
}
const output = (name: string) => readFile(join(cwd, name), 'utf8')

const textPrompt = (id: string) => ({ id, resolver: { operation: 'prompt', type: 'text', label: id } } as const)
function answerWith(...answers: string[]) {
  const prompt = vi.spyOn(consola, 'prompt')
  for (const answer of answers)
    prompt.mockResolvedValueOnce(answer as any)
}

describe('literal filesBuildResolver content', () => {
  it('writes literal, answered and unmet content', async () => {
    answerWith('typed by the user')
    await install({
      parameters: [textPrompt('$answer')],
      filesBuildResolver: {
        literal: { filePath: 'literal.txt', content: 'hello world' },
        answer: { filePath: 'answer.txt', content: '$answer' },
        unmet: { filePath: 'unmet.txt', content: { type: 'match', a: '$answer', b: 'other', result: 'fuel:x' } },
        fuel: { filePath: 'fuel.txt', content: 'fuel:x' },
      },
    }, { 'fuel/x': 'from fuel' })
    expect(await output('literal.txt')).toBe('hello world')
    expect(await output('answer.txt')).toBe('typed by the user')
    expect(await output('unmet.txt')).toBe('')
    expect(await output('fuel.txt')).toBe('from fuel')
  })
})
