import type { Hookable, Hooks } from 'hookable'
import type { AnswerTokens } from './answers'
import type { ParseRocketConfigHooks, RocketConfig } from './config'
import type { FileOutputHooks } from '~/helpers/fs'
import type { ReactiveArgs } from '~/types'
import { readFile } from 'node:fs/promises'
import { escapeRegex } from '@namesmt/utils'
import { resolve } from 'pathe'
import { glob } from 'tinyglobby'
import { decodeFile, fileOutput } from '~/helpers/fs'
import { logger } from '~/helpers/logger'
import { outputPath } from '~/helpers/output-path'
import { parseRocketConfig, supplyFuel, supplyFuelToResolvedFilesBuilder } from './config'

export interface RocketAssembleHooks extends Hooks {
  onFrameFile: (args: ReactiveArgs<{
    filePath: string
  }> & {
    skipFile: (reason?: string) => void
  }) => void | Promise<void>
}

export interface SimpleRocketAssembleOptions {
  /**
   * Path to the rocket frame directory.
   */
  frameDir?: string

  /**
   * The variables map to put into the frame.
   */
  variables?: Record<string, string>

  /**
   * The excludes map to skip files from the frame.
   */
  excludes?: Record<string, boolean>

  /**
   * Files builder map to dynamically build files.
   */
  filesBuilder?: Record<string, { filePath: string, content: string }>

  /**
   * Output directory.
   */
  outDir: string

  /**
   * User answers referenced by tokens in `variables` and `filesBuilder`.
   *
   * @internal
   */
  answers?: AnswerTokens

  /**
   * A hookable instance to hook into the rocket assemble (and related) process.
   */
  hookable?: Hookable<RocketAssembleHooks & FileOutputHooks>
}

/** Expand variables until the text settles. Values are inserted literally, not as replacement patterns. */
function expandVariables(text: string, variables: Record<string, string>, filePath: string): string {
  const replacements = Object.entries(variables).map(([name, value]) => [new RegExp(escapeRegex(name), 'g'), value] as const)

  // Leaves room for long chains and for placeholder names that are themselves built from variables.
  const maxPasses = 2 * replacements.length + 2
  for (let pass = 0; pass < maxPasses; pass++) {
    const previous = text
    for (const [pattern, value] of replacements)
      text = text.replace(pattern, () => value)
    if (text === previous)
      return text
  }
  throw new Error(`Cannot expand variables in "${filePath}": some of them refer to themselves.`)
}

export async function simpleRocketAssemble(options: SimpleRocketAssembleOptions) {
  const {
    frameDir,
    variables = {},
    excludes = {},
    filesBuilder = {},
    outDir,
    answers,
    hookable,
  } = options

  const frameFiles = !frameDir ? [] : await glob(resolve(frameDir, '**'), { dot: true, cwd: frameDir })

  async function processFiles(files: Array<{
    source: 'frame' | 'filesBuilder'
    filePath: string
    key?: string
    content?: string
  }>) {
    for (const file of files) {
      let _skipFlag: string | undefined
      function skipFile(reason?: string) {
        _skipFlag ??= reason || 'no reason given'
      }

      let filePath = file.filePath
      const args = {
        get filePath() { return filePath },
        set filePath(value) { filePath = value },
        skipFile,
      }

      if (hookable) {
        await hookable.callHook('onFrameFile', args)
      }

      if (_skipFlag) {
        logger.debug(`Skipping file "${filePath}", reason: ${_skipFlag}`)
        continue
      }

      if (excludes[filePath]) {
        logger.debug(`Skipping excluded file: ${filePath}`)
        continue
      }

      const resolveFileContent = async () => {
        switch (file.source) {
          case 'frame':
            return decodeFile(await readFile(resolve(frameDir!, file.filePath)))
          case 'filesBuilder':
            return file.content!
          default:
            throw new Error(`Unexpected file source: ${file.source}`)
        }
      }

      const fileContent = await resolveFileContent()

      const destination = await outputPath(outDir, filePath)
      if (typeof fileContent !== 'string') {
        await fileOutput(destination, fileContent, { hookable })
        continue
      }

      const expanded = expandVariables(fileContent, variables, filePath)
      const fileContentFinal = answers?.insert(expanded, filePath) ?? expanded

      await fileOutput(destination, fileContentFinal, { hookable, mergeContent: 'deep' })
    }
  }

  // process frame files
  await processFiles(frameFiles.map(filePath => ({ source: 'frame', filePath })))

  // process filesBuilder files
  await processFiles(Object.entries(filesBuilder).map(([key, file]) => ({
    source: 'filesBuilder',
    filePath: file.filePath,
    key,
    content: file.content,
  })))
}

export interface RocketAssembleOptions {
  /**
   * The rocket config, or the path to a config file you trust.
   *
   * A path (including the default) may evaluate JS/TS. For a downloaded pack, pass the result of `parsePackedRocketConfig`.
   *
   * @default `rocket.config.ts` in parent of `frameDir`.
   */
  rocketConfig?: RocketConfig | string

  /**
   * Path to the rocket frame directory.
   */
  frameDir?: string

  /**
   * Path to the rocket fuel directory.
   */
  fuelDir?: string

  /**
   * The
   */

  /**
   * Output directory.
   */
  outDir: string

  /**
   * A hookable instance to hook into the rocket assemble (and related) process.
   */
  hookable?: Hookable<RocketAssembleHooks & ParseRocketConfigHooks & FileOutputHooks>
}
export async function rocketAssemble(options: RocketAssembleOptions) {
  const {
    frameDir,
    rocketConfig,
    fuelDir,
    outDir,
    hookable,
  } = options

  const configOrPath = rocketConfig ?? (frameDir && resolve(frameDir, '../rocket.config'))

  if (!configOrPath)
    throw new Error('`rocketConfig` is required when `frameDir` is not specified')

  const { resolvedExcludes, templates } = await parseRocketConfig(configOrPath, { hookable })

  await simpleRocketAssemble({
    frameDir,
    filesBuilder: fuelDir ? await supplyFuelToResolvedFilesBuilder(templates.filesBuilder, fuelDir) : templates.filesBuilder,
    variables: fuelDir ? await supplyFuel(templates.variables, fuelDir) : templates.variables,
    excludes: resolvedExcludes,
    answers: templates.answers,
    outDir,
    hookable,
  })
}
