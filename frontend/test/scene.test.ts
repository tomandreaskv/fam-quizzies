import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Question } from '../src/api.ts'
import { forGuests, outlineOf } from '../src/scene.ts'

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
