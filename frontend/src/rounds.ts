import type { Bonus, Game, Question } from './api'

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

/** Every screen of a quiz played with answer sheets. The last category goes straight to the result. */
export function stepsOf(rounds: QuizRound[]): Step[] {
  return rounds.flatMap((round, i): Step[] => [
    { kind: 'intro', round },
    ...round.questions.map((q) => ({ kind: 'question' as const, round, ...q })),
    { kind: 'collect', round },
    ...round.questions.map((q) => ({ kind: 'answer' as const, round, ...q })),
    { kind: 'points', round },
    ...(i < rounds.length - 1 ? [{ kind: 'standings' as const, round }] : []),
  ])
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
export function sheetLayout(questions: Question[], bonuses: Bonus[]): string {
  return byCategory(questions)
    .map((q) => [q.category, q.type, q.options.length, q.number?.unit ?? '', bonuses.some((b) => b.questionId === q.id)].join(':'))
    .join('|')
}
