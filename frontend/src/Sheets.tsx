import { Fragment, useEffect, useState } from 'react'
import { alsoAccepted, answerText, bonusText } from './answer'
import { api, type Bonus, type Question, type Quiz } from './api'
import { Choice } from './Choice'
import { Icon, kindOf } from './kind'
import { byCategory, isByCategory, roundsOf, sheetLayout, splitFinal, type QuizRound } from './rounds'
import { MAX_TEAMS } from './score'
import { Status } from './Status'
import { categoryName, useTexts, type Texts } from './texts'
import { useTask } from './useTask'

/** Loads the quiz with the categories together, so the numbers are the same on the sheets, in the editor and on the TV. */
export async function groupedQuiz(id: string): Promise<Quiz> {
  const quiz = await api.quiz(id)
  const questions = quiz.questions.map((q) => q.question)
  if (isByCategory(questions)) return quiz
  return api.arrange(id, quiz.brief.title, quiz.brief.clipSeconds, byCategory(questions).map((q) => q.id))
}

/** Answer sheets to print, one for each category and team, and the right answers for the quizmaster. */
export function Sheets({ id }: { id: string }) {
  const t = useTexts()
  const { busy, problem, run } = useTask()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [what, setWhat] = useState<'sheets' | 'key'>('sheets')
  const [copies, setCopies] = useState('')

  useEffect(() => {
    run(t.loading, async () => {
      const loaded = await groupedQuiz(id)
      setQuiz(loaded)
      setCopies(String(loaded.game?.teams.length ?? ''))
    })
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!quiz) return <main className="page"><Status busy={busy} problem={problem} /></main>

  const questions = quiz.questions.map((q) => q.question)
  const { main, final } = splitFinal(questions, quiz.twists.allIn)
  const rounds = roundsOf(main)
  const count = /^\d+$/.test(copies) && Number(copies) >= 1 && Number(copies) <= MAX_TEAMS ? Number(copies) : null
  const ready = questions.length > 0 && (what === 'key' || count !== null)
  const copyNumbers = Array.from({ length: what === 'key' ? 1 : (count ?? 1) }, (_, copy) => copy)
  const print = () =>
    run(t.working, async () => {
      if (what === 'sheets') setQuiz(await api.sheetPrinted(id, sheetLayout(questions, quiz.bonuses, quiz.twists.allIn)))
      window.print()
    })

  return (
    <main className="page sheets-page">
      <div className="sheets-intro">
        <h1>{t.sheetsTitle}</h1>
        <p>{t.sheetsHelp}</p>
        <Choice label={t.whatToPrint} value={what} options={[{ value: 'sheets', text: t.sheetsTitle }, { value: 'key', text: t.answerKey }]} onChange={setWhat} />
        {what === 'sheets' && (
          <div className="field">
            <label htmlFor="copies">{t.copies}</label>
            <input id="copies" className="number" type="number" min={1} max={MAX_TEAMS} value={copies} onChange={(e) => setCopies(e.target.value)} />
            <p className="soft">{t.copiesHelp(rounds.length + (final ? 1 : 0), count ?? 0)}{final && ` ${t.keepFinalSheet}`}</p>
          </div>
        )}
        <div className="row">
          <button className="primary big" disabled={!!busy || !ready} onClick={print}>{what === 'key' ? t.printKey : t.printAll}</button>
          <a className="button big" href={`#/quiz/${id}`}>{t.toQuiz}</a>
          <a className="button big" href={`#/quiz/${id}/teams`}>{t.play}</a>
        </div>
        <Status busy={busy} problem={problem} />
      </div>
      {rounds.map((round) => (
        <Fragment key={round.category}>
          {copyNumbers.map((copy) => <Sheet key={copy} round={round} bonuses={quiz.bonuses} isKey={what === 'key'} extraCopy={copy > 0} />)}
        </Fragment>
      ))}
      {final && copyNumbers.map((copy) => <FinalSheet key={copy} question={final} isKey={what === 'key'} extraCopy={copy > 0} />)}
    </main>
  )
}

interface SheetProps {
  round: QuizRound
  bonuses: Bonus[]
  /** Shows the right answers instead of room to write. */
  isKey: boolean
  /** Only on paper. The screen shows one of each. */
  extraCopy: boolean
}

function Sheet({ round, bonuses, isKey, extraCopy }: SheetProps) {
  const t = useTexts()
  const bonusOf = (q: Question) => bonuses.find((b) => b.questionId === q.id)
  return (
    <section className={['sheet', isKey ? 'key' : '', extraCopy ? 'extra-copy' : ''].join(' ')}>
      <header className={`kind-${kindOf(round.questions[0].question)}`}>
        <Icon name={kindOf(round.questions[0].question)} />
        <h2>{categoryName(t, round.category)}</h2>
        {isKey ? <p>{t.answerKey}</p> : <p className="sheet-name">{t.sheetName}</p>}
      </header>
      <ol>
        {round.questions.map(({ question: q, number }) => (
          <li key={q.id}>
            <strong className={`sheet-number kind-${kindOf(q)}`}>{number}</strong>
            {isKey ? (
              <div>
                <strong>{keyText(q)}</strong>
                {q.type === 'CLOSEST_NUMBER' && ` (${t.type.CLOSEST_NUMBER.toLowerCase()})`}
                {alsoAccepted(t, q) && ` (${alsoAccepted(t, q)})`}
                <span className="soft"> {q.text}</span>
                {bonusOf(q) && <BonusKey bonus={bonusOf(q)!} />}
              </div>
            ) : (
              <div className="answer-field">
                <Field question={q} t={t} />
                {/* On every line, so it does not give away where the bonuses are. */}
                {bonuses.length > 0 && <span className="write extra">{t.sheetExtra}<i /></span>}
              </div>
            )}
          </li>
        ))}
      </ol>
      {!isKey && (
        <footer>
          <p>{bonuses.length > 0 && t.sheetExtraHelp}</p>
          <p className="sheet-points">{t.sheetPoints}</p>
        </footer>
      )}
    </section>
  )
}

/** The bet and the answer to the last question. The category is left out, since it is a surprise. */
function FinalSheet({ question, isKey, extraCopy }: { question: Question; isKey: boolean; extraCopy: boolean }) {
  const t = useTexts()
  const accepted = alsoAccepted(t, question)
  return (
    <section className={['sheet', isKey ? 'key' : '', extraCopy ? 'extra-copy' : ''].join(' ')}>
      <header className="kind-final">
        <h2>{t.allIn}</h2>
        {isKey ? <p>{t.answerKey}</p> : <p className="sheet-name">{t.sheetName}</p>}
      </header>
      <ol>
        {isKey ? (
          <li><div><strong>{keyText(question)}</strong>{accepted && ` (${accepted})`}<span className="soft"> {question.text}</span></div></li>
        ) : (
          <>
            <li><div className="answer-field"><span className="write">{t.bet}:<i />{t.points}</span></div></li>
            <li><div className="answer-field"><Field question={question} t={t} /></div></li>
          </>
        )}
      </ol>
    </section>
  )
}

function BonusKey({ bonus }: { bonus: Bonus }) {
  const t = useTexts()
  const accepted = alsoAccepted(t, { written: bonus.answer })
  return (
    <div>
      {bonusText(t, bonus, false)} <strong>{bonus.answer?.text}</strong>
      {accepted && ` (${accepted})`}
    </div>
  )
}

/** With the letter in front, since that is what is circled on the sheet. */
function keyText(q: Question) {
  const letter = q.type === 'MULTIPLE_CHOICE' ? `${'ABCD'[q.options.findIndex((o) => o.id === q.correctOptionId)]}: ` : ''
  return letter + answerText(q)
}

function Field({ question: q, t }: { question: Question; t: Texts }) {
  if (q.type === 'CLOSEST_NUMBER') return <span className="write">{t.sheetNumber}<i />{q.number?.unit}</span>
  if (q.type === 'WRITTEN') return <span className="write wide">{t.sheetAnswerField}<i /></span>
  const choices = q.type === 'TRUE_FALSE' ? [t.isTrue, t.isFalse] : q.options.map((_, i) => 'ABCD'[i])
  return choices.map((choice) => <span key={choice} className="circle">{choice}</span>)
}
