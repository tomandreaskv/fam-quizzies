import type { Question } from './api'
import { useTexts } from './texts'

/** The right answer as text. Years are written without a space or comma. */
export function answerText(q: Question): string {
  if (!q.number) return q.options.find((o) => o.id === q.correctOptionId)?.text ?? ''
  const { value, unit } = q.number
  const isYear = unit === '' && value < 10000
  return `${value.toLocaleString(q.language, { useGrouping: !isYear, maximumFractionDigits: 10 })} ${unit}`.trim()
}

export function Sources({ question }: { question: Question }) {
  const t = useTexts()
  if (question.audit.sources.length === 0) return null
  return (
    <p className="soft">
      {t.checkedAgainst}{' '}
      {question.audit.sources.map((url, i) => (
        <span key={url}>
          {i > 0 && ', '}
          <a href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a>
        </span>
      ))}
    </p>
  )
}
