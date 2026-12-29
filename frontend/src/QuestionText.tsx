import type { Question } from './api'
import { questionParts } from './questionParts'

/** The question in bold, and what is told around it lighter and with some air between, so it is quick to see what is asked. */
export function QuestionText({ question }: { question: Pick<Question, 'text' | 'type'> }) {
  const { before, asked, after } = questionParts(question)
  if (!before && !after) return question.text
  return (
    <>
      {before && <span className="told">{before} </span>}
      <span className="asked">{asked}</span>
      {after && <span className="told"> {after}</span>}
    </>
  )
}
