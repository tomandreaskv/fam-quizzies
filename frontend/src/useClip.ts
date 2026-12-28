import { useEffect, useState } from 'react'
import type { Player, Question } from './api'
import { useSound } from './useSound'

/**
 * Plays part of the song, from its start point, and counts down. Without a player it only counts down, and the
 * quizmaster plays the song on a phone.
 */
export function useClip(question: Question, player: Player | null, seconds: number) {
  const [left, setLeft] = useState<number | null>(null)
  const [nowPlaying, setNowPlaying] = useState<string | null>(null)
  const { audio, starting, problem, setProblem, play, stop } = useSound(question, player, () => setLeft(null))
  const running = left !== null && left > 0

  useEffect(() => {
    if (!running) return
    const end = Date.now() + left * 1000
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining === 0) stop()
    }, 200)
    return () => clearInterval(timer)
    // The end time is fixed when the countdown starts, so later ticks must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  async function toggle() {
    if (running) {
      setLeft(null)
      await stop()
    } else if (!player) {
      setLeft(seconds)
    } else {
      const sound = await play(question.music?.startSeconds ?? 0)
      setNowPlaying(sound?.name ?? null)
      if (sound) setLeft(seconds)
    }
  }

  /** For when the song has to be played some other way after all. */
  function countOnly() {
    setProblem(null)
    setLeft(seconds)
  }

  return { audio, left, running, starting, nowPlaying, problem, toggle, countOnly }
}
