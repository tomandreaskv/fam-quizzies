import type { Bet, Game, Question, Spin, Team, Tiebreak, TiebreakMode, WheelField } from './api'

export const MAX_TEAMS = 10

const TIEBREAK_TYPES: Record<TiebreakMode, Question['type'][]> = {
  SHOWDOWN: ['CLOSEST_NUMBER'],
  LAST_STANDING: ['TRUE_FALSE', 'MULTIPLE_CHOICE', 'WRITTEN'],
}

/** A team with fewer points than this may still bet this much, so everyone can take part in the final. */
const LEAST_MAX_BET = 2

/** Can be below zero if points are taken back after a team has lost some on the wheel. */
function sumOf(game: Game, team: Team): number {
  const sum = (points: { teamId: string; points: number }[]) =>
    points.filter((p) => p.teamId === team.id).reduce((total, p) => total + p.points, 0)
  return (
    team.adjustment +
    [...new Set([...game.sheetMarks, ...game.roundPoints].map((p) => p.category))].reduce((total, category) => total + sheetPointsOf(game, team.id, category), 0) +
    sum(game.spins.flatMap((s) => s.changes)) +
    sum(game.boardTurns.flatMap(({ scoredBy, points }) => (scoredBy === null ? [] : [{ teamId: scoredBy, points }]))) +
    game.points.filter((p) => p.teamId === team.id).length
  )
}

/** What a team has to bet with. */
export function totalBeforeBet(game: Game, team: Team): number {
  return Math.max(0, sumOf(game, team))
}

/** Never below zero. */
export function totalOf(game: Game, team: Team): number {
  const before = totalBeforeBet(game, team)
  const bet = betOf(game, team.id)
  if (!bet || bet.right === null) return before
  return Math.max(0, before + (bet.right ? bet.bet : -bet.bet))
}

export function betOf(game: Game, teamId: string): Bet | null {
  return game.bets.find((b) => b.teamId === teamId) ?? null
}

export function maxBet(game: Game, team: Team): number {
  return Math.max(LEAST_MAX_BET, totalBeforeBet(game, team))
}

export function setBet(game: Game, teamId: string, change: Partial<Bet>): Game {
  const bet = { teamId, bet: 0, right: null, ...betOf(game, teamId), ...change }
  return { ...game, bets: [...game.bets.filter((b) => b.teamId !== teamId), bet] }
}

/** Everyone in last place, who may spin the wheel. */
export function lastPlace(game: Game): Team[] {
  const least = Math.min(...game.teams.map((t) => totalOf(game, t)))
  return game.teams.filter((t) => totalOf(game, t) === least)
}

/**
 * What the wheel did after a category. `other` is the team to steal from or swap with. Nobody loses more than they have.
 */
export function spinResult(game: Game, afterCategory: string, team: Team, field: WheelField, other: Team | null): Spin {
  const own = totalOf(game, team)
  const others = other ? totalOf(game, other) : 0
  const give = (points: number, from = 0) => [
    { teamId: team.id, points },
    ...(other ? [{ teamId: other.id, points: from }] : []),
  ]
  const stolen = Math.min(1, others)
  const changes = {
    PLUS_TWO: give(2),
    DARE: give(2),
    MINUS_ONE: give(-Math.min(1, own)),
    STEAL_ONE: give(stolen, -stolen),
    SWAP: give(others - own, own - others),
  }[field]
  return { afterCategory, teamId: team.id, field, changes: changes.map((c) => ({ ...c, points: c.points || 0 })) }
}

/** The totals of the teams that got or lost points in a spin, before and after it. */
export function spinTotals(game: Game, spin: Spin): { id: string; name: string; before: number; after: number }[] {
  const without = { ...game, spins: game.spins.filter((s) => s !== spin) }
  return game.teams
    .filter((team) => spin.changes.some((c) => c.teamId === team.id))
    .map((team) => ({ id: team.id, name: team.name, before: totalOf(without, team), after: totalOf(game, team) }))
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

export function hasSheetMark(game: Game, teamId: string, questionId: string, bonus: boolean): boolean {
  return game.sheetMarks.some((m) => m.teamId === teamId && m.questionId === questionId && m.bonus === bonus)
}

/** Marks a team as right on a question on the sheets, or takes the mark back. */
export function toggleSheetMark(game: Game, teamId: string, category: string, questionId: string, bonus: boolean): Game {
  const others = game.sheetMarks.filter((m) => !(m.teamId === teamId && m.questionId === questionId && m.bonus === bonus))
  const had = others.length < game.sheetMarks.length
  return { ...game, sheetMarks: had ? others : [...others, { teamId, category, questionId, bonus }] }
}

export function markedPointsOf(game: Game, teamId: string, category: string): number {
  return game.sheetMarks.filter((m) => m.teamId === teamId && m.category === category).length
}

/** The points from the sheet. A written total counts instead of the marks, so nothing is ever counted twice. */
export function sheetPointsOf(game: Game, teamId: string, category: string): number {
  return roundPointsOf(game, teamId, category) ?? markedPointsOf(game, teamId, category)
}

/** Turning a bonus off takes back the extra points it gave. */
export function toggleBonus(game: Game, questionId: string): Game {
  if (!game.activeBonusIds.includes(questionId)) return { ...game, activeBonusIds: [...game.activeBonusIds, questionId] }
  return {
    ...game,
    activeBonusIds: game.activeBonusIds.filter((id) => id !== questionId),
    points: game.points.filter((p) => !(p.bonus && p.questionId === questionId)),
    sheetMarks: game.sheetMarks.filter((m) => !(m.bonus && m.questionId === questionId)),
  }
}

export function adjust(game: Game, teamId: string, by: number): Game {
  return {
    ...game,
    teams: game.teams.map((t) => {
      if (t.id !== teamId) return t
      const before = totalBeforeBet(game, t)
      return { ...t, adjustment: t.adjustment - sumOf(game, t) + Math.max(0, before + by) }
    }),
  }
}

export function hasStarted(game: Game): boolean {
  return game.position > 0 || game.points.length > 0 || game.roundPoints.length > 0 || game.sheetMarks.length > 0 || game.spins.length > 0 || game.bets.length > 0 || game.guesses.length > 0 || game.tiebreaks.length > 0 || game.boardTurns.length > 0 || game.teams.some((t) => t.adjustment !== 0)
}

/** Changes who is playing in the middle of a quiz. Those who stay keep their points. */
export function withTeams(game: Game, teams: Team[]): Game {
  const has = (id: string) => teams.some((t) => t.id === id)
  return {
    ...game,
    teams,
    points: game.points.filter((p) => has(p.teamId)),
    roundPoints: game.roundPoints.filter((p) => has(p.teamId)),
    sheetMarks: game.sheetMarks.filter((m) => has(m.teamId)),
    guesses: game.guesses.filter((g) => has(g.teamId)),
    bets: game.bets.filter((b) => has(b.teamId)),
    // Those who stay keep what they won or lost, also when it was with a team that has left.
    spins: game.spins.map((s) => ({ ...s, changes: s.changes.filter((c) => has(c.teamId)) })).filter((s) => has(s.teamId) || s.changes.length > 0),
    tiebreaks: game.tiebreaks.filter((b) => b.teamIds.every(has)),
  }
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
