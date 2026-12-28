import { useEffect, useState } from 'react'
import { api, type Quiz, type Team } from './api'
import { Choice } from './Choice'
import { GuestPicker } from './GuestPicker'
import { Icon } from './kind'
import { drawTeams, keepLineup, keptLineup, newTeam, playersOf, putOnTeam, withoutTeam } from './lineup'
import { planOf, printOutdated } from './rounds'
import { hasStarted, MAX_TEAMS, withTeams } from './score'
import { AnswerTimeChoice } from './AnswerTimeChoice'
import { ScoringChoice } from './ScoringChoice'
import { groupedQuiz } from './Sheets'
import { Sofa } from './Sofa'
import { Status } from './Status'
import { SoloContext, useTexts } from './texts'
import { useTask } from './useTask'

/** Where the quizmaster writes who is playing, before the quiz or when someone comes late. */
export function Teams({ id }: { id: string }) {
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [solo, setSolo] = useState(false)
  const t = useTexts(solo)
  const [teams, setTeams] = useState<Team[]>([])
  const [test, setTest] = useState(false)
  const [screens, setScreens] = useState(() => (localStorage.getItem('screens') === 'one' ? 'one' : 'two'))

  useEffect(() => {
    run(t.loading, async () => {
      const loaded = await api.quiz(id)
      setQuiz(loaded)
      const { solo, teams } = keptLineup(id) ?? loaded.game ?? { solo: false, teams: [] }
      setSolo(solo)
      setTeams(!solo && teams.length > 0 ? teams : [newTeam(t.lineup.team(1)), newTeam(t.lineup.team(2))])
    })
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const guests = quiz?.brief.guests ?? []
  const game = quiz?.game && hasStarted(quiz.game) ? quiz.game : null
  // Someone who was ticked off again is no longer on a team.
  const named = teams.map((team) => ({ ...team, name: team.name.trim(), members: team.members.filter((name) => guests.includes(name)) }))
  const playing = solo ? playersOf(guests, game?.solo ? game.teams : []) : named
  const names = playing.map((team) => team.name.toLowerCase())
  const twice = new Set(names).size < names.length
  const tooMany = playing.length > MAX_TEAMS
  const ready = !busy && !!quiz && playing.length >= 2 && !tooMany && !twice && !names.includes('')
  const left = withoutTeam(named, guests)

  const change = (next: { solo?: boolean; teams?: Team[] }) => {
    const lineup = { solo, teams, ...next }
    setSolo(lineup.solo)
    setTeams(lineup.teams)
    keepLineup(id, lineup)
  }
  const addTeam = () => {
    let n = teams.length + 1
    while (names.includes(t.lineup.team(n).toLowerCase())) n++
    change({ teams: [...teams, newTeam(t.lineup.team(n))] })
  }

  const outdated = !!quiz && printOutdated(quiz, (game ?? quiz).scoring)

  const open = (index: number) => {
    location.hash = `#/quiz/${id}/${screens === 'two' ? 'control' : 'play'}/${index}`
  }
  const start = (who: Team[]) =>
    run(t.working, async () => {
      // Sheets, interludes and the final all need each category to be played in one go.
      const { scoring, twists: { interludes, allIn } } = quiz!
      if (scoring !== 'LIVE' || (who.length > 0 && (interludes.length > 0 || allIn))) await groupedQuiz(id)
      await api.start(id, who.map((team) => ({ ...team, adjustment: 0 })), scoring, test, solo)
      keepLineup(id, null)
      open(0)
    })
  const resume = () =>
    run(t.working, async () => {
      if (!game || !quiz) return
      const changed = withTeams(game, playing)
      await api.saveGame(id, changed)
      keepLineup(id, null)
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
            <div>
              <Choice
                label={t.lineup.title}
                value={solo ? 'solo' : 'teams'}
                options={[{ value: 'solo', text: t.lineup.solo }, { value: 'teams', text: t.lineup.teams }]}
                onChange={(value) => change({ solo: value === 'solo' })}
              />
              <p className="soft stock">{solo ? t.lineup.soloHelp : t.lineup.teamsHelp}</p>
              {game && game.solo !== solo && <p className="scoring-help" role="status">{t.lineup.restartToChange}</p>}
            </div>
            <div>
              <GuestPicker label={t.guests.people} guests={guests} disabled={!!busy} onChange={(chosen) => run(t.saving, async () => setQuiz(await api.setGuests(id, chosen)), 'guests')} />
              <p className="soft stock">{solo ? t.lineup.pickPlayers(MAX_TEAMS) : t.lineup.pickGuests} {t.lineup.remembers}</p>
              {solo && tooMany && <p className="error" role="alert">{t.lineup.tooMany(guests.length, MAX_TEAMS)}</p>}
              <Status {...statusAt('guests')} />
            </div>
            {!solo && (
              <fieldset className="lineup">
                <legend>{t.lineup.whichTeams}</legend>
                <ul className="teams">
                  {named.map((team, i) => (
                    <li key={team.id}>
                      <div className="team-row">
                        <input
                          aria-label={t.nameOf(i + 1)}
                          autoComplete="off"
                          maxLength={30}
                          value={teams[i].name}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => change({ teams: teams.map((other) => (other.id === team.id ? { ...other, name: e.target.value } : other)) })}
                        />
                        <button type="button" aria-label={t.removeTeam(team.name)} title={t.removeTeam(team.name)} onClick={() => change({ teams: teams.filter((other) => other.id !== team.id) })}>
                          <Icon name="cross" />
                        </button>
                      </div>
                      {guests.length > 0 && (
                        <div className="members">
                          {team.members.map((name) => (
                            <button key={name} type="button" className="member" aria-label={t.lineup.takeOff(name, team.name)} title={t.lineup.takeOff(name, team.name)} onClick={() => change({ teams: putOnTeam(teams, name, null) })}>
                              {name}<Icon name="cross" />
                            </button>
                          ))}
                          {team.members.length < guests.length && (
                            <select aria-label={t.lineup.putOn(team.name)} value="" onChange={(e) => change({ teams: putOnTeam(teams, e.target.value, team.id) })}>
                              <option value="" disabled>{t.lineup.addMember}</option>
                              {left.map((name) => <option key={name} value={name}>{name}</option>)}
                              {named.filter((other) => other.id !== team.id).flatMap((other) => other.members.map((name) => (
                                <option key={name} value={name}>{t.lineup.movesFrom(name, other.name)}</option>
                              )))}
                            </select>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {twice && <p className="error" role="alert">{t.nameTwice}</p>}
                {guests.length > 0 && left.length > 0 && <p role="status">{t.lineup.left(left.join(', '))}</p>}
                <div className="row">
                  {guests.length > 0 && teams.length > 0 && <button type="button" onClick={() => change({ teams: drawTeams(teams, guests) })}>{t.lineup.draw}</button>}
                  <button type="button" disabled={teams.length >= MAX_TEAMS} onClick={addTeam}>{t.lineup.addTeam}</button>
                </div>
                <p className="soft stock">{t.teamsHelp(MAX_TEAMS)}</p>
              </fieldset>
            )}
            <div>
              <SoloContext value={solo}><ScoringChoice quiz={quiz} onChange={(scoring) => run(t.working, async () => setQuiz(await api.setScoring(id, scoring)))} /></SoloContext>
              {game && game.scoring !== quiz.scoring && <p className="scoring-help" role="status">{t.scoringOnRestart}</p>}
              <AnswerTimeChoice quiz={quiz} onChange={(seconds) => run(t.working, async () => setQuiz(await api.setAnswerTime(id, seconds)))} />
            </div>
            <div>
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
                  <button className="primary big" disabled={!ready || game.solo !== solo} onClick={resume}>{t.resume}</button>
                  <button className="big" disabled={!ready} onClick={() => start(playing)}>{t.restart}</button>
                </>
              ) : (
                <>
                  <button className="primary big" disabled={!ready} onClick={() => start(playing)}>{t.startQuiz}</button>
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
