import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type Player, type Problem, type Question } from './api'

export type ClipProblem = Problem | 'FILE_FAILED'

/** Stops the clip that is playing, if any. Two clips at once would stop each other in Spotify. */
let stopOther: () => Promise<void> = async () => {}

/**
 * Plays part of the song and counts down. An own file is played by the browser, and Spotify by the server, on this
 * computer. Without a player it only counts down, and the quizmaster plays the song on a phone.
 */
export function useClip(question: Question, player: Player | null, seconds: number) {
  const { id, music } = question
  const audio = useRef<HTMLAudioElement>(null)
  /** Whether Spotify is playing or about to. */
  const spotify = useRef(false)
  const shown = useRef(true)
  const [left, setLeft] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const [nowPlaying, setNowPlaying] = useState<string | null>(null)
  const [problem, setProblem] = useState<ClipProblem | null>(null)
  const running = left !== null && left > 0

  async function stop() {
    audio.current?.pause()
    if (!spotify.current) return
    spotify.current = false
    await api.pauseSpotify().catch(() => setProblem('SPOTIFY_FAILED'))
  }

  async function cancel() {
    setLeft(null)
    await stop()
  }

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

  // Spotify would play on after the quizmaster has gone to another question.
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function start() {
    if (player === 'SPOTIFY') {
      const song = await api.playInSpotify(id)
      spotify.current = true
      if (!shown.current) stop()
      setNowPlaying(`${song.artist}, «${song.title}»`)
    } else if (player === 'FILE' && audio.current && music) {
      const el = audio.current
      el.currentTime = el.duration > music.startSeconds + seconds ? music.startSeconds : 0
      await el.play()
    }
  }

  async function toggle() {
    if (running) {
      cancel()
      return
    }
    setProblem(null)
    setStarting(true)
    try {
      await stopOther()
      stopOther = cancel
      await start()
      setLeft(seconds)
    } catch (e) {
      setProblem(player === 'FILE' ? 'FILE_FAILED' : e instanceof ApiError ? e.problem : 'OTHER')
    } finally {
      setStarting(false)
    }
  }

  /** For when the song has to be played some other way after all. */
  function countOnly() {
    setProblem(null)
    setLeft(seconds)
  }

  return { audio, left, running, starting, nowPlaying, problem, toggle, countOnly }
}
