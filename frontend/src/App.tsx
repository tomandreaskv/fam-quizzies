import { useState } from 'react'
import { api, type Answer, type Coverage, type Question, type QuizRequest } from './api'
import { CategoryPicker } from './CategoryPicker'
import { Play } from './Play'
import { Setup } from './Setup'
import { TopUp } from './TopUp'

type Screen =
  | { name: 'category' }
  | { name: 'setup'; category: string }
  | { name: 'topup'; quiz: QuizRequest; coverage: Coverage }
  | { name: 'play'; questions: Question[] }
  | { name: 'done'; score: number; total: number }

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'category' })
  const [clipSeconds, setClipSeconds] = useState(20)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  async function play(quiz: QuizRequest, preferredIds: string[]) {
    const questions = await api.start(quiz, preferredIds)
    if (questions.length === 0) throw new Error('No questions match these choices yet.')
    setScreen({ name: 'play', questions })
  }

  const check = (quiz: QuizRequest) =>
    run('Checking the questions', async () => {
      const coverage = await api.coverage(quiz)
      if (coverage.enough) await play(quiz, [])
      else setScreen({ name: 'topup', quiz, coverage })
    })

  const generate = (quiz: QuizRequest, answers: Answer[]) =>
    run('Writing questions and checking each one. This can take a few minutes', async () => {
      const ids = await api.generate(quiz, answers)
      await play(quiz, ids)
    })

  const home = () => {
    setError('')
    setScreen({ name: 'category' })
  }

  return (
    <div className="page">
      <header>
        <button className="logo" onClick={home}>
          Family Quiz
        </button>
      </header>
      <main>
        {screen.name === 'category' && (
          <CategoryPicker onPick={(category) => setScreen({ name: 'setup', category })} />
        )}
        {screen.name === 'setup' && (
          <Setup
            category={screen.category}
            clipSeconds={clipSeconds}
            onClipSeconds={setClipSeconds}
            busy={busy !== ''}
            onStart={check}
          />
        )}
        {screen.name === 'topup' && (
          <TopUp
            quiz={screen.quiz}
            coverage={screen.coverage}
            busy={busy !== ''}
            onGenerate={(answers) => generate(screen.quiz, answers)}
            onPlayAnyway={() => run('Starting', () => play(screen.quiz, []))}
          />
        )}
        {screen.name === 'play' && (
          <Play
            questions={screen.questions}
            clipSeconds={clipSeconds}
            onDone={(score) => setScreen({ name: 'done', score, total: screen.questions.length })}
          />
        )}
        {screen.name === 'done' && (
          <section className="done">
            <h1>
              {screen.score} of {screen.total}
            </h1>
            <p>That was the last question.</p>
            <button className="primary" onClick={home}>
              Play another quiz
            </button>
          </section>
        )}
        {busy && (
          <p className="status" role="status">
            {busy}…
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  )
}
