import { useState } from 'react'
import type { Board, BoardTurn, Game, Quiz } from './api'
import { changeOf, mostToBet, needsDraw, nextPicker, rowsOf, saveTurn, settleBet, toggleWinner, turnOf, type OpenSquare, type SquareChange } from './board'
import { Draw } from './Draw'
import { JokerShow } from './Joker'
import { kindOf } from './kind'
import { Round } from './Round'
import { teamsOf } from './scene'
import { totalOf } from './score'
import { TeamsBar } from './ScoreBar'
import { signed } from './ScoreChange'
import { Floating, ScoreMoment } from './ScoreMoment'
import { categoryName, useTexts } from './texts'
import { OnTv, useTvLink } from './tvLink'
import { useKept } from './useKept'

interface Props {
  quiz: Quiz
  board: Board
  game: Game
  /** On to the next category. */
  next: string
  /** Back to the standings. */
  onClose: () => void
  onChange: (game: Game) => void
}

/**
 * The Jeopardy board on the TV, as a break between two categories. Opened
 * squares are saved, so the board can come back later. Pressing one again shows its answer, to correct the points.
 */
export function BoardPlay({ quiz, board, game, next, onClose, onChange }: Props) {
  const t = useTexts()
  const [openId, setOpenId] = useKept<string | null>('open-square', null)
  const [bet, setBet] = useKept<number | null>('open-bet', null)
  /** Set when the quizmaster lets another team choose. */
  const [chosen, setChosen] = useKept<string | null>('chosen-team', null)

  /** The draw stays on the screen after the team is saved. It is not kept, so a reload goes on to the board. */
  const [drawing, setDrawing] = useState(false)
  /** The question that has just got its points. Not kept, so an old change is never shown as if it was new. */
  const [scored, setScored] = useState<string | null>(null)

  const link = useTvLink()
  // Only when the guests look at another window.
  const showsBets = link !== null && link.tv !== 'closed'

  // A category that never got any questions is left out.
  const columns = board.columns.filter((c) => c.squares.some((s) => s.question))
  const rows = rowsOf({ columns })
  const open = rows.flat().find((square) => square?.question.question.id === openId) ?? null
  const pickerId = game.teams.some((team) => team.id === chosen) ? chosen! : nextPicker(game, board.winnerChooses)
  const turn = open && turnOf(game, open.question.question.id)
  const nameOf = (id: string) => game.teams.find((team) => team.id === id)?.name ?? ''
  const winnerOf = (used: BoardTurn) => (used.scoredBy && used.points !== 0 ? nameOf(used.scoredBy) : '')
  const close = () => {
    setOpenId(null)
    setBet(null)
    setScored(null)
  }

  if (needsDraw(game) || drawing) {
    return (
      <Draw
        teams={game.teams}
        starter={drawing ? game.boardStarter : null}
        onDraw={(id) => {
          setDrawing(true)
          onChange({ ...game, boardStarter: id })
        }}
        onDone={() => setDrawing(false)}
        onBack={onClose}
      />
    )
  }

  if (open && open.bet && !turn && bet === null) {
    return <Bet square={open} name={nameOf(pickerId)} most={mostToBet(game, pickerId, rows.length)} onBack={close} onBet={setBet} />
  }

  if (open) {
    const { question: { question, player }, value, category } = open
    const stake = turn ? turn.bet : bet
    const who = turn?.pickedBy ?? pickerId
    const worth = stake === null ? t.board.worth(value) : t.board.bets(nameOf(who), stake)
    const change = turn && scored === question.id ? changeOf(game, turn) : null
    const note = turn ? undefined : stake === null ? t.board.answersFirst(nameOf(who)) : t.board.answersAlone(nameOf(who))
    const score = (changed: Game) => {
      setScored(question.id)
      onChange(changed)
    }
    const lit = turn ? turn.points > 0 && turn.scoredBy : who
    return (
      <main className={`stage scored kind-${kindOf(question)}`}>
        <div className="stage-top">
          <span>{categoryName(t, category)}</span>
          <span>{worth}</span>
        </div>
        <Round
          key={question.id}
          question={question}
          player={player}
          clipSeconds={quiz.brief.clipSeconds}
          aloud
          tv={{ colour: kindOf(question), top: categoryName(t, category), side: worth, note, change, teams: teamsOf(game, null, false).map((team) => ({ ...team, on: team.id === lit })) }}
          sheet={turn ? 'answer' : undefined}
          onReveal={() => {
            onChange(saveTurn(game, { questionId: question.id, pickedBy: pickerId, scoredBy: null, points: 0, bet }))
            setChosen(null)
          }}
          extra={note ? <p key={who} className="turn-now">{note}</p> : change && <ScoreMoment change={change} />}
          previous={!turn && <button className="previous" onClick={close}>{t.board.back}</button>}
          next={<button className="next" onClick={close}>{t.board.back}</button>}
        />
        <section className="score-bar" aria-label={t.scoreboard}>
          <div className="bar-label">
            {turn && <span>{stake === null ? t.board.whoWasRight : t.board.wasItRight}</span>}
          </div>
          {turn && stake !== null
            ? <Settle game={game} turn={turn} name={nameOf(who)} change={change} onChange={score} />
            : <TeamButtons
                game={game}
                pressed={turn ? turn.scoredBy : who}
                disabled={!turn}
                label={(name) => t.board.pointsTo(name, value)}
                change={change}
                onPress={(id) => turn && score(toggleWinner(game, turn, id, value))}
              />}
        </section>
      </main>
    )
  }

  const left = rows.flat().filter((square) => square && !turnOf(game, square.question.question.id)).length
  const first = game.boardTurns.length === 0 && game.teams.length > 1
  const again = board.winnerChooses && game.boardTurns.at(-1)?.pickedBy === pickerId
  const chooses = left === 0 ? t.board.empty : (first ? t.board.starts : again ? t.board.choosesAgain : t.board.chooses)(nameOf(pickerId))
  return (
    <main className="stage scored board kind-choice">
      <OnTv
        scene={{
          kind: 'board',
          title: t.board.title,
          side: chooses,
          categories: columns.map(({ category }) => categoryName(t, category)),
          rows: rows.map((row) => row.map((square) => {
            if (!square) return null
            const used = turnOf(game, square.question.question.id)
            return { value: square.value, winner: used && winnerOf(used), points: used?.points ?? 0 }
          })),
          teams: teamsOf(game, null, false).map((team) => ({ ...team, on: left > 0 && team.id === pickerId })),
        }}
      />
      <div className="stage-top">
        <span>{t.board.title}</span>
        <span key={chooses} className={left > 0 ? 'turn-now' : ''}>{chooses}</span>
      </div>
      <div className="round">
        <div className={rows.length > 4 || columns.length > 4 ? 'board-grid tight' : 'board-grid'} style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, gridTemplateRows: `auto repeat(${rows.length}, minmax(0, 1fr))` }}>
          {columns.map(({ category }) => <h2 key={category}>{categoryName(t, category)}</h2>)}
          {rows.flatMap((row, i) => row.map((square, column) => {
            const key = `${i} ${column}`
            if (!square) return <div key={key} />
            const { category, value } = square
            const used = turnOf(game, square.question.question.id)
            const label = t.board.square(categoryName(t, category), value)
            return (
              <button key={key} className={used ? 'used' : ''} aria-label={used ? t.board.seeAgain(label) : label} onClick={() => setOpenId(square.question.question.id)}>
                {used ? <UsedSquare winner={winnerOf(used)} points={used.points} /> : value}
                {showsBets && square.bet && !used && <span className="bet-mark">{t.control.betSquare}</span>}
              </button>
            )
          }))}
        </div>
        <div className="stage-bottom">
          <p>{board.winnerChooses ? `${t.board.winnerHelp} ` : ''}{t.board.help}</p>
          <div>
            <button className="previous" onClick={onClose}>{t.standings}</button>
            <a className="next" href={next}>{t.goOn}</a>
          </div>
        </div>
      </div>
      <section className="score-bar" aria-label={t.scoreboard}>
        <div className="bar-label"><span>{t.board.whoChooses}</span></div>
        <TeamButtons game={game} pressed={left > 0 ? pickerId : null} disabled={left === 0} label={t.board.letChoose} onPress={setChosen} />
      </section>
    </main>
  )
}

/** Who got or lost points on a square, and how many. */
export function UsedSquare({ winner, points }: { winner: string; points: number }) {
  if (!winner) return '–'
  return (
    <>
      <span className="team-name">{winner}</span>
      <strong>{signed(points)}</strong>
    </>
  )
}

function TeamButtons({ game, pressed, disabled, change, label, onPress }: {
  game: Game
  pressed: string | null
  disabled: boolean
  change?: SquareChange | null
  label: (name: string) => string
  onPress: (teamId: string) => void
}) {
  return (
    <TeamsBar count={game.teams.length}>
      {game.teams.map((team) => (
        <div key={team.id} className="team">
          <button aria-pressed={team.id === pressed} aria-label={`${label(team.name)}. ${totalOf(game, team)}`} disabled={disabled} onClick={() => onPress(team.id)}>
            <span className="team-name">{team.name}</span>
            <strong>{totalOf(game, team)}</strong>
            {change?.id === team.id && <Floating change={change} />}
          </button>
        </div>
      ))}
    </TeamsBar>
  )
}

/** Right or wrong for the one team that bet. */
function Settle({ game, turn, name, change, onChange }: { game: Game; turn: BoardTurn; name: string; change: SquareChange | null; onChange: (game: Game) => void }) {
  const t = useTexts()
  const settled = turn.scoredBy !== null
  const team = game.teams.find((other) => other.id === turn.pickedBy)
  if (!team) return null
  return (
    <TeamsBar count={3}>
      <div className="team"><button aria-pressed={settled && turn.points > 0} onClick={() => onChange(settleBet(game, turn, true))}>{t.board.right}</button></div>
      <div className="team"><button aria-pressed={settled && turn.points <= 0} onClick={() => onChange(settleBet(game, turn, false))}>{t.board.wrong}</button></div>
      <p className="bet-total" role="status"><span className="team-name">{name}</span> <strong>{totalOf(game, team)}</strong>{change && <Floating change={change} />}</p>
    </TeamsBar>
  )
}

function Bet({ square, name, most, onBack, onBet }: {
  square: OpenSquare
  name: string
  most: number
  onBack: () => void
  onBet: (bet: number) => void
}) {
  const t = useTexts()
  const [text, setText] = useState('')
  const bet = /^\d+$/.test(text.trim()) ? Number(text) : null
  const valid = bet !== null && bet >= 1 && bet <= most
  return (
    <main className="stage joker">
      <OnTv scene={{ kind: 'joker', title: t.board.betTitle, category: categoryName(t, square.category), text: t.board.betHelp(name) }} question={square.question.question} />
      <div className="stage-top"><span>{categoryName(t, square.category)}</span></div>
      <form
        className="round"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onBet(bet)
        }}
      >
        <h1 className="huge">{t.board.betTitle}</h1>
        <p>{t.board.betHelp(name)}</p>
        <div className="bet">
          <label htmlFor="bet">{t.board.howMany(most)}</label>
          <input id="bet" autoFocus autoComplete="off" inputMode="numeric" maxLength={4} aria-invalid={text !== '' && !valid} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="stage-bottom">
          <div />
          <div>
            <button type="button" className="previous" onClick={onBack}>{t.board.back}</button>
            <button className="next" disabled={!valid}>{t.board.showQuestion}</button>
          </div>
        </div>
      </form>
      <JokerShow />
    </main>
  )
}
