import { useEffect, useRef, useState } from 'react'
import type { Music } from './api'
import { useTexts } from './texts'

interface Props {
  questionId: string
  music: Music
  hasAudioFile: boolean
  seconds: number
}

/**
 * Plays the quizmaster's own file and stops it on time. Without a file it opens the song in Spotify and
 * only counts down: Spotify does not allow quiz games to control playback.
 */
export function SongClip({ questionId, music, hasAudioFile, seconds }: Props) {
  const t = useTexts()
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
      setError(t.fileFailed)
    }
  }

  if (hasAudioFile) {
    return (
      <div className="clip">
        <audio ref={audio} src={`/api/questions/${questionId}/audio`} preload="metadata" />
        <button disabled={running} onClick={playFile}>
          {left === null ? t.playSong : running ? t.playing : t.playAgain}
        </button>
        <Countdown left={left} total={seconds} end={t.timeUp} />
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  const search = `https://open.spotify.com/search/${encodeURIComponent(`${music.title} ${music.artist}`)}`
  return (
    <div className="clip">
      <a className="button" href={search} target="_blank" rel="noreferrer">
        {t.openSpotify}
      </a>
      <button disabled={running} onClick={() => setLeft(seconds)}>
        {running ? t.counting : t.startTimer(seconds)}
      </button>
      <Countdown left={left} total={seconds} end={t.pauseSpotify} />
    </div>
  )
}

function Countdown({ left, total, end }: { left: number | null; total: number; end: string }) {
  const t = useTexts()
  if (left === null) return null
  return (
    <div className="countdown">
      <progress value={left} max={total} aria-label={t.timeLeft} />
      <span role={left === 0 ? 'alert' : undefined}>{left === 0 ? end : `${left} s`}</span>
    </div>
  )
}
