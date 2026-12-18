import { mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { unpackFromUint8 } from '~/cli/unpack'
import { simpleRocketAssemble } from '~/rocket/assemble'
import { supplyFuel } from '~/rocket/config'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'rocket-output-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

it('extracts nested files from archives with directory markers', async () => {
  const bytes = zipSync({ 'config/': new Uint8Array(), 'config/file.txt': strToU8('ok') })
  await unpackFromUint8(bytes, { cwd: root, nonAssemblyBehavior: true })
  expect(await readFile(join(root, 'config/file.txt'), 'utf8')).toBe('ok')
})

it('validates all archive destinations before writing files', async () => {
  const bytes = zipSync({ 'first.txt': strToU8('ok'), '../outside.txt': strToU8('invalid') })
  await expect(unpackFromUint8(bytes, { cwd: join(root, 'output'), nonAssemblyBehavior: true })).rejects.toThrow('Invalid output path')
  expect(await readdir(root)).toEqual([])
})

it('rejects output through an existing directory link', async () => {
  await symlink(root, join(root, 'link'), 'junction')
  const filesBuilder = { sample: { filePath: 'link/file.txt', content: 'x' } }
  await expect(simpleRocketAssemble({ outDir: root, filesBuilder })).rejects.toThrow('Invalid output path')
  expect(await readdir(root)).toEqual(['link'])
})

it('keeps arbitrary bytes and byte order marks in plain ZIP files', async () => {
  const image = new Uint8Array([137, 80, 78, 71, 0, 255])
  const text = new Uint8Array([239, 187, 191, 97])
  await unpackFromUint8(zipSync({ 'icon.png': image, 'note.txt': text }), { cwd: root, nonAssemblyBehavior: true })
  expect(new Uint8Array(await readFile(join(root, 'icon.png')))).toEqual(image)
  expect(new Uint8Array(await readFile(join(root, 'note.txt')))).toEqual(text)
})

it('preserves binary frame assets during assembly', async () => {
  const data = new Uint8Array([0, 255, 97, 98])
  const frameDir = join(root, 'frame')
  const outDir = join(root, 'out')
  await unpackFromUint8(zipSync({ 'icon.png': data }), { cwd: frameDir, nonAssemblyBehavior: true })
  await simpleRocketAssemble({ frameDir, outDir, variables: { ab: 'changed' } })
  expect(new Uint8Array(await readFile(join(outDir, 'icon.png')))).toEqual(data)
})

it('requires fuel references to stay in the fuel directory', async () => {
  await expect(supplyFuel({ name: 'fuel:../note.txt' }, join(root, 'fuel'))).rejects.toThrow('Invalid output path')
})
