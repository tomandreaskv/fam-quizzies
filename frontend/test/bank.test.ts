import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StoredQuestion } from '../src/api.ts'
import { inState, matches } from '../src/bank.ts'

const TODAY = '2026-12-31'

function stored(question: Partial<StoredQuestion['question']> = {}, timesPlayed = 0): StoredQuestion {
  return {
    question: {
      id: '1', type: 'WRITTEN', language: 'nb', category: 'music', text: 'Hvem synger denne?', options: [], correctOptionId: null,
      number: null, written: { text: 'Åge Aleksandersen', accepted: ['Åge'] }, explanation: '', personal: false,
      music: { title: 'Lys og varme', artist: 'Åge Aleksandersen', startSeconds: 0 }, audit: { status: 'VERIFIED', sources: [] },
      difficulty: 'EASY', tags: ['80s'], validUntil: null, ...question,
    },
    timesPlayed, lastPlayedAt: null, usedIn: [],
  }
}

test('every word must be found, in any part of the question', () => {
  for (const search of ['', 'SYNGER', 'åge varme', 'musikk 80s']) assert.ok(matches(stored(), search, 'Musikk'), search)
  assert.ok(!matches(stored(), 'åge vinter', 'Musikk'))
})

test('questions that are taken out are only shown by themselves', () => {
  const wrong = stored({ audit: { status: 'REJECTED', sources: [] } })
  assert.ok(inState(wrong, 'REJECTED', TODAY))
  for (const state of ['ALL', 'NEW', 'PLAYED', 'CHECK'] as const) assert.ok(!inState(wrong, state, TODAY), state)
})

test('unchecked and outdated questions should be checked, but not the personal ones', () => {
  const unchecked = { status: 'UNCHECKED', sources: [] } as const
  assert.ok(inState(stored({ audit: { ...unchecked, sources: [] } }), 'CHECK', TODAY))
  assert.ok(inState(stored({ validUntil: '2026-12-30' }), 'CHECK', TODAY))
  assert.ok(!inState(stored({ validUntil: TODAY }), 'CHECK', TODAY))
  assert.ok(!inState(stored({ personal: true, audit: { ...unchecked, sources: [] } }), 'CHECK', TODAY))
})

test('played and never played', () => {
  assert.ok(inState(stored({}, 0), 'NEW', TODAY))
  assert.ok(inState(stored({}, 2), 'PLAYED', TODAY))
  assert.ok(!inState(stored({}, 2), 'NEW', TODAY))
})
