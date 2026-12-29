import type { Game, Question } from './api'
import { Icon } from './kind'
import type { QuizRound } from './rounds'
import { guessOf, hasPoint, hasSheetMark, roundPointsOf, scoreGuesses, setGuess, sheetPointsOf, togglePoint, toggleSheetMark } from './score'
import { TeamsBar } from './ScoreBar'
import { NumberField } from './SheetPlay'
import { useTexts } from './texts'

/**
 * Under each answer in a quiz with answer sheets. The quizmaster marks the teams that had it right, and the marks make
 * up the total for the category. The TV window does not show this, since the standings come later.
 */
export function SheetBar({ game, round, question, onChange }: {
  game: Game
  round: QuizRound
  question: Question
  onChange: (game: Game) => void
}) {
  const t = useTexts()
  const { category } = round
  const isClosest = question.type === 'CLOSEST_NUMBER'
  const bonus = game.activeBonusIds.includes(question.id)
  const typed = game.teams.some((team) => roundPointsOf(game, team.id, category) !== null)
  const closestWon = (teamId: string) =>
    round.questions.filter((q) => q.question.type === 'CLOSEST_NUMBER' && hasPoint(game, teamId, q.question.id, false)).length
  return (
    <section className="score-bar sheet-bar" aria-label={t.givePoints}>
      <div className="bar-label">
        <span>{isClosest ? t.whoWasClosest : t.givePoints}</span>
        {typed && !isClosest && <span className="typed-note">{t.typedCounts}</span>}
      </div>
      <TeamsBar count={game.teams.length}>
        {game.teams.map((team) => {
          const right = isClosest ? hasPoint(game, team.id, question.id, false) : hasSheetMark(game, team.id, question.id, false)
          const points = t.board.worth(sheetPointsOf(game, team.id, category) + closestWon(team.id))
          return (
            <div key={team.id} className="team">
              <button
                aria-pressed={right}
                aria-label={`${t.rightFor(team.name)}. ${points}`}
                onClick={() => onChange(isClosest ? togglePoint(game, team.id, question.id, false) : toggleSheetMark(game, team.id, category, question.id, false))}
              >
                <span className="team-name">{right && <Icon name="check" />}{team.name}</span>
                <span className="guessed">{points}{roundPointsOf(game, team.id, category) !== null && ` (${t.typedIn})`}</span>
              </button>
              {isClosest && (
                <NumberField
                  key={question.id}
                  label={t.guessOf(team.name)}
                  placeholder={t.number}
                  value={guessOf(game, team.id, question.id)}
                  accept={() => true}
                  onChange={(n) => onChange(scoreGuesses(setGuess(game, team.id, question.id, n), question))}
                />
              )}
              {bonus && (
                <button
                  className="extra"
                  aria-pressed={hasSheetMark(game, team.id, question.id, true)}
                  aria-label={t.bonusTo(team.name)}
                  onClick={() => onChange(toggleSheetMark(game, team.id, category, question.id, true))}
                >
                  +1
                </button>
              )}
            </div>
          )
        })}
      </TeamsBar>
    </section>
  )
}
