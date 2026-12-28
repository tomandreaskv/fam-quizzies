import { useState } from 'react'
import type { Game, Interlude, TiebreakMode, Twists } from './api'
import { adjust, standings } from './score'
import { useTexts } from './texts'
import { Wheel } from './Wheel'

interface Props {
  game: Game
  twists?: Twists
  /** What the quizmaster chose to have at this point. */
  interlude?: Interlude | null
  busy: boolean
  /** The last screen before the result. */
  previous?: string
  /** Leaves the standings in the middle of the quiz. Left out after the last question. */
  midway?: { next: string; onBack?: () => void }
  editTeams: string
  onChange: (game: Game) => void
  onTiebreak?: (mode: TiebreakMode, teamIds: string[]) => void
}

/** The standings, or the result after the last question. The quizmaster can correct the points and settle a tie. */
export function Scoreboard({ game, twists, interlude, busy, previous, midway, editTeams, onChange, onTiebreak }: Props) {
  const t = useTexts()
  const [spinning, setSpinning] = useState(false)
  const spin = interlude && game.spins.find((s) => s.afterCategory === interlude.afterCategory)
  const nameOf = (id: string) => game.teams.find((team) => team.id === id)?.name ?? ''
  if (twists && interlude?.kind === 'WHEEL' && spinning) {
    return (
      <Wheel
        game={game}
        twists={twists}
        afterCategory={interlude.afterCategory}
        onDone={(result) => {
          if (result) onChange({ ...game, spins: [...game.spins, result] })
          setSpinning(false)
        }}
      />
    )
  }
  const places = standings(game)
  const [first] = places
  return (
    <main className="stage result kind-closest">
      <div className="result-text">
        <h1>{midway ? t.standings : first.teams.length === 1 ? t.winner(first.teams[0].name) : t.tiedFirst}</h1>
        {!midway && <p>{first.wonBy ? t.wonTiebreak : first.teams.length === 1 ? t.doneText : t.tiedHelp}</p>}
        {interlude?.kind === 'WHEEL' && !spin && <button className="clip" onClick={() => setSpinning(true)}>{t.spinWheel}</button>}
        {spin && (
          <p className="last-spin">
            {t.wheel}: {spin.changes.map((c) => `${nameOf(c.teamId)} ${signed(c.points)}`).join(', ')}{' '}
            <button className="previous" onClick={() => onChange({ ...game, spins: game.spins.filter((s) => s !== spin) })}>{t.undo}</button>
          </p>
        )}
        <div className="result-links">
          {midway ? (
            <>
              <a className="next" href={midway.next}>{t.goOn}</a>
              {midway.onBack && <button className="previous" onClick={midway.onBack}>{t.backToQuestion}</button>}
              {previous && <a className="previous" href={previous}>{t.previous}</a>}
            </>
          ) : (
            <>
              <a className="next" href="#/">{t.home}</a>
              <a className="previous" href={previous}>{t.previous}</a>
            </>
          )}
          <a className="previous" href={editTeams}>{t.changeTeams}</a>
        </div>
      </div>
      <ol className="places">
        {places.map(({ place, teams, points, wonBy }) => (
          <li key={teams[0].id} className={place === 1 ? 'first' : ''}>
            {teams.map((team) => (
              <div key={team.id} className="placed">
                <span className="place">{place}</span>
                <span className="team-name">{team.name}</span>
                <button aria-label={t.lessTo(team.name)} onClick={() => onChange(adjust(game, team.id, -1))}>−</button>
                <strong>{points}</strong>
                <button aria-label={t.moreTo(team.name)} onClick={() => onChange(adjust(game, team.id, 1))}>+</button>
              </div>
            ))}
            {!midway && teams.length > 1 && (
              <div className="settle">
                <span>{t.tied}</span>
                {(['SHOWDOWN', 'LAST_STANDING'] as const).map((mode) => (
                  <button key={mode} disabled={busy} onClick={() => onTiebreak?.(mode, teams.map((team) => team.id))}>
                    {t.tiebreak[mode]}
                  </button>
                ))}
              </div>
            )}
            {!midway && wonBy && (
              <div className="settle">
                <span>{t.wonTiebreak}</span>
                <button onClick={() => onChange({ ...game, tiebreaks: game.tiebreaks.filter((b) => b !== wonBy) })}>{t.undoTiebreak}</button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </main>
  )
}

const signed = (points: number) => (points > 0 ? `+${points}` : `${points}`.replace('-', '−'))
