import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game, Question, Tiebreak } from '../src/api.ts'
import { adjust, closest, endRound, openTiebreak, parseGuess, resumeAt, scoreGuesses, setGuess, setRoundPoints, standings, toggleBonus, togglePoint, totalOf, winnerOf, withTeams } from '../src/score.ts'

const team = (id: string, adjustment = 0) => ({ id, name: id, adjustment })
const game = (part: Partial<Game> = {}): Game => ({
  scoring: 'LIVE', roundPoints: [], teams: [team('a'), team('b'), team('c')], points: [], guesses: [], activeBonusIds: [], tiebreaks: [], usedSpareIds: [], ...part,
})
const duel = (teamIds: string[], outIds: string[] = []): Tiebreak => ({ mode: 'SHOWDOWN', teamIds, outIds, questionId: null })
const order = (g: Game) => standings(g).map((p) => `${p.place}:${p.teams.map((t) => t.id).join('+')}`)

test('the total from a sheet is replaced, not added again', () => {
  const g = setRoundPoints(setRoundPoints(setRoundPoints(game(), 'a', 'film', 3), 'a', 'film', 5), 'a', 'music', 2)
  assert.equal(totalOf(g, g.teams[0]), 7)
})

test('a second press takes the point back', () => {
  const once = togglePoint(game(), 'a', 'q1', false)
  assert.equal(totalOf(once, once.teams[0]), 1)
  assert.deepEqual(togglePoint(once, 'a', 'q1', false).points, [])
})

test('turning a bonus off takes back only the extra points on that question', () => {
  let g = toggleBonus(toggleBonus(game(), 'q1'), 'q2')
  g = togglePoint(togglePoint(togglePoint(g, 'a', 'q1', false), 'a', 'q1', true), 'a', 'q2', true)
  assert.equal(totalOf(g, g.teams[0]), 3)
  assert.equal(totalOf(toggleBonus(g, 'q1'), g.teams[0]), 2)
})

test('those with the same points share a place, and the next place is skipped', () => {
  assert.deepEqual(order(game({ teams: [team('a', 1), team('b', 2), team('c', 2)] })), ['1:b+c', '3:a'])
})

test('a tie-break decides who is first, and the others can have one of their own', () => {
  const first = game({ tiebreaks: [duel(['a', 'b', 'c'], ['a', 'c'])] })
  assert.deepEqual(order(first), ['1:b', '2:a+c'])
  assert.deepEqual(order({ ...first, tiebreaks: [...first.tiebreaks, duel(['a', 'c'], ['a'])] }), ['1:b', '2:c', '3:a'])
})

test('an old tie-break does not count when the points have been corrected', () => {
  const g = game({ tiebreaks: [duel(['a', 'b', 'c'], ['a', 'c'])] })
  assert.deepEqual(order(adjust(g, 'a', 1)), ['1:a', '2:b+c'])
})

test('the closest guess gets the point, and equally close guesses share it', () => {
  const question = { id: 'q1', number: { value: 24.5, unit: '' } } as Question
  let g = setGuess(setGuess(setGuess(game(), 'a', 'q1', 24.3), 'b', 'q1', 24.7), 'c', 'q1', 30)
  assert.deepEqual(closest(g, question), ['a', 'b'])
  g = scoreGuesses(g, question)
  assert.deepEqual(g.points.map((p) => p.teamId), ['a', 'b'])

  const corrected = togglePoint(g, 'b', 'q1', false)
  assert.equal(scoreGuesses(corrected, question), corrected)
  assert.deepEqual(scoreGuesses(setGuess(corrected, 'c', 'q1', 24.5), question).points.map((p) => p.teamId), ['c'])
  assert.deepEqual(scoreGuesses(game(), question).points, [])
})

test('guesses can be written the Norwegian way', () => {
  assert.deepEqual(['2 469', '24,5', '-3', '1.5', '', 'ti', '1,2,3'].map(parseGuess), [2469, 24.5, -3, 1.5, null, null, null])
})

test('a round where nobody is right puts nobody out', () => {
  const start = duel(['a', 'b', 'c'])
  assert.deepEqual(endRound(start, []).outIds, [])
  const two = endRound(start, ['a', 'c'])
  assert.deepEqual(two.outIds, ['b'])
  assert.equal(openTiebreak(game({ tiebreaks: [two] })), two)
  assert.equal(winnerOf(endRound(two, ['c'])), 'c')
})

test('changing the teams keeps the points of those who stay', () => {
  const g = togglePoint(togglePoint(game({ tiebreaks: [duel(['a', 'b'])] }), 'a', 'q1', false), 'c', 'q2', false)
  const changed = withTeams(g, [team('b'), team('c'), team('d')])
  assert.deepEqual(changed.points.map((p) => p.teamId), ['c'])
  assert.deepEqual(changed.tiebreaks, [])
  assert.equal(resumeAt(changed, ['q1', 'q2', 'q3']), 2)
  assert.equal(resumeAt(game(), ['q1']), 0)
})
