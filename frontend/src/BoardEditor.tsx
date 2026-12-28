import { useEffect, useState } from 'react'
import { api, type Quiz } from './api'
import { Choice, MultiChoice } from './Choice'
import { Summary } from './Editor'
import { kindOf } from './kind'
import { Listen } from './Listen'
import { Songs } from './Songs'
import { Status } from './Status'
import { categoryName, useTexts } from './texts'
import { useTask } from './useTask'

const POLL_MS = 2000
const MIN_CATEGORIES = 2
const MAX_CATEGORIES = 6

/** Where the quizmaster makes the Jeopardy board and looks over its questions. */
export function BoardEditor({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [remaking, setRemaking] = useState(false)
  const filling = quiz?.fillingBoard?.running ?? false
  const working = filling || (quiz?.findingSongs?.running ?? false)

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
  const change = (label: string, work: () => Promise<Quiz>) =>
    run(label, async () => {
      setQuiz(await work())
      setRemaking(false)
    })
  const squares = board?.columns.flatMap((c) => c.squares) ?? []
  const missing = squares.filter((s) => !s.question).length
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
            {board && <button className="link" disabled={locked} onClick={() => change(t.working, () => api.removeBoard(id))}>{t.board.remove}</button>}
          </div>
          <Status busy={busy} problem={problem} />
        </div>
      </section>

      {!board || remaking ? (
        <BoardForm quiz={quiz} busy={locked} onCancel={board ? () => setRemaking(false) : undefined} onMake={(...wanted) => change(t.working, () => api.makeBoard(id, ...wanted))} />
      ) : (
        <section className="page">
          {filling && (
            <div className="notice" role="status">
              <p>{t.filling(squares.length - missing, squares.length)}</p>
              <progress value={squares.length - missing} max={squares.length} aria-hidden />
              <p className="soft">{t.fillingHelp}</p>
            </div>
          )}
          {!filling && missing > 0 && (
            <div className="notice">
              {quiz.fillingBoard?.problem && <p className="error" role="alert">{t.problem[quiz.fillingBoard.problem]}</p>}
              <p>{t.board.missing(missing)}</p>
              <div className="row">
                <button disabled={locked} onClick={() => change(t.working, () => api.fillBoardWithAi(id))}>{t.fillWithAi}</button>
              </div>
            </div>
          )}
          {board.columns.map(({ category, squares }) => (
            <section key={category} className="board-column">
              <h2>{categoryName(t, category)}</h2>
              <ol className="questions">
                {squares.map(({ question: item, bet }, row) => (
                  <li key={item?.question.id ?? row}>
                    <div className={`position kind-${item ? kindOf(item.question) : 'closest'}`} title={t.board.worth(row + 1)}>{row + 1}</div>
                    {item ? (
                      <>
                        <Summary question={item.question} />
                        <div className="tools">
                          <Listen question={item.question} player={item.player} spotifyTrackId={item.spotifyTrackId} clipSeconds={quiz.brief.clipSeconds} />
                          <label className="pill" title={t.board.betSquareHelp}>
                            <input type="checkbox" checked={bet} disabled={locked} onChange={() => change(t.working, () => api.setBet(id, item.question.id, !bet))} />
                            {t.board.betSquare}
                          </label>
                          <button disabled={locked} onClick={() => change(t.swapping, () => api.swapOnBoard(id, item.question.id))}>{t.swap}</button>
                          <button
                            className="link"
                            title={t.wrongHelp}
                            disabled={locked}
                            onClick={() => change(t.working, async () => { await api.reject(item.question.id); return api.fillBoardFromStore(id) })}
                          >
                            {t.wrong}
                          </button>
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
          onClipSeconds={(seconds) => change(t.working, () => api.arrange(id, quiz.brief.title, seconds, quiz.questions.map((q) => q.question.id)))}
          onChange={(work) => change(t.working, work)}
        />
      )}
    </main>
  )
}

function BoardForm({ quiz, busy, onMake, onCancel }: {
  quiz: Quiz
  busy: boolean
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
    const name = added.trim().toLowerCase()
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
    </form>
  )
}
