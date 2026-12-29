import { useEffect, useState } from 'react'
import { api, QUESTION_TYPES, REUSES, type Answer, type Audience, type Brief, type Difficulty, type FollowUp, type Language, type QuestionType, type Reuse, type Stock } from './api'
import { Choice, MultiChoice } from './Choice'
import { GuestPicker } from './GuestPicker'
import { colourOfCategory, Icon, kindOf } from './kind'
import { splitOf } from './split'
import { SplitBar } from './SplitBar'
import { Status } from './Status'
import { categoryFrom, categoryName, useLanguage, useTexts } from './texts'
import { useTask } from './useTask'

const DEFAULT_CATEGORIES = ['music', 'science', 'film', 'norway', 'sport', 'geography', 'history', 'food', 'animals']
const MAX_CATEGORIES = 12

export function Create() {
  const t = useTexts()
  const language = useLanguage()
  const { busy, problem, run } = useTask()
  const [known, setKnown] = useState(DEFAULT_CATEGORIES)
  const [ownCategory, setOwnCategory] = useState<string | null>(null)
  const [followUps, setFollowUps] = useState<FollowUp[] | null>(null)
  const [form, setForm] = useState<Brief>({
    title: '',
    occasion: '',
    categories: DEFAULT_CATEGORIES.slice(0, 4),
    audience: 'FAMILY',
    difficulty: null,
    language,
    types: QUESTION_TYPES,
    count: 20,
    clipSeconds: 20,
    reuse: 'UNPLAYED',
    guests: [],
    shares: {},
  })
  // The form keeps the shares as they were chosen, so that nothing is lost while a new number is typed. The quiz gets the
  // numbers that are on the screen.
  const split = splitOf(form.categories, form.count, form.shares)
  const divided = Object.keys(form.shares).length > 0
  const brief: Brief = { ...form, shares: divided ? Object.fromEntries(form.categories.map((c, i) => [c, split[i]])) : {} }
  const stock = useStock(brief)
  const change = (part: Partial<Brief>) => setForm({ ...form, ...part })

  useEffect(() => {
    // The default categories are enough if this fails.
    api.categories().then((found) => setKnown((k) => [...new Set([...k, ...found])]), () => {})
  }, [])

  function addCategory() {
    const name = categoryFrom(t, ownCategory ?? '')
    if (!name) return
    setKnown([...new Set([...known, name])])
    change({ categories: [...new Set([...brief.categories, name])] })
    setOwnCategory(null)
  }

  const removeCategory = (name: string) =>
    run(t.working, async () => {
      await api.hideCategory(name)
      setKnown((k) => k.filter((c) => c !== name))
      setForm((b) => ({ ...b, categories: b.categories.filter((c) => c !== name) }))
    })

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
        brief={brief}
        followUps={followUps}
        busy={busy}
        onAnswer={makeWithAi}
        onFromStore={makeFromStore}
        onBack={() => setFollowUps(null)}
        status={<Status busy={busy} problem={problem} />}
      />
    )
  }

  const ready = !busy && brief.title.trim() !== '' && brief.types.length > 0 &&
    brief.categories.length > 0 && brief.categories.length <= MAX_CATEGORIES &&
    brief.count >= 1 && brief.count <= 30 && brief.clipSeconds >= 5 && brief.clipSeconds <= 120

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.newQuiz}</h1>
          <p>{t.createIntro}</p>
        </div>
      </section>
      <form
        className="page"
        onSubmit={(e) => {
          e.preventDefault()
          run(t.thinking, async () => setFollowUps(await api.followUps(brief)))
        }}
      >
        <div className="columns">
          <div>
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
              options={known.map((value) => ({
                value,
                text: categoryName(t, value),
                onRemove: DEFAULT_CATEGORIES.includes(value) ? undefined : () => removeCategory(value),
              }))}
              onChange={(categories) => change({ categories })}
            >
              {ownCategory === null ? (
                <button type="button" className="dashed" onClick={() => setOwnCategory('')}>{t.addOwnCategory}</button>
              ) : (
                <span className="own-category">
                  <input
                    autoFocus
                    aria-label={t.addCategory}
                    maxLength={40}
                    value={ownCategory}
                    onChange={(e) => setOwnCategory(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      addCategory()
                    }}
                  />
                  <button type="button" onClick={addCategory}>{t.add}</button>
                </span>
              )}
            </MultiChoice>
          </div>
          <div>
            <TypeTiles types={brief.types} onChange={(types) => change({ types })} />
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
            <div className="row numbers">
              <div className="field">
                <label htmlFor="count">{t.count}</label>
                <input id="count" className="number" type="number" min={1} max={30} value={brief.count || ''} aria-describedby="count-help" onChange={(e) => change({ count: e.target.valueAsNumber || 0 })} />
              </div>
              {brief.categories.includes('music') && (
                <div className="field">
                  <label htmlFor="clip">{t.clipSeconds}</label>
                  <input id="clip" className="number" type="number" min={5} max={120} value={brief.clipSeconds || ''} onChange={(e) => change({ clipSeconds: e.target.valueAsNumber || 0 })} />
                </div>
              )}
            </div>
            <p id="count-help" className="soft">{t.countHelp}</p>
            <Choice<Language>
              label={t.quizLanguage}
              value={brief.language}
              options={[{ value: 'nb', text: 'Norsk' }, { value: 'en', text: 'English' }]}
              onChange={(l) => change({ language: l })}
            />
          </div>
        </div>
        {brief.categories.length > 1 && brief.count > brief.categories.length && brief.count <= 30 && (
          <SplitBar
            categories={brief.categories}
            colourOf={(category) => colourOfCategory(category, known.indexOf(category))}
            split={split}
            stock={brief.reuse === 'NONE' ? null : stock}
            onChange={(next) => change({ shares: Object.fromEntries(brief.categories.map((c, i) => [c, next[i]])) })}
            onOrder={(categories) => change({ categories })}
            onEven={divided ? () => change({ shares: {} }) : undefined}
          />
        )}
        <div>
          <GuestPicker label={t.guests.title} guests={brief.guests} onChange={(guests) => change({ guests })} />
          <p className="soft stock">{t.guests.help}</p>
        </div>
        <div>
          <Choice<Reuse>
            label={t.reuse}
            value={brief.reuse}
            options={REUSES.map((value) => ({ value, text: (brief.guests.length > 0 ? t.reusesWithGuests : t.reuses)[value] }))}
            onChange={(reuse) => change({ reuse })}
          />
          {stock && <StockText stock={stock} reuse={brief.reuse} />}
        </div>
        <Status busy={busy} problem={problem} />
        <div className="row">
          {/* If the AI has just failed, the way without it comes first. */}
          <button className={problem ? 'big' : 'primary big'} disabled={!ready}>{problem ? t.tryAiAgain : t.makeWithAi}</button>
          <button type="button" className={problem ? 'primary big first' : 'big'} disabled={!ready} onClick={makeFromStore}>{t.makeFromStore}</button>
        </div>
      </form>
    </main>
  )
}

/** Asks again a moment after the last change, and keeps the old answer until then. */
function useStock({ title: _title, occasion: _occasion, ...rest }: Brief) {
  const [stock, setStock] = useState<Stock | null>(null)
  // The name and the description do not change the answer, so typing in them does not ask again.
  const wanted = JSON.stringify({ title: '', occasion: '', ...rest })
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      api.stock(JSON.parse(wanted)).then((found) => current && setStock(found), () => current && setStock(null))
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted])
  return stock
}

function StockText({ stock, reuse }: { stock: Stock; reuse: Reuse }) {
  const t = useTexts()
  const wanted = stock.categories.reduce((sum, c) => sum + c.wanted, 0)
  const stored = stock.categories.reduce((sum, c) => sum + c.stored, 0)
  if (wanted === 0) return null
  const missing = stock.categories.filter((c) => c.stored < c.wanted)
    .map((c) => `${categoryName(t, c.category).toLowerCase()} ${c.wanted - c.stored}`).join(', ')
  return (
    <p className="soft stock" role="status">
      {stored === 0 ? t.stockNone(wanted) : stored === wanted ? t.stockAll(wanted) : t.stockSome(stored, wanted, missing)}
      {stock.heard && ` ${t.guests.heard(stock.heard.byNobody, stock.heard.bySome, stock.heard.byEveryone)}`}
      {stock.heard && stock.heard.unknown > 0 && <> {t.guests.unknown(stock.heard.unknown)} <a href="#/evenings">{t.guests.addGuests}</a></>}
      {reuse === 'UNPLAYED' && stock.playedRecently > 0 && ` ${t.stockPlayed(stock.playedRecently)}`}
    </p>
  )
}

function TypeTiles({ types, onChange }: { types: QuestionType[]; onChange: (types: QuestionType[]) => void }) {
  const t = useTexts()
  return (
    <fieldset>
      <legend>{t.types}</legend>
      <div className="tiles">
        {QUESTION_TYPES.map((type) => {
          const kind = kindOf({ type, category: '', music: null })
          const on = types.includes(type)
          return (
            <label key={type} className={on ? `tile kind-${kind}` : 'tile'}>
              <span>
                <Icon name={kind} />
                <input type="checkbox" checked={on} onChange={() => onChange(on ? types.filter((v) => v !== type) : [...types, type])} />
              </span>
              {t.type[type]}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

interface FollowUpsProps {
  brief: Brief
  followUps: FollowUp[]
  busy: string | null
  status: React.ReactNode
  onAnswer: (answers: Answer[]) => void
  onFromStore: () => void
  onBack: () => void
}

function FollowUps({ brief, followUps, busy, status, onAnswer, onFromStore, onBack }: FollowUpsProps) {
  const t = useTexts()
  const [answers, setAnswers] = useState<Record<number, string>>({})
  return (
    <main className="split">
      <section className="side kind-music">
        <div className="side-text">
          <h1>{t.followUpsTitle}</h1>
          <p>{t.followUpsHelp}</p>
        </div>
        <div className="side-card white">
          <h2>{brief.title}</h2>
          <p>{brief.categories.map((c) => (brief.shares[c] === undefined ? categoryName(t, c) : `${categoryName(t, c)} ${brief.shares[c]}`)).join(', ')}. {t.questionCount(brief.count)}.</p>
          <button type="button" className="link" disabled={!!busy} onClick={onBack}>{t.change}</button>
        </div>
      </section>
      <form
        className="content"
        onSubmit={(e) => {
          e.preventDefault()
          onAnswer(followUps.map((f, i) => ({ question: f.question, answer: answers[i] ?? '' })))
        }}
      >
        {followUps.map((f, i) => (
          <Choice
            key={f.question}
            label={f.question}
            value={answers[i] ?? ''}
            options={f.suggestions.map((s) => ({ value: s, text: s }))}
            onChange={(answer) => setAnswers({ ...answers, [i]: answer })}
          >
            <input
              className="own-answer"
              aria-label={`${f.question} ${t.ownAnswer}`}
              value={f.suggestions.includes(answers[i]) ? '' : (answers[i] ?? '')}
              placeholder={t.ownAnswer}
              onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
            />
          </Choice>
        ))}
        {status}
        <div className="row">
          <button className="primary big" disabled={!!busy}>{t.makeQuiz}</button>
          <button type="button" className="big" disabled={!!busy} onClick={onFromStore}>{t.makeFromStore}</button>
          <button type="button" className="link" disabled={!!busy} onClick={onBack}>{t.back}</button>
        </div>
      </form>
    </main>
  )
}
