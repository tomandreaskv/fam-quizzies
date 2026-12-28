import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game, Question } from '../src/api.ts'
import { isByCategory, resumeSheetsAt, roundsOf, sheetLayout, stepsOf } from '../src/rounds.ts'

const q = (id: string, category: string, type = 'TRUE_FALSE') => ({ id, category, type, options: [], number: null }) as unknown as Question
const mixed = [q('1', 'music'), q('2', 'film'), q('3', 'music')]

test('each category comes together, with one number through the whole quiz', () => {
  assert.equal(isByCategory(mixed), false)
  const rounds = roundsOf(mixed)
  assert.deepEqual(rounds.map((r) => [r.category, r.questions.map((x) => `${x.number}:${x.question.id}`)]), [
    ['music', ['1:1', '2:3']],
    ['film', ['3:2']],
  ])
  assert.equal(isByCategory(rounds.flatMap((r) => r.questions.map((x) => x.question))), true)
})

test('no answer comes before the sheets in that category are handed in', () => {
  assert.deepEqual(stepsOf(roundsOf(mixed)).map((s) => s.kind), [
    'intro', 'question', 'question', 'collect', 'answer', 'answer', 'points', 'standings',
    'intro', 'question', 'collect', 'answer', 'points',
  ])
})

test('the quiz goes on after the last category with points', () => {
  const steps = stepsOf(roundsOf(mixed))
  const game = { roundPoints: [], points: [] } as unknown as Game
  assert.equal(resumeSheetsAt(game, steps), 0)
  assert.equal(resumeSheetsAt({ ...game, roundPoints: [{ teamId: 'a', category: 'music', points: 2 }] }, steps), 7)
  assert.equal(resumeSheetsAt({ ...game, points: [{ teamId: 'a', questionId: '2', bonus: false }] }, steps), 13)
})

test('the sheets are out of date when their layout changes, but not when only a text does', () => {
  const printed = sheetLayout(mixed, [])
  assert.equal(sheetLayout([{ ...mixed[0], id: 'copy', text: 'New' }, mixed[1], mixed[2]], []), printed)
  assert.notEqual(sheetLayout([mixed[0], mixed[2]], []), printed)
  assert.notEqual(sheetLayout([q('1', 'music', 'CLOSEST_NUMBER'), mixed[1], mixed[2]], []), printed)
  assert.notEqual(sheetLayout(mixed, [{ questionId: '1', text: '' }]), printed)
})
