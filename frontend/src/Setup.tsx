import { useState } from 'react'
import type { Audience, Difficulty, QuizRequest } from './api'
import { Choice } from './Choice'

interface Props {
  category: string
  clipSeconds: number
  onClipSeconds: (seconds: number) => void
  busy: boolean
  onStart: (quiz: QuizRequest) => void
}

export function Setup({ category, clipSeconds, onClipSeconds, busy, onStart }: Props) {
  const [audience, setAudience] = useState<Audience>('FAMILY')
  const [difficulty, setDifficulty] = useState<Difficulty | 'MIXED'>('MIXED')
  const [language, setLanguage] = useState<'en' | 'no'>('en')
  const [count, setCount] = useState(10)
  const [topic, setTopic] = useState('')
  const [clip, setClip] = useState(String(clipSeconds))

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onClipSeconds(Number(clip))
        onStart({ category, audience, difficulty: difficulty === 'MIXED' ? null : difficulty, language, count, topic })
      }}
    >
      <h1 className="cap">{category}</h1>
      <Choice
        label="Who is playing?"
        value={audience}
        onChange={setAudience}
        options={[
          { value: 'KIDS', text: 'Kids' },
          { value: 'FAMILY', text: 'Whole family' },
          { value: 'ADULTS', text: 'Adults' },
        ]}
      />
      <Choice
        label="Difficulty"
        value={difficulty}
        onChange={setDifficulty}
        options={[
          { value: 'MIXED', text: 'Mixed' },
          { value: 'EASY', text: 'Easy' },
          { value: 'MEDIUM', text: 'Medium' },
          { value: 'HARD', text: 'Hard' },
        ]}
      />
      <Choice
        label="Questions"
        value={count}
        onChange={setCount}
        options={[5, 10, 15, 20].map((n) => ({ value: n, text: String(n) }))}
      />
      <Choice
        label="Language"
        value={language}
        onChange={setLanguage}
        options={[
          { value: 'en', text: 'English' },
          { value: 'no', text: 'Norsk' },
        ]}
      />
      {category === 'music' && (
        <div className="field">
          <label htmlFor="clip">Seconds to play each song</label>
          <input
            id="clip"
            type="number"
            required
            min={5}
            max={120}
            value={clip}
            onChange={(e) => setClip(e.target.value)}
          />
        </div>
      )}
      <div className="field">
        <label htmlFor="topic">Topic (optional)</label>
        <input id="topic" value={topic} maxLength={80} placeholder="80s" onChange={(e) => setTopic(e.target.value)} />
      </div>
      <button className="primary" disabled={busy}>
        Start quiz
      </button>
    </form>
  )
}
