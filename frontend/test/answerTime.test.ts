import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clockOf, extend, pause, resume, songEnded, start, type AnswerTime } from '../src/answerTime.ts'

const leftAt = (time: AnswerTime, now: number) => clockOf(time, 30, now)?.left

test('it counts down from the clock, so a reload changes nothing', () => {
  const time: AnswerTime = JSON.parse(JSON.stringify(start(30, 1000)))
  assert.deepEqual([1000, 1001, 11_000, 30_999, 31_000, 90_000].map((now) => leftAt(time, now)), [30, 30, 20, 1, 0, 0])
})

test('a pause keeps what is left', () => {
  const paused = pause(start(30, 0), 12_000)
  assert.deepEqual(clockOf(paused, 30, 500_000), { left: 18, total: 30, paused: true })
  assert.equal(leftAt(resume(paused, 500_000), 503_000), 15)
})

test('ten seconds more, also while paused and after the time is up', () => {
  assert.equal(leftAt(extend(start(30, 0), 20_000), 20_000), 20)
  assert.deepEqual(clockOf(extend(pause(start(30, 0), 20_000), 60_000), 30, 60_000), { left: 20, total: 30, paused: true })
  assert.equal(leftAt(extend(start(30, 0), 60_000), 60_000), 10)
})

test('the time starts when the song ends, and waits while it is played again', () => {
  const first = songEnded({ state: 'waiting' }, 30, 0)
  assert.equal(leftAt(first, 5000), 25)
  const again = songEnded(pause(first, 5000), 30, 20_000)
  assert.equal(leftAt(again, 20_000), 25)
})

test('time that is up stays up when the song is played again', () => {
  const up = start(30, 0)
  assert.equal(leftAt(songEnded(pause(up, 40_000), 30, 60_000), 60_000), 0)
})

test('nothing starts by itself after the quizmaster dropped it', () => {
  assert.equal(clockOf(songEnded({ state: 'skipped' }, 30, 0), 30, 0), null)
  assert.equal(clockOf({ state: 'waiting' }, 30, 0), null)
})
