import type { Board, BoardTurn, Game } from './api'
import type { TeamChange } from './ScoreChange'
import { standings, totalBeforeBet, totalOf } from './score.ts'

export type Square = Board['columns'][number]['squares'][number]
/** A square with a question. Those without one are not shown on the TV. */
export type OpenSquare = { question: NonNullable<Square['question']>; bet: boolean; category: string; value: number }

/** One list for each row of the board, with null where a question is missing. */
export function rowsOf(board: Pick<Board, 'columns'>): (OpenSquare | null)[][] {
  const rows = Math.max(0, ...board.columns.map((c) => c.squares.length))
  return Array.from({ length: rows }, (_, row) =>
    board.columns.map(({ category, squares }) => {
      const { question, bet } = squares[row] ?? { question: null, bet: false }
      return question && { question, bet, category, value: row + 1 }
    }),
  )
}

export function turnOf(game: Game, questionId: string): BoardTurn | null {
  return game.boardTurns.find((turn) => turn.questionId === questionId) ?? null
}

/** Only before the first square, and not again when the drawn team is still playing. */
export function needsDraw(game: Game): boolean {
  return game.teams.length > 1 && game.boardTurns.length === 0 && !game.teams.some((t) => t.id === game.boardStarter)
}

/**
 * The drawn team chooses first. After that the teams choose in the order they are listed, and the order goes on the
 * next time the board comes up. With `winnerChooses`, whoever got the points of the last square comes before that order.
 */
export function nextPicker(game: Game, winnerChooses: boolean): string {
  const last = game.boardTurns.at(-1)
  const playing = (id: string | null | undefined) => game.teams.some((t) => t.id === id)
  if (!last && playing(game.boardStarter)) return game.boardStarter!
  if (winnerChooses && last && last.points > 0 && playing(last.scoredBy)) return last.scoredBy!
  return game.teams[(game.teams.findIndex((t) => t.id === last?.pickedBy) + 1) % game.teams.length].id
}

/** All the points a team has, or as many as the best square gives if it has fewer, so everyone can take part. */
export function mostToBet(game: Game, teamId: string, bestSquare: number): number {
  return Math.max(bestSquare, totalBeforeBet(game, game.teams.find((t) => t.id === teamId)!))
}

/** Puts in a turn, or corrects it if the square was opened before. */
export function saveTurn(game: Game, turn: BoardTurn): Game {
  const known = turnOf(game, turn.questionId)
  return { ...game, boardTurns: known ? game.boardTurns.map((other) => (other === known ? turn : other)) : [...game.boardTurns, turn] }
}

/** Gives the points of the square to one team, or takes them back if it has them already. */
export function toggleWinner(game: Game, turn: BoardTurn, teamId: string, value: number): Game {
  const taken = turn.scoredBy === teamId
  return saveTurn(game, { ...turn, scoredBy: taken ? null : teamId, points: taken ? 0 : value })
}

/** Settles a bet. A lost one never takes the team below zero. */
export function settleBet(game: Game, turn: BoardTurn, right: boolean): Game {
  const bet = turn.bet ?? 0
  const unsettled = saveTurn(game, { ...turn, scoredBy: null, points: 0 })
  const team = game.teams.find((t) => t.id === turn.pickedBy)
  if (!team) return unsettled
  const has = Math.max(0, totalBeforeBet(unsettled, team))
  return saveTurn(game, { ...turn, scoredBy: team.id, points: right ? bet : 0 - Math.min(bet, has) })
}

/** What a square did to the team that got or lost its points. */
export interface SquareChange extends TeamChange {
  placeBefore: number
  placeAfter: number
}

/** Worked out from the saved points, so showing it can never change them. Null if no points moved. */
export function changeOf(game: Game, turn: BoardTurn): SquareChange | null {
  const team = game.teams.find((t) => t.id === turn.scoredBy)
  if (!team) return null
  const earlier = saveTurn(game, { ...turn, scoredBy: null, points: 0 })
  const before = totalOf(earlier, team)
  const after = totalOf(game, team)
  if (before === after) return null
  const placeIn = (g: Game) => standings(g).find(({ teams }) => teams.some((t) => t.id === team.id))!.place
  return { id: team.id, name: team.name, before, after, placeBefore: placeIn(earlier), placeAfter: placeIn(game) }
}
