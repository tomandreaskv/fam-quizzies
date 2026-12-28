import { useEffect, useRef, useState } from 'react'
import { api, type Quiz, type Scoring, type Team } from './api'
import { Choice } from './Choice'
import { Icon } from './kind'
import { resumeSheetsAt, screensOf, sheetLayout, sheetSteps } from './rounds'
import { hasStarted, MAX_TEAMS, resumeAt, withTeams } from './score'
import { groupedQuiz } from './Sheets'
import { Sofa } from './Sofa'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Where the quizmaster writes who is playing, before the quiz or when someone comes late. */
export function Teams({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [name, setName] = useState('')
  const [scoring, setScoring] = useState<Scoring>('SHEETS')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    run(t.loading, async () => {
      const loaded = await api.quiz(id)
      setQuiz(loaded)
      setTeams(loaded.game?.teams ?? [])
      setScoring(loaded.game?.scoring ?? 'SHEETS')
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

  const questions = quiz?.questions.map((q) => q.question) ?? []
  const outdated = quiz?.printedSheet && quiz.printedSheet !== sheetLayout(questions, quiz.bonuses, quiz.twists.allIn)

  const open = (index: number) => {
    location.hash = `#/quiz/${id}/play/${index}`
  }
  const start = (who: Team[]) =>
    run(t.working, async () => {
      // Sheets, interludes and the final all need each category to be played in one go.
      const { interludes, allIn } = quiz!.twists
      if (who.length > 0 && (scoring === 'SHEETS' || interludes.length > 0 || allIn)) await groupedQuiz(id)
      await api.start(id, who.map((team) => ({ ...team, adjustment: 0 })), scoring)
      open(0)
    })
  const resume = () =>
    run(t.working, async () => {
      if (!game || !quiz) return
      const changed = withTeams(game, named)
      await api.saveGame(id, changed)
      open(
        changed.bets.length > 0
          ? screensOf(quiz, game.scoring)
          : game.scoring === 'SHEETS'
            ? resumeSheetsAt(changed, sheetSteps(quiz))
            : resumeAt(changed, questions.map((q) => q.id)),
      )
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
            {!game && (
              <div>
                <Choice
                  label={t.scoringTitle}
                  value={scoring}
                  options={[{ value: 'SHEETS', text: t.scoring.SHEETS }, { value: 'LIVE', text: t.scoring.LIVE }]}
                  onChange={setScoring}
                />
                <p className="soft scoring-help">
                  {t.scoringHelp[scoring]}{' '}
                  {scoring === 'SHEETS' && <a href={`#/quiz/${id}/sheets`}>{t.printSheets}</a>}
                </p>
              </div>
            )}
            {scoring === 'SHEETS' && outdated && <p className="error" role="alert">{t.sheetsOutdated}</p>}
            <div className="row">
              {game ? (
                <>
                  <button className="primary big" disabled={!ready} onClick={resume}>{t.resume}</button>
                  <button className="big" disabled={!ready} onClick={() => start(named)}>{t.restart}</button>
                </>
              ) : (
                <>
                  <button className="primary big" disabled={!ready} onClick={() => start(named)}>{t.startQuiz}</button>
                  <button className="big" disabled={!!busy} onClick={() => start([])}>{t.playWithoutPoints}</button>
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
