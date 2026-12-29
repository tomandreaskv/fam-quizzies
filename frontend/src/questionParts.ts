import type { Question } from './api'

/** What a period can end without ending the sentence. */
const SHORT = new Set(
  'f.eks ca kl nr st dr mr mrs ms jr sr prof bl.a m.fl o.l osv etc dvs evt pga jf vs ev inkl maks min mill mrd tlf s.k e.g i.e a.m p.m f.kr e.kr feat ft vol no'.split(' '),
)

/** A period, question mark or exclamation mark with any closing quotes, and then something that can start a sentence. */
const END = /([.!?…]+[»”"')\]]*)\s+(?=[«“"'(¿¡]*[\p{Lu}\d])/gu

function sentences(text: string) {
  const found: string[] = []
  let from = 0
  for (const end of text.matchAll(END)) {
    const last = text.slice(from, end.index).split(/\s/).at(-1)!.replace(/^[«“"'(]+/, '')
    // «J. R. R. Tolkien», «ca. 1900» and «17. Mai» go on, but «i 1995. Hvor» doesn't.
    if (end[1] === '.' && (SHORT.has(last.toLowerCase()) || /^(\p{L}|\d{1,2})$/u.test(last))) continue
    found.push(text.slice(from, end.index + end[1].length))
    from = end.index + end[0].length
  }
  return [...found, text.slice(from)].filter((s) => s.trim() !== '')
}

export interface QuestionParts {
  /** What is told first. */
  before: string
  /** What the teams have to answer. */
  asked: string
  /** What is told afterwards. */
  after: string
}

/** Finds the question itself in a text that also tells something. A text with one sentence is all question. */
export function questionParts({ text, type }: Pick<Question, 'text' | 'type'>): QuestionParts {
  const all = sentences(text.trim())
  const asks = (s: string) => /\?[»”"')\]]*$/.test(s)
  // A statement is the last thing said, also if «True or false?» comes after it. The same goes for «Name the band.»
  const last = type === 'TRUE_FALSE' ? all.findLastIndex((s) => !asks(s)) : all.findLastIndex(asks)
  const to = last < 0 ? all.length - 1 : last
  // Two questions in a row belong together.
  const from = type !== 'TRUE_FALSE' && last >= 0 ? all.findIndex(asks) : to
  return { before: all.slice(0, from).join(' '), asked: all.slice(from, to + 1).join(' '), after: all.slice(to + 1).join(' ') }
}
