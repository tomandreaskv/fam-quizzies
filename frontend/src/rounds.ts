import type { Bonus, Interlude, Question, Quiz, Scoring } from './api'

/** One category, played from start to end and written on one answer sheet. */
export interface QuizRound {
  category: string
  /** Numbered through the whole quiz, the same way as in the editor and on the sheets. */
  questions: { question: Question; number: number }[]
}

/** The questions sorted so each category comes together. The categories come in the order they first appear. */
export function byCategory(questions: Question[]): Question[] {
  const categories = [...new Set(questions.map((q) => q.category))]
  return categories.flatMap((category) => questions.filter((q) => q.category === category))
}

/** The questions with the categories in this order. The questions in each keep their own order. */
export function inOrder(questions: Question[], categories: string[]): Question[] {
  return categories.flatMap((category) => questions.filter((q) => q.category === category))
}

export function isByCategory(questions: Question[]): boolean {
  return byCategory(questions).every((q, i) => q === questions[i])
}

export function roundsOf(questions: Question[]): QuizRound[] {
  const rounds: QuizRound[] = []
  byCategory(questions).forEach((question, i) => {
    if (rounds.at(-1)?.category !== question.category) rounds.push({ category: question.category, questions: [] })
    rounds.at(-1)!.questions.push({ question, number: i + 1 })
  })
  return rounds
}

export type Step =
  | { kind: 'intro' | 'collect' | 'answers' | 'points' | 'standings'; round: QuizRound }
  | { kind: 'question' | 'answer'; round: QuizRound; question: Question; number: number }

/** The final where each team bets some of its points. The category is shown first, and then the question. */
export const FINAL_SCREENS = ['bet', 'question', 'answer', 'settle'] as const
export type FinalScreen = (typeof FINAL_SCREENS)[number]

/** With a final, the last question is taken out of its category and played at the end. */
export function splitFinal(questions: Question[], allIn: boolean): { main: Question[]; final: Question | null } {
  return allIn && questions.length > 0
    ? { main: questions.slice(0, -1), final: questions.at(-1)! }
    : { main: questions, final: null }
}

interface StepOptions {
  /** All the answers wait until the last category is done. */
  atEnd: boolean
  /** Without points there is nothing to enter, and no standings. */
  points: boolean
  hasFinal: boolean
}

/**
 * Every screen of a quiz played with answer sheets, except the final. Without a final, the last category goes straight
 * to the result.
 */
export function stepsOf(rounds: QuizRound[], { atEnd, points, hasFinal }: StepOptions): Step[] {
  const last = rounds.at(-1)
  if (!last) return []
  const ask = (round: QuizRound): Step[] => [
    { kind: 'intro', round },
    ...round.questions.map((q) => ({ kind: 'question' as const, round, ...q })),
  ]
  const answer = (round: QuizRound): Step[] => [
    ...round.questions.map((q) => ({ kind: 'answer' as const, round, ...q })),
    ...(points ? [{ kind: 'points' as const, round }] : []),
  ]
  const standings = (round: QuizRound): Step[] =>
    points && (hasFinal || round !== last) ? [{ kind: 'standings', round }] : []
  if (atEnd) {
    // The answers come category by category too, so each of them gets a screen of its own again.
    const answers = (round: QuizRound): Step[] => [{ kind: 'answers', round }, ...answer(round)]
    return [...rounds.flatMap(ask), { kind: 'collect', round: last }, ...rounds.flatMap(answers), ...standings(last)]
  }
  return rounds.flatMap((round) => [...ask(round), { kind: 'collect', round }, ...answer(round), ...standings(round)])
}

export interface Plan {
  /** Null when each answer is shown at once. */
  steps: Step[] | null
  final: { question: Question; screens: readonly FinalScreen[] } | null
  /** Every question in the order it is played, except the one in the final. */
  main: Question[]
  /** How many screens there are before the result. */
  screens: number
}

/** The screens of the evening. The rehearsal has the same ones, except those that need teams. */
export function planOf(quiz: Quiz, rehearsal: boolean): Plan {
  const game = rehearsal ? null : quiz.game
  const scoring = game?.scoring ?? quiz.scoring
  const sheets = scoring !== 'LIVE'
  const questions = quiz.questions.map((q) => q.question)
  const withFinal = quiz.twists.allIn && (game !== null || (rehearsal && sheets))
  const { main, final } = splitFinal(sheets ? byCategory(questions) : questions, withFinal)
  const steps = sheets
    ? stepsOf(roundsOf(main), { atEnd: scoring === 'SHEETS_AT_END', points: game !== null, hasFinal: final !== null })
    : null
  const screens = FINAL_SCREENS.filter((screen) => game || screen !== 'settle')
  return {
    steps,
    main,
    final: final && { question: final, screens },
    screens: (steps ?? main).length + (final ? screens.length : 0),
  }
}

/**
 * The category that starts with this question, for a quiz without answer sheets. Null when the categories are mixed, or
 * there is only one, because then there is nothing to announce.
 */
export function roundStartingAt(questions: Question[], index: number): { rounds: QuizRound[]; at: number } | null {
  const rounds = roundsOf(questions)
  if (rounds.length < 2 || !isByCategory(questions)) return null
  const at = rounds.findIndex((r) => r.questions[0].number === index + 1)
  return at < 0 ? null : { rounds, at }
}

/** The categories that something can come after. The last one goes straight to the result, unless there is a final. */
export function categoriesBeforeBreak(questions: Question[], allIn: boolean): string[] {
  const { main, final } = splitFinal(byCategory(questions), allIn)
  const categories = roundsOf(main).map((r) => r.category)
  return final ? categories : categories.slice(0, -1)
}

/** What the quizmaster chose to have after this category, if it still has something after it, and there are standings. */
export function interludeAfter(quiz: Quiz, category: string): Interlude | null {
  if (quiz.game?.scoring === 'SHEETS_AT_END') return null
  const possible = categoriesBeforeBreak(quiz.questions.map((q) => q.question), quiz.twists.allIn)
  return (possible.includes(category) && quiz.twists.interludes.find((i) => i.afterCategory === category)) || null
}

/** One sheet for each category, or one for the whole quiz. */
export const SHEET_KINDS = ['CATEGORY', 'WHOLE'] as const
export type SheetKind = (typeof SHEET_KINDS)[number]

/** A category on a page of the sheet for the whole quiz. */
export interface PagePart {
  round: QuizRound
  /** False when the category goes on on the next page. */
  complete: boolean
}

/** In CSS pixels on an A4 page, between the top and the bottom of the sheet, with some room for printers with wide margins. The styles for .whole use the same numbers. */
const PAGE_HEIGHT = 860
const PART_HEADING = 40
const PART_LINE = 34

/** Divides the sheet for the whole quiz into pages. A category is only split if it is too long for one page. */
export function pagesOf(rounds: QuizRound[]): PagePart[][] {
  const pages: PagePart[][] = []
  const longest = Math.floor((PAGE_HEIGHT - PART_HEADING) / PART_LINE)
  let left = 0
  for (const round of rounds) {
    for (let from = 0; from < round.questions.length; from += longest) {
      const questions = round.questions.slice(from, from + longest)
      const height = PART_HEADING + questions.length * PART_LINE
      if (height > left) {
        pages.push([])
        left = PAGE_HEIGHT
      }
      pages.at(-1)!.push({ round: { ...round, questions }, complete: from + longest >= round.questions.length })
      left -= height
    }
  }
  return pages
}

const WHOLE_PREFIX = 'whole|'

export const printedKind = (printedSheet: string | null): SheetKind => (printedSheet?.startsWith(WHOLE_PREFIX) ? 'WHOLE' : 'CATEGORY')

/** One sheet for the whole quiz can only be handed in at the end. */
export const sheetKindsFor = (scoring: Scoring): readonly SheetKind[] => (scoring === 'SHEETS_AT_END' ? SHEET_KINDS : ['CATEGORY'])

/** True if the quiz, or the way it is played, no longer fits the sheets that were printed. */
export function printOutdated(quiz: Quiz, scoring: Scoring): boolean {
  if (!quiz.printedSheet) return false
  const kind = printedKind(quiz.printedSheet)
  return !sheetKindsFor(scoring).includes(kind) || quiz.printedSheet !== sheetLayout(quiz.questions.map((q) => q.question), quiz.bonuses, quiz.twists.allIn, kind)
}

/** Everything the printed sheets show. If it differs from what was printed, the sheets are out of date. */
export function sheetLayout(questions: Question[], bonuses: Bonus[], allIn: boolean, kind: SheetKind = 'CATEGORY'): string {
  const { main, final } = splitFinal(byCategory(questions), allIn)
  const layout = (kind === 'WHOLE' ? WHOLE_PREFIX : '') + main
    .map((q) => [q.category, q.type, q.options.length, q.number?.unit ?? ''].join(':'))
    .concat(bonuses.length > 0 ? 'extra' : [])
    .join('|')
  return final ? `${layout}|final:${final.type}:${final.options.length}:${final.number?.unit ?? ''}` : layout
}
