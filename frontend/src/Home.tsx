import { useEffect, useState } from 'react'
import { api, type QuizSummary } from './api'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Marks the questions as played, so they are not suggested again soon, and opens the first one. */
export async function startPlaying(id: string) {
  await api.played(id)
  location.hash = `#/quiz/${id}/play/0`
}

export function Home() {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const load = async () => setQuizzes(await api.quizzes())
  useEffect(() => {
    run(t.loading, load)
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section>
      <h1>{t.myQuizzes}</h1>
      {quizzes?.length === 0 && <p>{t.noQuizzes}</p>}
      <ul className="cards">
        {quizzes?.map((quiz) => (
          <li key={quiz.id} className="card">
            <h2>{quiz.title}</h2>
            <p className="soft">{t.questionCount(quiz.questions)}</p>
            <div className="row">
              <button disabled={!!busy || quiz.questions === 0} onClick={() => run(t.working, () => startPlaying(quiz.id))}>
                {t.play}
              </button>
              <a className="button" href={`#/quiz/${quiz.id}`}>{t.edit}</a>
              {deleting === quiz.id ? (
                <>
                  <button
                    className="danger"
                    disabled={!!busy}
                    onClick={() => run(t.working, async () => { await api.delete(quiz.id); await load() })}
                  >
                    {t.removeSure}
                  </button>
                  <button onClick={() => setDeleting(null)}>{t.cancel}</button>
                </>
              ) : (
                <button className="quiet" onClick={() => setDeleting(quiz.id)}>{t.remove}</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Status busy={busy} problem={problem} />
      <a className="button primary" href="#/new">{t.newQuiz}</a>
    </section>
  )
}
