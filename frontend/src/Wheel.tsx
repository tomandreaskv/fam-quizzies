import { useEffect, useState } from 'react'
import type { Game, Spin, Team, Twists, WheelField } from './api'
import { lastPlace, spinResult, totalOf } from './score'
import { useTexts } from './texts'
import { OnTv } from './tvLink'
import { useKept } from './useKept'

const SPIN_MS = 4500
const FULL_TURNS = 5
/** With few kinds of fields each one comes more than once, so it still looks like a wheel. */
const LEAST_SEGMENTS = 8

const COLOURS: Record<WheelField, [background: string, text: string]> = {
  PLUS_TWO: ['#2340D9', '#FFFFFF'],
  STEAL_ONE: ['#C9341E', '#FFFFFF'],
  SWAP: ['#006D77', '#FFFFFF'],
  MINUS_ONE: ['#1B1730', '#FFFFFF'],
  DARE: ['#FF9EC4', '#1B1730'],
}

/** The team in last place spins, and the quizmaster settles what it lands on. `onDone` gets null if no points move. */
export function Wheel({ game, twists, afterCategory, onDone }: {
  game: Game
  twists: Twists
  afterCategory: string
  onDone: (spin: Spin | null) => void
}) {
  const t = useTexts()
  const last = lastPlace(game)
  const [team, setTeam] = useKept<Team | null>(`spinner-${afterCategory}`, last.length === 1 ? last[0] : null)
  const [segments] = useState(() => {
    const times = Math.ceil(LEAST_SEGMENTS / twists.wheelFields.length)
    return Array.from({ length: times }, () => twists.wheelFields).flat()
  })
  const [landed, setLanded] = useKept<number | null>(`landed-${afterCategory}`, null)
  const [stopped, setStopped] = useState(false)
  useEffect(() => {
    if (landed === null) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setStopped(true), still ? 0 : SPIN_MS)
    return () => clearTimeout(timer)
  }, [landed])

  const field = stopped && landed !== null ? segments[landed] : null

  const spin = () => setLanded(Math.floor(Math.random() * segments.length))

  const finish = (other: Team | null) => field && team && onDone(spinResult(game, afterCategory, team, field, other))
  const others = game.teams.filter((other) => other.id !== team?.id)
  const victims = field === 'STEAL_ONE' ? others.filter((other) => totalOf(game, other) > 0) : others
  const needsOther = field === 'STEAL_ONE' || field === 'SWAP'
  const dare = twists.dare || t.dareExample

  const title = field ? t.landedOn(field, dare) : team ? t.readyToSpin(team.name) : t.whoSpins

  return (
    <main className="stage result kind-closest">
      <OnTv scene={{ kind: 'wheel', title, text: field && team ? team.name : '', segments, landed }} />
      <div className="result-text">
        <h1 className="medium">{title}</h1>
        {!team && (
          <div className={`wheel-choices${last.length > 6 ? ' many' : ''}`}>
            {last.map((one) => <button key={one.id} onClick={() => setTeam(one)}>{one.name}</button>)}
          </div>
        )}
        {team && landed === null && <button className="clip" onClick={spin}>{t.spin}</button>}
        {field && <p>{team?.name}</p>}
        {field && needsOther && (
          <>
            <p>{victims.length === 0 ? t.nobodyToRob : t.chooseTeam}</p>
            <div className={`wheel-choices${victims.length > 6 ? ' many' : ''}`}>
              {victims.map((other) => <button key={other.id} onClick={() => finish(other)}>{other.name} ({totalOf(game, other)})</button>)}
            </div>
          </>
        )}
        {field === 'DARE' ? (
          <div className="wheel-choices">
            <button onClick={() => finish(null)}>{t.dareDone}</button>
            <button onClick={() => onDone(null)}>{t.dareFailed}</button>
          </div>
        ) : field && !needsOther && <button className="next" onClick={() => finish(null)}>{t.goOn}</button>}
        {(landed === null || (field && needsOther)) && <button className="previous" onClick={() => onDone(null)}>{field ? t.skipSpin : t.cancel}</button>}
      </div>
      <WheelDisc segments={segments} landed={landed} />
    </main>
  )
}

/** Turns until the chosen segment is at the top. */
export function WheelDisc({ segments, landed }: { segments: WheelField[]; landed: number | null }) {
  const t = useTexts()
  const size = 360 / segments.length
  return (
    <svg className="wheel" aria-hidden="true" viewBox="-320 -330 640 650">
      <g
        className="wheel-disc"
        style={{
          // The chosen segment ends up at the top, under the pointer.
          transform: `rotate(${landed === null ? 0 : FULL_TURNS * 360 - landed * size}deg)`,
          transitionDuration: `${SPIN_MS}ms`,
        }}
      >
        <circle r="300" fill="#1B1730" />
        {segments.map((kind, i) => (
          <g key={i} transform={`rotate(${i * size})`}>
            <path d={segmentPath(size)} fill={COLOURS[kind][0]} stroke="#FFFFFF" strokeWidth="5" />
            <text x="0" y="-225" textAnchor="middle" fontSize="34" fontWeight="800" fill={COLOURS[kind][1]}>{t.wheelLabel[kind]}</text>
          </g>
        ))}
        <circle r="52" fill="#FFFFFF" />
      </g>
      <path d="M-30 -326H30L0 -262Z" fill="#1B1730" stroke="#FFFFFF" strokeWidth="6" strokeLinejoin="round" />
    </svg>
  )
}

/** A slice with its middle pointing up. */
function segmentPath(degrees: number) {
  const half = (degrees / 2) * (Math.PI / 180)
  const [x, y] = [285 * Math.sin(half), -285 * Math.cos(half)]
  return `M0 0L${-x} ${y}A285 285 0 0 1 ${x} ${y}Z`
}
