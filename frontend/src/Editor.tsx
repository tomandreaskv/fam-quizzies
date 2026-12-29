import { useEffect, useState } from 'react'
import { alsoAccepted, answerText, Sources } from './answer'
import { api, type OwnQuestion, type Question, type Quiz } from './api'
import { BonusBox } from './BonusBox'
import { CommentBox, useComments } from './Comments'
import { GuestPicker } from './GuestPicker'
import { Blocks, Icon, kindName, kindOf } from './kind'
import { Listen } from './Listen'
import { QuestionForm } from './QuestionForm'
import { QuestionText } from './QuestionText'
import { Reorder } from './Reorder'
import { categoriesBeforeBreak, inOrder, isByCategory, roundsOf } from './rounds'
import { AnswerTimeChoice } from './AnswerTimeChoice'
import { ScoringChoice } from './ScoringChoice'
import { Songs } from './Songs'
import { AiStatus, ProblemText, Progress, Replaced, Status, useReplaced } from './Status'
import { categoryName, useTexts } from './texts'
import { TwistSettings } from './TwistSettings'
import { useTask } from './useTask'

const POLL_MS = 2000

/** Where the quizmaster looks over the quiz and changes it before the guests arrive. */
export function Editor({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  /** The id of the question being edited. */
  const [editing, setEditing] = useState<string | null>(null)
  /** Questions where the quizmaster has opened the comment box. */
  const [commenting, setCommenting] = useState<string[]>([])
  const comments = useComments(id, setQuiz)
  const [nothingStored, setNothingStored] = useState(false)
  const filling = quiz?.filling?.running ?? false
  const writingBonus = Object.values(quiz?.writingBonuses ?? {}).some((job) => job.running)
  const swapping = Object.values(quiz?.swapping ?? {}).some((job) => job.running)
  const working = filling || writingBonus || swapping || (quiz?.findingSongs?.running ?? false)

  const replaced = useReplaced(quiz, quiz?.questions.map((q) => q.question) ?? [])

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
  // Questions about the family come in addition.
  const have = questions.filter((q) => q.category !== 'family').length
  const stored = questions.filter((q) => !q.personal).length - quiz.newFromAi
  const missing = brief.count - have
  const locked = !!busy || filling
  const bonusOf = (q: Question) => quiz.bonuses.find((b) => b.questionId === q.id)
  const noteOf = (q: Question) => quiz.notes.find((n) => n.questionId === q.id)

  /** `at` is where on the screen to show how it goes. */
  const change = (at: string, work: () => Promise<Quiz>, label = t.saving) =>
    run(label, async () => {
      setNothingStored(false)
      setQuiz(await work())
      setEditing(null)
    }, at)

  const arrange = (at: string, questionIds: string[], title = brief.title, clipSeconds = brief.clipSeconds) =>
    change(at, () => api.arrange(id, title, clipSeconds, questionIds))

  const toReview = () =>
    run(t.working, async () => {
      await comments.saved()
      location.hash = `#/quiz/${id}/review`
    })

  function move(from: number, to: number) {
    const moved = [...ids]
    moved.splice(to, 0, ...moved.splice(from, 1))
    arrange(ids[from], moved)
  }

  const rounds = roundsOf(questions)
  const orderCategories = (categories: string[]) => arrange('order', inOrder(questions, categories).map((q) => q.id))

  function moveCategory(from: number, to: number) {
    const moved = rounds.map((r) => r.category)
    moved.splice(to, 0, ...moved.splice(from, 1))
    orderCategories(moved)
  }

  const fillFromStore = (anyCategory: boolean) =>
    run(t.working, async () => {
      const filled = await api.fillFromStore(id, anyCategory)
      setNothingStored(filled.questions.length === quiz.questions.length)
      setQuiz(filled)
    }, 'fill')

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
                  else if (title !== brief.title) arrange('title', ids, title)
                }}
              />
              <p>{t.questionCount(questions.length)}. {quiz.newFromAi > 0 && `${t.origin(stored, quiz.newFromAi)} `}{t.saved}</p>
              {quiz.aiCost > 0 && <p>{t.aiCost(quiz.aiCost)}</p>}
            </div>
            <div className="row">
              {ids.length > 0 && <a className="button big" href={`#/quiz/${id}/rehearse/0`}>{t.rehearse}</a>}
              {ids.length > 0 && <a className="button big" href={`#/quiz/${id}/sheets`}>{t.sheetsTitle}</a>}
              {quiz.notes.length > 0 && <button className="big light" disabled={!!busy} onClick={toReview}>{t.comments(quiz.notes.length)}</button>}
              <button className="primary big" disabled={locked || swapping || ids.length === 0} onClick={() => { location.hash = `#/quiz/${id}/teams` }}>
                {t.play}
              </button>
            </div>
          </div>
          <Blocks questions={questions} icons />
          <Status {...statusAt('')} />
          <Status {...statusAt('title')} />
        </div>
      </section>

      <section className="page">
        <Progress job={quiz.filling} text={t.filling(have, brief.count)} done={t.filled(have)} have={have} want={brief.count} />
        {!filling && missing > 0 && (
          <div className="notice">
            {quiz.filling?.problem && <ProblemText problem={quiz.filling.problem} />}
            <p>{t.missing(missing)}</p>
            {nothingStored && <p>{t.nothingStored}</p>}
            <div className="row">
              <button disabled={locked} onClick={() => change('fill', () => api.fillWithAi(id), t.working)}>{t.fillWithAi}</button>
              <button disabled={locked} onClick={() => fillFromStore(false)}>{t.fillFromStore}</button>
              <button disabled={locked} onClick={() => fillFromStore(true)}>{t.fillFromAny}</button>
            </div>
            <Status {...statusAt('fill')} done={statusAt('fill').done && !nothingStored} />
          </div>
        )}
        {!filling && quiz.borrowed && (
          <p className="notice" role="status">
            {t.borrowed(
              quiz.borrowed.short.map((s) => t.borrowedCount(categoryName(t, s.category).toLowerCase(), s.have, s.wanted)).join(', '),
              quiz.borrowed.from.map((c) => categoryName(t, c).toLowerCase()).join(', '),
            )}
          </p>
        )}
        <div className="notice">
          <GuestPicker label={t.guests.title} guests={brief.guests} disabled={locked} onChange={(guests) => change('guests', () => api.setGuests(id, guests))} />
          {quiz.questions.some((q) => q.heardBy.length > 0) && <p role="status">{t.guests.heardCount(quiz.questions.filter((q) => q.heardBy.length > 0).length)}</p>}
          <Status {...statusAt('guests')} />
        </div>
        {rounds.length > 1 && (
          <div className="category-order">
            <h2>{t.order.title}</h2>
            <p className="soft">{t.order.help} {!isByCategory(questions) && t.order.mixed} {quiz.twists.allIn && t.order.final}</p>
            <Reorder
              items={rounds.map((round, i) => ({
                id: round.category,
                name: categoryName(t, round.category),
                children: (
                  <>
                    <span className="soft">{t.questionCount(round.questions.length)}</span>
                    <div className="stepper">
                      <button aria-label={t.order.earlier(categoryName(t, round.category))} disabled={locked || swapping || i === 0} onClick={() => moveCategory(i, i - 1)}><Icon name="up" /></button>
                      <button aria-label={t.order.later(categoryName(t, round.category))} disabled={locked || swapping || i === rounds.length - 1} onClick={() => moveCategory(i, i + 1)}><Icon name="down" /></button>
                    </div>
                  </>
                ),
              }))}
              disabled={locked || swapping}
              onOrder={orderCategories}
            />
            <Status {...statusAt('order')} />
          </div>
        )}
        <ol className="questions">
          {quiz.questions.map(({ question: q, player, spotifyTrackId, heardBy }, i) => {
            const beingSwapped = quiz.swapping[q.id]?.running ?? false
            const fixed = locked || beingSwapped
            return (
            <li key={q.id} aria-busy={beingSwapped}>
              <div className={`position kind-${kindOf(q)}`}>{i + 1}</div>
              {editing === q.id ? (
                <QuestionForm
                  question={q}
                  brief={brief}
                  busy={!!busy}
                  onCancel={() => setEditing(null)}
                  onSave={(own: OwnQuestion) => change(q.id, () => api.edit(id, q.id, own))}
                />
              ) : (
                <>
                  <Summary question={q} heardBy={heardBy} />
                  <div className="tools">
                    <Listen question={q} player={player} spotifyTrackId={spotifyTrackId} clipSeconds={brief.clipSeconds} />
                    {!noteOf(q) && !commenting.includes(q.id) && (
                      <button onClick={() => setCommenting([...commenting, q.id])}>{t.addComment}</button>
                    )}
                    <label className="pill" title={t.bonusHelp}>
                      <input
                        type="checkbox"
                        checked={!!bonusOf(q)}
                        disabled={fixed}
                        onChange={() => change(q.id, () => (bonusOf(q) ? api.removeBonus(id, q.id) : api.saveBonus(id, q.id, '', '')))}
                      />
                      {t.bonus}
                    </label>
                    <button disabled={fixed} onClick={() => setEditing(q.id)}>{t.edit}</button>
                    {!q.personal && <button disabled={fixed} onClick={() => change(`swap-${q.id}`, () => api.swap(id, q.id), t.swapping)}>{t.swap}</button>}
                    <button disabled={fixed} onClick={() => arrange(q.id, ids.filter((other) => other !== q.id))}>{t.takeOut}</button>
                    <button aria-label={t.moveUp} title={t.moveUp} disabled={fixed || i === 0} onClick={() => move(i, i - 1)}><Icon name="up" /></button>
                    <button aria-label={t.moveDown} title={t.moveDown} disabled={fixed || i === ids.length - 1} onClick={() => move(i, i + 1)}><Icon name="down" /></button>
                    {!q.personal && (
                      <button
                        className="link"
                        title={t.wrongHelp}
                        disabled={fixed}
                        onClick={() => change(q.id, async () => { await api.reject(q.id); return api.quiz(id) })}
                      >
                        {t.wrong}
                      </button>
                    )}
                  </div>
                  <div className="question-status">
                    {!beingSwapped && <Replaced old={replaced[q.id]} />}
                    <AiStatus job={quiz.swapping[q.id]} text={t.swapping} />
                    {quiz.swapping[q.id]?.problem && <p>{t.swapWithoutAi}</p>}
                    <Status {...statusAt(`swap-${q.id}`)} done={false} />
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
                        disabled={quiz.revising?.running || beingSwapped}
                        status={comments.statusAt(q.id)}
                        onSave={(comment) => comments.save(q.id, comment)}
                      />
                      {noteOf(q) && !q.personal && <button disabled={!!busy} onClick={toReview}>{t.sendFromHere}</button>}
                    </div>
                  )}
                </>
              )}
              <div className="question-status"><Status {...statusAt(q.id)} /></div>
            </li>
            )
          })}
        </ol>
        <a className="button kind-family" href={`#/quiz/${id}/family`}>{t.addFamily}</a>
      </section>

      {questions.some((q) => q.music) && (
        <Songs quiz={quiz} locked={locked} onClipSeconds={(seconds) => arrange('clip', ids, brief.title, seconds)} statusAt={statusAt} onChange={(at, work) => change(at, work)} />
      )}

      <section className="page twists">
        <fieldset disabled={locked}>
          <ScoringChoice quiz={quiz} onChange={(scoring) => change('scoring', () => api.setScoring(id, scoring))} />
          <AnswerTimeChoice quiz={quiz} onChange={(seconds) => change('scoring', () => api.setAnswerTime(id, seconds))} />
        </fieldset>
        <Status {...statusAt('scoring')} />
      </section>

      <TwistSettings
        hasStandings={quiz.scoring !== 'SHEETS_AT_END'}
        twists={quiz.twists}
        board={{ link: `#/quiz/${id}/board`, made: quiz.board !== null, alike: quiz.board?.columns.flatMap((c) => c.squares).filter((s) => s.resembles).length ?? 0 }}
        categories={categoriesBeforeBreak(quiz.questions.map((q) => q.question), quiz.twists.allIn)}
        disabled={locked}
        onChange={(twists) => change('twists', () => api.setTwists(id, twists))}
        status={statusAt('twists')}
      />

      <section className="page spares">
        <h2>{t.sparesTitle}</h2>
        <p>{t.sparesHelp}</p>
        <ol className="questions">
          {quiz.spares.map((q) => (
            <li key={q.id}>
              <Summary question={q} />
              <div className="tools">
                <button disabled={locked} onClick={() => change('spares', () => api.removeSpare(id, q.id))}>{t.takeOut}</button>
              </div>
            </li>
          ))}
        </ol>
        <button disabled={locked} onClick={() => change('spares', () => api.fillSpares(id))}>{t.fillSpares}</button>
        <Status {...statusAt('spares')} />
      </section>
    </main>
  )
}

export function Summary({ question: q, heardBy = [] }: { question: Question; heardBy?: string[] }) {
  const t = useTexts()
  const others = q.options.filter((o) => o.id !== q.correctOptionId).map((o) => o.text)
  return (
    <div className="summary">
      <h2><QuestionText question={q} /></h2>
      {heardBy.length > 0 && <p className="heard">{t.guests.heardBy(heardBy.join(', '))}</p>}
      <p className="soft">
        {kindName(t, q)}. {t.answer}: <strong>{answerText(q)}</strong>.
        {q.type === 'MULTIPLE_CHOICE' && ` ${t.otherAnswers}: ${others.join(', ')}.`}
        {alsoAccepted(t, q) && ` ${alsoAccepted(t, q)}.`}{' '}
        {q.personal ? t.own : q.audit.status === 'VERIFIED' ? <Sources urls={q.audit.sources} /> : `${t.notChecked}.`}
      </p>
    </div>
  )
}
