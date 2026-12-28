import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawTeams, newTeam, playersOf, putOnTeam, withoutTeam } from '../src/lineup.ts'

const guests = ['Kari', 'Ola', 'Per', 'Liv', 'Mia']
const [north, south] = [newTeam('North'), newTeam('South')]

test('a guest who is put on a team leaves the other one', () => {
  const first = putOnTeam([north, south], 'Kari', north.id)
  const moved = putOnTeam(first, 'Kari', south.id)
  assert.deepEqual(moved.map((team) => team.members), [[], ['Kari']])
  assert.deepEqual(withoutTeam(moved, guests), ['Ola', 'Per', 'Liv', 'Mia'])
  assert.deepEqual(putOnTeam(moved, 'Kari', null).map((team) => team.members), [[], []])
})

test('drawn teams are as even as possible, and everyone is on one', () => {
  const drawn = drawTeams([{ ...north, members: ['Kari'] }, south], guests)
  assert.deepEqual(drawn.map((team) => [team.id, team.name, team.members.length]), [[north.id, 'North', 3], [south.id, 'South', 2]])
  assert.deepEqual(drawn.flatMap((team) => team.members).sort(), [...guests].sort())
})

test('players who stay keep their points when someone comes late', () => {
  const before = playersOf(['Kari', 'Ola'], []).map((player) => ({ ...player, adjustment: 2 }))
  const after = playersOf(['Ola', 'Per'], before)
  assert.deepEqual(after[0], before[1])
  assert.deepEqual([after[1].name, after[1].adjustment], ['Per', 0])
})
