import { useEffect, useState } from 'react'
import { alsoAccepted, answerText, Sources } from './answer'
import { api, type OwnQuestion, type Question, type Quiz } from './api'
import { BonusBox } from './BonusBox'
import { CommentBox, useComments } from './Comments'
import { Blocks, Icon, kindName, kindOf } from './kind'
import { Listen } from './Listen'
import { QuestionForm } from './QuestionForm'
import { categoriesBeforeBreak } from './rounds'
import { ScoringChoice } from './ScoringChoice'
import { Songs } from './Songs'
import { Status } from './Status'
import { useTexts } from './texts'
import { TwistSettings } from './TwistSettings'
import { useTask } from './useTask'

const POLL_MS = 2000

/** Where the quizmaster looks over the quiz and changes it before the guests arrive. */
export function Editor({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  /** The id of the question being edited. */
  const [editing, setEditing] = useState<string | null>(null)
  /** Questions where the quizmaster has opened the comment box. */
  const [commenting, setCommenting] = useState<string[]>([])
  const comments = useComments(id, setQuiz)
  const [nothingStored, setNothingStored] = useState(false)
  const filling = quiz?.filling?.running ?? false
  const writingBonus = Object.values(quiz?.writingBonuses ?? {}).some((job) => job.running)
  const working = filling || writingBonus || (quiz?.findingSongs?.running ?? false)

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!working) return
    const timer = setInterval(() => api.quiz(id).then(setQuiz, () => {}), POLL_MS)
    return () => clearInterval(timer)
  }, [working, id])

  if (!quiz) return <main className="page"><Status busy={busy} problem={problem} /></main>

  const questions = quiz.questions.map((q) => q.question)
  const ids = questions.map((q) => q.id)
  const { brief } = quiz
  const have = questions.filter((q) => !q.personal).length
  const missing = brief.count - have
  const locked = !!busy || filling
  const bonusOf = (q: Question) => quiz.bonuses.find((b) => b.questionId === q.id)
  const noteOf = (q: Question) => quiz.notes.find((n) => n.questionId === q.id)

  const change = (label: string, work: () => Promise<Quiz>) =>
    run(label, async () => {
      setNothingStored(false)
      setQuiz(await work())
      setEditing(null)
    })

  const arrange = (questionIds: string[], title = brief.title, clipSeconds = brief.clipSeconds) =>
    change(t.working, () => api.arrange(id, title, clipSeconds, questionIds))

  const toReview = () =>
    run(t.working, async () => {
      await comments.saved()
      location.hash = `#/quiz/${id}/review`
    })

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
    <main>
      <section className="band kind-closest">
        <div>
          <div className="editor-head">
            <div>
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
              <p>{t.questionCount(questions.length)}. {quiz.newFromAi > 0 && `${t.origin(have - quiz.newFromAi, quiz.newFromAi)} `}{t.saved}</p>
            </div>
            <div className="row">
              {ids.length > 0 && <a className="button big" href={`#/quiz/${id}/rehearse/0`}>{t.rehearse}</a>}
              {ids.length > 0 && <a className="button big" href={`#/quiz/${id}/sheets`}>{t.sheetsTitle}</a>}
              {quiz.notes.length > 0 && <button className="big light" disabled={!!busy} onClick={toReview}>{t.comments(quiz.notes.length)}</button>}
              <button className="primary big" disabled={locked || ids.length === 0} onClick={() => { location.hash = `#/quiz/${id}/teams` }}>
                {t.play}
              </button>
            </div>
          </div>
          <Blocks questions={questions} icons />
          <Status busy={busy} problem={problem ?? comments.problem} />
        </div>
      </section>

      <section className="page">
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
        <ol className="questions">
          {quiz.questions.map(({ question: q, player, spotifyTrackId }, i) => (
            <li key={q.id}>
              <div className={`position kind-${kindOf(q)}`}>{i + 1}</div>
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
                  <Summary question={q} />
                  <div className="tools">
                    <Listen question={q} player={player} spotifyTrackId={spotifyTrackId} clipSeconds={brief.clipSeconds} />
                    {!noteOf(q) && !commenting.includes(q.id) && (
                      <button onClick={() => setCommenting([...commenting, q.id])}>{t.addComment}</button>
                    )}
                    <label className="pill" title={t.bonusHelp}>
                      <input
                        type="checkbox"
                        checked={!!bonusOf(q)}
                        disabled={locked}
                        onChange={() => change(t.working, () => (bonusOf(q) ? api.removeBonus(id, q.id) : api.saveBonus(id, q.id, '', '')))}
                      />
                      {t.bonus}
                    </label>
                    <button disabled={locked} onClick={() => setEditing(q.id)}>{t.edit}</button>
                    {!q.personal && <button disabled={locked} onClick={() => change(t.swapping, () => api.swap(id, q.id))}>{t.swap}</button>}
                    <button disabled={locked} onClick={() => arrange(ids.filter((other) => other !== q.id))}>{t.takeOut}</button>
                    <button aria-label={t.moveUp} title={t.moveUp} disabled={locked || i === 0} onClick={() => move(i, i - 1)}><Icon name="up" /></button>
                    <button aria-label={t.moveDown} title={t.moveDown} disabled={locked || i === ids.length - 1} onClick={() => move(i, i + 1)}><Icon name="down" /></button>
                    {!q.personal && (
                      <button
                        className="link"
                        title={t.wrongHelp}
                        disabled={locked}
                        onClick={() => change(t.working, async () => { await api.reject(q.id); return api.quiz(id) })}
                      >
                        {t.wrong}
                      </button>
                    )}
                  </div>
                  {bonusOf(q) && (
                    <BonusBox quizId={id} question={q} bonus={bonusOf(q)!} job={quiz.writingBonuses[q.id]} onChange={setQuiz} />
                  )}
                  {noteOf(q)?.proposal ? (
                    <div className="row question-note">
                      <p><strong>{t.yourComment}:</strong> {noteOf(q)?.comment} {t.proposalWaiting}</p>
                      <button disabled={!!busy} onClick={toReview}>{t.seeProposal}</button>
                    </div>
                  ) : (noteOf(q) || commenting.includes(q.id)) && (
                    <div className="question-note">
                      <CommentBox
                        question={q}
                        position={i + 1}
                        comment={noteOf(q)?.comment ?? ''}
                        disabled={quiz.revising?.running}
                        onSave={(comment) => comments.save(q.id, comment)}
                      />
                      {noteOf(q) && !q.personal && <button disabled={!!busy} onClick={toReview}>{t.sendFromHere}</button>}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
        <a className="button kind-family" href={`#/quiz/${id}/family`}>{t.addFamily}</a>
      </section>

      {questions.some((q) => q.music) && (
        <Songs quiz={quiz} locked={locked} onClipSeconds={(seconds) => arrange(ids, brief.title, seconds)} onChange={(work) => change(t.working, work)} />
      )}

      <section className="page twists">
        <fieldset disabled={locked}>
          <ScoringChoice quiz={quiz} onChange={(scoring) => change(t.working, () => api.setScoring(id, scoring))} />
        </fieldset>
      </section>

      <TwistSettings
        hasStandings={quiz.scoring !== 'SHEETS_AT_END'}
        twists={quiz.twists}
        board={{ link: `#/quiz/${id}/board`, made: quiz.board !== null }}
        categories={categoriesBeforeBreak(quiz.questions.map((q) => q.question), quiz.twists.allIn)}
        disabled={locked}
        onChange={(twists) => change(t.working, () => api.setTwists(id, twists))}
      />

      <section className="page spares">
        <h2>{t.sparesTitle}</h2>
        <p>{t.sparesHelp}</p>
        <ol className="questions">
          {quiz.spares.map((q) => (
            <li key={q.id}>
              <Summary question={q} />
              <div className="tools">
                <button disabled={locked} onClick={() => change(t.working, () => api.removeSpare(id, q.id))}>{t.takeOut}</button>
              </div>
            </li>
          ))}
        </ol>
        <button disabled={locked} onClick={() => change(t.working, () => api.fillSpares(id))}>{t.fillSpares}</button>
      </section>
    </main>
  )
}

export function Summary({ question: q }: { question: Question }) {
  const t = useTexts()
  const others = q.options.filter((o) => o.id !== q.correctOptionId).map((o) => o.text)
  return (
    <div className="summary">
      <h2>{q.text}</h2>
      <p className="soft">
        {kindName(t, q)}. {t.answer}: <strong>{answerText(q)}</strong>.
        {q.type === 'MULTIPLE_CHOICE' && ` ${t.otherAnswers}: ${others.join(', ')}.`}
        {alsoAccepted(t, q) && ` ${alsoAccepted(t, q)}.`}{' '}
        {q.personal ? t.own : q.audit.status === 'VERIFIED' ? <Sources urls={q.audit.sources} /> : `${t.notChecked}.`}
      </p>
    </div>
  )
}
