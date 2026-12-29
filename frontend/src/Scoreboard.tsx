import { Art } from './Art'
import type { Game, Interlude, Quiz, TiebreakMode } from './api'
import { BoardPlay } from './BoardPlay'
import { placesOf } from './scene'
import { signed } from './ScoreChange'
import { adjust, standings } from './score'
import { useTexts } from './texts'
import { OnTv } from './tvLink'
import { useKept } from './useKept'
import { Wheel } from './Wheel'

interface Props {
  game: Game
  /** Needed in the middle of the quiz, for the interludes. */
  quiz?: Quiz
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
export function Scoreboard({ game, quiz, interlude, busy, previous, midway, editTeams, onChange, onTiebreak }: Props) {
  const t = useTexts()
  const [spinning, setSpinning] = useKept(`spinning-${interlude?.afterCategory}`, false)
  const [onBoard, setOnBoard] = useKept(`board-${interlude?.afterCategory}`, false)
  /** How many squares were used when the board was opened in this break. */
  const [usedBefore, setUsedBefore] = useKept<number | null>(`board-from-${interlude?.afterCategory}`, null)
  const spin = (interlude && game.spins.find((s) => s.afterCategory === interlude.afterCategory)) ?? null
  const otherSpins = game.spins.filter((s) => s !== spin)
  const nameOf = (id: string) => game.teams.find((team) => team.id === id)?.name ?? ''
  if (quiz && interlude?.kind === 'WHEEL' && spinning) {
    return (
      <Wheel
        game={game}
        twists={quiz.twists}
        afterCategory={interlude.afterCategory}
        result={spin}
        onResult={(result) => onChange({ ...game, spins: result ? [...otherSpins, result] : otherSpins })}
        onClose={() => setSpinning(false)}
      />
    )
  }
  const board = interlude?.kind === 'BOARD' ? quiz?.board : null
  if (quiz && board && midway && onBoard) {
    return <BoardPlay quiz={quiz} board={board} game={game} onClose={() => setOnBoard(false)} onChange={onChange} />
  }
  const places = standings(game)
  const [first] = places
  const turns = usedBefore === null ? [] : game.boardTurns.slice(usedBefore)
  const after = spin ? t.standingsAfterWheel : turns.length > 0 ? t.standingsAfterBoard : null
  const title = midway ? after ?? t.standings : first.teams.length === 1 ? t.winner(first.teams[0].name) : t.tiedFirst
  const text = midway ? '' : first.wonBy ? t.wonTiebreak : first.teams.length === 1 ? t.doneText : t.tiedHelp
  const openBoard = () => {
    setUsedBefore(usedBefore ?? game.boardTurns.length)
    setOnBoard(true)
  }
  const spun = spin && (spin.changes.map((c) => `${nameOf(c.teamId)} ${signed(c.points)}`).join(', ') || t.noPointsMoved)
  const won = game.teams
    .map(({ id, name }) => ({ name, points: turns.reduce((sum, turn) => (turn.scoredBy === id ? sum + turn.points : sum), 0) }))
    .filter(({ points }) => points !== 0)
    .map(({ name, points }) => `${name} ${signed(points)}`)
    .join(', ')
  return (
    <main className="stage result kind-closest">
      <OnTv scene={{ kind: 'standings', title, text: spun || won || text, places: placesOf(game) }} />
      <div className="result-text">
        <Art name="podium" />
        <h1>{title}</h1>
        {(won || text) && <p>{won || text}</p>}
        {interlude?.kind === 'WHEEL' && !spin && <button className="clip" onClick={() => setSpinning(true)}>{t.spinWheel}</button>}
        {board && turns.length === 0 && <button className="clip" onClick={openBoard}>{t.board.open}</button>}
        {spin && (
          <p className="last-spin">
            {spun}{' '}
            <button className="previous" onClick={() => onChange({ ...game, spins: otherSpins })}>{t.undo}</button>
          </p>
        )}
        <div className="result-links">
          {midway ? (
            <>
              <a className="next" href={midway.next}>{t.goOn}</a>
              {board && turns.length > 0 && <button className="previous" onClick={openBoard}>{t.board.back}</button>}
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
