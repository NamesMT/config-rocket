import { randomUUID } from 'node:crypto'
import { extname } from 'pathe'

/** JSON strings, with comments matched first so quotes inside them do not open a string. */
const jsonStringOrComment = /\/\/.*|\/\*[\s\S]*?\*\/|"[^"\\]*(?:\\.[^"\\]*)*"/g

/**
 * Keeps user answers apart from pack-authored text.
 *
 * Variables expand with a unique token standing in for each answer, then the answers are inserted once at the end, so nothing the user typed is ever treated as a placeholder.
 */
export class AnswerTokens {
  private readonly prefix = `\0${randomUUID()}:`
  private readonly pattern = new RegExp(`${this.prefix}(\\d+)\0`, 'g')
  private readonly answers: string[] = []

  add(answer: string): string {
    return `${this.prefix}${this.answers.push(answer) - 1}\0`
  }

  /** Insert the answers, escaping those that land inside a JSON string. */
  insert(text: string, filePath: string): string {
    if (!text.includes(this.prefix))
      return text

    const fill = (part: string, encode = (answer: string) => answer) =>
      part.replace(this.pattern, (_, index) => encode(this.answers[index]))

    if (['.json', '.jsonc'].includes(extname(filePath))) {
      text = text.replace(jsonStringOrComment, part =>
        part[0] === '"' ? fill(part, answer => JSON.stringify(answer).slice(1, -1)) : part)
    }
    return fill(text)
  }
}
