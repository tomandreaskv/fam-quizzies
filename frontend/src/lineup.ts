import type { Team } from './api'

export const newTeam = (name: string): Team => ({ id: crypto.randomUUID(), name, adjustment: 0, members: [] })

/** Everyone plays alone. Those who already have points in `before` keep them. */
export function playersOf(guests: string[], before: Team[]): Team[] {
  return guests.map((name) => before.find((player) => player.name === name) ?? newTeam(name))
}

/** A guest is on one team at most. */
export function putOnTeam(teams: Team[], guest: string, teamId: string | null): Team[] {
  return teams.map((team) => {
    const others = team.members.filter((name) => name !== guest)
    return { ...team, members: team.id === teamId ? [...others, guest] : others }
  })
}

/** Deals everyone out at random, so no team has more than one person more than another. */
export function drawTeams(teams: Team[], guests: string[], random: () => number = Math.random): Team[] {
  const order = guests.map((name) => ({ name, at: random() })).sort((a, b) => a.at - b.at)
  return teams.map((team, i) => ({ ...team, members: order.filter((_, n) => n % teams.length === i).map(({ name }) => name) }))
}

export function withoutTeam(teams: Team[], guests: string[]): string[] {
  return guests.filter((name) => !teams.some((team) => team.members.includes(name)))
}

/** Who plays, as it was left on the screen. It is kept until the quiz starts, so the sheets can be printed in between. */
export interface Lineup {
  solo: boolean
  teams: Team[]
}

const keyOf = (quizId: string) => `lineup:${quizId}`

export function keptLineup(quizId: string): Lineup | null {
  const kept = sessionStorage.getItem(keyOf(quizId))
  return kept && JSON.parse(kept)
}

export function keepLineup(quizId: string, lineup: Lineup | null) {
  if (lineup) sessionStorage.setItem(keyOf(quizId), JSON.stringify(lineup))
  else sessionStorage.removeItem(keyOf(quizId))
}
