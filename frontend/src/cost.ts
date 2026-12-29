import type { AiCosts, Language } from './api'

/** Small amounts need more decimals, or every question would cost the same. */
export function dollars(amount: number, language: Language): string {
  const digits = Math.abs(amount) > 0 && Math.abs(amount) < 0.1 ? 3 : 2
  const number = Math.abs(amount).toLocaleString(language === 'nb' ? 'nb-NO' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const sign = amount < 0 ? '−' : ''
  return language === 'nb' ? `${sign}${number} dollar` : `${sign}$${number}`
}

/** What a quiz has cost on average, also those that are deleted. Null if the AI has made none. */
export function perQuiz(costs: AiCosts): number | null {
  const count = costs.quizzes.length + costs.deletedCount
  return count === 0 ? null : (costs.quizzes.reduce((sum, q) => sum + q.dollars, 0) + costs.deleted) / count
}

/** Everything the AI did for the quizzes, divided by the questions it wrote that are still in them. Null if there are none. */
export function perNewQuestion(costs: AiCosts): number | null {
  const written = costs.quizzes.filter((q) => q.newFromAi > 0)
  const count = written.reduce((sum, q) => sum + q.newFromAi, 0)
  return count === 0 ? null : written.reduce((sum, q) => sum + q.dollars, 0) / count
}

export interface Plan {
  quizzes: number
  newQuestions: number
  questionCost: number
  price: number
}

/** What a service would have left when the AI is paid, for each quiz and in a month. Null if a number is missing. */
export function forecast({ quizzes, newQuestions, questionCost, price }: Plan) {
  if (![quizzes, newQuestions, questionCost, price].every((n) => Number.isFinite(n) && n >= 0)) return null
  const costPerQuiz = newQuestions * questionCost
  return { costPerQuiz, costPerMonth: costPerQuiz * quizzes, leftPerMonth: (price - costPerQuiz) * quizzes }
}
