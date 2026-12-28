import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type Player, type Problem, type Question } from './api'

export type SoundProblem = Problem | 'FILE_FAILED'

export interface Sound {
  /** What Spotify says it is playing. Null for an own file. */
  name: string | null
  position: number
  length: number
}

/** The song that was started last. Two songs at once would stop each other in Spotify. */
let latest: { owner: object; stop: () => Promise<void> } | null = null

/**
 * Plays the song of a question from any point. An own file is played by the browser, and Spotify by the server, on this
 * computer. `onTakenOver` is called when another song on the page starts instead.
 */
export function useSound(question: Question, player: Player | null, onTakenOver: () => void) {
  const audio = useRef<HTMLAudioElement>(null)
  /** Whether Spotify is playing or about to. */
  const spotify = useRef(false)
  const shown = useRef(true)
  const [owner] = useState(() => ({}))
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<SoundProblem | null>(null)

  async function stop() {
    audio.current?.pause()
    if (!spotify.current) return
    spotify.current = false
    await api.pauseSpotify().catch(() => setProblem('SPOTIFY_FAILED'))
  }

  // Spotify would play on after the quizmaster has gone to another question.
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function start(from: number): Promise<Sound> {
    if (player === 'SPOTIFY') {
      const song = await api.playInSpotify(question.id, from)
      spotify.current = true
      if (!shown.current) stop()
      return { name: `${song.artist}, «${song.title}»`, position: song.positionSeconds, length: song.lengthSeconds }
    }
    const el = audio.current!
    if (el.readyState === 0) {
      await new Promise((loaded, failed) => {
        el.addEventListener('loadedmetadata', loaded, { once: true })
        el.addEventListener('error', failed, { once: true })
        el.load()
      })
    }
    el.currentTime = from < el.duration ? from : 0
    await el.play()
    if (!shown.current) el.pause()
    return { name: null, position: el.currentTime, length: el.duration }
  }

  /** Returns null if the song could not be played, and then `problem` says why. */
  async function play(from: number): Promise<Sound | null> {
    setProblem(null)
    setStarting(true)
    try {
      if (latest && latest.owner !== owner) await latest.stop()
      latest = {
        owner,
        stop: async () => {
          onTakenOver()
          await stop()
        },
      }
      return await start(from)
    } catch (e) {
      setProblem(player === 'FILE' ? 'FILE_FAILED' : e instanceof ApiError ? e.problem : 'OTHER')
      return null
    } finally {
      setStarting(false)
    }
  }

  return { audio, starting, problem, setProblem, play, stop }
}
