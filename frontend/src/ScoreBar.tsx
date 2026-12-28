import { useState, type ReactNode } from 'react'
import type { Game, Question, Team } from './api'
import { Icon } from './kind'
import { guessOf, hasPoint, parseGuess, setGuess, togglePoint, totalOf } from './score'
import { useLanguage, useTexts } from './texts'

/**
 * Always at the bottom of the TV. A press on a team gives it the point for this question. In closest wins the
 * quizmaster writes the guesses first, and the point is given when the answer is shown.
 */
export function ScoreBar({ game, question, revealed, editTeams, onStandings, onChange }: {
  game: Game
  question: Question
  revealed: boolean
  editTeams: string
  onStandings: () => void
  onChange: (game: Game) => void
}) {
  const t = useTexts()
  const guessing = question.type === 'CLOSEST_NUMBER' && !revealed
  const bonus = game.activeBonusIds.includes(question.id)
  return (
    <section className="score-bar" aria-label={t.scoreboard}>
      <div className="bar-label">
        <span>{guessing ? t.writeGuesses : t.givePoints}</span>
        <button onClick={onStandings}>{t.standings}</button>
        <a href={editTeams}>{t.changeTeams}</a>
      </div>
      <TeamsBar count={game.teams.length}>
        {guessing ? <Guesses game={game} question={question} teams={game.teams} onChange={onChange} /> : game.teams.map((team) => (
          <div key={team.id} className="team">
            <button
              aria-pressed={hasPoint(game, team.id, question.id, false)}
              aria-label={t.pointTo(team.name, totalOf(game, team))}
              onClick={() => onChange(togglePoint(game, team.id, question.id, false))}
            >
              <span className="team-name">{hasPoint(game, team.id, question.id, false) && <Icon name="check" />}{team.name}</span>
              <GuessText game={game} team={team} question={question} />
              <strong>{totalOf(game, team)}</strong>
            </button>
            {bonus && (
              <button
                className="extra"
                aria-pressed={hasPoint(game, team.id, question.id, true)}
                aria-label={t.bonusTo(team.name)}
                onClick={() => onChange(togglePoint(game, team.id, question.id, true))}
              >
                +1
              </button>
            )}
          </div>
        ))}
      </TeamsBar>
    </section>
  )
}

export function TeamsBar({ count, children }: { count: number; children: ReactNode }) {
  return <div className={count > 5 ? 'teams-bar many' : 'teams-bar'}>{children}</div>
}

/** One field for each team. Enter goes to the next one. */
export function Guesses({ game, question, teams, onChange }: {
  game: Game
  question: Question
  teams: Team[]
  onChange: (game: Game) => void
}) {
  const t = useTexts()
  return teams.map((team) => (
    <Guess
      key={team.id + question.id}
      label={t.guessOf(team.name)}
      name={team.name}
      value={guessOf(game, team.id, question.id)}
      onChange={(value) => onChange(setGuess(game, team.id, question.id, value))}
    />
  ))
}

function Guess({ label, name, value, onChange }: { label: string; name: string; value: number | null; onChange: (value: number | null) => void }) {
  const language = useLanguage()
  const [text, setText] = useState(value === null ? '' : value.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 10 }))
  const wrong = text.trim() !== '' && parseGuess(text) === null
  return (
    <label className="team guess">
      <span className="team-name">{name}</span>
      <input
        aria-label={label}
        aria-invalid={wrong}
        inputMode="decimal"
        autoComplete="off"
        maxLength={15}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(parseGuess(e.target.value))
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          const fields = [...document.querySelectorAll<HTMLInputElement>('.guess input')]
          fields[fields.indexOf(e.currentTarget) + 1]?.focus()
        }}
      />
    </label>
  )
}

/** What the team guessed, once the answer is shown. */
export function GuessText({ game, team, question }: { game: Game; team: Team; question: Question | null }) {
  const language = useLanguage()
  const guess = question && guessOf(game, team.id, question.id)
  if (guess === null) return null
  return <span className="guessed">{guess.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 10 })}</span>
}
