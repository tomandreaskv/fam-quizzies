import { useEffect, useRef, useState } from 'react'
import { api, type Question, type Quiz } from './api'
import { useTexts } from './texts'
import { useTask } from './useTask'

/** Saves comments in the background, one at a time, so the quizmaster can go on at once. */
export function useComments(id: string, onSaved: (quiz: Quiz) => void) {
  const { problem, run } = useTask()
  const latest = useRef<Promise<unknown>>(Promise.resolve())

  function save(questionId: string, comment: string) {
    const request = latest.current.catch(() => {}).then(() => api.comment(id, questionId, comment))
    latest.current = request
    run('', async () => onSaved(await request))
  }

  /** `saved` waits for the last comment, and fails if it could not be saved. */
  return { save, saved: () => latest.current, problem }
}

interface Props {
  question: Question
  /** The number of the question in the quiz. */
  position: number
  comment: string
  disabled?: boolean
  onSave: (comment: string) => void
}

export function CommentBox({ question, position, comment, disabled, onSave }: Props) {
  const t = useTexts()
  const [text, setText] = useState(comment)
  useEffect(() => setText(comment), [comment])
  const inputId = `comment-${question.id}`

  function add(remark: string) {
    const longer = [text.trim(), remark].filter(Boolean).join(' ')
    setText(longer)
    onSave(longer)
  }

  return (
    <div className="comment">
      <label htmlFor={inputId}>{t.commentLabel(position)}</label>
      <textarea
        id={inputId}
        rows={3}
        maxLength={500}
        value={text}
        placeholder={t.commentExample}
        disabled={disabled}
        aria-describedby={`${inputId}-help`}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== comment && onSave(text.trim())}
      />
      <div className="remarks">
        {t.remarks.map((remark) => (
          <button key={remark} disabled={disabled || text.includes(remark)} onClick={() => add(remark)}>{remark.replace('.', '')}</button>
        ))}
      </div>
      <p id={`${inputId}-help`} className="soft">{question.personal ? t.commentPrivate : t.commentSent}</p>
    </div>
  )
}
