import type { Bonus, Question } from './api'
import { useTexts, type Texts } from './texts'

/** The right answer as text. Years are written without a space or comma. */
export function answerText(q: Question): string {
  if (q.written) return q.written.text
  if (!q.number) return q.options.find((o) => o.id === q.correctOptionId)?.text ?? ''
  const { value, unit } = q.number
  const isYear = unit === '' && value < 10000
  return `${value.toLocaleString(q.language, { useGrouping: !isYear, maximumFractionDigits: 10 })} ${unit}`.trim()
}

/** The other forms that give a point, for the quizmaster. Empty if there are none. */
export function alsoAccepted(t: Texts, q: Pick<Question, 'written'>): string {
  return q.written?.accepted.length ? `${t.alsoAccepted}: ${q.written.accepted.join(', ')}` : ''
}

/** What is shown on the TV when a bonus is on. The answer is only for when the other answer is shown too. */
export function bonusText(t: Texts, bonus: Pick<Bonus, 'text' | 'answer'>, showAnswer: boolean): string {
  return t.bonusOn(bonus.text) + (showAnswer && bonus.answer ? ` ${t.answer}: ${bonus.answer.text}` : '')
}

export function Sources({ urls }: { urls: string[] }) {
  const t = useTexts()
  if (urls.length === 0) return null
  return (
    <>
      {t.checkedAgainst}{' '}
      {urls.map((url, i) => (
        <span key={url}>
          {i > 0 && ', '}
          <a href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a>
        </span>
      ))}.
    </>
  )
}
