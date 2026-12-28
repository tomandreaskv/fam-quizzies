import { useEffect, useState, type ReactNode } from 'react'
import { answerText, bonusText } from './answer'
import { api, type Game, type Question, type Quiz, type Tiebreak, type TiebreakMode } from './api'
import { CommentBox, useComments } from './Comments'
import { Blocks, kindOf } from './kind'
import { Final } from './Final'
import { Listen } from './Listen'
import { Round } from './Round'
import { interludeAfter, planOf } from './rounds'
import { closest, endRound, nextSpare, openTiebreak, scoreGuesses, stillIn, toggleBonus, winnerOf } from './score'
import { Guesses, GuessText, ScoreBar, TeamsBar } from './ScoreBar'
import { Scoreboard } from './Scoreboard'
import { SheetPlay } from './SheetPlay'
import { Sofa } from './Sofa'
import { SongStart } from './SongStart'
import { Status } from './Status'
import { useTexts } from './texts'
import { useGame } from './useGame'
import { useTask } from './useTask'

interface Props {
  id: string
  index: number
  /** Shows the same screens to the quizmaster alone, with room for comments beside them. */
  rehearsal: boolean
}

/** Shows a saved quiz on the TV, one question at a time. It never uses the AI. */
export function Play({ id, index, rehearsal }: Props) {
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const comments = useComments(id, setQuiz)
  /** The position of the question whose answer is on the screen, and of the one the standings were opened from. */
  const [revealedAt, setRevealedAt] = useState<number | null>(null)
  const [standingsAt, setStandingsAt] = useState<number | null>(null)
  useEffect(() => {
    setRevealedAt(null)
    setStandingsAt(null)
  }, [index])
  const { save, saved, problem: saveProblem } = useGame(id, (game) => setQuiz((q) => q && { ...q, game }))

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!rehearsal && quiz?.game && quiz.game.position !== index) save({ ...quiz.game, position: index })
    // Only when another screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, !!quiz])

  if (!quiz) return <main className="page"><Status busy={busy} problem={problem} /></main>

  const questions = quiz.questions.map((q) => q.question)
  const current = quiz.questions[index]
  const to = (i: number) => `#/quiz/${id}/${rehearsal ? 'rehearse' : 'play'}/${i}`
  // Points are never counted in the rehearsal.
  const game = rehearsal ? null : quiz.game
  const editTeams = `#/quiz/${id}/teams`
  const { steps, final, screens } = planOf(quiz, rehearsal)
  const finalScreen = final?.screens[index - (screens - final.screens.length)]
  const toReview = () =>
    run(t.working, async () => {
      await comments.saved()
      location.hash = `#/quiz/${id}/review`
    })
  const next = (text: string) =>
    rehearsal && index === screens - 1
      ? <button className="next" onClick={toReview}>{t.toComments}</button>
      : <a className="next" href={to(index + 1)}>{text}</a>

  /** In the rehearsal, the quizmaster can comment on the question beside the TV screen. */
  function withComments(stage: ReactNode, question: Question | null, hidesAnswer: boolean) {
    if (!rehearsal || !quiz) return stage
    const item = quiz.questions.find((q) => q.question.id === question?.id)
    return (
      <div className="rehearsal">
        {stage}
        <aside>
          <h2>{t.rehearse}</h2>
          {item ? (
            <>
              <p>{item.question.text}</p>
              {hidesAnswer && (
                <details key={`answer-${item.question.id}`}>
                  <summary>{t.showAnswer}</summary>
                  {answerText(item.question)}
                </details>
              )}
              <CommentBox
                key={item.question.id}
                question={item.question}
                position={quiz.questions.indexOf(item) + 1}
                comment={quiz.notes.find((n) => n.questionId === item.question.id)?.comment ?? ''}
                status={comments.statusAt(item.question.id)}
                onSave={(comment) => comments.save(item.question.id, comment)}
              />
              {!item.player && (
                <Listen key={`song-${item.question.id}`} question={item.question} player={null} spotifyTrackId={item.spotifyTrackId} clipSeconds={quiz.brief.clipSeconds} />
              )}
              {item.question.music && (
                <SongStart
                  key={`start-${item.question.id}`}
                  question={item.question}
                  player={item.player}
                  open
                  disabled={!!busy}
                  onSave={(seconds) => run(t.working, async () => {
                    await api.startSongAt(item.question.id, seconds)
                    setQuiz(await api.quiz(id))
                  }, 'start')}
                />
              )}
            </>
          ) : <p>{t.rehearsalBetween}</p>}
          <Status {...statusAt('start')} />
          <Status {...statusAt('')} />
          <div className="leave">
            <p role="status">{t.commented(quiz.notes.length)}</p>
            <button className="dark" disabled={!!busy} onClick={toReview}>{t.stopRehearsal}</button>
          </div>
        </aside>
      </div>
    )
  }

  /** Puts a spare question on the screen, and finds more of them if they have run out. */
  async function ask(game: Game, tiebreaks: Tiebreak[], next: Tiebreak) {
    if (!quiz) return
    let spare = nextSpare(quiz.spares, game, next.mode)
    if (!spare) {
      await saved()
      const { spares } = await api.fillSpares(id)
      setQuiz((q) => q && { ...q, spares })
      spare = nextSpare(spares, game, next.mode)
    }
    save({
      ...game,
      tiebreaks: [...tiebreaks, { ...next, questionId: spare?.id ?? null }],
      usedSpareIds: spare ? [...game.usedSpareIds, spare.id] : game.usedSpareIds,
    })
  }

  if (game && index >= screens) {
    const tiebreak = openTiebreak(game)
    const earlier = game.tiebreaks.slice(0, -1)
    const startTiebreak = (mode: TiebreakMode, teamIds: string[]) =>
      run(t.working, () => ask(game, game.tiebreaks, { mode, teamIds, outIds: [], questionId: null }))
    return (
      <>
        {tiebreak ? (
          <TiebreakRound
            key={game.usedSpareIds.length + tiebreak.outIds.join()}
            game={game}
            tiebreak={tiebreak}
            question={quiz.spares.find((q) => q.id === tiebreak.questionId) ?? null}
            busy={!!busy}
            onChange={save}
            onCancel={() => save({ ...game, tiebreaks: earlier })}
            onEnd={(safe) => {
              const ended = endRound(tiebreak, safe)
              if (winnerOf(ended)) save({ ...game, tiebreaks: [...earlier, ended] })
              else run(t.working, () => ask(game, earlier, ended))
            }}
          />
        ) : (
          <Scoreboard game={game} busy={!!busy} previous={to(screens - 1)} editTeams={editTeams} onChange={save} onTiebreak={startTiebreak} />
        )}
        <SaveProblem><Status busy={null} problem={problem ?? saveProblem} /></SaveProblem>
      </>
    )
  }
  if (final && finalScreen) {
    return withComments(
      <>
        <Final key={finalScreen} quiz={quiz} game={game} question={final.question} screen={finalScreen} index={index} to={to} next={next} onChange={save} />
        <SaveProblem><Status busy={null} problem={saveProblem} /></SaveProblem>
      </>,
      finalScreen === 'bet' ? null : final.question,
      finalScreen === 'question',
    )
  }
  if (steps?.[index]) {
    const step = steps[index]
    return withComments(
      <>
        <SheetPlay quiz={quiz} game={game} steps={steps} index={index} to={to} next={next} editTeams={editTeams} onChange={save} />
        <SaveProblem><Status busy={null} problem={saveProblem} /></SaveProblem>
      </>,
      'question' in step ? step.question : null,
      step.kind === 'question',
    )
  }
  if (!current || steps) {
    return (
      <main className="stage end kind-closest">
        <div>
          <h1>{t.doneTitle}</h1>
          <p>{t.doneText}</p>
          <a className="next" href="#/">{t.home}</a>
        </div>
        <Sofa />
      </main>
    )
  }

  const { category } = current.question
  const endsCategory = !questions.slice(index + 1).some((q) => q.category === category && q !== final?.question)
  const interlude = game && endsCategory ? interludeAfter(quiz, category) : null
  if (game && standingsAt === index) {
    return (
      <>
        <Scoreboard
          game={game}
          busy={!!busy}
          quiz={quiz}
          interlude={interlude}
          midway={{ next: to(index + 1), onBack: () => { setRevealedAt(null); setStandingsAt(null) } }}
          editTeams={editTeams}
          onChange={save}
        />
        <SaveProblem><Status busy={null} problem={saveProblem} /></SaveProblem>
      </>
    )
  }
  const bonus = game && quiz.bonuses.find((b) => b.questionId === current.question.id)
  const last = index === questions.length - 1
  return withComments(
    <main className={`stage kind-${kindOf(current.question)}${game ? ' scored' : ''}`}>
      <div className="stage-top">
        <span>{t.progress(index + 1, questions.length)}</span>
        <Blocks questions={questions} current={index} />
      </div>
      <Round
        key={current.question.id}
        question={current.question}
        player={current.player}
        clipSeconds={quiz.brief.clipSeconds}
        onReveal={() => {
          setRevealedAt(index)
          const scored = game && scoreGuesses(game, current.question)
          if (scored && scored !== game) save(scored)
        }}
        extra={game && bonus && (
          <button className={`bonus${bonus.text.length > 60 ? ' long' : ''}`} aria-pressed={game.activeBonusIds.includes(bonus.questionId)} onClick={() => save(toggleBonus(game, bonus.questionId))}>
            {game.activeBonusIds.includes(bonus.questionId) ? bonusText(t, bonus, revealedAt === index) : t.turnOnBonus}
          </button>
        )}
        previous={index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>}
        next={interlude
          ? <button className="next" onClick={() => setStandingsAt(index)}>{t.toStandings}</button>
          : next(!last ? t.next : game ? t.toResult : t.finish)}
      />
      {game && <ScoreBar game={game} question={current.question} revealed={revealedAt === index} editTeams={editTeams} onStandings={() => setStandingsAt(index)} onChange={save} />}
      {game && <SaveProblem><Status busy={null} problem={saveProblem} /></SaveProblem>}
    </main>,
    current.question,
    false,
  )
}

/** On top of the TV screen, since the points are lost if this is not seen. */
function SaveProblem({ children }: { children: ReactNode }) {
  return <div className="save-problem">{children}</div>
}

interface TiebreakProps {
  game: Game
  tiebreak: Tiebreak
  /** Null when there are no more spare questions. */
  question: Question | null
  busy: boolean
  onChange: (game: Game) => void
  onCancel: () => void
  onEnd: (safe: string[]) => void
}

/**
 * One question between those who are tied. In a showdown the closest is found from the guesses. Otherwise, or if there
 * are no guesses, the quizmaster marks who was right.
 */
function TiebreakRound({ game, tiebreak, question, busy, onChange, onCancel, onEnd }: TiebreakProps) {
  const t = useTexts()
  const [safe, setSafe] = useState<string[]>([])
  const [revealed, setRevealed] = useState(false)
  const guessing = question?.type === 'CLOSEST_NUMBER' && !revealed
  const playing = game.teams.filter((team) => tiebreak.teamIds.includes(team.id))
  const left = stillIn(tiebreak)
  const next = (
    <button className="next" disabled={busy} onClick={() => onEnd(safe)}>{safe.length === 1 ? t.crown : t.next}</button>
  )
  return (
    <main className={`stage scored kind-${question ? kindOf(question) : 'closest'}`}>
      <div className="stage-top">
        <span>{t.tiebreak[tiebreak.mode]}</span>
        <button className="previous" onClick={onCancel}>{t.cancelTiebreak}</button>
      </div>
      {question ? (
        <Round question={question} player={null} clipSeconds={0} previous={null} next={next} onReveal={() => { setRevealed(true); setSafe(closest(game, question)) }} />
      ) : (
        <div className="round">
          <h1 className="medium">{t.noSpares}</h1>
          <div className="stage-bottom"><div /><div>{next}</div></div>
        </div>
      )}
      <section className="score-bar" aria-label={t.tiebreak[tiebreak.mode]}>
        <div className="bar-label"><span>{guessing ? t.writeGuesses : t.tiebreakHelp[tiebreak.mode]}</span></div>
        <TeamsBar count={playing.length}>
          {guessing ? (
            <Guesses game={game} question={question} teams={playing.filter((team) => left.includes(team.id))} onChange={onChange} />
          ) : playing.map((team) => (
            <div key={team.id} className="team">
              <button
                aria-pressed={safe.includes(team.id)}
                disabled={!left.includes(team.id)}
                onClick={() => setSafe(safe.includes(team.id) ? safe.filter((other) => other !== team.id) : [...safe, team.id])}
              >
                <span className="team-name">{team.name}</span>
                <GuessText game={game} team={team} question={question} />
                {!left.includes(team.id) && <span>{t.out}</span>}
              </button>
            </div>
          ))}
        </TeamsBar>
      </section>
    </main>
  )
}
