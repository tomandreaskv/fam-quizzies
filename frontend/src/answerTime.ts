/** The time the teams have to write an answer. All times are in milliseconds. */
export type AnswerTime =
  /** Not started yet, such as while the song plays. */
  | { state: 'waiting' }
  /** It ends at a clock time, so a reload does not give the teams more of it. */
  | { state: 'running'; endsAt: number }
  | { state: 'paused'; left: number }
  /** The quizmaster dropped it for this question. */
  | { state: 'skipped' }

/** What the clock shows, on the TV too. */
export interface ClockTime {
  /** Whole seconds, and 0 when the time is up. */
  left: number
  total: number
  paused: boolean
}

const MORE = 10_000

const leftOf = (time: AnswerTime, now: number) =>
  time.state === 'running' ? Math.max(0, time.endsAt - now) : time.state === 'paused' ? time.left : 0

export const start = (seconds: number, now: number): AnswerTime => ({ state: 'running', endsAt: now + seconds * 1000 })

/** Time that is up stays up. */
export function pause(time: AnswerTime, now: number): AnswerTime {
  const left = leftOf(time, now)
  return time.state === 'running' && left > 0 ? { state: 'paused', left } : time
}

export const resume = (time: AnswerTime, now: number): AnswerTime =>
  time.state === 'paused' ? { state: 'running', endsAt: now + time.left } : time

/** Ten seconds more, also after the time is up. */
export function extend(time: AnswerTime, now: number): AnswerTime {
  const left = leftOf(time, now) + MORE
  if (time.state === 'running') return { state: 'running', endsAt: now + left }
  return time.state === 'paused' ? { state: 'paused', left } : time
}

/** The time starts when the song ends, or goes on if the song was played once more. */
export const songEnded = (time: AnswerTime, seconds: number, now: number): AnswerTime =>
  time.state === 'waiting' ? start(seconds, now) : resume(time, now)

/** Null when there is no clock to show. */
export function clockOf(time: AnswerTime, total: number, now: number): ClockTime | null {
  if (time.state === 'waiting' || time.state === 'skipped') return null
  return { left: Math.ceil(leftOf(time, now) / 1000), total, paused: time.state === 'paused' }
}
