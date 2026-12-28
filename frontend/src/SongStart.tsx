import { useEffect, useRef, useState } from 'react'
import type { Player, Question } from './api'
import { songProblem, useTexts } from './texts'
import { useSound } from './useSound'

/** Used until the song has been played, and its length is known. */
const GUESSED_LENGTH = 300
const STEP = 5
const WAIT_MS = 350

interface Props {
  question: Question
  player: Player | null
  /** Open from the start, instead of behind a button. */
  open?: boolean
  disabled: boolean
  onSave: (seconds: number) => void
}

/** Lets the quizmaster choose where the song starts. Only for the preparation, since it is no help to the guests. */
export function SongStart({ question, player, open = false, disabled, onSave }: Props) {
  const t = useTexts()
  const [shown, setShown] = useState(open)
  const saved = question.music?.startSeconds ?? 0
  if (!shown) return <button className="start-button" onClick={() => setShown(true)}>{t.startsAt(clock(saved))}</button>
  return player ? <StartPlayer question={question} player={player} saved={saved} disabled={disabled} onSave={onSave} />
    : <StartField key={saved} id={`start-${question.id}`} saved={saved} disabled={disabled} onSave={onSave} />
}

function StartPlayer({ question, player, saved, disabled, onSave }: {
  question: Question
  player: Player
  saved: number
  disabled: boolean
  onSave: (seconds: number) => void
}) {
  const t = useTexts()
  const [position, setPosition] = useState(saved)
  const [length, setLength] = useState(GUESSED_LENGTH)
  /** When the song was at second 0, by the clock of this computer. Null when it is not playing. */
  const [zero, setZero] = useState<number | null>(null)
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Counts the choices, so that a slow start does not move the slider away from a newer one. */
  const choice = useRef(0)
  const sound = useSound(question, player, () => setZero(null))

  useEffect(() => () => clearTimeout(waiting.current), [])

  useEffect(() => {
    if (zero === null) return
    const timer = setInterval(() => {
      const now = (Date.now() - zero) / 1000
      setPosition(Math.min(now, length))
      if (now < length) return
      setZero(null)
      sound.stop()
    }, 200)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zero, length])

  async function play(from: number) {
    const mine = ++choice.current
    const playing = await sound.play(from)
    if (!playing || mine !== choice.current) return
    setLength(playing.length)
    setPosition(playing.position)
    setZero(Date.now() - playing.position * 1000)
  }

  /** Plays from the new place, once the quizmaster has stopped dragging. */
  function goTo(seconds: number) {
    const place = Math.max(0, Math.min(seconds, length - STEP))
    setZero(null)
    setPosition(place)
    choice.current++
    clearTimeout(waiting.current)
    waiting.current = setTimeout(() => play(place), WAIT_MS)
  }

  function stop() {
    clearTimeout(waiting.current)
    setZero(null)
    sound.stop()
  }

  const second = Math.floor(position)
  return (
    <div className="song-start">
      <div className="song-time">
        <label htmlFor={`start-${question.id}`}>{t.startPoint}</label>
        <strong>{clock(second)}</strong>
      </div>
      <input
        id={`start-${question.id}`}
        type="range"
        min={0}
        max={Math.floor(length)}
        value={second}
        aria-valuetext={clock(second)}
        onChange={(e) => goTo(e.target.valueAsNumber)}
      />
      <div className="tools">
        <button disabled={sound.starting} onClick={() => (zero === null ? play(second) : stop())}>
          {sound.starting ? t.startingSong : zero === null ? t.playSong : t.stop}
        </button>
        <button aria-label={t.back5} title={t.back5} onClick={() => goTo(second - STEP)}>−5 s</button>
        <button aria-label={t.forward5} title={t.forward5} onClick={() => goTo(second + STEP)}>+5 s</button>
        <button className="primary" disabled={disabled || second === saved} onClick={() => onSave(second)}>{t.startHere}</button>
        {sound.problem && <p className="error" role="alert">{songProblem(t, sound.problem)}</p>}
      </div>
      <p role="status">{t.startsAt(clock(saved))}</p>
      {player === 'FILE' && <audio ref={sound.audio} src={`/api/questions/${question.id}/audio`} preload="metadata" />}
    </div>
  )
}

/** For a song that is played on a phone. */
function StartField({ id, saved, disabled, onSave }: { id: string; saved: number; disabled: boolean; onSave: (seconds: number) => void }) {
  const t = useTexts()
  return (
    <div className="song-start field">
      <label htmlFor={id}>{t.startPointPhone}</label>
      <input
        id={id}
        className="number"
        defaultValue={clock(saved)}
        disabled={disabled}
        onBlur={(e) => {
          const seconds = secondsOf(e.target.value)
          if (seconds === null) e.target.value = clock(saved)
          else if (seconds !== saved) onSave(seconds)
        }}
      />
    </div>
  )
}

/** 72 is 1:12. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function secondsOf(text: string): number | null {
  const match = /^\s*(?:(\d{1,2})[:.])?(\d{1,3})\s*$/.exec(text)
  if (!match) return null
  const seconds = Number(match[1] ?? 0) * 60 + Number(match[2])
  return seconds <= 900 ? seconds : null
}
