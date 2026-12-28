import assert from 'node:assert/strict'
import { test } from 'node:test'
import { change, moveBorder, splitOf } from '../src/split.ts'

test('without a choice, the questions are divided evenly', () => {
  assert.deepEqual(splitOf(['a', 'b', 'c', 'd'], 20, {}), [5, 5, 5, 5])
  assert.deepEqual(splitOf(['a', 'b', 'c', 'd'], 10, {}), [3, 3, 2, 2])
  assert.deepEqual(splitOf(['a', 'b', 'c'], 2, {}), [1, 1, 0])
  assert.deepEqual(splitOf([], 5, {}), [])
})

test('the choice is kept when the total or the categories change', () => {
  const shares = { a: 10, b: 5, c: 5 }
  assert.deepEqual(splitOf(['a', 'b', 'c'], 20, shares), [10, 5, 5])
  assert.deepEqual(splitOf(['a', 'b', 'c'], 28, shares), [14, 7, 7])
  assert.deepEqual(splitOf(['a', 'b'], 15, shares), [10, 5])
  const more = splitOf(['a', 'b', 'c', 'd'], 20, shares)
  assert.equal(more.reduce((x, y) => x + y), 20)
  assert.ok(more[0] > more[1])
})

test('it always adds up, and nobody is left out when there are enough questions', () => {
  for (let count = 0; count <= 30; count++) {
    for (const shares of [{}, { a: 27, b: 1, c: 1, d: 1 }, { a: 1, b: 13, c: 13, d: 3 }, { a: 0, b: 0 }]) {
      const split = splitOf(['a', 'b', 'c', 'd', 'e'], count, shares)
      assert.equal(split.reduce((x, y) => x + y), count)
      assert.ok(split.every((n) => n >= (count >= 5 ? 1 : 0)), `${count} ${split}`)
    }
  }
})

test('moving a border takes from the neighbour, and then from the next one', () => {
  assert.deepEqual(moveBorder([5, 5, 5, 5], 0, 8), [8, 2, 5, 5])
  assert.deepEqual(moveBorder([5, 5, 5, 5], 0, 11), [11, 1, 3, 5])
  assert.deepEqual(moveBorder([5, 5, 5, 5], 2, 13), [5, 5, 3, 7])
  assert.deepEqual(moveBorder([5, 5, 5, 5], 0, 99), [17, 1, 1, 1])
  assert.deepEqual(moveBorder([5, 5, 5, 5], 2, -3), [1, 1, 1, 17])
  assert.deepEqual(moveBorder([5, 5], 0, 5), [5, 5])
})

test('plus takes from the largest, and minus gives to the smallest', () => {
  assert.deepEqual(change([5, 5, 7, 3], 0, 1), [6, 5, 6, 3])
  assert.deepEqual(change([5, 5, 7, 3], 0, -1), [4, 5, 7, 4])
  assert.deepEqual(change([1, 5], 0, -1), [1, 5])
  assert.deepEqual(change([5, 1], 0, 1), [5, 1])
})
