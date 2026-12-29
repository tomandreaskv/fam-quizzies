import { useState, type ReactNode } from 'react'
import { activeBonus, answerText } from './answer'
import type { Game, Quiz } from './api'
import { BonusButton } from './BonusButton'
import { artOf } from './Art'
import { Cover } from './Cover'
import { Blocks, colourOfCategory, kindOf } from './kind'
import { Round } from './Round'
import { interludeAfter, type QuizRound, type Step } from './rounds'
import { outlineOf, type Cover as CoverScene } from './scene'
import { guessOf, markedPointsOf, parseGuess, roundPointsOf, scoreGuesses, setGuess, setRoundPoints, totalOf } from './score'
import { Scoreboard } from './Scoreboard'
import { SheetBar } from './SheetBar'
import { categoryName, useLanguage, useTexts, type Texts } from './texts'
import { OnTv } from './tvLink'

interface Props {
  quiz: Quiz
  /** Null in the rehearsal, and when nobody counts points. */
  game: Game | null
  steps: Step[]
  index: number
  to: (index: number) => string
  /** The button that goes on from here. */
  next: (text: string) => ReactNode
  editTeams: string
  onChange: (game: Game) => void
}

/**
 * The quiz with answer sheets. All the questions in a category, then all the answers, where the quizmaster marks who was
 * right, and then the points. Or all the categories first, and the answers at the end.
 */
export function SheetPlay({ quiz, game, steps, index, to, next, editTeams, onChange }: Props) {
  const t = useTexts()
  const step = steps[index]
  const { round } = step
  const name = categoryName(t, round.category)
  const previous = index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>
  const following = steps[index + 1]
  const rounds = [...new Set(steps.map((s) => s.round))]
  const at = rounds.indexOf(round)

  if (game && step.kind === 'standings') {
    return <Scoreboard game={game} quiz={quiz} interlude={interludeAfter(quiz, round.category)} busy={false} previous={to(index - 1)} midway={{ next: to(index + 1) }} editTeams={editTeams} onChange={onChange} />
  }

  if (game && step.kind === 'points') {
    return (
      <RoundPoints key={round.category} game={game} round={round} name={name} onChange={onChange}>
        <a className="previous" href={editTeams}>{t.changeTeams}</a>
        {previous}
        {next(!following ? t.toResult : following.kind === 'standings' ? t.toStandings : t.nextCategory)}
      </RoundPoints>
    )
  }

  if (!('question' in step)) {
    const [first, last] = [round.questions[0].number, round.questions.at(-1)!.number]
    const onlyThis = following?.kind !== 'answers'
    const cover: CoverScene =
      step.kind === 'intro' ? { ...coverOfRound(t, rounds, at), text: t.roundIntro(first, last) }
      : step.kind === 'answers' ? { ...coverOfRound(t, rounds, at), label: t.answersLabel, text: t.answersText }
      : { colour: onlyThis ? colourOfCategory(round.category, at) : 'closest', art: 'sheets', title: t.collectTitle, text: onlyThis ? t.collectHelp(name) : t.collectAllHelp }
    return (
      <>
        <OnTv scene={{ kind: 'cover', ...cover }} />
        <Cover cover={cover}>{previous}{next(step.kind === 'intro' ? t.startRound : t.showAnswers)}</Cover>
      </>
    )
  }

  const { question, number } = step
  const asking = step.kind === 'question'
  const item = quiz.questions.find((q) => q.question.id === question.id)!
  const on = !!game?.activeBonusIds.includes(question.id)
  const goOn = asking
    ? following.kind === 'question' ? t.next : t.endRound
    : following?.kind === 'answer' ? t.nextAnswer
    : following?.kind === 'points' ? t.toPoints
    : following ? t.nextCategory
    : t.goOn
  const top = asking ? t.sheetQuestion(name, number) : t.sheetAnswer(name, number)
  const blocks = { questions: round.questions.map((q) => outlineOf(q.question)), current: number - round.questions[0].number }
  const marking = game && !asking
  return (
    <main className={`stage kind-${kindOf(question)}${marking ? ' scored' : ''}`}>
      <div className="stage-top">
        <span>{top}</span>
        <Blocks {...blocks} />
      </div>
      <Round
        key={step.kind + question.id}
        question={question}
        player={item.player}
        clipSeconds={quiz.brief.clipSeconds}
        answerSeconds={quiz.answerSeconds}
        sheet={asking ? 'ask' : 'answer'}
        tv={{ colour: kindOf(question), top, blocks, bonus: activeBonus(t, quiz, game, question, !asking) }}
        extra={game && (asking || on) && <BonusButton quiz={quiz} game={game} question={question} revealed={!asking} onChange={onChange} />}
        previous={previous}
        next={next(goOn)}
      />
      {marking && <SheetBar game={game} round={round} question={question} onChange={onChange} />}
    </main>
  )
}

/** A new category, with how far the quiz has come. */
export function coverOfRound(t: Texts, rounds: QuizRound[], at: number): CoverScene {
  const { category, questions } = rounds[at]
  return {
    colour: colourOfCategory(category, at),
    art: artOf(category),
    label: t.roundLabel(at + 1, rounds.length),
    rounds: { colours: rounds.map((r, i) => colourOfCategory(r.category, i)), current: at },
    title: categoryName(t, category),
    text: t.questionCount(questions.length),
  }
}

interface RoundPointsProps {
  game: Game
  round: QuizRound
  name: string
  onChange: (game: Game) => void
  children: ReactNode
}

/**
 * What each team got on the sheet, which is the sum of the marks unless the quizmaster writes another total, and their
 * numbers in closest wins, which one sheet cannot settle alone.
 */
function RoundPoints({ game, round, name, onChange, children }: RoundPointsProps) {
  const t = useTexts()
  const closest = round.questions.filter(({ question }) => question.type === 'CLOSEST_NUMBER')
  const others = round.questions.length - closest.length
  const bonuses = round.questions.filter(({ question }) => game.activeBonusIds.includes(question.id)).length
  const most = others + bonuses
  const anyMarks = game.sheetMarks.some((m) => m.category === round.category)
  return (
    <main className="stage scored kind-closest">
      <OnTv scene={{ kind: 'cover', colour: 'closest', art: 'tally', label: name, title: t.tv.countingTitle, text: t.tv.counting }} />
      <div className="round">
        <h1 className="medium">{t.pointsIn(name)}</h1>
        {closest.length > 0 && <p className="points-help">{t.closestFromSheets}</p>}
        {most > 0 && <p className="points-help">{anyMarks ? t.fromMarks : t.markOrWrite}</p>}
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
                        placeholder={anyMarks ? `${markedPointsOf(game, team.id, round.category)}` : undefined}
                        value={roundPointsOf(game, team.id, round.category)}
                        accept={(n) => Number.isInteger(n) && n >= 0 && n <= most}
                        onChange={(n) => onChange(setRoundPoints(game, team.id, round.category, n))}
                      />
                      {anyMarks && roundPointsOf(game, team.id, round.category) !== null && (
                        <span className="marked">{t.markedInstead(markedPointsOf(game, team.id, round.category))}</span>
                      )}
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
export function NumberField({ label, placeholder, value, accept, onChange }: {
  label: string
  placeholder?: string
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
      placeholder={placeholder}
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
        const cell = e.currentTarget.closest('td')
        if (!cell) {
          e.currentTarget.closest('.team')?.nextElementSibling?.querySelector('input')?.focus()
          return
        }
        const below = cell.parentElement!.nextElementSibling?.children[cell.cellIndex]
        below?.querySelector('input')?.focus()
      }}
    />
  )
}
