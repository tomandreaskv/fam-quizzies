import { useEffect, useRef, useState } from 'react'
import { ApiError, type Problem } from './api'

const DONE_MS = 4000

/** What to show about a task. */
export interface TaskStatus {
  busy: string | null
  problem: Problem | null
  /** For a few seconds after it went well. */
  done: boolean
}

const NOTHING: TaskStatus = { busy: null, problem: null, done: false }

/** Keeps track of what is running, where on the screen it belongs, and what went wrong. */
export function useTask() {
  const [{ place, ...status }, setStatus] = useState({ ...NOTHING, place: '' })
  const started = useRef(0)
  const { busy, problem, done } = status

  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setStatus({ ...NOTHING, place }), DONE_MS)
    return () => clearTimeout(timer)
  }, [done, place])

  /**
   * `at` is the part of the screen the task belongs to, such as the id of a question. Without it the task belongs to
   * the whole screen, and does not say when it is done, because a new screen shows that.
   */
  async function run(label: string, work: () => Promise<void>, at = '') {
    const mine = ++started.current
    setStatus({ ...NOTHING, busy: label, place: at })
    try {
      await work()
      // A newer task has taken over what is shown.
      if (mine === started.current) setStatus({ ...NOTHING, done: at !== '', place: at })
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e)
      setStatus({ ...NOTHING, problem: e instanceof ApiError ? e.problem : 'OTHER', place: at })
    }
  }

  return { busy, problem, run, statusAt: (at: string): TaskStatus => (at === place ? status : NOTHING) }
}
