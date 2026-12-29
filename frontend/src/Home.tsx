import { useEffect, useState } from 'react'
import { api, type QuizSummary } from './api'
import { Blocks } from './kind'
import { Sofa } from './Sofa'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

export function Home() {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  /** How many pairs of stored questions ask nearly the same. */
  const [same, setSame] = useState(0)

  const load = async () => setQuizzes(await api.quizzes())
  useEffect(() => {
    run(t.loading, load)
    // The link is just a reminder, so it is left out if this fails.
    api.duplicates().then((pairs) => setSame(pairs.length), () => {})
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className="split">
      <section className="side kind-closest">
        <div className="side-text">
          <h1>{t.myQuizzes}</h1>
          <p>{t.homeIntro}</p>
          <a className="button primary big" href="#/new">{t.newQuiz}</a>
          <p><a href="#/questions">{t.bank.link}</a></p>
          <p><a href="#/evenings">{t.guests.evenings}</a></p>
          <p><a href="#/costs">{t.costs.link}</a></p>
          {same > 0 && <p><a href="#/duplicates">{t.same.link(same)}</a></p>}
        </div>
        <Sofa />
      </section>
      <section className="content">
        {quizzes?.length === 0 && <p>{t.noQuizzes}</p>}
        <ul className="quizzes">
          {quizzes?.map((quiz, i) => (
            <li key={quiz.id}>
              <div className="quiz-name">
                <h2>{quiz.title}</h2>
                <span className="soft">{t.questionCount(quiz.questions.length)}</span>
              </div>
              <Blocks questions={quiz.questions} />
              <div className="row">
                <button
                  className={i === 0 ? 'primary' : ''}
                  disabled={!!busy || quiz.questions.length === 0}
                  onClick={() => { location.hash = `#/quiz/${quiz.id}/teams` }}
                >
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
                  <button className="link" onClick={() => setDeleting(quiz.id)}>{t.remove}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Status busy={busy} problem={problem} />
      </section>
    </main>
  )
}
