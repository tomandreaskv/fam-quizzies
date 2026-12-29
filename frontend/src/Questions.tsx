import { useEffect, useState } from 'react'
import { api, type StoredQuestion } from './api'
import { BANK_STATES, inState, isOutdated, matches, type BankState } from './bank'
import { Choice } from './Choice'
import { Summary } from './Editor'
import { Icon, kindOf } from './kind'
import { Status } from './Status'
import { categoryName, useLanguage, useTexts } from './texts'
import { useTask } from './useTask'

const AT_ONCE = 30
/** Not a category, since those are never empty. */
const EVERY_CATEGORY = ''

/** Everything that is stored, to search and look through. Nothing can be changed here. */
export function Questions() {
  const t = useTexts()
  const language = useLanguage()
  const { busy, problem, run } = useTask()
  const [stored, setStored] = useState<StoredQuestion[] | null>(null)
  const [search, setSearch] = useState('')
  const [state, setState] = useState<BankState>('ALL')
  const [category, setCategory] = useState(EVERY_CATEGORY)
  const [limit, setLimit] = useState(AT_ONCE)

  useEffect(() => {
    run(t.loading, async () => setStored(await api.questions()))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** A new choice starts at the top of the list again. */
  const choose = (change: () => void) => { change(); setLimit(AT_ONCE) }

  const today = new Date().toLocaleDateString('sv-SE')
  const date = (when: string) => new Date(when).toLocaleDateString(language === 'nb' ? 'nb-NO' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const all = stored?.filter((s) => s.question.language === language) ?? []
  const inOtherLanguage = stored?.filter((s) => s.question.language !== language && inState(s, 'ALL', today)).length ?? 0
  // The built-in categories come first, in their usual order.
  const known = Object.keys(t.category)
  const categories = [...new Set([...known, ...all.map((s) => s.question.category)])].filter((c) => all.some((s) => s.question.category === c))
  const states = BANK_STATES.filter((s) => s === 'ALL' || all.some((q) => inState(q, s, today)))
  // The numbers on the categories follow the search and the other choice.
  const found = all.filter((s) => inState(s, state, today) && matches(s, search.trim(), categoryName(t, s.question.category)))
  const shown = categories.filter((c) => category === EVERY_CATEGORY || c === category).flatMap((c) => found.filter((s) => s.question.category === c))

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.bank.title}</h1>
          <p>{t.bank.intro}</p>
          <a className="button" href="#/">{t.back}</a>
          <Status busy={busy} problem={problem} />
        </div>
      </section>
      {stored && (
        <section className="page">
          <div className="bank-filters">
            <div className="field">
              <label htmlFor="bank-search">{t.bank.search}</label>
              <input id="bank-search" type="search" value={search} onChange={(e) => choose(() => setSearch(e.target.value))} />
            </div>
            <Choice
              label={t.categories}
              value={category}
              options={[
                { value: EVERY_CATEGORY, text: `${t.bank.all} (${found.length})` },
                ...categories.map((c) => ({ value: c, text: `${categoryName(t, c)} (${found.filter((s) => s.question.category === c).length})` })),
              ]}
              onChange={(value) => choose(() => setCategory(value))}
            />
            {states.length > 1 && (
              <Choice
                label={t.bank.show}
                value={state}
                options={states.map((value) => ({ value, text: t.bank.state[value] }))}
                onChange={(value) => choose(() => setState(value))}
              />
            )}
          </div>
          <h2 role="status">{t.bank.found(shown.length)}</h2>
          <ul className="questions bank">
            {shown.slice(0, limit).map((s) => {
              const { question: q, timesPlayed, lastPlayedAt, usedIn } = s
              return (
                <li key={q.id}>
                  <div className={`position kind-${kindOf(q)}`}><Icon name={kindOf(q)} /></div>
                  <div className="summary">
                    <Summary question={q} />
                    <p className="soft">
                      {categoryName(t, q.category)}, {t.difficulties[q.difficulty].toLowerCase()}.{' '}
                      {timesPlayed > 0 && lastPlayedAt ? t.bank.played(timesPlayed, date(lastPlayedAt)) : t.bank.neverPlayed}
                      {usedIn.length > 0 && ` ${t.same.usedIn(usedIn.join(', '))}`}
                      {isOutdated(s, today) && ` ${t.bank.outdated}`}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
          {shown.length > limit && <button onClick={() => setLimit(limit + AT_ONCE)}>{t.bank.more}</button>}
          {inOtherLanguage > 0 && <p className="soft bank-other">{t.bank.otherLanguage(inOtherLanguage)}</p>}
        </section>
      )}
    </main>
  )
}
