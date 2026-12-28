import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game, Question, Tiebreak } from '../src/api.ts'
import { adjust, closest, endRound, lastPlace, maxBet, setBet, spinResult, spinTotals, openTiebreak, parseGuess, scoreGuesses, setGuess, setRoundPoints, standings, sheetPointsOf, toggleBonus, togglePoint, toggleSheetMark, totalOf, winnerOf, withTeams } from '../src/score.ts'

const team = (id: string, adjustment = 0) => ({ id, name: id, adjustment })
const game = (part: Partial<Game> = {}): Game => ({
  scoring: 'LIVE', roundPoints: [], sheetMarks: [], teams: [team('a'), team('b'), team('c')], points: [], guesses: [], activeBonusIds: [], tiebreaks: [], usedSpareIds: [], boardTurns: [], spins: [], bets: [], position: 0, ...part,
})
const duel = (teamIds: string[], outIds: string[] = []): Tiebreak => ({ mode: 'SHOWDOWN', teamIds, outIds, questionId: null })
const order = (g: Game) => standings(g).map((p) => `${p.place}:${p.teams.map((t) => t.id).join('+')}`)

test('the total from a sheet is replaced, not added again', () => {
  const g = setRoundPoints(setRoundPoints(setRoundPoints(game(), 'a', 'film', 3), 'a', 'film', 5), 'a', 'music', 2)
  assert.equal(totalOf(g, g.teams[0]), 7)
})

test('marks on the sheets add up to the total, and a written total counts instead of them', () => {
  let g = toggleSheetMark(toggleSheetMark(game(), 'a', 'film', 'q1', false), 'a', 'film', 'q2', false)
  g = toggleSheetMark(toggleSheetMark(g, 'a', 'music', 'q3', false), 'b', 'film', 'q1', false)
  assert.deepEqual(order(g), ['1:a', '2:b', '3:c'])
  const written = setRoundPoints(g, 'a', 'film', 5)
  assert.equal(totalOf(written, written.teams[0]), 6)
  assert.equal(totalOf(toggleSheetMark(written, 'a', 'film', 'q4', false), written.teams[0]), 6)
  assert.equal(totalOf(setRoundPoints(written, 'a', 'film', null), g.teams[0]), 3)
  assert.equal(sheetPointsOf(toggleSheetMark(g, 'a', 'film', 'q2', false), 'a', 'film'), 1)
})

test('turning a bonus off takes back its marks on the sheets', () => {
  const g = toggleSheetMark(toggleSheetMark(toggleBonus(game(), 'q1'), 'a', 'film', 'q1', true), 'a', 'film', 'q1', false)
  assert.equal(totalOf(toggleBonus(g, 'q1'), g.teams[0]), 1)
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
})

test('the wheel never takes more points than a team has', () => {
  const g = game({ teams: [team('a'), team('b', 5), team('c')] })
  const [a, b, c] = g.teams
  assert.deepEqual(lastPlace(g).map((t) => t.id), ['a', 'c'])
  const after = (spin: ReturnType<typeof spinResult>) => {
    const spun = { ...g, spins: [spin] }
    return g.teams.map((t) => totalOf(spun, t))
  }
  assert.deepEqual(after(spinResult(g, 'film', a, 'SWAP', b)), [5, 0, 0])
  assert.deepEqual(after(spinResult(g, 'film', a, 'STEAL_ONE', b)), [1, 4, 0])
  assert.deepEqual(after(spinResult(g, 'film', a, 'STEAL_ONE', c)), [0, 5, 0])
  assert.deepEqual(after(spinResult(g, 'film', a, 'MINUS_ONE', null)), [0, 5, 0])
  assert.deepEqual(after(spinResult(g, 'film', a, 'PLUS_TWO', null)), [2, 5, 0])
})

test('a right answer adds the bet, a wrong one takes it, and nobody ends below zero', () => {
  let g = game({ teams: [team('a', 5), team('b', 5), team('c')] })
  assert.deepEqual(g.teams.map((t) => maxBet(g, t)), [5, 5, 2])
  g = setBet(setBet(setBet(g, 'a', { bet: 4 }), 'b', { bet: 5, right: false }), 'c', { bet: 2, right: false })
  assert.deepEqual(g.teams.map((t) => totalOf(g, t)), [5, 0, 0])
  g = setBet(setBet(g, 'a', { right: true }), 'c', { right: true })
  assert.deepEqual(g.teams.map((t) => totalOf(g, t)), [9, 0, 2])
})

test('a correction by hand always shows, also when the points under it are below zero', () => {
  const g = game({ teams: [team('a'), team('b')], spins: [{ afterCategory: 'film', teamId: 'a', field: 'MINUS_ONE', changes: [{ teamId: 'a', points: -1 }] }] })
  assert.equal(totalOf(g, g.teams[0]), 0)
  const up = adjust(g, 'a', 1)
  assert.equal(totalOf(up, up.teams[0]), 1)
  const down = adjust(adjust(up, 'a', -1), 'a', -1)
  assert.equal(totalOf(down, down.teams[0]), 0)
})

test('the wheel shows the totals before and after, and a failed dare is kept without points', () => {
  const g = game({ teams: [team('a'), team('b', 5), team('c')] })
  const swap = spinResult(g, 'film', g.teams[0], 'SWAP', g.teams[1])
  assert.deepEqual(spinTotals({ ...g, spins: [swap] }, swap), [{ id: 'a', name: 'a', before: 0, after: 5 }, { id: 'b', name: 'b', before: 5, after: 0 }])
  const failed = { afterCategory: 'film', teamId: 'a', field: 'DARE' as const, changes: [] }
  assert.deepEqual(withTeams({ ...g, spins: [failed] }, g.teams).spins, [failed])
})
