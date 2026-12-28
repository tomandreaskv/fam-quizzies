import { useEffect, useRef, useState } from 'react'
import type { Question } from './api'

/**
 * Plays the player's own file and stops it on time. Without a file it opens the song in Spotify and
 * only counts down: Spotify does not allow quiz games to control playback.
 */
export function SongClip({ question, seconds }: { question: Question; seconds: number }) {
  const music = question.music!
  const audio = useRef<HTMLAudioElement>(null)
  const [left, setLeft] = useState<number | null>(null)
  const [error, setError] = useState('')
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

  async function playFile() {
    const el = audio.current!
    setError('')
    try {
      el.currentTime = el.duration > music.startSeconds + seconds ? music.startSeconds : 0
      await el.play()
      setLeft(seconds)
    } catch {
      setError('This audio file could not be played.')
    }
  }

  if (question.hasAudioFile) {
    return (
      <div className="clip">
        <audio ref={audio} src={`/api/questions/${question.id}/audio`} preload="metadata" />
        <button disabled={running} onClick={playFile}>
          {left === null ? 'Play the song' : running ? 'Playing' : 'Play again'}
        </button>
        <Countdown left={left} total={seconds} end="Time is up" />
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  const search = `https://open.spotify.com/search/${encodeURIComponent(`${music.title} ${music.artist}`)}`
  return (
    <div className="clip">
      <a className="button" href={search} target="_blank" rel="noreferrer">
        Find the song in Spotify
      </a>
      <button disabled={running} onClick={() => setLeft(seconds)}>
        {running ? 'Counting down' : `Start ${seconds} s timer`}
      </button>
      <Countdown left={left} total={seconds} end="Pause Spotify now" />
    </div>
  )
}

function Countdown({ left, total, end }: { left: number | null; total: number; end: string }) {
  if (left === null) return null
  return (
    <div className="countdown">
      <progress value={left} max={total} aria-label="Time left" />
      <span role={left === 0 ? 'alert' : undefined}>{left === 0 ? end : `${left} s`}</span>
    </div>
  )
}
