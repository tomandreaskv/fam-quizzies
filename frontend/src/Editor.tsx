import { useEffect, useState } from 'react'
import { answerText, Sources } from './answer'
import { api, type OwnQuestion, type Question, type Quiz } from './api'
import { startPlaying } from './Home'
import { QuestionForm } from './QuestionForm'
import { Status } from './Status'
import { categoryName, useTexts } from './texts'
import { useTask } from './useTask'

const POLL_MS = 2000

/** Where the quizmaster looks over the quiz and changes it before the guests arrive. */
export function Editor({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  /** The id of the question being edited, or 'new'. */
  const [editing, setEditing] = useState<string | null>(null)
  const [nothingStored, setNothingStored] = useState(false)
  const filling = quiz?.filling?.running ?? false

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!filling) return
    const timer = setInterval(() => api.quiz(id).then(setQuiz, () => {}), POLL_MS)
    return () => clearInterval(timer)
  }, [filling, id])

  if (!quiz) return <Status busy={busy} problem={problem} />

  const questions = quiz.questions.map((q) => q.question)
  const ids = questions.map((q) => q.id)
  const { brief } = quiz
  const have = questions.filter((q) => !q.personal).length
  const missing = brief.count - have
  const locked = !!busy || filling

  const change = (label: string, work: () => Promise<Quiz>) =>
    run(label, async () => {
      setNothingStored(false)
      setQuiz(await work())
      setEditing(null)
    })

  const arrange = (questionIds: string[], title = brief.title, clipSeconds = brief.clipSeconds) =>
    change(t.working, () => api.arrange(id, title, clipSeconds, questionIds))

  function move(from: number, to: number) {
    const moved = [...ids]
    moved.splice(to, 0, ...moved.splice(from, 1))
    arrange(moved)
  }

  const fillFromStore = () =>
    run(t.working, async () => {
      const filled = await api.fillFromStore(id)
      setNothingStored(filled.questions.length === quiz.questions.length)
      setQuiz(filled)
    })

  return (
    <section>
      <input
        key={brief.title}
        className="title"
        aria-label={t.quizName}
        defaultValue={brief.title}
        maxLength={100}
        disabled={locked}
        onBlur={(e) => {
          const title = e.target.value.trim()
          if (!title) e.target.value = brief.title
          else if (title !== brief.title) arrange(ids, title)
        }}
      />
      <p className="soft">{t.questionCount(questions.length)}. {t.saved}</p>
      {filling && (
        <div className="notice" role="status">
          <p>{t.filling(have, brief.count)}</p>
          <progress value={have} max={brief.count} aria-hidden />
          <p className="soft">{t.fillingHelp}</p>
        </div>
      )}
      {!filling && missing > 0 && (
        <div className="notice">
          {quiz.filling?.problem && <p className="error" role="alert">{t.problem[quiz.filling.problem]}</p>}
          <p>{t.missing(missing)}{nothingStored && ` ${t.nothingStored}`}</p>
          <div className="row">
            <button disabled={locked} onClick={() => change(t.working, () => api.fillWithAi(id))}>{t.fillWithAi}</button>
            <button disabled={locked} onClick={fillFromStore}>{t.fillFromStore}</button>
          </div>
        </div>
      )}

      <ol className="cards">
        {quiz.questions.map(({ question: q, hasAudioFile }, i) => (
          <li key={q.id} className="card">
            {editing === q.id ? (
              <QuestionForm
                question={q}
                brief={brief}
                busy={!!busy}
                onCancel={() => setEditing(null)}
                onSave={(own: OwnQuestion) => change(t.working, () => api.edit(id, q.id, own))}
              />
            ) : (
              <>
                <p className="soft">{i + 1}. {categoryName(t, q.category)}, {t.type[q.type].toLowerCase()}</p>
                <h2>{q.text}</h2>
                <Details question={q} hasAudioFile={hasAudioFile} />
                <div className="row tools">
                  <button aria-label={t.moveUp} title={t.moveUp} disabled={locked || i === 0} onClick={() => move(i, i - 1)}>↑</button>
                  <button aria-label={t.moveDown} title={t.moveDown} disabled={locked || i === ids.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                  {!q.personal && <button disabled={locked} onClick={() => change(t.swapping, () => api.swap(id, q.id))}>{t.swap}</button>}
                  <button disabled={locked} onClick={() => setEditing(q.id)}>{t.edit}</button>
                  <button disabled={locked} onClick={() => arrange(ids.filter((other) => other !== q.id))}>{t.takeOut}</button>
                  {!q.personal && (
                    <button
                      className="quiet"
                      title={t.wrongHelp}
                      disabled={locked}
                      onClick={() => change(t.working, async () => { await api.reject(q.id); return api.quiz(id) })}
                    >
                      {t.wrong}
                    </button>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ol>

      {editing === 'new' ? (
        <div className="card">
          <h2>{t.addFamily}</h2>
          <QuestionForm
            brief={brief}
            busy={!!busy}
            onCancel={() => setEditing(null)}
            onSave={(own) => change(t.working, () => api.addOwn(id, own))}
          />
        </div>
      ) : (
        <button disabled={locked} onClick={() => setEditing('new')}>{t.addFamily}</button>
      )}

      {questions.some((q) => q.music) && (
        <div className="field">
          <label htmlFor="clip">{t.clipSeconds}</label>
          <input
            key={brief.clipSeconds}
            id="clip"
            className="number"
            type="number"
            min={5}
            max={120}
            defaultValue={brief.clipSeconds}
            disabled={locked}
            onBlur={(e) => {
              const seconds = e.target.valueAsNumber
              if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) e.target.value = String(brief.clipSeconds)
              else if (seconds !== brief.clipSeconds) arrange(ids, brief.title, seconds)
            }}
          />
        </div>
      )}
      <div className="bar">
        <Status busy={busy} problem={problem} />
        <button className="primary" disabled={locked || ids.length === 0} onClick={() => run(t.working, () => startPlaying(id))}>
          {t.play}
        </button>
      </div>
    </section>
  )
}

/** Leaves out characters that Windows does not allow in file names. The backend ignores them when it matches. */
const fileName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '')

function Details({ question: q, hasAudioFile }: { question: Question; hasAudioFile: boolean }) {
  const t = useTexts()
  const wrong = q.options.filter((o) => o.id !== q.correctOptionId).map((o) => o.text)
  return (
    <>
      <p>
        <strong>{t.answer}: {answerText(q)}</strong>
        {q.type === 'MULTIPLE_CHOICE' && <span className="soft"> ({wrong.join(', ')})</span>}
      </p>
      {q.explanation && <p>{q.explanation}</p>}
      {q.music && (
        <p className="soft">
          {t.song}: {q.music.title}, {q.music.artist}. {hasAudioFile ? t.hasFile : t.fileHint(fileName(`${q.music.artist} - ${q.music.title}`))}
        </p>
      )}
      {q.personal ? <p className="soft">{t.own}</p>
        : q.audit.status === 'VERIFIED' ? <Sources question={q} />
        : <p className="soft">{t.notChecked}</p>}
    </>
  )
}
