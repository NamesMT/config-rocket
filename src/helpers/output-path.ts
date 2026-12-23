import { lstat } from 'node:fs/promises'
import { resolve } from 'pathe'

/** `.git`, including the spellings Windows resolves to it. Git can run commands named in these files. */
const gitDirectory = /^(?:\.git|git~\d+)[. ]*$/i

/** Characters some file systems drop when comparing names. */
const ignorable = /\p{Default_Ignorable_Code_Point}/gu

/** Resolve a portable archive or assembly path without following existing links. */
export async function outputPath(root: string, name: string) {
  const parts = name.replaceAll('\\', '/').split('/')
  const invalid = () => new Error(`Invalid output path: ${name}`)
  if (!parts[0] || name.includes('\0') || name.includes(':') || parts.includes('..'))
    throw invalid()

  const segments = parts.filter(part => part && part !== '.')
  if (!segments.length || segments.some(segment => gitDirectory.test(segment.replace(ignorable, ''))))
    throw invalid()

  let current = resolve(root)
  for (const segment of segments) {
    current = resolve(current, segment)
    const stat = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT')
        throw error
    })
    if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1))
      throw invalid()
  }
  return current
}
