import type { Bonus, Game, Interlude, Question, Quiz, Scoring } from './api'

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

/**
 * Every screen of a quiz played with answer sheets, except the final. Without a final, the last category goes straight
 * to the result.
 */
export function stepsOf(rounds: QuizRound[], hasFinal: boolean): Step[] {
  return rounds.flatMap((round, i): Step[] => [
    { kind: 'intro', round },
    ...round.questions.map((q) => ({ kind: 'question' as const, round, ...q })),
    { kind: 'collect', round },
    ...round.questions.map((q) => ({ kind: 'answer' as const, round, ...q })),
    { kind: 'points', round },
    ...(hasFinal || i < rounds.length - 1 ? [{ kind: 'standings' as const, round }] : []),
  ])
}

export function sheetSteps(quiz: Quiz): Step[] {
  const { main, final } = splitFinal(byCategory(quiz.questions.map((q) => q.question)), quiz.twists.allIn)
  return stepsOf(roundsOf(main), final !== null)
}

/** The categories that something can come after. The last one goes straight to the result, unless there is a final. */
export function categoriesBeforeBreak(questions: Question[], allIn: boolean): string[] {
  const { main, final } = splitFinal(byCategory(questions), allIn)
  const categories = roundsOf(main).map((r) => r.category)
  return final ? categories : categories.slice(0, -1)
}

/** What the quizmaster chose to have after this category, if it still has something after it. */
export function interludeAfter(quiz: Quiz, category: string): Interlude | null {
  const possible = categoriesBeforeBreak(quiz.questions.map((q) => q.question), quiz.twists.allIn)
  return (possible.includes(category) && quiz.twists.interludes.find((i) => i.afterCategory === category)) || null
}

/** How many screens there are before the result. */
export function screensOf(quiz: Quiz, scoring: Scoring): number {
  const { main, final } = splitFinal(quiz.questions.map((q) => q.question), quiz.twists.allIn)
  return (scoring === 'SHEETS' ? sheetSteps(quiz).length : main.length) + (final ? FINAL_SCREENS.length : 0)
}

/** After the last category that has points. */
export function resumeSheetsAt(game: Game, steps: Step[]): number {
  const scored = (s: Step) =>
    s.kind === 'points' &&
    (game.roundPoints.some((p) => p.category === s.round.category) ||
      s.round.questions.some(({ question }) => game.points.some((p) => p.questionId === question.id)))
  return steps.findLastIndex(scored) + 1
}

/** Everything the printed sheets show. If it differs from what was printed, the sheets are out of date. */
export function sheetLayout(questions: Question[], bonuses: Bonus[], allIn: boolean): string {
  const { main, final } = splitFinal(byCategory(questions), allIn)
  const layout = main
    .map((q) => [q.category, q.type, q.options.length, q.number?.unit ?? '', bonuses.some((b) => b.questionId === q.id)].join(':'))
    .join('|')
  return final ? `${layout}|final:${final.type}:${final.options.length}:${final.number?.unit ?? ''}` : layout
}
