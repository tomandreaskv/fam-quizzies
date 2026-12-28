import type { ClockTime } from './answerTime'
import { useTexts } from './texts'
import type { useAnswerTime } from './useAnswerTime'

const RING = 2 * Math.PI * 52
/** The last seconds stand out. */
const SOON = 5

/** The time left to write the answer, and then that it is up. */
export function AnswerClock({ clock: { left, total, paused } }: { clock: ClockTime }) {
  const t = useTexts()
  if (left === 0) return <p className="answer-clock up" role="status">{t.answerTime.up}</p>
  return (
    <div className={`answer-clock${paused ? ' paused' : left <= SOON ? ' soon' : ''}`} role="timer" aria-label={t.answerTime.left(left)}>
      {paused && <span>{t.answerTime.paused}</span>}
      <svg key={left <= SOON ? left : 'calm'} aria-hidden="true" viewBox="0 0 120 120">
        <circle className="face" cx="60" cy="60" r="52" />
        <circle className="track" cx="60" cy="60" r="52" />
        <circle
          className="ring" cx="60" cy="60" r="52" transform="rotate(-90 60 60)"
          strokeDasharray={RING} strokeDashoffset={RING * (1 - Math.min(1, left / total))}
        />
        <text x="60" y="78" textAnchor="middle" fontSize={left > 99 ? 40 : 52} fontWeight="800">{left}</text>
      </svg>
    </div>
  )
}

/** The clock with what the quizmaster can do with it. */
export function AnswerTimeControls({ time }: { time: NonNullable<ReturnType<typeof useAnswerTime>> }) {
  const t = useTexts()
  const { clock } = time
  return (
    <div className="answer-time" role="group" aria-label={t.answerTime.name}>
      {clock ? (
        <>
          <AnswerClock clock={clock} />
          {clock.left > 0 && (clock.paused
            ? <button onClick={time.resume}>{t.answerTime.resume}</button>
            : <button onClick={time.pause}>{t.answerTime.pause}</button>)}
          <button onClick={time.extend}>{t.answerTime.more}</button>
          {clock.left > 0 && <button onClick={time.skip}>{t.answerTime.skip}</button>}
        </>
      ) : (
        <>
          <button onClick={time.start}>{t.answerTime.start}</button>
          {time.afterSong && <p>{t.answerTime.afterSong}</p>}
        </>
      )}
    </div>
  )
}
