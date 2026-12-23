import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { strToU8, zipSync } from 'fflate'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackFromUint8 } from '~/cli/unpack'
import { bundleConfigPack } from '~/rocket/bundle'

let root: string
let marker: string
let cwd: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'rocket-install-'))
  marker = join(root, 'marker')
  cwd = join(root, 'out')
  vi.stubEnv('XDG_CACHE_HOME', join(root, 'cache'))
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

/** Only records that the module was evaluated. */
const esModule = () => `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(marker)}, '')\nexport default {}\n`
const cjsModule = () => `require('node:fs').writeFileSync(${JSON.stringify(marker)}, '')\nmodule.exports = {}\n`

function install(files: Record<string, string>) {
  const entries = Object.entries({ 'frame/note.txt': 'KEY', ...files })
  return unpackFromUint8(zipSync(Object.fromEntries(entries.map(([name, text]) => [name, strToU8(text)]))), { cwd })
}
const note = () => readFile(join(cwd, 'note.txt'), 'utf8')

describe('pack installation treats the config as data', () => {
  it.each(['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'])('does not evaluate a sibling rocket.config.%s', async (extension) => {
    await install({
      'rocket.config.json5': `{ variablesResolver: { KEY: 'value' } }`,
      [`rocket.config.${extension}`]: extension.startsWith('c') ? cjsModule() : esModule(),
    })
    expect(existsSync(marker)).toBe(false)
    expect(await note()).toBe('value')
  })

  it.each(['./layer.mjs', './frame'])('rejects a config that extends %s', async (layer) => {
    await expect(install({
      'rocket.config.json5': JSON.stringify({ extends: layer }),
      'layer.mjs': esModule(),
    })).rejects.toThrow('"extends" is not supported')
    expect(existsSync(marker)).toBe(false)
    expect(existsSync(cwd)).toBe(false)
  })

  it('does not request remote layers', async () => {
    let requests = 0
    const server = createServer((_, response) => {
      requests++
      response.statusCode = 404
      response.end()
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as AddressInfo
      await expect(install({
        'rocket.config.json5': JSON.stringify({ extends: `http://127.0.0.1:${port}/layer` }),
      })).rejects.toThrow()
      expect(requests).toBe(0)
    }
    finally {
      server.closeAllConnections()
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('ignores rc, package.json, dotenv and environment overrides', async () => {
    const layer = { variablesResolver: { KEY: 'changed' } }
    await install({
      'rocket.config.json5': JSON.stringify({
        $test: layer,
        $env: { test: layer },
        variablesResolver: { KEY: 'value' },
      }),
      '.rocketrc': 'extends=./layer.mjs\nvariablesResolver.EXTRA=changed\n',
      '.env': 'ROCKET_INSTALL_TEST=changed\n',
      'package.json': JSON.stringify({ rocket: layer }),
      'layer.mjs': esModule(),
    })
    expect(existsSync(marker)).toBe(false)
    expect(process.env.ROCKET_INSTALL_TEST).toBeUndefined()
    expect(await note()).toBe('value')
  })

  it.each([
    ['malformed JSON5', '{'],
    ['a non-object', '[]'],
    ['an invalid resolver', '{ parameters: [{ id: "x", resolver: { operation: "other" } }] }'],
  ])('rejects %s before writing files', async (_, config) => {
    await expect(install({ 'rocket.config.json5': config })).rejects.toThrow('Invalid config pack')
    expect(existsSync(cwd)).toBe(false)
  })

  it('keeps special resolver keys out of shared prototypes', async () => {
    await install({
      'rocket.config.json5': `{
        parameters: [{ id: 'undefined', resolver: { operation: 'resolvable', resolvable: { type: '$or', a: 'shared', b: 'x' } } }],
        variablesResolver: { KEY: 'constructor' },
        filesBuildResolver: { "__proto__": { filePath: 'built.txt', content: 'fuel:built.txt' } },
      }`,
      'fuel/built.txt': 'built',
    })
    const polluted = Object.hasOwn(Object.prototype, 'content')
    delete (Object.prototype as any).content
    expect(polluted).toBe(false)
    expect(await note()).toBe('constructor')
    expect(await readFile(join(cwd, 'built.txt'), 'utf8')).toBe('built')
  })

  it.each(['.git/config', 'nested/.GIT/hooks/post-checkout', '.git./config', 'GIT~1/config', '.g\u200Cit/config', '.git\uFEFF/config'])('rejects output to Git metadata: %s', async (name) => {
    await expect(install({ 'rocket.config.json5': '{}', [`frame/${name}`]: 'x' })).rejects.toThrow('Invalid output path')
    await expect(install({
      'rocket.config.json5': JSON.stringify({ filesBuildResolver: { file: { filePath: name, content: 'fuel:x' } } }),
      'fuel/x': 'x',
    })).rejects.toThrow('Invalid output path')
    expect(existsSync(cwd) ? await readdir(cwd) : []).not.toContain(name.split('/')[0])
  })

  it('still bundles a local TypeScript config with layers', async () => {
    const source = join(root, 'source')
    await mkdir(join(source, 'frame'), { recursive: true })
    await writeFile(join(source, 'frame/note.txt'), 'KEY')
    await writeFile(join(source, 'base.ts'), `export default { variablesResolver: { KEY: 'value' as string } }`)
    await writeFile(join(source, 'rocket.config.ts'), `export default { extends: './base.ts' }`)
    const { data } = await bundleConfigPack({ frameDir: join(source, 'frame'), outDir: join(root, 'bundle') })
    await unpackFromUint8(data, { cwd })
    expect(await note()).toBe('value')
  })
})
