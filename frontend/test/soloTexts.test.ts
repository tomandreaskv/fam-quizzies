import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TEXTS_FOR_SOLO } from '../src/texts.ts'

/** Shown while the quiz is made, or before it is decided how to play. */
const BEFORE = [
  'teamsIntro', 'teamsHelp', 'interludesHelp', 'daresHelp', 'allInHelp', 'board.intro', 'board.betSquareHelp',
  // The name of a subscription.
  'problemLink.includedCredit',
]

test('no text speaks of teams while everyone plays alone', () => {
  const found: string[] = []
  const look = (value: unknown, path: string) => {
    if (value && typeof value === 'object') Object.entries(value).forEach(([key, inner]) => look(inner, path ? `${path}.${key}` : key))
    // The source of a function holds its texts, and may have a parameter called team.
    else if (/\bteams?\b/i.test(String(value).replace(/\$\{[^}]*\}|^\([^)]*\) =>/g, ''))) found.push(path)
  }
  look(TEXTS_FOR_SOLO.en, '')
  assert.deepEqual(found.filter((path) => !BEFORE.includes(path) && !path.startsWith('lineup.')), [])
})
