import { useEffect, useState } from 'react'
import type { Team } from './api'
import { useTexts } from './texts'
import { OnTv } from './tvLink'

const DRAW_MS = 3500
/** The light goes past at least this many teams, so it is a draw also with two. */
const LEAST_STEPS = 16

interface Props {
  teams: Team[]
  /** Null until a team is drawn. It is saved at once, so a reload never draws again. */
  starter: string | null
  onDraw: (teamId: string) => void
  onDone: () => void
  onBack: () => void
}

/** Draws which team chooses the first square of the Jeopardy board. The quizmaster can also choose it. */
export function Draw({ teams, starter, onDraw, onDone, onBack }: Props) {
  const t = useTexts()
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (starter === null) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setSettled(true), still ? 0 : DRAW_MS)
    return () => clearTimeout(timer)
  }, [starter])

  const title = settled ? t.board.starts(teams.find((team) => team.id === starter)?.name ?? '') : t.board.whoStarts
  return (
    <main className="stage between kind-choice">
      <OnTv scene={{ kind: 'draw', title, teams: teams.map(({ id, name }) => ({ id, name })), starter, settled }} />
      <div className="round">
        <h1 key={title} className="huge pop">{title}</h1>
        <DrawTeams
          teams={teams}
          starter={starter}
          settled={settled}
          onPick={starter !== null ? undefined : (id) => {
            setSettled(true)
            onDraw(id)
          }}
        />
        <div className="stage-bottom">
          <p>{starter === null ? t.board.drawHelp : settled ? '' : t.board.drawing}</p>
          <div>
            {starter === null && <button className="previous" onClick={onBack}>{t.standings}</button>}
            {starter === null ? (
              <button className="next" onClick={() => onDraw(teams[Math.floor(Math.random() * teams.length)].id)}>{t.board.draw}</button>
            ) : settled ? (
              <button className="next" onClick={onDone}>{t.board.toBoard}</button>
            ) : (
              <button className="next" onClick={() => setSettled(true)}>{t.board.skipDraw}</button>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

/** A light that runs past the teams, slower and slower, and stops at the one that starts. */
export function DrawTeams({ teams, starter, settled, onPick }: {
  teams: Pick<Team, 'id' | 'name'>[]
  starter: string | null
  settled: boolean
  /** Left out where nobody can press the teams. */
  onPick?: (teamId: string) => void
}) {
  const [lit, setLit] = useState<number | null>(null)
  const count = teams.length
  const target = teams.findIndex((team) => team.id === starter)
  useEffect(() => {
    if (target < 0 || settled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const last = Math.ceil(LEAST_STEPS / count) * count + target
    const timers = Array.from({ length: last + 1 }, (_, step) =>
      setTimeout(() => setLit(step % count), DRAW_MS * 0.9 * (step / last) ** 2),
    )
    return () => timers.forEach(clearTimeout)
  }, [target, settled, count])
  return (
    <div className={count > 6 ? 'draw-teams many' : 'draw-teams'}>
      {teams.map((team, i) => (
        <button
          key={team.id}
          className={settled ? (i === target ? 'starts' : 'waits') : i === lit ? 'lit' : ''}
          disabled={!onPick}
          onClick={() => onPick?.(team.id)}
        >
          <span className="team-name">{team.name}</span>
        </button>
      ))}
    </div>
  )
}
