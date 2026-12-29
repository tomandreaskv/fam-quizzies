import { useEffect, useState } from 'react'
import { api, type Evenings as EveningList } from './api'
import { GuestPicker } from './GuestPicker'
import { Status } from './Status'
import { useLanguage, useTexts } from './texts'
import { useTask } from './useTask'

/** When each quiz was played and who was there, which decides what they are asked next time. */
export function Evenings() {
  const t = useTexts()
  const language = useLanguage()
  const { busy, problem, run, statusAt } = useTask()
  const [list, setList] = useState<EveningList | null>(null)
  /** The quiz to add an evening for, and who was there. */
  const [adding, setAdding] = useState('')
  const [guests, setGuests] = useState<string[]>([])

  const [sure, setSure] = useState(false)

  const load = async () => setList(await api.evenings())
  useEffect(() => {
    run(t.loading, load)
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const change = (at: string, work: () => Promise<void>) => run(t.saving, async () => { await work(); await load() }, at)
  const date = (when: string) => new Date(when).toLocaleDateString(language === 'nb' ? 'nb-NO' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.guests.evenings}</h1>
          <p>{t.guests.eveningsIntro}</p>
          <a className="button" href="#/">{t.back}</a>
          {!list && <Status busy={busy} problem={problem} />}
        </div>
      </section>
      <section className="page">
        {list && list.notPlayed.length > 0 && (
          <form
            className="notice"
            onSubmit={(e) => {
              e.preventDefault()
              change('add', async () => {
                await api.addEvening(adding, guests)
                setAdding('')
                setGuests([])
              })
            }}
          >
            <div className="field">
              <label htmlFor="played-quiz">{t.guests.addEvening}</label>
              <select id="played-quiz" value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">{t.guests.chooseQuiz}</option>
                {list.notPlayed.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.title}</option>)}
              </select>
            </div>
            {adding && (
              <>
                <GuestPicker label={t.guests.wereThere} guests={guests} disabled={!!busy} onChange={setGuests} />
                <div><button className="primary" disabled={!!busy || guests.length === 0}>{t.guests.save}</button></div>
              </>
            )}
            <Status {...statusAt('add')} />
          </form>
        )}
        <div className="notice">
          <p>{sure ? t.guests.forgetAllSure : t.guests.forgetAllHelp}</p>
          <div className="row">
            {sure ? (
              <>
                <button className="primary" disabled={!!busy} onClick={() => change('all', async () => { await api.forgetEverything(); setSure(false) })}>{t.guests.forgetAllYes}</button>
                <button className="link" disabled={!!busy} onClick={() => setSure(false)}>{t.cancel}</button>
              </>
            ) : <button disabled={!!busy} onClick={() => setSure(true)}>{t.guests.forgetAll}</button>}
          </div>
          <Status {...statusAt('all')} done={false} />
          {statusAt('all').done && !sure && <p role="status">{t.guests.forgotten}</p>}
        </div>
        {list?.evenings.length === 0 && <p>{t.guests.noEvenings}</p>}
        {list?.evenings.map((evening) => (
          <div key={evening.id} className="notice">
            <h2>{evening.title}</h2>
            <p className="soft">{date(evening.playedAt)}. {t.questionCount(evening.questions)}.</p>
            <GuestPicker
              label={t.guests.wereThere}
              guests={evening.guests}
              disabled={!!busy}
              onChange={(names) => change(evening.id, () => api.setEveningGuests(evening.id, names))}
            />
            <div className="row">
              <button className="link" disabled={!!busy} title={t.guests.onlyTestHelp} onClick={() => change('add', () => api.forgetEvening(evening.id))}>{t.guests.onlyTest}</button>
            </div>
            <Status {...statusAt(evening.id)} />
          </div>
        ))}
      </section>
    </main>
  )
}
