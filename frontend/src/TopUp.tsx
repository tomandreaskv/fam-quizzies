import { useState } from 'react'
import { api, type Answer, type Coverage, type FollowUp, type QuizRequest } from './api'

interface Props {
  quiz: QuizRequest
  coverage: Coverage
  busy: boolean
  onGenerate: (answers: Answer[]) => void
  onPlayAnyway: () => void
}

/** Shown when the stored questions can't fill the quiz. */
export function TopUp({ quiz, coverage, busy, onGenerate, onPlayAnyway }: Props) {
  const [followUps, setFollowUps] = useState<FollowUp[] | null>(null)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function askAi() {
    setLoading(true)
    setError('')
    try {
      setFollowUps(await api.followUps(quiz))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const playable = Math.min(coverage.matching, coverage.needed)

  return (
    <section>
      <h1>{coverage.missing} new questions needed</h1>
      <p>
        You asked for {coverage.needed}. {coverage.fresh} stored {coverage.fresh === 1 ? 'question fits' : 'questions fit'} and{' '}
        {coverage.fresh === 1 ? 'has' : 'have'} not been played lately.
      </p>
      {followUps === null ? (
        <button className="primary" disabled={busy || loading} onClick={askAi}>
          {loading ? 'Thinking…' : 'Let the AI write them'}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            onGenerate(followUps.map((f, i) => ({ question: f.question, answer: answers[i] ?? '' })))
          }}
        >
          {followUps.map((f, i) => (
            <div className="field" key={f.question}>
              <label htmlFor={`f${i}`}>{f.question}</label>
              <div className="chips">
                {f.suggestions.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className={answers[i] === s ? 'chip on' : 'chip'}
                    onClick={() => setAnswers({ ...answers, [i]: s })}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                id={`f${i}`}
                value={answers[i] ?? ''}
                placeholder="Or write your own answer"
                onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
              />
            </div>
          ))}
          <button className="primary" disabled={busy}>
            Write questions and play
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {playable > 0 && (
        <button className="quiet" disabled={busy} onClick={onPlayAnyway}>
          Play with the {playable} stored {playable === 1 ? 'question' : 'questions'} instead
        </button>
      )}
    </section>
  )
}
