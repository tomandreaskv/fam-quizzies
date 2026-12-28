import type { ReactNode } from 'react'
import { answerText } from './answer'
import type { Game, Question, Quiz } from './api'
import { Round } from './Round'
import type { FinalScreen } from './rounds'
import { betOf, maxBet, setBet, totalBeforeBet, totalOf } from './score'
import { NumberField } from './SheetPlay'
import { categoryName, useTexts } from './texts'
import { OnTv } from './tvLink'

interface Props {
  quiz: Quiz
  /** Null in the rehearsal, where there are no teams to bet. */
  game: Game | null
  question: Question
  screen: FinalScreen
  index: number
  to: (index: number) => string
  /** The button that goes on from here. */
  next: (text: string) => ReactNode
  onChange: (game: Game) => void
}

/** All or nothing. The teams see the category and bet some of their points before they see the question. */
export function Final({ quiz, game, question, screen, index, to, next, onChange }: Props) {
  const t = useTexts()
  const previous = index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>

  if (screen === 'bet') {
    return (
      <main className="stage kind-final">
        <OnTv
          scene={{
            kind: 'text',
            colour: 'final',
            title: t.allIn,
            strong: t.finalCategory(categoryName(t, question.category)),
            text: t.betHelp,
            limits: game?.teams.map((team) => ({ name: team.name, text: t.upTo(maxBet(game, team)) })),
          }}
        />
        <div className="round">
          <h1 className="huge">{t.allIn}</h1>
          <p className="final-category">{t.finalCategory(categoryName(t, question.category))}</p>
          <p>{t.betHelp}</p>
          <ul className="bet-limits">
            {game?.teams.map((team) => (
              <li key={team.id}><span className="team-name">{team.name}</span><strong>{t.upTo(maxBet(game, team))}</strong></li>
            ))}
          </ul>
          <div className="stage-bottom"><div /><div>{previous}{next(t.showQuestion)}</div></div>
        </div>
      </main>
    )
  }

  if (game && screen === 'settle') {
    return (
      <main className="stage scored kind-final">
        <OnTv scene={{ kind: 'cover', colour: 'final', art: 'tally', label: t.allIn, title: t.tv.countingTitle, text: t.tv.counting }} />
        <div className="round">
          <h1 className="medium">{t.allIn}</h1>
          <p className="points-help">{t.answer}: {answerText(question)}. {question.type === 'CLOSEST_NUMBER' && t.closestRight}</p>
          <div className="points-scroll">
            <table className="points">
              <thead>
                <tr><th scope="col">{t.team}</th><th scope="col">{t.before}</th><th scope="col">{t.bet}</th><th scope="col">{t.answer}</th><th scope="col">{t.total}</th></tr>
              </thead>
              <tbody>
                {game.teams.map((team) => {
                  const right = betOf(game, team.id)?.right ?? null
                  const judge = (value: boolean) => onChange(setBet(game, team.id, { right: right === value ? null : value }))
                  return (
                    <tr key={team.id}>
                      <th scope="row"><span className="team-name">{team.name}</span></th>
                      <td>{totalBeforeBet(game, team)}</td>
                      <td>
                        <NumberField
                          label={t.betFrom(team.name, maxBet(game, team))}
                          value={betOf(game, team.id)?.bet ?? null}
                          accept={(n) => Number.isInteger(n) && n >= 0 && n <= maxBet(game, team)}
                          onChange={(bet) => onChange(setBet(game, team.id, { bet: bet ?? 0 }))}
                        />
                      </td>
                      <td className="judge">
                        <button aria-pressed={right === true} aria-label={t.rightFor(team.name)} onClick={() => judge(true)}>{t.right}</button>
                        <button aria-pressed={right === false} aria-label={t.wrongFor(team.name)} onClick={() => judge(false)}>{t.notRight}</button>
                      </td>
                      <td><strong>{totalOf(game, team)}</strong></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="stage-bottom"><div /><div>{previous}{next(t.toResult)}</div></div>
        </div>
      </main>
    )
  }

  const asking = screen === 'question'
  return (
    <main className="stage kind-final">
      <div className="stage-top"><span>{asking ? t.allIn : t.finalAnswer}</span></div>
      <Round
        question={question}
        player={quiz.questions.find((q) => q.question.id === question.id)!.player}
        clipSeconds={quiz.brief.clipSeconds}
        answerSeconds={quiz.answerSeconds}
        sheet={asking ? 'ask' : 'answer'}
        tv={{ colour: 'final', top: asking ? t.allIn : t.finalAnswer }}
        previous={previous}
        next={next(asking ? t.collectAndShow : t.settleBets)}
      />
    </main>
  )
}
