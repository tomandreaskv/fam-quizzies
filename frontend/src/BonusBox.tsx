import { useEffect, useRef, useState } from 'react'
import { alsoAccepted, Sources } from './answer'
import { api, type AiJob, type Bonus, type Question, type Quiz } from './api'
import { Status } from './Status'
import { useTexts } from './texts'
import { useTask } from './useTask'

interface Props {
  quizId: string
  question: Question
  bonus: Bonus
  /** The AI at work on this bonus, if it has been asked. */
  job?: AiJob
  onChange: (quiz: Quiz) => void
}

/** What gives an extra point. The quizmaster writes it, or only an idea that the AI makes a question of and checks. */
export function BonusBox({ quizId, question, bonus, job, onChange }: Props) {
  const t = useTexts()
  const { problem, run } = useTask()
  const saved = bonus.answer?.text ?? ''
  const [text, setText] = useState(bonus.text)
  const [answer, setAnswer] = useState(saved)
  useEffect(() => setText(bonus.text), [bonus.text])
  useEffect(() => setAnswer(saved), [saved])
  /** Requests go one at a time, so the AI never starts from an idea that is not saved yet. */
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const send = (request: () => Promise<Quiz>) => {
    const sent = queue.current.catch(() => {}).then(request)
    queue.current = sent
    run('', async () => onChange(await sent))
  }

  const writing = job?.running ?? false
  const save = () => {
    if (text.trim() !== bonus.text || answer.trim() !== saved) send(() => api.saveBonus(quizId, question.id, text.trim(), answer.trim()))
  }
  const inputId = `bonus-${question.id}`
  const proposal = bonus.proposal

  return (
    <div className="question-note bonus-text">
      <label htmlFor={inputId}>{t.bonusFor}</label>
      <input
        id={inputId}
        maxLength={120}
        placeholder={question.music ? t.bonusExampleSong : t.bonusExample}
        value={text}
        disabled={writing}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
      />
      <label htmlFor={`${inputId}-answer`}>{t.bonusAnswer}</label>
      <input id={`${inputId}-answer`} maxLength={200} value={answer} disabled={writing} onChange={(e) => setAnswer(e.target.value)} onBlur={save} />
      {bonus.sources.length > 0 && <p className="soft"><Accepted written={bonus.answer} /><Sources urls={bonus.sources} /></p>}
      {proposal ? (
        <div className="bonus-proposal">
          <p className="soft">{t.proposal}</p>
          <p><strong>{proposal.text}</strong></p>
          <p>{t.answer}: <strong>{proposal.written?.text}</strong>. {proposal.explanation}</p>
          <p className="soft"><Accepted written={proposal.written} /><Sources urls={proposal.audit.sources} /></p>
          <div className="row">
            <button className="primary" onClick={() => send(() => api.acceptBonus(quizId, question.id))}>{t.useProposal}</button>
            <button onClick={() => send(() => api.refuseBonus(quizId, question.id))}>{t.keepMine}</button>
          </div>
        </div>
      ) : !question.personal && (
        <div className="row">
          <button disabled={writing} onClick={() => send(() => api.writeBonus(quizId, question.id))}>{t.writeBonus}</button>
          {writing && <p role="status">{t.writingBonus}</p>}
        </div>
      )}
      {!writing && bonus.failed && <p className="error" role="alert">{t.bonusFailed}</p>}
      <Status busy={null} problem={problem ?? (writing ? null : (job?.problem ?? null))} />
      <p className="soft">{question.personal ? t.familyPrivacy : t.bonusPrivacy} {t.bonusHelp}</p>
    </div>
  )
}

function Accepted({ written }: Pick<Question, 'written'>) {
  const text = alsoAccepted(useTexts(), { written })
  return text && `${text}. `
}
