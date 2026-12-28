import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Question, Quiz } from '../src/api.ts'
import { byCategory, categoriesBeforeBreak, inOrder, isByCategory, pagesOf, planOf, printOutdated, roundsOf, roundStartingAt, sheetLayout, splitFinal, stepsOf } from '../src/rounds.ts'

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
  assert.deepEqual(stepsOf(roundsOf(mixed), { atEnd: false, points: true, hasFinal: false }).map((s) => s.kind), [
    'intro', 'question', 'question', 'collect', 'answer', 'answer', 'points', 'standings',
    'intro', 'question', 'collect', 'answer', 'points',
  ])
})

test('the answers can wait until every category is done', () => {
  const kinds = (hasFinal: boolean) => stepsOf(roundsOf(mixed), { atEnd: true, points: true, hasFinal }).map((s) => s.kind)
  const all = ['intro', 'question', 'question', 'intro', 'question', 'collect', 'answers', 'answer', 'answer', 'points', 'answers', 'answer', 'points']
  assert.deepEqual(kinds(false), all)
  assert.deepEqual(kinds(true), [...all, 'standings'])
})

test('without sheets, a category is announced at its first question', () => {
  const grouped = byCategory(mixed)
  assert.deepEqual(grouped.map((_, i) => roundStartingAt(grouped, i)?.at ?? null), [0, null, 1])
  assert.equal(roundStartingAt(mixed, 0), null, 'the categories are mixed')
  assert.equal(roundStartingAt(grouped.slice(0, 2), 0), null, 'there is only one category')
})

test('the rehearsal has the same order as the evening, without the screens that need teams', () => {
  const twists = { interludes: [], wheelFields: [], dares: [], allIn: false }
  const quiz = (part: object) =>
    ({ questions: mixed.map((question) => ({ question })), scoring: 'SHEETS', twists, game: { scoring: 'SHEETS' }, ...part }) as unknown as Quiz
  assert.deepEqual(planOf(quiz({}), true).steps!.map((s) => s.kind), [
    'intro', 'question', 'question', 'collect', 'answer', 'answer', 'intro', 'question', 'collect', 'answer',
  ])
  assert.equal(planOf(quiz({ scoring: 'LIVE' }), true).steps, null)
  // A quiz that has started keeps the way it was started with.
  assert.equal(planOf(quiz({ scoring: 'LIVE' }), false).screens, 13)
  const allIn = { ...twists, allIn: true }
  assert.deepEqual(planOf(quiz({ twists: allIn }), true).final!.screens, ['bet', 'question', 'answer'])
  assert.equal(planOf(quiz({ twists: allIn, game: null }), false).final, null)
})

test('the sheets are out of date when their layout changes, but not when only a text does', () => {
  const printed = sheetLayout(mixed, [], false)
  assert.equal(sheetLayout([{ ...mixed[0], id: 'copy', text: 'New' }, mixed[1], mixed[2]], [], false), printed)
  assert.notEqual(sheetLayout([mixed[0], mixed[2]], [], false), printed)
  assert.notEqual(sheetLayout([q('1', 'music', 'CLOSEST_NUMBER'), mixed[1], mixed[2]], [], false), printed)
  assert.notEqual(sheetLayout(mixed, [{ questionId: '1', text: '' }], false), printed)
  // The sheets do not show which question has the bonus.
  assert.equal(sheetLayout(mixed, [{ questionId: '1', text: '' }], false), sheetLayout(mixed, [{ questionId: '2', text: '' }], false))
})

test('with a final, the last question is played alone after the standings', () => {
  const { main, final } = splitFinal(mixed, true)
  assert.equal(final!.id, '3')
  assert.equal(stepsOf(roundsOf(main), { atEnd: false, points: true, hasFinal: true }).at(-1)!.kind, 'standings')
  assert.deepEqual(splitFinal(mixed, false), { main: mixed, final: null })
  assert.notEqual(sheetLayout(mixed, [], true), sheetLayout(mixed, [], false))
})

test('something can come after every category but the last, which needs a final after it', () => {
  const all = roundsOf(mixed).map((r) => r.category)
  assert.deepEqual(categoriesBeforeBreak(mixed, false), all.slice(0, -1))
  // The only film question is the final here, so there is no film round to come after.
  assert.deepEqual(categoriesBeforeBreak(mixed, true), ['music'])
})

test('the sheet for the whole quiz keeps categories together, and splits only one that is too long', () => {
  const round = (category: string, count: number) => roundsOf(Array.from({ length: count }, (_, i) => q(`${category}${i}`, category)))[0]
  const shape = (...rounds: ReturnType<typeof round>[]) =>
    pagesOf(rounds).map((parts) => parts.map((p) => `${p.round.category}${p.round.questions.length}${p.complete ? '' : '+'}`).join(' '))
  assert.deepEqual(shape(round('a', 5), round('b', 5), round('c', 5), round('d', 5)), ['a5 b5 c5 d5'])
  assert.deepEqual(shape(round('a', 10), round('b', 10), round('c', 10)), ['a10 b10', 'c10'])
  assert.deepEqual(shape(round('a', 30), round('b', 3)), ['a24+', 'a6 b3'])
})

test('one sheet for the whole quiz is out of date when the answers come after each category', () => {
  const quiz = { questions: mixed.map((question) => ({ question })), bonuses: [], twists: { allIn: false } } as unknown as Quiz
  const whole = { ...quiz, printedSheet: sheetLayout(mixed, [], false, 'WHOLE') }
  assert.equal(printOutdated(whole, 'SHEETS_AT_END'), false)
  assert.equal(printOutdated(whole, 'SHEETS'), true)
  const each = { ...quiz, printedSheet: sheetLayout(mixed, [], false) }
  assert.equal(printOutdated(each, 'SHEETS_AT_END'), false)
  assert.equal(printOutdated(each, 'SHEETS'), false)
})

test('categories can change places, and the questions in each keep their order', () => {
  const questions = [q('1', 'music'), q('2', 'film'), q('3', 'music'), q('4', 'norway')]
  assert.deepEqual(inOrder(questions, ['norway', 'music', 'film']).map((x) => x.id), ['4', '1', '3', '2'])
})
