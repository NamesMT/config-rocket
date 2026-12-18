import { strToU8, zipSync } from 'fflate'
import { expect, it, vi } from 'vitest'
import { extractRocketConfigFromUint8 } from '~/helpers/binary'

it('rejects a missing config without scheduling a timer', async () => {
  const timer = vi.spyOn(globalThis, 'setTimeout')
  try {
    const result = extractRocketConfigFromUint8(zipSync({}))
    const check = expect(result).rejects.toThrow('No rocket config')
    await check
    expect(timer).not.toHaveBeenCalled()
  }
  finally {
    timer.mockRestore()
  }
})

it.each(['[]', 'true', '42', '"text"', 'null'])('rejects a non-object config %s', async (input) => {
  const zip = zipSync({ 'rocket.config.json5': strToU8(input) })
  await expect(extractRocketConfigFromUint8(zip)).rejects.toThrow('Invalid rocket config')
})

it('extracts JSON5 from a compressed config', async () => {
  const zip = zipSync({ 'rocket.config.json5': strToU8('{ parameters: [], }') })
  await expect(extractRocketConfigFromUint8(zip)).resolves.toEqual({ parameters: [] })
})
