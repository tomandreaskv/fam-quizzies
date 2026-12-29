import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AiCosts } from '../src/api.ts'
import { dollars, forecast, perNewQuestion, perQuiz } from '../src/cost.ts'

const quiz = (id: string, cost: number, newFromAi: number) => ({ id, title: id, questions: 20, newFromAi, dollars: cost })
const costs = (part: Partial<AiCosts> = {}): AiCosts => ({ total: 0, quizzes: [], deleted: 0, deletedCount: 0, work: {}, withoutPrice: 0, ...part })

test('averages count deleted quizzes, and only questions the AI wrote', () => {
  const some = costs({ quizzes: [quiz('a', 1, 10), quiz('b', 0.5, 5), quiz('songs only', 0.3, 0)], deleted: 0.2, deletedCount: 1 })
  assert.equal(perQuiz(some), 0.5)
  assert.ok(Math.abs(perNewQuestion(some)! - 0.1) < 1e-9)
  assert.equal(perQuiz(costs()), null)
  assert.equal(perNewQuestion(costs({ quizzes: [quiz('songs only', 0.3, 0)] })), null)
})

test('the forecast needs every number, and can be a loss', () => {
  assert.deepEqual(forecast({ quizzes: 100, newQuestions: 20, questionCost: 0.25, price: 4 }), { costPerQuiz: 5, costPerMonth: 500, leftPerMonth: -100 })
  assert.equal(forecast({ quizzes: 100, newQuestions: 20, questionCost: NaN, price: 4 }), null)
})

test('small amounts have more decimals', () => {
  assert.equal(dollars(0.0432, 'nb'), '0,043 dollar')
  assert.equal(dollars(-100, 'en'), '−$100.00')
})
