import { useEffect, useState } from 'react'
import { answerText, Sources } from './answer'
import { api, type Question, type Quiz } from './api'
import { SongClip } from './SongClip'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Shows a saved quiz, one question at a time. It never uses the AI. */
export function Play({ id, index }: { id: string; index: number }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!quiz) return <Status busy={busy} problem={problem} />

  const total = quiz.questions.length
  const current = quiz.questions[index]
  if (!current) {
    return (
      <section className="done">
        <h1>{total === 0 ? t.empty : t.doneTitle}</h1>
        {total > 0 && <p>{t.doneText}</p>}
        <a className="button primary" href="#/">{t.home}</a>
      </section>
    )
  }

  const to = (i: number) => `#/quiz/${id}/play/${i}`
  return (
    <section>
      <div className="progress">
        <span>{t.progress(index + 1, total)}</span>
        {index > 0 && <a href={to(index - 1)}>{t.previous}</a>}
      </div>
      <Round
        key={current.question.id}
        question={current.question}
        hasAudioFile={current.hasAudioFile}
        clipSeconds={quiz.brief.clipSeconds}
        next={<a className="button primary" href={to(index + 1)}>{index === total - 1 ? t.finish : t.next}</a>}
      />
    </section>
  )
}

interface RoundProps {
  question: Question
  hasAudioFile: boolean
  clipSeconds: number
  next: React.ReactNode
}

function Round({ question: q, hasAudioFile, clipSeconds, next }: RoundProps) {
  const t = useTexts()
  const [revealed, setRevealed] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  function pick(optionId: string) {
    setPicked(optionId)
    setRevealed(true)
  }

  function optionClass(optionId: string) {
    if (!revealed) return 'option'
    if (optionId === q.correctOptionId) return 'option right'
    return optionId === picked ? 'option wrong' : 'option faded'
  }

  return (
    <>
      <h1 className="question">{q.text}</h1>
      {q.music && <SongClip questionId={q.id} music={q.music} hasAudioFile={hasAudioFile} seconds={clipSeconds} />}
      {q.type === 'CLOSEST_NUMBER' ? (
        revealed ? <p className="big-answer">{answerText(q)}</p> : <p>{t.closestHelp}</p>
      ) : (
        <div className="options">
          {q.options.map((o) => (
            <button key={o.id} className={optionClass(o.id)} disabled={revealed} onClick={() => pick(o.id)}>
              {o.text}
              {revealed && o.id === q.correctOptionId && <span className="mark">{t.correct}</span>}
              {revealed && o.id === picked && o.id !== q.correctOptionId && <span className="mark">{t.chosen}</span>}
            </button>
          ))}
        </div>
      )}
      {revealed ? (
        <div role="status">
          <p className="explanation">
            {q.explanation}
            {q.music && ` ${t.theSong(q.music.title, q.music.artist)}`}
          </p>
          <Sources question={q} />
          {next}
        </div>
      ) : (
        <button className="primary" onClick={() => setRevealed(true)}>{t.showAnswer}</button>
      )}
    </>
  )
}
