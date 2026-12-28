import { useEffect, useRef, useState } from 'react'
import type { Music } from './api'

/**
 * Counts down while the song plays. The quizmaster's own file is started and stopped here. Without a file, the
 * quizmaster plays the song on a phone, because Spotify does not allow quiz games to control playback.
 */
export function useClip(music: Music | null, hasAudioFile: boolean, seconds: number) {
  const audio = useRef<HTMLAudioElement>(null)
  const [left, setLeft] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const running = left !== null && left > 0

  useEffect(() => {
    if (!running) return
    const end = Date.now() + left * 1000
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining === 0) audio.current?.pause()
    }, 200)
    return () => clearInterval(timer)
    // The end time is fixed when the countdown starts, so later ticks must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  async function toggle() {
    const el = audio.current
    if (running) {
      el?.pause()
      setLeft(null)
      return
    }
    setFailed(false)
    try {
      if (hasAudioFile && el && music) {
        el.currentTime = el.duration > music.startSeconds + seconds ? music.startSeconds : 0
        await el.play()
      }
      setLeft(seconds)
    } catch {
      setFailed(true)
    }
  }

  return { audio, left, running, failed, toggle }
}
