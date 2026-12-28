import type { Bonus, Interlude, Question, Quiz } from './api'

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
  | { kind: 'intro' | 'collect' | 'points' | 'standings'; round: QuizRound }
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
  if (atEnd) return [...rounds.flatMap(ask), { kind: 'collect', round: last }, ...rounds.flatMap(answer), ...standings(last)]
  return rounds.flatMap((round) => [...ask(round), { kind: 'collect', round }, ...answer(round), ...standings(round)])
}

export interface Plan {
  /** Null when each answer is shown at once. */
  steps: Step[] | null
  final: { question: Question; screens: readonly FinalScreen[] } | null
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
    final: final && { question: final, screens },
    screens: (steps ?? main).length + (final ? screens.length : 0),
  }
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

/** Everything the printed sheets show. If it differs from what was printed, the sheets are out of date. */
export function sheetLayout(questions: Question[], bonuses: Bonus[], allIn: boolean): string {
  const { main, final } = splitFinal(byCategory(questions), allIn)
  const layout = main
    .map((q) => [q.category, q.type, q.options.length, q.number?.unit ?? ''].join(':'))
    .concat(bonuses.length > 0 ? 'extra' : [])
    .join('|')
  return final ? `${layout}|final:${final.type}:${final.options.length}:${final.number?.unit ?? ''}` : layout
}
