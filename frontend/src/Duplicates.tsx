import { useEffect, useState } from 'react'
import { api, type SamePair } from './api'
import { Summary } from './Editor'
import { Status } from './Status'
import { categoryName, useTexts } from './texts'
import { useTask } from './useTask'

/** Stored questions that ask nearly the same. Nothing is removed until the quizmaster chooses. */
export function Duplicates() {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [pairs, setPairs] = useState<SamePair[] | null>(null)

  const load = async () => setPairs(await api.duplicates())
  useEffect(() => {
    run(t.loading, load)
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const change = (work: () => Promise<void>) => run(t.working, async () => { await work(); await load() })

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.same.title}</h1>
          <p>{t.same.intro}</p>
          <a className="button" href="#/">{t.back}</a>
          <Status busy={busy} problem={problem} />
        </div>
      </section>
      <section className="page">
        {pairs?.length === 0 && <p>{t.same.none}</p>}
        {pairs?.map((pair) => {
          const sides = [pair.first, pair.second]
          return (
            <div key={pair.first.question.id + pair.second.question.id} className="notice">
              {sides.map(({ question: q, usedIn }, i) => {
                const other = sides[1 - i]
                return (
                  <div key={q.id} className="same-question">
                    <div>
                      <Summary question={q} />
                      <p className="soft">
                        {categoryName(t, q.category)}. {usedIn.length > 0 ? t.same.usedIn(usedIn.join(', ')) : t.same.notUsed}
                      </p>
                    </div>
                    <button
                      disabled={!!busy || other.usedIn.length > 0}
                      aria-label={`${t.same.keepThis}: ${q.text}`}
                      onClick={() => change(() => api.removeDuplicate(other.question.id, q.id))}
                    >
                      {t.same.keepThis}
                    </button>
                  </div>
                )
              })}
              {sides.some((s) => s.usedIn.length > 0) && <p className="soft">{t.same.inUse}</p>}
              <div className="row">
                <button className="link" disabled={!!busy} onClick={() => change(() => api.keepBoth(pair.first.question.id, pair.second.question.id))}>
                  {t.same.keepBoth}
                </button>
              </div>
            </div>
          )
        })}
      </section>
    </main>
  )
}
