import type { Game, Question, Team, Tiebreak, TiebreakMode } from './api'

export const MAX_TEAMS = 10

const TIEBREAK_TYPES: Record<TiebreakMode, Question['type'][]> = {
  SHOWDOWN: ['CLOSEST_NUMBER'],
  LAST_STANDING: ['TRUE_FALSE', 'MULTIPLE_CHOICE', 'WRITTEN'],
}

export function totalOf(game: Game, team: Team): number {
  const fromSheets = game.roundPoints.filter((p) => p.teamId === team.id).reduce((sum, p) => sum + p.points, 0)
  return team.adjustment + fromSheets + game.points.filter((p) => p.teamId === team.id).length
}

export function hasPoint(game: Game, teamId: string, questionId: string, bonus: boolean): boolean {
  return game.points.some((p) => p.teamId === teamId && p.questionId === questionId && p.bonus === bonus)
}

/** Gives a point, or takes it back if it was given already. */
export function togglePoint(game: Game, teamId: string, questionId: string, bonus: boolean): Game {
  const points = hasPoint(game, teamId, questionId, bonus)
    ? game.points.filter((p) => !(p.teamId === teamId && p.questionId === questionId && p.bonus === bonus))
    : [...game.points, { teamId, questionId, bonus }]
  return { ...game, points }
}

export function guessOf(game: Game, teamId: string, questionId: string): number | null {
  return game.guesses.find((g) => g.teamId === teamId && g.questionId === questionId)?.value ?? null
}

/** Reads a number with a comma or a point, and with or without spaces. Null if it is not a number. */
export function parseGuess(text: string): number | null {
  const plain = text.replace(/\s/g, '').replace(',', '.')
  return /^[-−]?\d+(\.\d+)?$/.test(plain) ? Number(plain.replace('−', '-')) : null
}

/** A new guess takes back the points on that question, so they are worked out again when the answer is shown. */
export function setGuess(game: Game, teamId: string, questionId: string, value: number | null): Game {
  if (value === guessOf(game, teamId, questionId)) return game
  const others = game.guesses.filter((g) => !(g.teamId === teamId && g.questionId === questionId))
  return {
    ...game,
    guesses: value === null ? others : [...others, { teamId, questionId, value }],
    points: game.points.filter((p) => p.bonus || p.questionId !== questionId),
  }
}

/** The teams with the closest guess. More than one if they are equally close, and none if nobody has guessed. */
export function closest(game: Game, question: Question): string[] {
  if (!question.number) return []
  const { value } = question.number
  const distances = game.guesses.filter((g) => g.questionId === question.id).map((g) => ({ id: g.teamId, off: Math.abs(g.value - value) }))
  const best = Math.min(...distances.map((d) => d.off))
  // Decimals are not exact in a computer, so 24.3 and 24.7 must still be equally far from 24.5.
  return distances.filter((d) => d.off - best <= 1e-9 * Math.max(1, Math.abs(value))).map((d) => d.id)
}

/** Gives the point for closest wins, unless the quizmaster has given points for the question already. */
export function scoreGuesses(game: Game, question: Question): Game {
  if (game.points.some((p) => !p.bonus && p.questionId === question.id)) return game
  const won = closest(game, question).map((teamId) => ({ teamId, questionId: question.id, bonus: false }))
  return won.length === 0 ? game : { ...game, points: [...game.points, ...won] }
}

export function roundPointsOf(game: Game, teamId: string, category: string): number | null {
  return game.roundPoints.find((p) => p.teamId === teamId && p.category === category)?.points ?? null
}

export function setRoundPoints(game: Game, teamId: string, category: string, points: number | null): Game {
  const others = game.roundPoints.filter((p) => !(p.teamId === teamId && p.category === category))
  return { ...game, roundPoints: points === null ? others : [...others, { teamId, category, points }] }
}

/** Turning a bonus off takes back the extra points it gave. */
export function toggleBonus(game: Game, questionId: string): Game {
  if (!game.activeBonusIds.includes(questionId)) return { ...game, activeBonusIds: [...game.activeBonusIds, questionId] }
  return {
    ...game,
    activeBonusIds: game.activeBonusIds.filter((id) => id !== questionId),
    points: game.points.filter((p) => !(p.bonus && p.questionId === questionId)),
  }
}

export function adjust(game: Game, teamId: string, by: number): Game {
  return { ...game, teams: game.teams.map((t) => (t.id === teamId ? { ...t, adjustment: t.adjustment + by } : t)) }
}

export function hasStarted(game: Game): boolean {
  return game.points.length > 0 || game.roundPoints.length > 0 || game.guesses.length > 0 || game.tiebreaks.length > 0 || game.teams.some((t) => t.adjustment !== 0)
}

/** Changes who is playing in the middle of a quiz. Those who stay keep their points. */
export function withTeams(game: Game, teams: Team[]): Game {
  const has = (id: string) => teams.some((t) => t.id === id)
  return {
    ...game,
    teams,
    points: game.points.filter((p) => has(p.teamId)),
    roundPoints: game.roundPoints.filter((p) => has(p.teamId)),
    guesses: game.guesses.filter((g) => has(g.teamId)),
    tiebreaks: game.tiebreaks.filter((b) => b.teamIds.every(has)),
  }
}

/** The question after the last one that gave points. */
export function resumeAt(game: Game, questionIds: string[]): number {
  return Math.max(-1, ...game.points.map((p) => questionIds.indexOf(p.questionId))) + 1
}

export function stillIn(tiebreak: Tiebreak): string[] {
  return tiebreak.teamIds.filter((id) => !tiebreak.outIds.includes(id))
}

export function winnerOf(tiebreak: Tiebreak): string | null {
  const left = stillIn(tiebreak)
  return left.length === 1 ? left[0] : null
}

/** The tie-break that is going on, if any. */
export function openTiebreak(game: Game): Tiebreak | null {
  const last = game.tiebreaks.at(-1)
  return last && !winnerOf(last) ? last : null
}

export interface Place {
  place: number
  /** More than one when they are still tied. */
  teams: Team[]
  points: number
  /** The tie-break that put this team ahead of others with as many points. */
  wonBy: Tiebreak | null
}

/**
 * Best first. A tie-break only counts while exactly those who played it are tied, so correcting the points afterwards
 * never leaves an old result standing.
 */
export function standings(game: Game): Place[] {
  const totals = [...new Set(game.teams.map((t) => totalOf(game, t)))].sort((a, b) => b - a)
  const places: Place[] = []
  let place = 1
  for (const points of totals) {
    let tied = game.teams.filter((t) => totalOf(game, t) === points)
    while (tied.length > 0) {
      const wonBy = game.tiebreaks.findLast(
        (b) => winnerOf(b) && b.teamIds.length === tied.length && tied.every((t) => b.teamIds.includes(t.id)),
      ) ?? null
      const teams = wonBy ? tied.filter((t) => t.id === winnerOf(wonBy)) : tied
      places.push({ place, teams, points, wonBy })
      place += teams.length
      tied = tied.filter((t) => !teams.includes(t))
    }
  }
  return places
}

export function nextSpare(spares: Question[], game: Game, mode: TiebreakMode): Question | null {
  return spares.find((q) => TIEBREAK_TYPES[mode].includes(q.type) && !game.usedSpareIds.includes(q.id)) ?? null
}

/**
 * Ends a round of a tie-break. The teams in `safe` were right, or closest, and the others are out. If that is nobody,
 * everyone goes on, since somebody has to win.
 */
export function endRound(tiebreak: Tiebreak, safe: string[]): Tiebreak {
  const out = safe.length === 0 ? [] : stillIn(tiebreak).filter((id) => !safe.includes(id))
  return { ...tiebreak, outIds: [...tiebreak.outIds, ...out], questionId: null }
}
