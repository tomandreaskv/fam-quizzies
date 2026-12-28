import type { SquareChange } from './board'
import { signed } from './score'
import { ScoreChange } from './ScoreChange'
import { useTexts } from './texts'

/** What a square did to a team: the points, the new total and the place. A correction starts it again. */
export function ScoreMoment({ change }: { change: SquareChange }) {
  const t = useTexts()
  return (
    <div key={`${change.id} ${change.after}`} className="score-moment" role="status">
      <ScoreChange changes={[change]} />
      <p>{t.board.place(change.placeBefore, change.placeAfter)}</p>
    </div>
  )
}

/** The points rising from the team in the score bar. */
export function Floating({ change }: { change: SquareChange }) {
  const points = change.after - change.before
  return <span key={change.after} className={points > 0 ? 'floating' : 'floating lost'} aria-hidden="true">{signed(points)}</span>
}
