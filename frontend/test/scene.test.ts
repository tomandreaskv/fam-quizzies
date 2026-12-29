import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game, Question } from '../src/api.ts'
import { forGuests, outlineOf, teamsOf } from '../src/scene.ts'

const base: Question = {
  id: 'q', type: 'MULTIPLE_CHOICE', language: 'nb', category: 'music', text: 'Hvem synger?',
  options: [{ id: 'a', text: 'a-ha' }, { id: 'b', text: 'ABBA' }], correctOptionId: 'SECRET', number: { value: 4711, unit: 'SECRET' },
  written: { text: 'SECRET', accepted: ['SECRET'] }, explanation: 'SECRET',
  music: { title: 'SECRET', artist: 'SECRET', startSeconds: 4711 },
  personal: false, audit: { status: 'VERIFIED', sources: ['https://SECRET'] },
}

test('the TV window does not get the answer before it is shown', () => {
  const hidden = JSON.stringify([forGuests(base, false), outlineOf(base)])
  assert.doesNotMatch(hidden, /SECRET|4711/)
  assert.match(hidden, /Hvem synger\?/)
})

test('the TV window gets the answer when it is shown, but not the notes for the quizmaster', () => {
  const shown = forGuests(base, true)
  assert.equal(shown.correctOptionId, 'SECRET')
  assert.equal(shown.music?.title, 'SECRET')
  assert.deepEqual(shown.written, { text: 'SECRET', accepted: [] })
})

test('points given before the answer is shown do not reach the TV window', () => {
  const game: Game = {
    scoring: 'LIVE', teams: [{ id: 'a', name: 'A', adjustment: 3 }], points: [{ teamId: 'a', questionId: 'q', bonus: false }],
    roundPoints: [], sheetMarks: [], guesses: [], activeBonusIds: [], tiebreaks: [], usedSpareIds: [], boardTurns: [], boardStarter: null, spins: [], bets: [], position: 0,
  }
  assert.deepEqual(teamsOf(game, base, false).map(({ text, on }) => [text, on]), [['3', false]])
  assert.deepEqual(teamsOf(game, base, true).map(({ text, on }) => [text, on]), [['4', true]])
})
