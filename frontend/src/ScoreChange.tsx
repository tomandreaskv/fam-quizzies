import { useEffect, useState } from 'react'

const COUNT_MS = 1200

export interface TeamChange {
  id: string
  name: string
  before: number
  after: number
}

/**
 * What happened to the points: what each team got or lost, and its total counting from before to after. It only shows
 * the numbers it is given, so a reload never changes a score.
 */
export function ScoreChange({ changes }: { changes: TeamChange[] }) {
  return (
    <ul className="score-changes">
      {changes.map(({ id, name, before, after }) => (
        <li key={id} className={after > before ? 'up' : after < before ? 'down' : ''}>
          <span className="team-name">{name}</span>
          <Counting from={before} to={after} />
          <span className="change">{signed(after - before)}</span>
        </li>
      ))}
    </ul>
  )
}

export const signed = (points: number) => (points > 0 ? `+${points}` : `${points}`.replace('-', '−'))

function Counting({ from, to }: { from: number; to: number }) {
  const [shown, setShown] = useState(from)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(to)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const part = Math.min(1, Math.max(0, now - start) / COUNT_MS)
      setShown(Math.round(from + (to - from) * part))
      if (part < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [from, to])
  return (
    <strong>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">{to}</span>
    </strong>
  )
}
