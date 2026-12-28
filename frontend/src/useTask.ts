import { useState } from 'react'
import { ApiError, type Problem } from './api'

/** Runs one request at a time, and keeps track of what is running and what went wrong. */
export function useTask() {
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label)
    setProblem(null)
    try {
      await work()
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e)
      setProblem(e instanceof ApiError ? e.problem : 'OTHER')
    } finally {
      setBusy(null)
    }
  }

  return { busy, problem, run }
}
