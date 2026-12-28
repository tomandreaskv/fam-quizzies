import { useState } from 'react'
import { api, type Question } from './api'
import { SongClip } from './SongClip'

interface Props {
  questions: Question[]
  clipSeconds: number
  onDone: (score: number) => void
}

export function Play({ questions, clipSeconds, onDone }: Props) {
  const [index, setIndex] = useState(0)
  const [score, setScore] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [reported, setReported] = useState(false)

  const q = questions[index]
  const last = index === questions.length - 1

  function pick(i: number) {
    setPicked(i)
    setRevealed(true)
    if (i === q.correctIndex) setScore(score + 1)
  }

  function next() {
    if (last) return onDone(score)
    setIndex(index + 1)
    setPicked(null)
    setRevealed(false)
    setReported(false)
  }

  function optionClass(i: number) {
    if (!revealed) return 'option'
    if (i === q.correctIndex) return 'option right'
    return i === picked ? 'option wrong' : 'option faded'
  }

  return (
    <section>
      <div className="progress">
        <span>
          Question {index + 1} of {questions.length}
        </span>
        <span>{score} right</span>
      </div>
      <h1 className="question">{q.text}</h1>
      {q.music && <SongClip key={q.id} question={q} seconds={clipSeconds} />}
      <div className="options">
        {q.options.map((o, i) => (
          <button key={o} className={optionClass(i)} disabled={revealed} onClick={() => pick(i)}>
            {o}
            {revealed && i === q.correctIndex && <span className="mark">Correct</span>}
            {revealed && i === picked && i !== q.correctIndex && <span className="mark">Your answer</span>}
          </button>
        ))}
      </div>
      {revealed ? (
        <div role="status">
          <p className="explanation">
            {q.explanation}
            {q.music && ` The song is ${q.music.title} by ${q.music.artist}.`}
          </p>
          {q.sources.length > 0 && (
            <p className="sources">
              Checked against{' '}
              {q.sources.map((url, i) => (
                <span key={url}>
                  {i > 0 && ', '}
                  <a href={url} target="_blank" rel="noreferrer">
                    {new URL(url).hostname.replace(/^www\./, '')}
                  </a>
                </span>
              ))}
            </p>
          )}
          <button className="primary" autoFocus onClick={next}>
            {last ? 'See the result' : 'Next question'}
          </button>
          <button
            className="quiet"
            disabled={reported}
            onClick={() => api.flag(q.id).then(() => setReported(true), () => {})}
          >
            {reported ? 'It will not be used again' : 'This question is wrong'}
          </button>
        </div>
      ) : (
        <button className="quiet" onClick={() => setRevealed(true)}>
          Show the answer without guessing
        </button>
      )}
    </section>
  )
}
