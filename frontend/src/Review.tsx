import { useEffect, useState } from 'react'
import { alsoAccepted, answerText, Sources } from './answer'
import { api, type OwnQuestion, type Question, type Quiz } from './api'
import { CommentBox, useComments } from './Comments'
import { Listen } from './Listen'
import { kindOf } from './kind'
import { QuestionForm } from './QuestionForm'
import { ProblemText, Progress, Status } from './Status'
import { QuestionText } from './QuestionText'
import { useTexts } from './texts'
import { useTask } from './useTask'

const POLL_MS = 2000

/** After the rehearsal. The AI changes what was commented on, and the quizmaster accepts or refuses each change. */
export function Review({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const comments = useComments(id, setQuiz)
  const revising = quiz?.revising?.running ?? false

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!revising) return
    const timer = setInterval(() => api.quiz(id).then(setQuiz, () => {}), POLL_MS)
    return () => clearInterval(timer)
  }, [revising, id])

  if (!quiz) return <main className="page"><Status busy={busy} problem={problem} /></main>

  const items = quiz.questions.flatMap(({ question, player, spotifyTrackId }, i) => {
    const note = quiz.notes.find((n) => n.questionId === question.id)
    return note ? [{ question, player, spotifyTrackId, note, position: i + 1 }] : []
  })
  const toSend = items.filter((i) => !i.question.personal && !i.note.proposal).length
  const locked = !!busy || revising

  const change = (work: () => Promise<Quiz>, at = '') =>
    run(t.saving, async () => {
      await comments.saved()
      setQuiz(await work())
      setEditing(null)
    }, at)

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.reviewTitle}</h1>
          <p>{items.length === 0 ? t.noComments : t.reviewIntro}</p>
          <div className="row">
            {items.length > 0 && (
              <button className="primary big" disabled={locked || toSend === 0} onClick={() => change(() => api.revise(id))}>
                {t.sendComments(toSend)}
              </button>
            )}
            <a className="button big" href={`#/quiz/${id}/rehearse/0`}>{t.rehearse}</a>
            <a className="button big" href={`#/quiz/${id}`}>{t.toQuiz}</a>
          </div>
          <Status {...statusAt('')} />
        </div>
      </section>
      <section className="page">
        <Progress job={quiz.revising} text={t.revising} done={t.revised(items.filter((i) => i.note.proposal).length)} />
        {!revising && quiz.revising?.problem && <ProblemText problem={quiz.revising.problem} />}
        <ol className="reviews">
          {items.map(({ question: q, player, spotifyTrackId, note, position }) => (
            <li key={q.id}>
              <div className={`position kind-${kindOf(q)}`}>{position}</div>
              <div className="review">
                {editing === q.id ? (
                  <QuestionForm
                    question={q}
                    brief={quiz.brief}
                    busy={!!busy}
                    onCancel={() => setEditing(null)}
                    onSave={(own: OwnQuestion) => change(() => api.edit(id, q.id, own), q.id)}
                  />
                ) : (
                  <>
                    <div className="versions">
                      <Version title={t.current} question={q} />
                      {note.proposal && <Version title={t.proposal} question={note.proposal} />}
                    </div>
                    {note.proposal ? <p><strong>{t.yourComment}:</strong> {note.comment}</p> : (
                      <CommentBox question={q} position={position} comment={note.comment} disabled={revising} status={comments.statusAt(q.id)} onSave={(c) => comments.save(q.id, c)} />
                    )}
                    {note.failed && !revising && <p className="error">{t.revisionFailed}</p>}
                    <div className="tools">
                      {note.proposal && (
                        <>
                          <button className="primary" disabled={locked} onClick={() => change(() => api.acceptProposal(id, q.id), q.id)}>{t.useProposal}</button>
                          <button disabled={locked} onClick={() => change(() => api.comment(id, q.id, ''), q.id)}>{t.keepCurrent}</button>
                        </>
                      )}
                      <button disabled={locked} onClick={() => setEditing(q.id)}>{t.editSelf}</button>
                      {!note.proposal && (
                        <button disabled={locked} onClick={() => change(() => api.comment(id, q.id, ''), q.id)}>{t.removeComment}</button>
                      )}
                      <Listen question={q} player={player} spotifyTrackId={spotifyTrackId} clipSeconds={quiz.brief.clipSeconds} />
                    </div>
                  </>
                )}
                <Status {...statusAt(q.id)} />
              </div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}

function Version({ title, question: q }: { title: string; question: Question }) {
  const t = useTexts()
  const others = q.options.filter((o) => o.id !== q.correctOptionId).map((o) => o.text)
  return (
    <div className="version">
      <p className="soft">{title}</p>
      <h2><QuestionText question={q} /></h2>
      <p>{t.answer}: <strong>{answerText(q)}</strong></p>
      {q.type === 'MULTIPLE_CHOICE' && <p>{t.otherAnswers}: {others.join(', ')}</p>}
      {q.written && <p>{alsoAccepted(t, q)}</p>}
      {q.music && <p>{q.music.artist}, «{q.music.title}»</p>}
      {q.explanation && <p>{q.explanation}</p>}
      <p className="soft"><Sources urls={q.audit.sources} /></p>
    </div>
  )
}
