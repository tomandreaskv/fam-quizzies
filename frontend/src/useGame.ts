import { useRef, useState } from 'react'
import { api, ApiError, type Game, type Problem } from './api'

/** Saves the scoreboard after every change, in order, while the screen shows the change at once. */
export function useGame(id: string, show: (game: Game) => void) {
  const queue = useRef(Promise.resolve())
  const [problem, setProblem] = useState<Problem | null>(null)

  function save(game: Game) {
    show(game)
    // Each save holds the whole scoreboard, so the next one makes up for one that failed.
    queue.current = queue.current
      .then(() => api.saveGame(id, game))
      .then(() => setProblem(null), (e) => setProblem(e instanceof ApiError ? e.problem : 'OTHER'))
  }

  return { save, saved: () => queue.current, problem }
}
