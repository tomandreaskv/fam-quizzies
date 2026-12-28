import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BoardTurn, Game } from '../src/api.ts'
import { mostToBet, nextPicker, saveTurn, settleBet, toggleWinner } from '../src/board.ts'
import { totalOf } from '../src/score.ts'

const game = (boardTurns: BoardTurn[] = [], adjustments = [0, 0, 0]): Game => ({
  scoring: 'SHEETS', roundPoints: [], points: [], guesses: [], activeBonusIds: [], tiebreaks: [], usedSpareIds: [], spins: [], bets: [], position: 0, boardTurns,
  teams: ['a', 'b', 'c'].map((id, i) => ({ id, name: id, adjustment: adjustments[i] })),
})
const turn = (part: Partial<BoardTurn> = {}): BoardTurn => ({ questionId: 'q', pickedBy: 'a', scoredBy: null, points: 0, bet: null, ...part })
const totals = (g: Game) => g.teams.map((t) => totalOf(g, t))

test('the teams choose in turn, also after the last one and after someone has left', () => {
  assert.equal(nextPicker(game()), 'a')
  assert.equal(nextPicker(game([turn({ pickedBy: 'b' })])), 'c')
  assert.equal(nextPicker(game([turn({ pickedBy: 'c' })])), 'a')
  assert.equal(nextPicker(game([turn({ pickedBy: 'gone' })])), 'a')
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
