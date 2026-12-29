import type { ReactNode } from 'react'
import { AnswerTimeControls } from './AnswerClock'
import { answerText } from './answer'
import type { Player, Question } from './api'
import { Icon, KindLabel } from './kind'
import { questionParts } from './questionParts'
import { QuestionText } from './QuestionText'
import { forGuests, type SceneSong, type Surroundings } from './scene'
import { songProblem, useTexts } from './texts'
import { OnTv } from './tvLink'
import { useAnswerTime } from './useAnswerTime'
import { useClip } from './useClip'
import { useKept } from './useKept'

interface RoundProps {
  question: Question
  player: Player | null
  clipSeconds: number
  /** How long the teams have to write the answer, or 0 for no countdown. */
  answerSeconds?: number
  /**
   * For a quiz with answer sheets. First the question is asked without a way to see the answer, and later the answer
   * is shown at once.
   */
  sheet?: 'ask' | 'answer'
  /** The teams answer aloud, so nothing on the screen asks them to write. */
  aloud?: boolean
  onReveal?: () => void
  /** What is around the question in the TV window. */
  tv: Surroundings
  /** Shown beside the kind of question. */
  extra?: ReactNode
  previous: ReactNode
  next: ReactNode
}

export function Round({ question: q, player, clipSeconds, answerSeconds = 0, sheet, aloud = false, onReveal, tv, extra, previous, next }: RoundProps) {
  const t = useTexts()
  const [revealed, setRevealed] = useKept(`revealed-${sheet}-${q.id}`, sheet === 'answer')
  const [picked, setPicked] = useKept<string | null>(`picked-${sheet}-${q.id}`, null)
  const clip = useClip(q, player, clipSeconds)
  const time = useAnswerTime({
    name: q.id,
    seconds: answerSeconds,
    asking: !revealed && !aloud,
    song: q.music && { running: clip.starting || clip.running, ended: clip.left === 0 },
  })
  const reveal = () => {
    setRevealed(true)
    onReveal?.()
  }

  const message =
    clip.problem ? songProblem(t, clip.problem)
    : clip.starting ? t.startingSong
    : clip.running ? t.listen
    : clip.left === 0 ? (player ? t.songOver : t.stopPhone)
    : player ? t.readyFile : t.readyPhone

  return (
    <div className="round">
      <OnTv
        scene={{ kind: 'question', ...tv, question: forGuests(q, revealed), revealed, picked, aloud, song: q.music && { left: clip.left, total: clipSeconds }, time: time?.clock ?? null }}
        question={q}
      />
      <QuestionView
        question={q}
        revealed={revealed}
        picked={picked}
        aloud={aloud}
        song={q.music && { left: clip.left, total: clipSeconds }}
        onPick={sheet === 'ask' ? undefined : (o) => { setPicked(o); reveal() }}
        below={
          <div className="clip-controls">
            <button className="clip" disabled={clip.starting} onClick={clip.toggle}>
              {clip.running ? t.cancel : clip.left === 0 ? t.startAgain : player ? t.startSong : t.startCountdown}
            </button>
            {clip.problem && player && <button className="clip" onClick={clip.countOnly}>{t.countOnly}</button>}
            <p role="status">{message}</p>
          </div>
        }
      />
      {player === 'FILE' && q.music && <audio ref={clip.audio} src={`/api/questions/${q.id}/audio`} preload="metadata" />}
      {time && <AnswerTimeControls time={time} />}
      <div className="stage-bottom">
        <div>
          {!aloud && <KindLabel question={q} />}
          {extra}
        </div>
        <div>
          {previous}
          {revealed || sheet === 'ask' ? next : <button className="next" onClick={reveal}>{t.showAnswer}</button>}
        </div>
      </div>
    </div>
  )
}

interface QuestionViewProps {
  question: Question
  revealed: boolean
  picked: string | null
  aloud: boolean
  song: SceneSong | null
  /** Left out where nobody can press the options. */
  onPick?: (optionId: string) => void
  /** Under a song, until the answer is shown. */
  below: ReactNode
}

/** The question itself, which looks the same in the TV window as where the quizmaster is. */
export function QuestionView({ question: q, revealed, picked, aloud, song, onPick, below }: QuestionViewProps) {
  const heading = <h1 className={revealed ? 'small' : textSize(q)}><QuestionText question={q} /></h1>
  const answer = (
    <>
      {q.type === 'CLOSEST_NUMBER' ? (
        <Closest question={q} revealed={revealed} />
      ) : q.type === 'WRITTEN' ? (
        <Written question={q} revealed={revealed} aloud={aloud} />
      ) : (
        <Options question={q} revealed={revealed} picked={picked} onPick={onPick} />
      )}
      {revealed && q.explanation && <p className="explanation">{q.explanation}</p>}
    </>
  )
  if (!q.music || !song) return <>{heading}{answer}</>
  return (
    <div className="with-song">
      <Disc left={song.left} total={song.total} />
      <div>
        {heading}
        {answer}
        {revealed ? <p className="song-name">{q.music.artist}, «{q.music.title}»</p> : below}
      </div>
    </div>
  )
}

/** Short questions fill the screen, and long ones still fit. What is told around the question takes some of the room. */
function textSize(q: Question) {
  const { asked } = questionParts(q)
  const alone = asked === q.text.trim()
  return asked.length <= 45 && alone ? 'huge' : asked.length <= 60 ? 'large' : 'medium'
}

interface OptionsProps {
  question: Question
  revealed: boolean
  picked: string | null
  onPick?: (optionId: string) => void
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
          <button key={o.id} className={right ? 'right' : revealed ? 'faded' : ''} disabled={revealed || !onPick} onClick={() => onPick?.(o.id)}>
            {/* With the answer shown, a check mark only means right, and "false" can be right. */}
            {!isTruth ? <span className="letter">{'ABCD'[i]}</span> : !revealed && <Icon name={o.id === 'true' ? 'check' : 'cross'} />}
            <span className="option-text">{o.text}</span>
            {right && <span className="visually-hidden">{t.correct}</span>}
            {right && <Icon name="check" />}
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
              <path d="M1074 0h144v84l-72 58-72-58z" fill="#BE2E19" />
              <path d="M1114 48l22 22 42-44" fill="none" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
            </>
          ) : (
            [[234, '#2340D9'], [654, '#006D77'], [1074, '#BE2E19'], [1410, '#1B1730']].map(([x, colour]) => (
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

/** A blank strip of paper, and then the answer. */
function Written({ question: q, revealed, aloud }: { question: Question; revealed: boolean; aloud: boolean }) {
  const t = useTexts()
  const text = answerText(q)
  if (revealed) return <p className={`big-answer${text.length > 26 ? ' longest' : text.length > 11 ? ' long' : ''}`}>{text}</p>
  if (aloud) return <p>{t.board.answerAloud}</p>
  return (
    <>
      <p>{t.writtenHelp}</p>
      {!q.music && (
        <svg className="paper" aria-hidden="true" viewBox="0 0 1728 330">
          <rect y="70" width="1728" height="260" rx="28" fill="#FFFFFF" />
          <path d="M90 250H1638" stroke="#1B1730" strokeWidth="9" strokeLinecap="round" />
          <path d="M100 215c40-90 80-90 70-20s50 50 80-10 60-20 40 20 60 30 90-10" fill="none" stroke="#2340D9" strokeWidth="13" strokeLinecap="round" />
          <g transform="translate(385 200) rotate(-50) scale(0.78)">
            <path d="M0 0l56-30v60z" fill="#F3D9B1" />
            <path d="M0 0l20-11v22z" fill="#1B1730" />
            <path d="M56-30h190v60H56z" fill="#FFC629" />
            <path d="M246-30h34a10 10 0 0 1 10 10v40a10 10 0 0 1-10 10h-34z" fill="#BE2E19" />
          </g>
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
        cx="300" cy="300" r="286" fill="none" stroke="#BE2E19" strokeWidth="20" transform="rotate(-90 300 300)"
        strokeDasharray={RING} strokeDashoffset={RING * (1 - seconds / total)}
      />
      <circle cx="300" cy="300" r="122" fill="#FFC629" />
      <text x="300" y="342" textAnchor="middle" fontSize="124" fontWeight="800" fill="#1B1730">{seconds}</text>
    </svg>
  )
}
