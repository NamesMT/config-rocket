import type { RocketConfig } from '~/rocket/config'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { consola } from 'consola'
import { strToU8, zipSync } from 'fflate'
import { createHooks } from 'hookable'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackFromUint8 } from '~/cli/unpack'
import { simpleRocketAssemble } from '~/rocket/assemble'

let cwd: string
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'rocket-values-'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(cwd, { recursive: true, force: true })
})

function install(config: RocketConfig, files: Record<string, string> = {}, hookable?: any) {
  const entries = Object.entries({ 'rocket.config.json5': JSON.stringify(config), ...files })
  return unpackFromUint8(zipSync(Object.fromEntries(entries.map(([name, text]) => [name, strToU8(text)]))), { cwd, hookable })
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
    answerWith('fuel:typed by the user')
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
    expect(await output('answer.txt')).toBe('fuel:typed by the user')
    expect(await output('unmet.txt')).toBe('')
    expect(await output('fuel.txt')).toBe('from fuel')
  })
})

describe('prompt answers', () => {
  const awkward = ['s3cr$$et', 'p$&w', 'a$`b', 'q$\'z', '$1', 'x{{K}}y', 'x{{OTHER}}y', '{b}', '$other']

  it.each(awkward)('inserts %s unchanged', async (answer) => {
    answerWith(answer, 'second')
    await install({
      parameters: [textPrompt('$answer'), textPrompt('$other')],
      variablesResolver: {
        '{{K}}': '$answer',
        '{{OTHER}}': 'other',
        '{{FORMAT}}': { type: 'format', a: '$answer', b: '$other', result: '{a}|{b}|{{OTHER}}' },
        '{{OR}}': { type: '$or', a: '$answer', b: 'fallback' },
        '{{FUEL}}': 'fuel:block',
      },
    }, { 'frame/a.txt': 'pre {{K}} post\n{{FORMAT}}\n{{OR}}\n{{FUEL}}', 'fuel/block': 'block {{K}}' })
    expect(await output('a.txt')).toBe(`pre ${answer} post\n${answer}|second|other\n${answer}\nblock ${answer}`)
  })

  it('inserts answers supplied through the onParameter hook unchanged', async () => {
    const hookable = createHooks<any>()
    hookable.hook('onParameter', ({ parameter, resolvedParameters }: any) => {
      resolvedParameters[parameter.id] = 'x{{K}}$&'
    })
    await install({ parameters: [textPrompt('$answer')], variablesResolver: { '{{K}}': '$answer' } }, { 'frame/a.txt': '{{K}}' }, hookable)
    expect(await output('a.txt')).toBe('x{{K}}$&')
  })

  it('uses parameters added or changed by later onParameter calls', async () => {
    const hookable = createHooks<any>()
    hookable.hook('onParameter', ({ parameter, resolvedParameters }: any) => {
      if (parameter.id === '$second')
        Object.assign(resolvedParameters, { $extra: 'added', $first: 'x{{K}}$&', $computed: 'edited' })
    })
    answerWith('old', 'two')
    await install({
      parameters: [
        textPrompt('$first'),
        { id: '$computed', resolver: { operation: 'resolvable', resolvable: { type: 'format', a: '$first', b: '', result: '<{a}>' } } },
        textPrompt('$second'),
      ],
      variablesResolver: {
        '{{K}}': '$first',
        '{{EXTRA}}': '$extra',
        '{{COMPUTED}}': '$computed',
        '{{FORMAT}}': { type: 'format', a: '$first', b: '$extra', result: '{a}|{b}' },
      },
    }, { 'frame/a.txt': '{{K}} {{EXTRA}} {{COMPUTED}} {{FORMAT}}' }, hookable)
    expect(await output('a.txt')).toBe('x{{K}}$& added edited x{{K}}$&|added')
  })

  it.each([[''], ['{{K}}']])('handles very long JSON strings next to "%s"', async (placeholder) => {
    answerWith('"')
    const long = 'a'.repeat(12_000_000)
    await install({
      parameters: [textPrompt('$answer')],
      variablesResolver: { '{{K}}': '$answer' },
    }, { 'frame/a.json': JSON.stringify({ long, answer: placeholder }) })
    const parsed = JSON.parse(await output('a.json'))
    expect(parsed.long === long).toBe(true)
    expect(parsed.answer).toBe(placeholder && '"')
  })

  it('keeps values changed by later hooks and lets answers select fuel', async () => {
    const hookable = createHooks<any>()
    hookable.hook('onVariableResolver', ({ resolvedVariables }: any) => {
      if ('{{K}}' in resolvedVariables)
        resolvedVariables['{{K}}'] = 'hooked'
      resolvedVariables['{{EXTRA}}'] = 'extra'
    })
    answerWith('one')
    await install({
      parameters: [textPrompt('$answer')],
      variablesResolver: { '{{K}}': '$answer', '{{FUEL}}': { type: 'format', a: '$answer', b: '', result: 'fuel:{a}.md' } },
    }, { 'frame/a.txt': '{{K}} {{EXTRA}} {{FUEL}}', 'fuel/one.md': 'chosen' }, hookable)
    expect(await output('a.txt')).toBe('hooked extra chosen')
  })

  it('escapes answers inside JSON strings only', async () => {
    const answer = 'say "hi" C:\\new\nline'
    answerWith(answer, '42')
    const template = '{ "text": "<{{K}}>", "{{K}}": 1, "number": {{N}} }'
    await install({
      parameters: [textPrompt('$answer'), textPrompt('$number')],
      variablesResolver: { '{{K}}': '$answer', '{{N}}': '$number' },
    }, { 'frame/a.json': template, 'frame/b.jsonc': `// it's "{{N}}\n${template}`, 'frame/c.txt': '"{{K}}"' })
    const expected = { text: `<${answer}>`, [answer]: 1, number: 42 }
    expect(JSON.parse(await output('a.json'))).toEqual(expected)
    const jsonc = await output('b.jsonc')
    expect(jsonc.split('\n')[0]).toBe('// it\'s "42')
    expect(JSON.parse(jsonc.slice(jsonc.indexOf('\n')))).toEqual(expected)
    expect(await output('c.txt')).toBe(`"${answer}"`)
  })
})

describe('simpleRocketAssemble variables', () => {
  const assemble = (content: string, variables: Record<string, string>) =>
    simpleRocketAssemble({ outDir: cwd, variables, filesBuilder: { a: { filePath: 'a.txt', content } } })

  it('inserts replacement patterns literally and still expands nested variables', async () => {
    await assemble('{{A}}', { '{{B}}': 'p$&$$', '{{A}}': '<{{B}}>' })
    expect(await output('a.txt')).toBe('<p$&$$>')
  })

  it('reports a variable that keeps expanding into itself', async () => {
    await expect(assemble('{{A}}', { '{{A}}': 'x{{A}}' })).rejects.toThrow('refer to themselves')
  })
})
