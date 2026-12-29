import { useEffect, useState } from 'react'
import { clockOf, extend, pause, resume, songEnded, start, type AnswerTime } from './answerTime'
import { useTvLink } from './tvLink'
import { useKept } from './useKept'

interface Options {
  /** Different for each question. */
  name: string
  /** 0 for no countdown. */
  seconds: number
  /** Whether the teams are writing, so not once the answer is shown. */
  asking: boolean
  /** The song in the question, if it has one. The time starts when it ends. */
  song: { running: boolean; ended: boolean } | null
}

/** Counts down the time to write an answer. Null when there is no countdown for the question. */
export function useAnswerTime({ name, seconds, asking, song }: Options) {
  const [time, setTime] = useKept<AnswerTime>(`answer-time-${name}`, { state: 'waiting' })
  const [now, setNow] = useState(Date.now)
  const link = useTvLink()
  const on = asking && seconds > 0
  const running = on && time.state === 'running'
  // Without a TV window, the teams can't see the question yet.
  const shown = !link || link.tv !== 'closed'
  const songRunning = !!song?.running
  const songOver = !!song?.ended
  const hasSong = song !== null

  function change(to: (time: AnswerTime, now: number) => AnswerTime) {
    const at = Date.now()
    setNow(at)
    setTime((current) => to(current, at))
  }

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [running])

  useEffect(() => {
    if (on && shown && !hasSong) change((current, at) => (current.state === 'waiting' ? start(seconds, at) : current))
    // Only when the question appears, and not when the clock ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, shown, hasSong])

  useEffect(() => {
    if (!on) return
    if (songRunning) change(pause)
    else if (songOver) change((current, at) => songEnded(current, seconds, at))
    // Only when the song starts or ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, songRunning, songOver])

  if (!on) return null
  return {
    clock: clockOf(time, seconds, now),
    afterSong: hasSong && time.state === 'waiting',
    start: () => change((_, at) => start(seconds, at)),
    pause: () => change(pause),
    resume: () => change(resume),
    extend: () => change(extend),
    skip: () => setTime({ state: 'skipped' }),
  }
}
