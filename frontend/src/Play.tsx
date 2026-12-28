import { useEffect, useState, type ReactNode } from 'react'
import { answerText } from './answer'
import { api, type Player, type Question, type Quiz } from './api'
import { CommentBox, useComments } from './Comments'
import { Blocks, Icon, KindLabel, kindOf } from './kind'
import { Listen } from './Listen'
import { Sofa } from './Sofa'
import { Status } from './Status'
import { clipProblem, useTexts } from './texts'
import { useClip } from './useClip'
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
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const comments = useComments(id, setQuiz)

  useEffect(() => {
    run(t.loading, async () => setQuiz(await api.quiz(id)))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!quiz) return <main className="page"><Status busy={busy} problem={problem} /></main>

  const questions = quiz.questions.map((q) => q.question)
  const current = quiz.questions[index]
  if (!current) {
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

  const to = (i: number) => `#/quiz/${id}/${rehearsal ? 'rehearse' : 'play'}/${i}`
  const last = index === questions.length - 1
  const toReview = () =>
    run(t.working, async () => {
      await comments.saved()
      location.hash = `#/quiz/${id}/review`
    })
  const stage = (
    <main className={`stage kind-${kindOf(current.question)}`}>
      <div className="stage-top">
        <span>{t.progress(index + 1, questions.length)}</span>
        <Blocks questions={questions} current={index} />
      </div>
      <Round
        key={current.question.id}
        question={current.question}
        player={current.player}
        clipSeconds={quiz.brief.clipSeconds}
        previous={index > 0 && <a className="previous" href={to(index - 1)}>{t.previous}</a>}
        next={rehearsal && last
          ? <button className="next" onClick={toReview}>{t.toComments}</button>
          : <a className="next" href={to(index + 1)}>{last ? t.finish : t.next}</a>}
      />
    </main>
  )
  if (!rehearsal) return stage

  const note = quiz.notes.find((n) => n.questionId === current.question.id)
  return (
    <div className="rehearsal">
      {stage}
      <aside>
        <h2>{t.rehearse}</h2>
        <p>{current.question.text}</p>
        <CommentBox
          key={current.question.id}
          question={current.question}
          position={index + 1}
          comment={note?.comment ?? ''}
          onSave={(comment) => comments.save(current.question.id, comment)}
        />
        {!current.player && (
          <Listen key={`song-${current.question.id}`} question={current.question} player={null} spotifyTrackId={current.spotifyTrackId} clipSeconds={quiz.brief.clipSeconds} />
        )}
        <Status busy={busy} problem={problem ?? comments.problem} />
        <div className="leave">
          <p role="status">{t.commented(quiz.notes.length)}</p>
          <button className="dark" disabled={!!busy} onClick={toReview}>{t.stopRehearsal}</button>
        </div>
      </aside>
    </div>
  )
}

interface RoundProps {
  question: Question
  player: Player | null
  clipSeconds: number
  previous: ReactNode
  next: ReactNode
}

function Round({ question: q, player, clipSeconds, previous, next }: RoundProps) {
  const t = useTexts()
  const [revealed, setRevealed] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const clip = useClip(q, player, clipSeconds)

  const answer = (
    <>
      {q.type === 'CLOSEST_NUMBER' ? (
        <Closest question={q} revealed={revealed} />
      ) : (
        <Options question={q} revealed={revealed} picked={picked} onPick={(o) => { setPicked(o); setRevealed(true) }} />
      )}
      {revealed && q.explanation && <p className="explanation">{q.explanation}</p>}
    </>
  )
  const message =
    clip.problem ? clipProblem(t, clip.problem)
    : clip.starting ? t.startingSong
    : clip.running ? t.listen
    : clip.left === 0 ? (player ? t.timeUp : t.stopPhone)
    : player ? t.readyFile : t.readyPhone

  return (
    <div className="round">
      {q.music ? (
        <div className="with-song">
          <Disc left={clip.left} total={clipSeconds} />
          <div>
            <h1 className={revealed ? 'small' : textSize(q.text)}>{q.text}</h1>
            {answer}
            {revealed ? (
              <p className="song-name">{q.music.artist}, «{q.music.title}»</p>
            ) : (
              <div className="clip-controls">
                <button className="clip" disabled={clip.starting} onClick={clip.toggle}>
                  {clip.running ? t.cancel : clip.left === 0 ? t.startAgain : player ? t.startSong : t.startCountdown}
                </button>
                {clip.problem && player && <button className="clip" onClick={clip.countOnly}>{t.countOnly}</button>}
                <p role="status">{message}</p>
              </div>
            )}
          </div>
          {player === 'FILE' && <audio ref={clip.audio} src={`/api/questions/${q.id}/audio`} preload="metadata" />}
        </div>
      ) : (
        <>
          <h1 className={revealed ? 'small' : textSize(q.text)}>{q.text}</h1>
          {answer}
        </>
      )}
      <div className="stage-bottom">
        <KindLabel question={q} />
        <div>
          {previous}
          {revealed ? next : <button className="next" onClick={() => setRevealed(true)}>{t.showAnswer}</button>}
        </div>
      </div>
    </div>
  )
}

/** Short texts fill the screen, and long ones still fit. */
function textSize(text: string) {
  return text.length <= 45 ? 'huge' : text.length <= 60 ? 'large' : 'medium'
}

interface OptionsProps {
  question: Question
  revealed: boolean
  picked: string | null
  onPick: (optionId: string) => void
}

function Options({ question: q, revealed, picked, onPick }: OptionsProps) {
  const t = useTexts()
  const isTruth = q.type === 'TRUE_FALSE'
  const longest = Math.max(...q.options.map((o) => o.text.length))
  const size = isTruth ? 'truth' : longest > 40 ? 'long' : longest > 20 ? 'medium' : 'short'
  return (
    <div className={`options ${size}`}>
      {q.options.map((o, i) => {
        const right = revealed && o.id === q.correctOptionId
        return (
          <button key={o.id} className={right ? 'right' : revealed ? 'faded' : ''} disabled={revealed} onClick={() => onPick(o.id)}>
            {isTruth ? <Icon name={o.id === 'true' ? 'check' : 'cross'} /> : <span className="letter">{'ABCD'[i]}</span>}
            <span className="option-text">{o.text}</span>
            {right && <span className="visually-hidden">{t.correct}</span>}
            {right && !isTruth && <Icon name="check" />}
            {revealed && !right && o.id === picked && <span className="chosen">{t.chosen}</span>}
          </button>
        )
      })}
    </div>
  )
}

const TICKS = Array.from({ length: 41 }, (_, i) => 24 + i * 42)

/** A ruler with everyone's guesses on it, and only the right one left once the answer is shown. */
function Closest({ question: q, revealed }: { question: Question; revealed: boolean }) {
  const t = useTexts()
  return (
    <>
      {revealed ? <p className="big-answer">{answerText(q)}</p> : <p>{t.closestHelp}</p>}
      {!q.music && (
        <svg className="ruler" aria-hidden="true" viewBox="0 0 1728 250">
          <rect y="162" width="1728" height="88" rx="18" fill="#C98A00" />
          <rect y="150" width="1728" height="86" rx="18" fill="#FFFFFF" />
          {TICKS.map((x, i) => (
            <path key={x} d={`M${x} 150v${i % 5 === 0 ? 66 : 36}`} stroke="#1B1730" strokeWidth={i % 5 === 0 ? 9 : 5} />
          ))}
          {revealed ? (
            <>
              <path d="M1074 0h144v84l-72 58-72-58z" fill="#C9341E" />
              <path d="M1114 48l22 22 42-44" fill="none" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
            </>
          ) : (
            [[234, '#2340D9'], [654, '#006D77'], [1074, '#C9341E'], [1410, '#1B1730']].map(([x, colour]) => (
              <g key={x} transform={`translate(${x} 0)`}>
                <path d="M0 0h144v84l-72 58-72-58z" fill={String(colour)} />
                <text x="72" y="72" textAnchor="middle" fontSize="76" fontWeight="800" fill="#FFFFFF">?</text>
              </g>
            ))
          )}
        </svg>
      )}
    </>
  )
}

const RING = 2 * Math.PI * 286

/** A record with the seconds left in the middle, and a ring that shrinks as they go. */
function Disc({ left, total }: { left: number | null; total: number }) {
  const seconds = left ?? total
  return (
    <svg className="disc" aria-hidden="true" viewBox="0 0 600 600">
      <circle cx="300" cy="300" r="272" fill="#1B1730" />
      {[150, 175, 200, 225, 250].map((r) => <circle key={r} cx="300" cy="300" r={r} fill="none" stroke="#3B3458" strokeWidth="3" />)}
      <path d="M300 300L395 70A249 249 0 0 1 500 152Z" fill="#4A426C" opacity=".6" />
      <circle
        cx="300" cy="300" r="286" fill="none" stroke="#C9341E" strokeWidth="20" transform="rotate(-90 300 300)"
        strokeDasharray={RING} strokeDashoffset={RING * (1 - seconds / total)}
      />
      <circle cx="300" cy="300" r="122" fill="#FFC629" />
      <text x="300" y="342" textAnchor="middle" fontSize="124" fontWeight="800" fill="#1B1730">{seconds}</text>
    </svg>
  )
}
