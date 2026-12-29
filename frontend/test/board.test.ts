import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BoardTurn, Game } from '../src/api.ts'
import { changeOf, mostToBet, needsDraw, nextPicker, saveTurn, settleBet, toggleWinner } from '../src/board.ts'
import { totalOf } from '../src/score.ts'

const game = (boardTurns: BoardTurn[] = [], adjustments = [0, 0, 0]): Game => ({
  scoring: 'SHEETS', roundPoints: [], sheetMarks: [], points: [], guesses: [], activeBonusIds: [], tiebreaks: [], usedSpareIds: [], spins: [], bets: [], position: 0, boardTurns, boardStarter: null,
  teams: ['a', 'b', 'c'].map((id, i) => ({ id, name: id, adjustment: adjustments[i] })),
})
const turn = (part: Partial<BoardTurn> = {}): BoardTurn => ({ questionId: 'q', pickedBy: 'a', scoredBy: null, points: 0, bet: null, ...part })
const totals = (g: Game) => g.teams.map((t) => totalOf(g, t))

test('the teams choose in turn, also after the last one and after someone has left', () => {
  assert.equal(nextPicker(game(), false), 'a')
  assert.equal(nextPicker(game([turn({ pickedBy: 'b' })]), false), 'c')
  assert.equal(nextPicker(game([turn({ pickedBy: 'c' })]), false), 'a')
  assert.equal(nextPicker(game([turn({ pickedBy: 'gone' })]), false), 'a')
})

test('only one team has the points of a square, and a second press takes them back', () => {
  let g = toggleWinner(game([turn()]), turn(), 'b', 3)
  assert.deepEqual(totals(g), [0, 3, 0])
  g = toggleWinner(g, g.boardTurns[0], 'c', 3)
  assert.deepEqual(totals(g), [0, 0, 3])
  assert.deepEqual(totals(toggleWinner(g, g.boardTurns[0], 'c', 3)), [0, 0, 0])
})

test('a bet is won or lost, can be corrected, and never takes a team below zero', () => {
  const start = saveTurn(game([], [2, 0, 0]), turn({ bet: 4 }))
  assert.equal(mostToBet(start, 'a', 4), 4)
  const won = settleBet(start, start.boardTurns[0], true)
  assert.equal(totals(won)[0], 6)
  const lost = settleBet(won, won.boardTurns[0], false)
  assert.equal(totals(lost)[0], 0)
  assert.equal(totals(settleBet(lost, lost.boardTurns[0], true))[0], 6)
  assert.equal(mostToBet(won, 'a', 4), 6)
})

test('the drawn team starts, and the draw is not done again', () => {
  assert.equal(needsDraw(game()), true)
  const drawn = { ...game(), boardStarter: 'c' }
  assert.equal(needsDraw(drawn), false)
  assert.equal(nextPicker(drawn, false), 'c')
  const going = { ...drawn, boardTurns: [turn({ pickedBy: 'c' })] }
  assert.equal(needsDraw(going), false)
  assert.equal(nextPicker(going, false), 'a')
})

test('there is a new draw if the drawn team leaves before the first square, and none for a team alone', () => {
  assert.equal(needsDraw({ ...game(), boardStarter: 'gone' }), true)
  assert.equal(needsDraw({ ...game(), teams: game().teams.slice(1, 2) }), false)
})

test('a change tells the points and the place before and after the square', () => {
  const won = toggleWinner(game([turn()], [1, 3, 2]), turn(), 'a', 3)
  assert.deepEqual(changeOf(won, won.boardTurns[0]), { id: 'a', name: 'a', before: 1, after: 4, placeBefore: 3, placeAfter: 1 })
  const bet = turn({ bet: 4 })
  const lost = settleBet(game([bet], [1, 3, 2]), bet, false)
  assert.deepEqual(changeOf(lost, lost.boardTurns[0]), { id: 'a', name: 'a', before: 1, after: 0, placeBefore: 3, placeAfter: 3 })
})

test('there is no change to show when nobody was right, or a team with nothing loses its bet', () => {
  assert.equal(changeOf(game([turn()]), turn()), null)
  const lost = settleBet(game([turn({ bet: 4 })]), turn({ bet: 4 }), false)
  assert.equal(changeOf(lost, lost.boardTurns[0]), null)
})

test('when the winner chooses, it is whoever got the points, and otherwise the next in line', () => {
  const next = (part: Partial<BoardTurn>) => nextPicker(game([turn(part)]), true)
  assert.equal(next({ scoredBy: 'a', points: 2 }), 'a')
  assert.equal(next({ scoredBy: 'c', points: 2 }), 'c')
  assert.equal(next({}), 'b')
  assert.equal(next({ scoredBy: 'a', points: -2, bet: 2 }), 'b')
  assert.equal(next({ scoredBy: 'gone', points: 2 }), 'b')
  assert.equal(nextPicker({ ...game(), boardStarter: 'c' }, true), 'c')
})
