import type { Question } from './api'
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
export function alsoAccepted(t: Texts, q: Question): string {
  return q.written?.accepted.length ? `${t.alsoAccepted}: ${q.written.accepted.join(', ')}` : ''
}

export function Sources({ question }: { question: Question }) {
  const t = useTexts()
  if (question.audit.sources.length === 0) return null
  return (
    <>
      {t.checkedAgainst}{' '}
      {question.audit.sources.map((url, i) => (
        <span key={url}>
          {i > 0 && ', '}
          <a href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a>
        </span>
      ))}.
    </>
  )
}
