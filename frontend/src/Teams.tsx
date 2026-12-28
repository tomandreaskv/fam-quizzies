import { useEffect, useRef, useState } from 'react'
import { api, type Quiz, type Team } from './api'
import { GuestPicker } from './GuestPicker'
import { Icon } from './kind'
import { planOf, printOutdated } from './rounds'
import { hasStarted, MAX_TEAMS, withTeams } from './score'
import { AnswerTimeChoice } from './AnswerTimeChoice'
import { ScoringChoice } from './ScoringChoice'
import { groupedQuiz } from './Sheets'
import { Sofa } from './Sofa'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Where the quizmaster writes who is playing, before the quiz or when someone comes late. */
export function Teams({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [name, setName] = useState('')
  const [test, setTest] = useState(false)
  const [screens, setScreens] = useState(() => (localStorage.getItem('screens') === 'one' ? 'one' : 'two'))
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    run(t.loading, async () => {
      const loaded = await api.quiz(id)
      setQuiz(loaded)
      setTeams(loaded.game?.teams ?? [])
    })
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // A name that was typed but not added yet counts too.
  const typed = name.trim()
  const all = typed && teams.length < MAX_TEAMS ? [...teams, { id: crypto.randomUUID(), name: typed, adjustment: 0 }] : teams
  const named = all.map((team) => ({ ...team, name: team.name.trim() }))
  const names = named.map((team) => team.name.toLowerCase())
  const twice = new Set(names).size < names.length
  const ready = !busy && !!quiz && named.length >= 2 && !twice && !names.includes('')
  const game = quiz?.game && hasStarted(quiz.game) ? quiz.game : null

  const outdated = !!quiz && printOutdated(quiz, (game ?? quiz).scoring)

  const open = (index: number) => {
    location.hash = `#/quiz/${id}/${screens === 'two' ? 'control' : 'play'}/${index}`
  }
  const start = (who: Team[]) =>
    run(t.working, async () => {
      // Sheets, interludes and the final all need each category to be played in one go.
      const { scoring, twists: { interludes, allIn } } = quiz!
      if (scoring !== 'LIVE' || (who.length > 0 && (interludes.length > 0 || allIn))) await groupedQuiz(id)
      await api.start(id, who.map((team) => ({ ...team, adjustment: 0 })), scoring, test)
      open(0)
    })
  const resume = () =>
    run(t.working, async () => {
      if (!game || !quiz) return
      const changed = withTeams(game, named)
      await api.saveGame(id, changed)
      open(Math.min(changed.position, planOf(quiz, false).screens))
    })

  return (
    <main className="split">
      <section className="side kind-closest">
        <div className="side-text">
          <h1>{t.teamsTitle}</h1>
          <p>{t.teamsIntro}</p>
          <p>{t.teamsPrivacy}</p>
        </div>
        <Sofa />
      </section>
      <section className="content">
        {quiz && (
          <>
            <form
              className="field"
              onSubmit={(e) => {
                e.preventDefault()
                if (!typed || twice) return
                setTeams(all)
                setName('')
                input.current?.focus()
              }}
            >
              <label htmlFor="team-name">{t.teamName}</label>
              <div className="team-row">
                <input id="team-name" ref={input} autoFocus autoComplete="off" maxLength={30} disabled={teams.length >= MAX_TEAMS} value={name} onChange={(e) => setName(e.target.value)} />
                <button className="big" disabled={!typed || twice || teams.length >= MAX_TEAMS}>{t.add}</button>
              </div>
              {twice ? <p className="error" role="alert">{t.nameTwice}</p> : <p className="soft">{t.teamsHelp(MAX_TEAMS)}</p>}
            </form>
            {teams.length > 0 && (
              <ul className="teams">
                {teams.map((team, i) => (
                  <li key={team.id} className="team-row">
                    <input
                      aria-label={t.nameOf(i + 1)}
                      autoComplete="off"
                      maxLength={30}
                      value={team.name}
                      onChange={(e) => setTeams(teams.map((other) => (other.id === team.id ? { ...team, name: e.target.value } : other)))}
                    />
                    <button aria-label={t.removeTeam(team.name)} title={t.removeTeam(team.name)} onClick={() => setTeams(teams.filter((other) => other.id !== team.id))}>
                      <Icon name="cross" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <ScoringChoice quiz={quiz} onChange={(scoring) => run(t.working, async () => setQuiz(await api.setScoring(id, scoring)))} />
              {game && game.scoring !== quiz.scoring && <p className="scoring-help" role="status">{t.scoringOnRestart}</p>}
              <AnswerTimeChoice quiz={quiz} onChange={(seconds) => run(t.working, async () => setQuiz(await api.setAnswerTime(id, seconds)))} />
            </div>
            <div>
              <GuestPicker label={t.guests.people} guests={quiz.brief.guests} disabled={!!busy} onChange={(guests) => run(t.saving, async () => setQuiz(await api.setGuests(id, guests)), 'guests')} />
              <p className="soft stock">{t.guests.help}</p>
              <Status {...statusAt('guests')} />
              <label className="pill test-run">
                <input type="checkbox" checked={test} onChange={() => setTest(!test)} />
                {t.guests.test}
              </label>
              <p className="soft stock">{t.guests.testHelp}</p>
            </div>
            <fieldset>
              <legend>{t.control.screens}</legend>
              <div className="pills">
                {(['two', 'one'] as const).map((choice) => (
                  <label key={choice} className="pill">
                    <input
                      type="radio"
                      name="screens"
                      checked={screens === choice}
                      onChange={() => {
                        localStorage.setItem('screens', choice)
                        setScreens(choice)
                      }}
                    />
                    {t.control[choice]}
                  </label>
                ))}
              </div>
              <p className="soft stock">{screens === 'two' ? t.control.twoHelp : t.control.oneHelp}</p>
            </fieldset>
            {(game ?? quiz).scoring !== 'LIVE' && outdated && <p className="error" role="alert">{t.sheetsOutdated}</p>}
            <div className="row">
              {game ? (
                <>
                  <button className="primary big" disabled={!ready} onClick={resume}>{t.resume}</button>
                  <button className="big" disabled={!ready} onClick={() => start(named)}>{t.restart}</button>
                </>
              ) : (
                <>
                  <button className="primary big" disabled={!ready} onClick={() => start(named)}>{t.startQuiz}</button>
                  <button className="big" disabled={!!busy || !quiz} onClick={() => start([])}>{t.playWithoutPoints}</button>
                </>
              )}
            </div>
          </>
        )}
        <Status busy={busy} problem={problem} />
      </section>
    </main>
  )
}
