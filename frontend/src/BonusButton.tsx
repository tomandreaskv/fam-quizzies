import { bonusText } from './answer'
import type { Game, Question, Quiz } from './api'
import { toggleBonus } from './score'
import { useTexts } from './texts'

interface Props {
  quiz: Quiz
  game: Game
  question: Question
  /** Also shows the answer to the bonus. */
  revealed: boolean
  onChange: (game: Game) => void
}

/**
 * Turns a bonus on. Everyone can see the screen, so there is the same star on every question. On one without a bonus of
 * its own, the quizmaster can give an extra point on the spot.
 */
export function BonusButton({ quiz, game, question, revealed, onChange }: Props) {
  const t = useTexts()
  if (quiz.bonuses.length === 0) return null
  const bonus = quiz.bonuses.find((b) => b.questionId === question.id) ?? { text: '', answer: null }
  const on = game.activeBonusIds.includes(question.id)
  return (
    <button
      className={`bonus${on && bonus.text.length > 60 ? ' long' : ''}`}
      aria-pressed={on}
      aria-label={on ? undefined : t.turnOnBonus}
      onClick={() => onChange(toggleBonus(game, question.id))}
    >
      {on ? bonusText(t, bonus, revealed) : '★'}
    </button>
  )
}
