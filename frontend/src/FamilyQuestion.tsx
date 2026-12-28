import { useEffect, useState } from 'react'
import { api, type Quiz } from './api'
import { Icon } from './kind'
import { QuestionForm } from './QuestionForm'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Where the quizmaster adds a question about the guests. */
export function FamilyQuestion({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const back = () => {
    location.hash = `#/quiz/${id}`
  }

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  return (
    <main className="split">
      <section className="side kind-family">
        <div className="side-text">
          <h1>{t.familyTitle}</h1>
          <p>{t.familyIntro}</p>
        </div>
        <div className="side-card dark">
          <Icon name="lock" />
          <p>{t.familyPrivacy}</p>
        </div>
      </section>
      <section className="content">
        {quiz && (
          <QuestionForm
            brief={quiz.brief}
            busy={!!busy}
            onCancel={back}
            onSave={(own) => run(t.working, async () => { await api.addOwn(id, own); back() })}
          />
        )}
        <Status busy={busy} problem={problem} />
      </section>
    </main>
  )
}
