import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { activeBonus, answerText } from './answer'
import { api, type Game, type Question, type Quiz, type Tiebreak, type TiebreakMode } from './api'
import { BonusButton } from './BonusButton'
import { CommentBox, useComments } from './Comments'
import { ControlPanel } from './ControlPanel'
import { Cover } from './Cover'
import { Blocks, colourOfCategory, Icon, kindOf } from './kind'
import { Final } from './Final'
import { Listen } from './Listen'
import { Round } from './Round'
import { interludeAfter, planOf, roundsOf, roundStartingAt } from './rounds'
import { outlineOf, teamsOf, type Cover as CoverScene } from './scene'
import { closest, endRound, nextSpare, openTiebreak, scoreGuesses, stillIn, winnerOf } from './score'
import { Guesses, GuessText, ScoreBar, TeamsBar } from './ScoreBar'
import { Scoreboard } from './Scoreboard'
import { coverOfRound, SheetPlay } from './SheetPlay'
import { SongStart } from './SongStart'
import { Status } from './Status'
import { categoryName, SoloContext, useTexts } from './texts'
import { OnTv } from './tvLink'
import { useGame } from './useGame'
import { useKept } from './useKept'
import { useTask } from './useTask'

export type PlayMode = 'play' | 'control' | 'rehearse'

interface Props {
  id: string
  index: number
  /**
   * In one window, everything is on the TV. With `control` the TV has a window of its own, and this one is the
   * quizmaster's. With `rehearse` the quizmaster is alone, and has room for comments beside the screens.
   */
  mode: PlayMode
}

/** Plays a saved quiz, one question at a time. It never uses the AI. */
export function Play(props: Props) {
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  return <SoloContext value={!!quiz?.game?.solo}><Screens {...props} quiz={quiz} setQuiz={setQuiz} /></SoloContext>
}

interface ScreensProps extends Props {
  quiz: Quiz | null
  setQuiz: Dispatch<SetStateAction<Quiz | null>>
}

function Screens({ id, index, mode, quiz, setQuiz }: ScreensProps) {
  const rehearsal = mode === 'rehearse'
  const t = useTexts()
  const { busy, problem, run, statusAt } = useTask()
  const comments = useComments(id, setQuiz)
  /** The position of the question whose answer is on the screen, and of the one the standings were opened from. */
  const [revealedAt, setRevealedAt] = useKept<number | null>(`revealed-at-${id}`, null)
  const [standingsAt, setStandingsAt] = useKept<number | null>(`standings-at-${id}`, null)
  /** Whether the welcome has been on the screen, and which categories have been announced. */
  const [begun, setBegun] = useKept(`begun-${id}`, false)
  const [announced, setAnnounced] = useKept<string[]>(`announced-${id}`, [])
  // When leaving a question, and not when opening one, because a reload must come back to the same place.
  useEffect(() => () => {
    setRevealedAt(null)
    setStandingsAt(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const to = (i: number) => `#/quiz/${id}/${mode}/${i}`
  // Points are never counted in the rehearsal.
  const game = rehearsal ? null : quiz.game
  const editTeams = `#/quiz/${id}/teams`
  const plan = planOf(quiz, rehearsal)
  const { steps, final, screens, main } = plan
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

  /** Beside the screen there are comments in the rehearsal, and in the control panel what the guests must not see. */
  function withSide(stage: ReactNode, question: Question | null, hidesAnswer: boolean, at = index) {
    if (!quiz) return stage
    if (mode === 'control') return <ControlPanel quiz={quiz} game={game} plan={plan} index={at}>{stage}</ControlPanel>
    if (!rehearsal) return stage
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

  const showCover = (cover: CoverScene, buttons: ReactNode) => (
    <>
      <OnTv scene={{ kind: 'cover', ...cover }} />
      <Cover cover={cover}>{buttons}</Cover>
    </>
  )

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

  if (index === 0 && !begun) {
    const rounds = roundsOf(main)
    const cover: CoverScene = {
      colour: 'closest',
      art: 'sofa',
      title: quiz.brief.title,
      text: t.welcome,
      parts: rounds.map(({ category }, i) => ({ name: categoryName(t, category), colour: colourOfCategory(category, i) })),
      teams: game?.teams.map((team) => ({ name: team.name, members: game.solo ? '' : team.members.join(', ') })),
    }
    return withSide(showCover(cover, <button className="next" onClick={() => setBegun(true)}>{t.begin}</button>), null, false, -1)
  }
  if (game && index >= screens) {
    const tiebreak = openTiebreak(game)
    const earlier = game.tiebreaks.slice(0, -1)
    const startTiebreak = (mode: TiebreakMode, teamIds: string[]) =>
      run(t.working, () => ask(game, game.tiebreaks, { mode, teamIds, outIds: [], questionId: null }))
    return withSide(
      <>
        {tiebreak ? (
          <TiebreakRound
            key={game.usedSpareIds.length + tiebreak.outIds.join()}
            game={game}
            tiebreak={tiebreak}
            answerSeconds={quiz.answerSeconds}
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
      </>,
      null,
      false,
    )
  }
  if (final && finalScreen) {
    return withSide(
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
    return withSide(
      <>
        <SheetPlay quiz={quiz} game={game} steps={steps} index={index} to={to} next={next} editTeams={editTeams} onChange={save} />
        <SaveProblem><Status busy={null} problem={saveProblem} /></SaveProblem>
      </>,
      'question' in step ? step.question : null,
      step.kind === 'question',
    )
  }
  if (!current || steps) {
    return withSide(
      showCover({ colour: 'closest', art: 'sofa', title: t.doneTitle, text: t.doneText }, <a className="next" href="#/">{t.home}</a>),
      null,
      false,
    )
  }

  const { category } = current.question
  const starting = roundStartingAt(main, index)
  if (starting && !announced.includes(category)) {
    const previous = index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>
    return withSide(
      showCover(coverOfRound(t, starting.rounds, starting.at), <>{previous}<button className="next" onClick={() => setAnnounced([...announced, category])}>{t.startRound}</button></>),
      null,
      false,
      index - 1,
    )
  }
  const endsCategory = !questions.slice(index + 1).some((q) => q.category === category && q !== final?.question)
  const interlude = game && endsCategory ? interludeAfter(quiz, category) : null
  if (game && standingsAt === index) {
    return withSide(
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
      </>,
      null,
      false,
    )
  }
  const revealed = revealedAt === index
  const blocks = { questions: questions.map(outlineOf), current: index }
  const last = index === questions.length - 1
  return withSide(
    <main className={`stage kind-${kindOf(current.question)}${game ? ' scored' : ''}`}>
      <div className="stage-top">
        <span>{t.progress(index + 1, questions.length)}</span>
        <Blocks {...blocks} />
      </div>
      <Round
        key={current.question.id}
        question={current.question}
        player={current.player}
        clipSeconds={quiz.brief.clipSeconds}
        answerSeconds={quiz.answerSeconds}
        tv={{
          colour: kindOf(current.question),
          top: t.progress(index + 1, questions.length),
          blocks,
          bonus: activeBonus(t, quiz, game, current.question, revealed),
          teams: game ? teamsOf(game, current.question, revealed) : undefined,
        }}
        onReveal={() => {
          setRevealedAt(index)
          const scored = game && scoreGuesses(game, current.question)
          if (scored && scored !== game) save(scored)
        }}
        extra={game && <BonusButton quiz={quiz} game={game} question={current.question} revealed={revealed} onChange={save} />}
        previous={index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>}
        next={interlude
          ? <button className="next" onClick={() => setStandingsAt(index)}>{t.toStandings}</button>
          : next(!last ? t.next : game ? t.toResult : t.finish)}
      />
      {game && <ScoreBar game={game} question={current.question} revealed={revealed} editTeams={editTeams} onStandings={() => setStandingsAt(index)} onChange={save} />}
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
  answerSeconds: number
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
function TiebreakRound({ game, tiebreak, answerSeconds, question, busy, onChange, onCancel, onEnd }: TiebreakProps) {
  const t = useTexts()
  const round = `${tiebreak.questionId}-${tiebreak.outIds.length}`
  const [safe, setSafe] = useKept<string[]>(`safe-${round}`, [])
  const [revealed, setRevealed] = useKept(`tiebreak-revealed-${round}`, false)
  const guessing = question?.type === 'CLOSEST_NUMBER' && !revealed
  const playing = game.teams.filter((team) => tiebreak.teamIds.includes(team.id))
  const left = stillIn(tiebreak)
  const next = (
    <button className="next" disabled={busy} onClick={() => onEnd(safe)}>{safe.length === 1 ? t.crown : t.next}</button>
  )
  const colour = question ? kindOf(question) : 'closest'
  const teams = teamsOf(game, question, revealed)
    .filter((team) => tiebreak.teamIds.includes(team.id))
    .map((team) => ({ ...team, text: left.includes(team.id) ? '' : t.out, on: revealed && safe.includes(team.id) }))
  return (
    <main className={`stage scored kind-${colour}`}>
      <div className="stage-top">
        <span>{t.tiebreak[tiebreak.mode]}</span>
        <button className="previous" onClick={onCancel}>{t.cancelTiebreak}</button>
      </div>
      {question ? (
        <Round question={question} player={null} clipSeconds={0} answerSeconds={answerSeconds} tv={{ colour, top: t.tiebreak[tiebreak.mode], teams }} previous={null} next={next} onReveal={() => { setRevealed(true); setSafe(closest(game, question)) }} />
      ) : (
        <div className="round">
          <OnTv scene={{ kind: 'text', colour, title: t.tiebreak[tiebreak.mode], text: playing.filter((team) => left.includes(team.id)).map((team) => team.name).join(', ') }} />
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
                <span className="team-name">{safe.includes(team.id) && <Icon name="check" />}{team.name}</span>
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
