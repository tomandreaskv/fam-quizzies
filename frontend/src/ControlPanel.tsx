import type { ReactNode } from 'react'
import { alsoAccepted, answerText, bonusText } from './answer'
import type { Game, Question, Quiz } from './api'
import { interludeAfter, type Plan } from './rounds'
import { standings } from './score'
import { categoryName, useTexts, type Texts } from './texts'
import { openTv, useTvLink } from './tvLink'

interface Props {
  quiz: Quiz
  game: Game | null
  plan: Plan
  index: number
  children: ReactNode
}

/** The quizmaster's window. The buttons are in the screen to the left, and what the guests must not see is beside it. */
export function ControlPanel({ quiz, game, plan, index, children }: Props) {
  const t = useTexts()
  const link = useTvLink()
  if (!link) return children
  const { tv, question } = link
  const next = nextText(t, quiz, plan, index)
  return (
    <div className="rehearsal control">
      {children}
      <aside>
        <h2>{t.control.title}</h2>
        <div className="tv-status" role="status">
          <p>{t.control.tv[tv]}</p>
          {tv === 'closed' && <button className="primary" onClick={openTv}>{t.control.openTv}</button>}
        </div>
        {question && (tv === 'closed' ? (
          // The guests may be looking at this window.
          <details key={question.id}>
            <summary>{t.showAnswer}</summary>
            <Secret quiz={quiz} question={question} />
          </details>
        ) : <Secret quiz={quiz} question={question} />)}
        {next && (
          <section>
            <h3>{t.control.next}</h3>
            <p>{next}</p>
          </section>
        )}
        {game && (
          <section>
            <h3>{t.standings}</h3>
            <ol className="control-places">
              {standings(game).flatMap(({ place, teams, points }) => teams.map((team) => (
                <li key={team.id}><span>{place}</span><span className="team-name">{team.name}</span><strong>{points}</strong></li>
              )))}
            </ol>
          </section>
        )}
        <a className="leave" href="#/">{t.control.leave}</a>
      </aside>
    </div>
  )
}

function Secret({ quiz, question: q }: { quiz: Quiz; question: Question }) {
  const t = useTexts()
  const bonus = quiz.bonuses.find((b) => b.questionId === q.id)
  const accepted = alsoAccepted(t, q)
  return (
    <section className="secret">
      <h3>{t.answer}</h3>
      <p className="secret-answer">{answerText(q)}</p>
      {accepted && <p>{accepted}</p>}
      {q.music && <p>{q.music.artist}, «{q.music.title}»</p>}
      {bonus && <p className="secret-bonus">★ {bonusText(t, bonus, true)}</p>}
    </section>
  )
}

/** What comes when the quizmaster goes on, so nothing is a surprise. */
function nextText(t: Texts, quiz: Quiz, { steps, final, screens }: Plan, index: number): string | null {
  const at = index + 1
  if (index >= screens) return null
  if (at === screens) return quiz.game ? t.control.result : t.control.end
  const finalScreen = final?.screens[at - (screens - final.screens.length)]
  if (final && finalScreen) return finalScreen === 'question' ? final.question.text : finalScreen === 'answer' ? t.finalAnswer : t.allIn
  const step = steps?.[at]
  if (!step) return quiz.questions[at]?.question.text ?? null
  const name = categoryName(t, step.round.category)
  switch (step.kind) {
    case 'intro': return name
    case 'question': return step.question.text
    case 'answer': return t.sheetAnswer(name, step.number)
    case 'collect': return t.collectTitle
    case 'answers': return t.answersIn(name)
    case 'points': return t.pointsIn(name)
    case 'standings': {
      const interlude = interludeAfter(quiz, step.round.category)
      return interlude ? `${t.standings}, ${t.interlude[interlude.kind]}` : t.standings
    }
  }
}
