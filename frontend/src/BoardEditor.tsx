import { useEffect, useState } from 'react'
import { ALLOWED_OBSTACLES, api, type AllowedObstacle, type Board, type Obstacle, type Quiz } from './api'
import { Choice, MultiChoice } from './Choice'
import { Summary } from './Editor'
import { kindOf } from './kind'
import { Listen } from './Listen'
import { Songs } from './Songs'
import { AiStatus, ProblemText, Progress, Replaced, Status, useReplaced } from './Status'
import { categoryFrom, categoryName, useTexts } from './texts'
import { useTask, type TaskStatus } from './useTask'

const POLL_MS = 2000
const MIN_CATEGORIES = 2
const MAX_CATEGORIES = 6

/** Where the quizmaster makes the Jeopardy board and looks over its questions. */
export function BoardEditor({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [remaking, setRemaking] = useState(false)
  const filling = quiz?.fillingBoard?.running ?? false
  const swapping = Object.values(quiz?.swapping ?? {}).some((job) => job.running)
  const working = filling || swapping || (quiz?.findingSongs?.running ?? false)

  const replaced = useReplaced(
    quiz, quiz?.board?.columns.flatMap((c) => c.squares.map((s) => s.question?.question ?? null)) ?? [],
  )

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

  const { board } = quiz
  const locked = !!busy || filling
  const isLocked = (questionId: string) => locked || (quiz.swapping[questionId]?.running ?? false)
  /** `at` is where on the screen to show how it goes. */
  const change = (at: string, work: () => Promise<Quiz>, label = t.saving) =>
    run(label, async () => {
      setQuiz(await work())
      setRemaking(false)
    }, at)
  const squares = board?.columns.flatMap((c) => c.squares) ?? []
  const missing = squares.filter((s) => !s.question).length
  const alike = squares.flatMap((s) => (s.resembles && s.question ? [s.question.question.id] : []))
  const swapAlike = async () => {
    let latest = quiz
    for (const questionId of alike) latest = await api.swapOnBoard(id, questionId)
    return latest
  }
  const songs = squares.flatMap((s) => (s.question?.question.music ? [s.question] : []))

  return (
    <main>
      <section className="band board-band kind-choice">
        <div>
          <h1>{t.board.title}</h1>
          <p>{t.board.intro}</p>
          <div className="row">
            <a className="button big" href={`#/quiz/${id}`}>{t.board.toQuiz}</a>
            {board && !remaking && <button className="big" disabled={locked} onClick={() => setRemaking(true)}>{t.board.remake}</button>}
            {board && <button className="link" disabled={locked} onClick={() => change('', () => api.removeBoard(id))}>{t.board.remove}</button>}
          </div>
          <Status {...statusAt('')} />
        </div>
      </section>

      {!board || remaking ? (
        <BoardForm quiz={quiz} busy={locked} onCancel={board ? () => setRemaking(false) : undefined} status={statusAt('make')} onMake={(...wanted) => change('make', () => api.makeBoard(id, ...wanted), t.working)} />
      ) : (
        <section className="page">
          <Progress
            job={quiz.fillingBoard}
            text={t.filling(squares.length - missing, squares.length)}
            done={t.filled(squares.length - missing)}
            have={squares.length - missing}
            want={squares.length}
          />
          <div className="board-turns">
            <Choice
              label={t.board.turns}
              value={board.winnerChooses ? 'WINNER' : 'TURNS'}
              options={(['TURNS', 'WINNER'] as const).map((value) => ({ value, text: t.board.turnOption[value] }))}
              onChange={(value) => change('turns', () => api.setBoardTurns(id, value === 'WINNER'))}
            />
            <p className="soft board-help">{t.board.turnHelp[board.winnerChooses ? 'WINNER' : 'TURNS']}</p>
            <Status {...statusAt('turns')} />
          </div>
          {!filling && missing > 0 && (
            <div className="notice">
              {quiz.fillingBoard?.problem && <ProblemText problem={quiz.fillingBoard.problem} />}
              <p>{t.board.missing(missing)}{quiz.fillingBoard?.problem && ` ${t.board.withoutAi}`}</p>
              <div className="row">
                <button disabled={locked} onClick={() => change('fill', () => api.fillBoardWithAi(id), t.working)}>{t.fillWithAi}</button>
                <button disabled={locked} onClick={() => change('fill', () => api.fillBoardFromStore(id), t.working)}>{t.fillFromStore}</button>
              </div>
              <Status {...statusAt('fill')} />
            </div>
          )}
          {!filling && (missing > 0 || board.held.length > 0) && (
            <Held key={board.allowed.join()} board={board} disabled={locked || swapping} status={statusAt('held')} onAllow={(obstacles) => change('held', () => api.allowOnBoard(id, obstacles), t.working)} />
          )}
          {!filling && alike.length > 0 && (
            <div className="notice">
              <p>{t.board.alike(alike.length)}</p>
              <div className="row">
                <button disabled={locked || swapping} onClick={() => change('alike', swapAlike, t.swapping)}>{t.board.swapAlike(alike.length)}</button>
              </div>
            </div>
          )}
          <Status {...statusAt('alike')} />
          {board.columns.map(({ category, squares }) => (
            <section key={category} className="board-column">
              <h2>{categoryName(t, category)}</h2>
              <ol className="questions">
                {squares.map(({ question: item, bet, resembles }, row) => (
                  <li key={item?.question.id ?? row}>
                    <div className={`position kind-${item ? kindOf(item.question) : 'closest'}`} title={t.board.worth(row + 1)}>{row + 1}</div>
                    {item ? (
                      <>
                        <Summary question={item.question} heardBy={item.heardBy} />
                        <div className="tools">
                          <Listen question={item.question} player={item.player} spotifyTrackId={item.spotifyTrackId} clipSeconds={quiz.brief.clipSeconds} />
                          <label className="pill" title={t.board.betSquareHelp}>
                            <input type="checkbox" checked={bet} disabled={isLocked(item.question.id)} onChange={() => change(item.question.id, () => api.setBet(id, item.question.id, !bet))} />
                            {bet ? t.board.betSquare : t.board.makeBetSquare}
                          </label>
                          <button disabled={isLocked(item.question.id)} onClick={() => change(`swap-${item.question.id}`, () => api.swapOnBoard(id, item.question.id), t.swapping)}>{t.swap}</button>
                          <button
                            className="link"
                            title={t.wrongHelp}
                            disabled={isLocked(item.question.id)}
                            onClick={() => change(item.question.id, async () => { await api.reject(item.question.id); return api.fillBoardFromStore(id) })}
                          >
                            {t.wrong}
                          </button>
                        </div>
                        <div className="question-status">
                          {resembles && <p className="heard">{t.board.resembles(resembles)}</p>}
                          {!quiz.swapping[item.question.id]?.running && <Replaced old={replaced[item.question.id]} />}
                          <AiStatus job={quiz.swapping[item.question.id]} text={t.swapping} />
                          {quiz.swapping[item.question.id]?.problem && <p>{t.board.swapWithoutAi}</p>}
                          <Status {...statusAt(`swap-${item.question.id}`)} done={false} />
                          <Status {...statusAt(item.question.id)} />
                        </div>
                      </>
                    ) : <p className="soft">{t.board.noQuestion}</p>}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </section>
      )}

      {!remaking && songs.length > 0 && (
        <Songs
          quiz={{ ...quiz, questions: songs }}
          locked={locked}
          onClipSeconds={(seconds) => change('clip', () => api.arrange(id, quiz.brief.title, seconds, quiz.questions.map((q) => q.question.id)))}
          statusAt={statusAt}
          onChange={change}
        />
      )}
    </main>
  )
}

/** What is stored about the categories that lack questions, why it is not used, and what may be used anyway. */
function Held({ board, disabled, status, onAllow }: { board: Board; disabled: boolean; status: TaskStatus; onAllow: (obstacles: Obstacle[]) => void }) {
  const t = useTexts()
  const [allowed, setAllowed] = useState<AllowedObstacle[]>(ALLOWED_OBSTACLES.filter((o) => board.allowed.includes(o)))
  const lacking = board.columns.filter(({ category, squares }) => squares.some((s) => !s.question) || board.held.some((h) => h.category === category))
  const count = (held: Board['held']) => held.reduce((sum, h) => sum + h.count, 0)
  const options = ALLOWED_OBSTACLES.filter((o) => board.allowed.includes(o) || board.held.some((h) => h.obstacles.includes(o)))
  const more = count(board.held.filter((h) => h.obstacles.every((o) => (allowed as Obstacle[]).includes(o))))
  return (
    <div className="notice">
      {lacking.map(({ category }) => {
        const stored = board.held.filter((h) => h.category === category)
        const held = stored.filter((h) => h.obstacles.length > 0)
        const ready = count(stored) - count(held)
        const countOf = (reason: Obstacle) => count(held.filter((h) => h.obstacles.includes(reason)))
        const reasons = [...new Set(held.flatMap((h) => h.obstacles))].sort((a, b) => countOf(b) - countOf(a))
        return (
          <div key={category}>
            <p><strong>{held.length > 0 ? t.board.held(categoryName(t, category), count(held)) : ready > 0 ? categoryName(t, category) : t.board.noneStored(categoryName(t, category))}</strong></p>
            <ul className="held">
              {ready > 0 && <li>{t.board.ready(ready)}</li>}
              {reasons.map((reason) => <li key={reason}>{countOf(reason)} {t.board.obstacle[reason]}</li>)}
            </ul>
          </div>
        )
      })}
      {options.length > 0 && (
        <>
          <MultiChoice label={t.board.allow} values={allowed} options={options.map((value) => ({ value, text: t.board.allowOption[value] }))} onChange={setAllowed} />
          <div className="row">
            <button className="primary" disabled={disabled || more === 0} onClick={() => onAllow(allowed)}>{t.board.useHeld(more)}</button>
            {options.includes('HEARD') && <a href="#/evenings">{t.board.emptyHistory}</a>}
          </div>
        </>
      )}
      <Status {...status} />
    </div>
  )
}

function BoardForm({ quiz, busy, status, onMake, onCancel }: {
  quiz: Quiz
  busy: boolean
  status: TaskStatus
  onMake: (categories: string[], rows: number, bets: number) => void
  onCancel?: () => void
}) {
  const t = useTexts()
  const old = quiz.board
  // Questions about the family are written by hand, so the board cannot be filled with them.
  const own = quiz.brief.categories.filter((c) => c !== 'family')
  const [known, setKnown] = useState(old ? [...new Set([...old.columns.map((c) => c.category), ...own])] : own)
  const [categories, setCategories] = useState(old ? old.columns.map((c) => c.category) : own.slice(0, 4))
  const [rows, setRows] = useState(String(old?.columns[0]?.squares.length ?? 4))
  const [bets, setBets] = useState('1')
  const [added, setAdded] = useState('')

  useEffect(() => {
    // The categories of the quiz are enough if this fails.
    api.categories().then((found) => setKnown((k) => [...new Set([...k, ...found])].filter((c) => c !== 'family')), () => {})
  }, [])

  function add() {
    const name = categoryFrom(t, added)
    if (!name || name === 'family') return
    setKnown([...new Set([...known, name])])
    setCategories([...new Set([...categories, name])])
    setAdded('')
  }

  const enough = categories.length >= MIN_CATEGORIES && categories.length <= MAX_CATEGORIES
  return (
    <form
      className="page"
      onSubmit={(e) => {
        e.preventDefault()
        onMake(categories, Number(rows), Number(bets))
      }}
    >
      <div>
        <MultiChoice label={t.categories} values={categories} options={known.map((value) => ({ value, text: categoryName(t, value) }))} onChange={setCategories}>
          <span className="own-category">
            <input
              aria-label={t.addCategory}
              placeholder={t.addOwnCategory}
              maxLength={40}
              value={added}
              onChange={(e) => setAdded(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                add()
              }}
            />
            <button type="button" disabled={!added.trim()} onClick={add}>{t.add}</button>
          </span>
        </MultiChoice>
        <p className={enough ? 'soft board-help' : 'error board-help'}>{t.board.categoriesHelp(MIN_CATEGORIES, MAX_CATEGORIES)}</p>
      </div>
      <div>
        <Choice label={t.board.rows} value={rows} options={['3', '4', '5'].map((value) => ({ value, text: value }))} onChange={setRows} />
        <p className="soft board-help">{t.board.rowsHelp}</p>
      </div>
      <div>
        <Choice label={t.board.betSquares} value={bets} options={['0', '1', '2'].map((value) => ({ value, text: value === '0' ? t.board.noBets : value }))} onChange={setBets} />
        <p className="soft board-help">{t.board.betSquareHelp}</p>
      </div>
      <div className="row">
        <button className="primary big" disabled={busy || !enough}>{t.board.make(categories.length * Number(rows))}</button>
        {onCancel && <button type="button" className="link" onClick={onCancel}>{t.cancel}</button>}
      </div>
      <Status {...status} />
    </form>
  )
}
