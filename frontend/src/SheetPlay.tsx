import { useState, type ReactNode } from 'react'
import { answerText, bonusText } from './answer'
import type { Game, Quiz } from './api'
import { Blocks, kindOf } from './kind'
import { Round } from './Round'
import { interludeAfter, type QuizRound, type Step } from './rounds'
import { guessOf, parseGuess, roundPointsOf, scoreGuesses, setGuess, setRoundPoints, toggleBonus, totalOf } from './score'
import { Scoreboard } from './Scoreboard'
import { categoryName, useLanguage, useTexts } from './texts'

interface Props {
  quiz: Quiz
  game: Game
  steps: Step[]
  index: number
  to: (index: number) => string
  editTeams: string
  onChange: (game: Game) => void
}

/** The quiz with answer sheets. All the questions in a category, then all the answers, and then one total per team. */
export function SheetPlay({ quiz, game, steps, index, to, editTeams, onChange }: Props) {
  const t = useTexts()
  const step = steps[index]
  const { round } = step
  const name = categoryName(t, round.category)
  const previous = index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>
  const next = (text: string) => <a className="next" href={to(index + 1)}>{text}</a>

  if (step.kind === 'standings') {
    return <Scoreboard game={game} twists={quiz.twists} interlude={interludeAfter(quiz, round.category)} busy={false} previous={to(index - 1)} midway={{ next: to(index + 1) }} editTeams={editTeams} onChange={onChange} />
  }

  if (step.kind === 'points') {
    return (
      <RoundPoints key={round.category} game={game} round={round} name={name} onChange={onChange}>
        <a className="previous" href={editTeams}>{t.changeTeams}</a>
        {previous}
        {next(index === steps.length - 1 ? t.toResult : t.toStandings)}
      </RoundPoints>
    )
  }

  if (!('question' in step)) {
    const intro = step.kind === 'intro'
    const [first, last] = [round.questions[0].number, round.questions.at(-1)!.number]
    return (
      <main className={`stage between kind-${kindOf(round.questions[0].question)}`}>
        <div className="round">
          <h1 className="huge">{intro ? name : t.collectTitle}</h1>
          <p>{intro ? t.roundIntro(first, last) : t.collectHelp(name)}</p>
          <div className="stage-bottom"><div /><div>{previous}{next(intro ? t.startRound : t.showAnswers)}</div></div>
        </div>
      </main>
    )
  }

  const { question, number } = step
  const asking = step.kind === 'question'
  const item = quiz.questions.find((q) => q.question.id === question.id)!
  const bonus = quiz.bonuses.find((b) => b.questionId === question.id)
  const on = game.activeBonusIds.includes(question.id)
  const nextKind = steps[index + 1].kind
  return (
    <main className={`stage kind-${kindOf(question)}`}>
      <div className="stage-top">
        <span>{asking ? t.sheetQuestion(name, number) : t.sheetAnswer(name, number)}</span>
        <Blocks questions={round.questions.map((q) => q.question)} current={number - round.questions[0].number} />
      </div>
      <Round
        key={step.kind + question.id}
        question={question}
        player={item.player}
        clipSeconds={quiz.brief.clipSeconds}
        sheet={asking ? 'ask' : 'answer'}
        extra={bonus && (asking || on) && (
          <button className={`bonus${bonus.text.length > 60 ? ' long' : ''}`} aria-pressed={on} onClick={() => onChange(toggleBonus(game, question.id))}>
            {on ? bonusText(t, bonus, !asking) : t.turnOnBonus}
          </button>
        )}
        previous={previous}
        next={next(asking ? (nextKind === 'collect' ? t.endRound : t.next) : nextKind === 'points' ? t.toPoints : t.nextAnswer)}
      />
    </main>
  )
}

interface RoundPointsProps {
  game: Game
  round: QuizRound
  name: string
  onChange: (game: Game) => void
  children: ReactNode
}

/** One total from the sheet for each team, and their numbers in closest wins, which one sheet cannot settle alone. */
function RoundPoints({ game, round, name, onChange, children }: RoundPointsProps) {
  const t = useTexts()
  const closest = round.questions.filter(({ question }) => question.type === 'CLOSEST_NUMBER')
  const others = round.questions.length - closest.length
  const bonuses = round.questions.filter(({ question }) => game.activeBonusIds.includes(question.id)).length
  const most = others + bonuses
  return (
    <main className="stage scored kind-closest">
      <div className="round">
        <h1 className="medium">{t.pointsIn(name)}</h1>
        {closest.length > 0 && <p className="points-help">{t.closestFromSheets}</p>}
        <div className="points-scroll">
          <table className="points">
            <thead>
              <tr>
                <th scope="col">{t.team}</th>
                {most > 0 && <th scope="col">{t.fromSheet(most)}</th>}
                {closest.map(({ question, number }) => <th key={question.id} scope="col">{t.guessIn(number, answerText(question))}</th>)}
                <th scope="col">{t.total}</th>
              </tr>
            </thead>
            <tbody>
              {game.teams.map((team) => (
                <tr key={team.id}>
                  <th scope="row"><span className="team-name">{team.name}</span></th>
                  {most > 0 && (
                    <td>
                      <NumberField
                        label={t.sheetPointsFor(team.name)}
                        value={roundPointsOf(game, team.id, round.category)}
                        accept={(n) => Number.isInteger(n) && n >= 0 && n <= most}
                        onChange={(n) => onChange(setRoundPoints(game, team.id, round.category, n))}
                      />
                    </td>
                  )}
                  {closest.map(({ question, number }) => (
                    <td key={question.id} className={game.points.some((p) => p.teamId === team.id && p.questionId === question.id && !p.bonus) ? 'won' : ''}>
                      <NumberField
                        label={t.guessFor(team.name, number)}
                        value={guessOf(game, team.id, question.id)}
                        accept={() => true}
                        onChange={(n) => onChange(scoreGuesses(setGuess(game, team.id, question.id, n), question))}
                      />
                    </td>
                  ))}
                  <td><strong>{totalOf(game, team)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="stage-bottom"><div /><div>{children}</div></div>
      </div>
    </main>
  )
}

/** Enter goes down to the next team, the way the sheets lie in the pile. */
export function NumberField({ label, value, accept, onChange }: {
  label: string
  value: number | null
  accept: (value: number) => boolean
  onChange: (value: number | null) => void
}) {
  const language = useLanguage()
  const [text, setText] = useState(value === null ? '' : value.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 10 }))
  const read = (s: string) => {
    const n = parseGuess(s)
    return n !== null && accept(n) ? n : null
  }
  return (
    <input
      aria-label={label}
      aria-invalid={text.trim() !== '' && read(text) === null}
      inputMode="decimal"
      autoComplete="off"
      maxLength={15}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(read(e.target.value))
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        const cell = e.currentTarget.closest('td')!
        const below = cell.parentElement!.nextElementSibling?.children[cell.cellIndex]
        below?.querySelector('input')?.focus()
      }}
    />
  )
}
