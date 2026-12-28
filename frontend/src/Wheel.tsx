import { useEffect, useState, type ReactNode } from 'react'
import type { Game, Spin, Team, Twists, WheelField } from './api'
import { WHEEL_COLOURS } from './colours'
import { Icon, type IconName } from './kind'
import { ScoreChange, type TeamChange } from './ScoreChange'
import { lastPlace, spinResult, spinTotals, totalOf } from './score'
import { useTexts } from './texts'
import { OnTv, useTvLink } from './tvLink'
import { useKept } from './useKept'

const SPIN_MS = 4500
const FULL_TURNS = 5
/** With few kinds of fields each one comes more than once, so it still looks like a wheel. */
const LEAST_SEGMENTS = 8

/** What a field does can also be seen without reading it, and without telling the colours apart. */
const ICONS: Record<WheelField, IconName> = { PLUS_TWO: 'get', STEAL_ONE: 'steal', SWAP: 'swap', MINUS_ONE: 'lose', DARE: 'star' }

interface Props {
  game: Game
  twists: Twists
  afterCategory: string
  /** What has already come out of the wheel at this point. */
  result: Spin | null
  /** Saves what came out, or takes it back with null. */
  onResult: (result: Spin | null) => void
  onClose: () => void
}

/**
 * The team in last place spins, and the quizmaster settles what it lands on. Each step says in full what happens, and
 * has one button that leads on.
 */
export function Wheel({ game, twists, afterCategory, result, onResult, onClose }: Props) {
  const t = useTexts()
  const inPanel = useTvLink() !== null
  const last = lastPlace(game)
  const [explaining, setExplaining] = useKept(`explaining-${afterCategory}`, game.spins.length === 0)
  const [spinner, setSpinner] = useKept<{ id: string; drawn: boolean } | null>(`spinner-${afterCategory}`, last.length === 1 ? { id: last[0].id, drawn: false } : null)
  const [segments] = useState(() => {
    const times = Math.ceil(LEAST_SEGMENTS / twists.wheelFields.length)
    return Array.from({ length: times }, () => twists.wheelFields).flat()
  })
  const [landed, setLanded] = useKept<number | null>(`landed-${afterCategory}`, null)
  const [stopped, setStopped] = useKept(`stopped-${afterCategory}`, false)
  const dares = twists.dares.length > 0 ? twists.dares : t.dareExamples
  const [dare, setDare] = useKept(`dare-${afterCategory}`, () => pick(dares))
  useEffect(() => {
    if (landed === null || stopped) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setStopped(true), still ? 0 : SPIN_MS)
    return () => clearTimeout(timer)
  }, [landed, stopped, setStopped])

  const team = game.teams.find((one) => one.id === spinner?.id) ?? null
  const field = stopped && landed !== null ? segments[landed] : null
  const others = game.teams.filter((other) => other.id !== team?.id)
  const victims = field === 'STEAL_ONE' ? others.filter((other) => totalOf(game, other) > 0) : field === 'SWAP' ? others : []
  const nothing = !!team && ((field === 'STEAL_ONE' && victims.length === 0) || (field === 'MINUS_ONE' && totalOf(game, team) === 0))
  const finish = (other: Team | null) => field && team && onResult(spinResult(game, afterCategory, team, field, other))
  const fail = () => field && team && onResult({ afterCategory, teamId: team.id, field, changes: [] })

  const shown: WheelTextProps & { hint: string; buttons: ReactNode } =
    result ? {
      title: t.wheelResult(result.field, nameOf(game, result.teamId), nameOf(game, result.changes[1]?.teamId), result.changes.some((c) => c.points !== 0)),
      text: '',
      changes: spinTotals(game, result),
      hint: t.wheelHint.result,
      buttons: (
        <>
          <button className="next" onClick={onClose}>{t.backToStandings}</button>
          <button className="previous" onClick={() => onResult(null)}>{t.undo}</button>
        </>
      ),
    } : explaining ? {
      title: t.wheel,
      text: t.wheelIntro,
      legend: twists.wheelFields,
      hint: t.wheelHint.intro,
      buttons: <button className="next" onClick={() => setExplaining(false)}>{t.showSpinner}</button>,
    } : !team ? {
      title: t.whoSpins(last.length === game.teams.length),
      text: t.drawHelp,
      names: last.map((one) => one.name),
      hint: t.wheelHint.who,
      buttons: (
        <>
          <button className="next" onClick={() => setSpinner({ id: pick(last).id, drawn: true })}>{t.drawTeam}</button>
          <div className={`wheel-choices${last.length > 6 ? ' many' : ''}`}>
            <span>{t.orChoose}</span>
            {last.map((one) => <button key={one.id} onClick={() => setSpinner({ id: one.id, drawn: false })}>{one.name}</button>)}
          </div>
        </>
      ),
    } : !field ? {
      title: landed !== null ? t.spinningFor(team.name) : spinner?.drawn ? t.wasDrawn(team.name) : last.length === 1 ? t.isLast(team.name) : t.isChosen(team.name),
      text: '',
      hint: landed === null ? t.wheelHint.ready : t.wheelHint.spinning,
      buttons: landed === null && <button className="clip" onClick={() => setLanded(Math.floor(Math.random() * segments.length))}>{t.spin}</button>,
    } : nothing ? {
      title: t.nothingHappens(field, team.name),
      text: '',
      hint: t.wheelHint.nothing,
      buttons: <button className="next" onClick={() => { fail(); onClose() }}>{t.goOn}</button>,
    } : field === 'DARE' ? {
      title: t.dareIs(dare),
      text: t.dareRules(team.name),
      hint: t.wheelHint.dare,
      buttons: (
        <>
          <div className="wheel-choices">
            <button onClick={() => finish(null)}>{t.dareDone}</button>
            <button onClick={fail}>{t.dareFailed}</button>
          </div>
          {dares.length > 1 && <button className="previous" onClick={() => setDare(pick(dares.filter((other) => other !== dare)))}>{t.otherDare}</button>}
        </>
      ),
    } : {
      title: t.landedOn(field, team.name),
      text: t.landedText(field, team.name),
      hint: victims.length > 0 ? t.wheelHint.choose(team.name) : t.wheelHint.points,
      buttons: victims.length > 0 ? (
        <div className={`wheel-choices${victims.length > 6 ? ' many' : ''}`}>
          {victims.map((other) => <button key={other.id} onClick={() => finish(other)}>{other.name} ({totalOf(game, other)})</button>)}
        </div>
      ) : <button className="next" onClick={() => finish(null)}>{field === 'PLUS_TWO' ? t.giveTwo : t.takeOne}</button>,
    }
  const { hint, buttons, ...words } = shown

  return (
    <main className="stage result kind-closest">
      <OnTv scene={{ kind: 'wheel', ...words, segments, landed }} />
      <div className="result-text">
        <WheelText {...words} names={undefined} />
        {inPanel && <p className="wheel-hint">{hint}</p>}
        {buttons}
        {!result && (landed === null || stopped) && <button className="previous" onClick={onClose}>{t.skipSpin}</button>}
      </div>
      <WheelDisc segments={segments} landed={landed} />
    </main>
  )
}

const pick = <T,>(from: T[]) => from[Math.floor(Math.random() * from.length)]
const nameOf = (game: Game, id: string | undefined) => game.teams.find((team) => team.id === id)?.name ?? ''

interface WheelTextProps {
  title: string
  text: string
  /** The fields to explain. */
  legend?: WheelField[]
  /** The teams that share the last place. */
  names?: string[]
  changes?: TeamChange[]
}

/** The words beside the wheel, the same on the TV and for the quizmaster. */
export function WheelText({ title, text, legend, names, changes }: WheelTextProps) {
  const t = useTexts()
  return (
    <>
      <h1 className={title.length > 60 ? 'small' : 'medium'}>{title}</h1>
      {text && <p>{text}</p>}
      {legend && (
        <ul className="wheel-legend">
          {legend.map((field) => (
            <li key={field}>
              <span style={{ background: WHEEL_COLOURS[field].background, color: WHEEL_COLOURS[field].ink }}><Icon name={ICONS[field]} /></span>
              {t.wheelField[field]}
            </li>
          ))}
        </ul>
      )}
      {names && names.length > 0 && <ul className="wheel-names">{names.map((name) => <li key={name}>{name}</li>)}</ul>}
      {changes && changes.length > 0 && <ScoreChange changes={changes} />}
    </>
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
          <g key={i} transform={`rotate(${i * size})`} color={WHEEL_COLOURS[kind].ink}>
            <path d={segmentPath(size)} fill={WHEEL_COLOURS[kind].background} stroke="#1B1730" strokeWidth="12" strokeLinejoin="round" />
            <path d={segmentPath(size)} fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" />
            <Icon name={ICONS[kind]} x={-25} y={-176} width={50} height={50} />
            <text textAnchor="middle" fontSize="30" fontWeight="800" fill="currentColor">
              {t.wheelLabel[kind].map((line, row) => <tspan key={line} x="0" y={-226 + row * 30}>{line}</tspan>)}
            </text>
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
