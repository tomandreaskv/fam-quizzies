import { useState } from 'react'
import type { Quiz } from './api'
import { useTexts } from './texts'

const USUAL = 30
const [MIN, MAX] = [5, 300]

/** Whether the teams have a limited time to write each answer, and how long. */
export function AnswerTimeChoice({ quiz: { answerSeconds }, onChange }: { quiz: Quiz; onChange: (seconds: number) => void }) {
  const t = useTexts()
  /** Kept while the countdown is off, so the same time comes back. */
  const [last, setLast] = useState(answerSeconds || USUAL)
  return (
    <div className="answer-time-choice">
      <label className="pill">
        <input type="checkbox" checked={answerSeconds > 0} onChange={() => onChange(answerSeconds > 0 ? 0 : last)} />
        {t.answerTime.choice}
      </label>
      {answerSeconds > 0 && (
        <label className="seconds">
          <input
            key={answerSeconds}
            className="number"
            type="number"
            min={MIN}
            max={MAX}
            defaultValue={answerSeconds}
            onBlur={(e) => {
              const seconds = e.target.valueAsNumber
              if (!Number.isInteger(seconds) || seconds < MIN || seconds > MAX) e.target.value = String(answerSeconds)
              else if (seconds !== answerSeconds) {
                setLast(seconds)
                onChange(seconds)
              }
            }}
          />
          {t.answerTime.seconds}
        </label>
      )}
      <p className="soft">{t.answerTime.help}</p>
    </div>
  )
}
