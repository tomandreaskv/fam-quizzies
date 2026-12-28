import { useEffect, useState } from 'react'
import { api, QUESTION_TYPES, type Answer, type Audience, type Brief, type Difficulty, type FollowUp, type Language } from './api'
import { Choice, MultiChoice } from './Choice'
import { Status } from './Status'
import { categoryName, useLanguage, useTexts } from './texts'
import { useTask } from './useTask'

const DEFAULT_CATEGORIES = ['music', 'science', 'film', 'norway']
const MAX_CATEGORIES = 8

export function Create() {
  const t = useTexts()
  const language = useLanguage()
  const { busy, problem, run } = useTask()
  const [known, setKnown] = useState(DEFAULT_CATEGORIES)
  const [ownCategory, setOwnCategory] = useState('')
  const [followUps, setFollowUps] = useState<FollowUp[] | null>(null)
  const [brief, setBrief] = useState<Brief>({
    title: '',
    occasion: '',
    categories: DEFAULT_CATEGORIES,
    audience: 'FAMILY',
    difficulty: null,
    language,
    types: QUESTION_TYPES,
    count: 20,
    clipSeconds: 20,
  })
  const change = (part: Partial<Brief>) => setBrief({ ...brief, ...part })

  useEffect(() => {
    // The default categories are enough if this fails.
    api.categories().then((found) => setKnown((k) => [...new Set([...k, ...found])]), () => {})
  }, [])

  function addCategory() {
    const name = ownCategory.trim().toLowerCase()
    if (!name) return
    setKnown([...new Set([...known, name])])
    change({ categories: [...new Set([...brief.categories, name])] })
    setOwnCategory('')
  }

  const makeWithAi = (answers: Answer[]) =>
    run(t.working, async () => {
      const quiz = await api.create(brief, answers)
      await api.fillWithAi(quiz.id)
      location.hash = `#/quiz/${quiz.id}`
    })

  const makeFromStore = () =>
    run(t.working, async () => {
      const quiz = await api.create(brief, [])
      await api.fillFromStore(quiz.id)
      location.hash = `#/quiz/${quiz.id}`
    })

  if (followUps) {
    return (
      <FollowUps
        followUps={followUps}
        busy={busy}
        onAnswer={makeWithAi}
        onBack={() => setFollowUps(null)}
        status={<Status busy={busy} problem={problem} />}
      />
    )
  }

  const ready = !busy && brief.title.trim() !== '' && brief.types.length > 0 &&
    brief.categories.length > 0 && brief.categories.length <= MAX_CATEGORIES &&
    brief.count >= 1 && brief.count <= 30 && brief.clipSeconds >= 5 && brief.clipSeconds <= 120

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(t.thinking, async () => setFollowUps(await api.followUps(brief)))
      }}
    >
      <h1>{t.newQuiz}</h1>
      <div className="field">
        <label htmlFor="title">{t.quizName}</label>
        <input id="title" required maxLength={100} value={brief.title} placeholder={t.quizNameExample} onChange={(e) => change({ title: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="occasion">{t.occasion}</label>
        <textarea
          id="occasion"
          rows={4}
          maxLength={2000}
          value={brief.occasion}
          placeholder={t.occasionExample}
          aria-describedby="occasion-help"
          onChange={(e) => change({ occasion: e.target.value })}
        />
        <p id="occasion-help" className="soft">{t.occasionPrivacy}</p>
      </div>
      <MultiChoice
        label={t.categories}
        values={brief.categories}
        options={known.map((value) => ({ value, text: categoryName(t, value) }))}
        onChange={(categories) => change({ categories })}
      />
      <div className="field">
        <label htmlFor="own-category">{t.addCategory}</label>
        <div className="row">
          <input
            id="own-category"
            maxLength={40}
            value={ownCategory}
            placeholder={t.addCategoryExample}
            onChange={(e) => setOwnCategory(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              addCategory()
            }}
          />
          <button type="button" onClick={addCategory}>{t.add}</button>
        </div>
      </div>
      <Choice<Audience>
        label={t.players}
        value={brief.audience}
        options={(['KIDS', 'FAMILY', 'ADULTS'] as const).map((value) => ({ value, text: t.audience[value] }))}
        onChange={(audience) => change({ audience })}
      />
      <Choice<Difficulty | 'MIXED'>
        label={t.difficulty}
        value={brief.difficulty ?? 'MIXED'}
        options={(['MIXED', 'EASY', 'MEDIUM', 'HARD'] as const).map((value) => ({ value, text: t.difficulties[value] }))}
        onChange={(d) => change({ difficulty: d === 'MIXED' ? null : d })}
      />
      <MultiChoice
        label={t.types}
        values={brief.types}
        options={QUESTION_TYPES.map((value) => ({ value, text: t.type[value] }))}
        onChange={(types) => change({ types })}
      />
      <Choice<Language>
        label={t.quizLanguage}
        value={brief.language}
        options={[{ value: 'nb', text: 'Norsk' }, { value: 'en', text: 'English' }]}
        onChange={(l) => change({ language: l })}
      />
      <div className="field">
        <label htmlFor="count">{t.count}</label>
        <input id="count" className="number" type="number" min={1} max={30} value={brief.count || ''} aria-describedby="count-help" onChange={(e) => change({ count: e.target.valueAsNumber || 0 })} />
        <p id="count-help" className="soft">{t.countHelp}</p>
      </div>
      {brief.categories.includes('music') && (
        <div className="field">
          <label htmlFor="clip">{t.clipSeconds}</label>
          <input id="clip" className="number" type="number" min={5} max={120} value={brief.clipSeconds || ''} onChange={(e) => change({ clipSeconds: e.target.valueAsNumber || 0 })} />
        </div>
      )}
      <Status busy={busy} problem={problem} />
      <div className="row">
        <button className="primary" disabled={!ready}>{t.makeWithAi}</button>
        <button type="button" disabled={!ready} onClick={makeFromStore}>{t.makeFromStore}</button>
      </div>
    </form>
  )
}

interface FollowUpsProps {
  followUps: FollowUp[]
  busy: string | null
  status: React.ReactNode
  onAnswer: (answers: Answer[]) => void
  onBack: () => void
}

function FollowUps({ followUps, busy, status, onAnswer, onBack }: FollowUpsProps) {
  const t = useTexts()
  const [answers, setAnswers] = useState<Record<number, string>>({})
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onAnswer(followUps.map((f, i) => ({ question: f.question, answer: answers[i] ?? '' })))
      }}
    >
      <h1>{t.followUpsTitle}</h1>
      <p>{t.followUpsHelp}</p>
      {followUps.map((f, i) => (
        <div className="field" key={f.question}>
          <label htmlFor={`follow-up-${i}`}>{f.question}</label>
          <div className="chips">
            {f.suggestions.map((s) => (
              <button type="button" key={s} className={answers[i] === s ? 'chip on' : 'chip'} onClick={() => setAnswers({ ...answers, [i]: s })}>
                {s}
              </button>
            ))}
          </div>
          <input id={`follow-up-${i}`} value={answers[i] ?? ''} placeholder={t.ownAnswer} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
        </div>
      ))}
      {status}
      <div className="row">
        <button className="primary" disabled={!!busy}>{t.makeQuiz}</button>
        <button type="button" disabled={!!busy} onClick={onBack}>{t.back}</button>
      </div>
    </form>
  )
}
