import type { StoredQuestion } from './api'

/** Which of the stored questions to show. Those that are taken out as wrong are only under REJECTED. */
export const BANK_STATES = ['ALL', 'NEW', 'PLAYED', 'CHECK', 'REJECTED'] as const
export type BankState = (typeof BANK_STATES)[number]

/** `today` is a date such as 2026-12-31. */
export const isOutdated = ({ question: q }: StoredQuestion, today: string) => q.validUntil !== null && q.validUntil < today

export function inState(stored: StoredQuestion, state: BankState, today: string): boolean {
  const { question: q, timesPlayed } = stored
  if (q.audit.status === 'REJECTED') return state === 'REJECTED'
  switch (state) {
    case 'ALL': return true
    case 'NEW': return timesPlayed === 0
    case 'PLAYED': return timesPlayed > 0
    // The quizmaster knows the answers to their own questions.
    case 'CHECK': return !q.personal && (q.audit.status !== 'VERIFIED' || isOutdated(stored, today))
    case 'REJECTED': return false
  }
}

/** Whether every word in the search is somewhere in the question, an answer, the song, the tags or the category. */
export function matches({ question: q }: StoredQuestion, search: string, categoryName: string): boolean {
  const text = [
    q.text, q.explanation, categoryName, q.music?.title, q.music?.artist, q.number?.value, q.number?.unit,
    q.written?.text, ...(q.written?.accepted ?? []), ...q.options.map((o) => o.text), ...q.tags,
  ].join(' ').toLowerCase()
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}
