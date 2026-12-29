import { useEffect, useState } from 'react'
import { AI_WORK, api, type AiCosts } from './api'
import { dollars, forecast, perNewQuestion, perQuiz } from './cost'
import { Status } from './Status'
import { useLanguage, useTexts } from './texts'
import { useTask } from './useTask'

/** What the AI has cost, and what it would cost to make quizzes for others. */
export function Costs() {
  const t = useTexts()
  const language = useLanguage()
  const { busy, problem, run } = useTask()
  const [costs, setCosts] = useState<AiCosts | null>(null)

  useEffect(() => {
    run(t.loading, async () => setCosts(await api.aiCosts()))
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const show = (amount: number | null) => (amount === null ? '–' : dollars(amount, language))
  const counted = AI_WORK.reduce((sum, work) => sum + (costs?.work[work] ?? 0), 0)

  const percent = (share: number) => (share < 0.01 ? '< 1 %' : `${Math.round(share * 100)} %`)

  return (
    <main>
      <section className="band kind-closest">
        <div>
          <h1>{t.costs.title}</h1>
          <p>{t.costs.intro}</p>
          <a className="button" href="#/">{t.back}</a>
          <Status busy={busy} problem={problem} />
        </div>
      </section>
      {costs && (
        <section className="page costs">
          {costs.total === 0 ? <p>{t.costs.none}</p> : (
            <>
              <dl className="cost-figures">
                <div><dt>{t.costs.total}</dt><dd>{show(costs.total)}</dd></div>
                <div><dt>{t.costs.perQuiz}</dt><dd>{show(perQuiz(costs))}</dd></div>
                <div><dt>{t.costs.perQuestion}</dt><dd>{show(perNewQuestion(costs))}</dd></div>
              </dl>
              {costs.withoutPrice > 0 && <p className="soft">{t.costs.withoutPrice(costs.withoutPrice)}</p>}
              {costs.quizzes.length + costs.deletedCount > 0 && (
                <table>
                  <caption>{t.costs.quizzes}</caption>
                  <tbody>
                    {costs.quizzes.map((quiz) => (
                      <tr key={quiz.id}>
                        <th scope="row">
                          <a href={`#/quiz/${quiz.id}`}>{quiz.title}</a>
                          <span className="soft">{t.costs.newOf(quiz.newFromAi, quiz.questions)}</span>
                        </th>
                        <td>{show(quiz.dollars)}</td>
                      </tr>
                    ))}
                    {costs.deletedCount > 0 && <tr><th scope="row">{t.costs.deleted(costs.deletedCount)}</th><td>{show(costs.deleted)}</td></tr>}
                  </tbody>
                </table>
              )}
              {counted > 0 && (
                <table>
                  <caption>{t.costs.spentOn}</caption>
                  <tbody>
                    {AI_WORK.filter((work) => costs.work[work]).map((work) => (
                      <tr key={work}>
                        <th scope="row">{t.costs.work[work]}</th>
                        <td>{percent(costs.work[work]! / counted)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
          <Calculator questionCost={perNewQuestion(costs)} />
        </section>
      )}
    </main>
  )
}

/** Starts with what a new question really has cost here, if that is known. */
function Calculator({ questionCost }: { questionCost: number | null }) {
  const t = useTexts()
  const language = useLanguage()
  const [plan, setPlan] = useState({ quizzes: '100', newQuestions: '20', questionCost: questionCost?.toFixed(3) ?? '', price: '5' })
  const number = (text: string) => (text === '' ? NaN : Number(text))
  const result = forecast({
    quizzes: number(plan.quizzes), newQuestions: number(plan.newQuestions), questionCost: number(plan.questionCost), price: number(plan.price),
  })
  const field = (name: keyof typeof plan, step: string) => (
    <div className="field">
      <label htmlFor={`cost-${name}`}>{t.costs.plan[name]}</label>
      <input id={`cost-${name}`} className="number" type="number" min="0" step={step} value={plan[name]} onChange={(e) => setPlan({ ...plan, [name]: e.target.value })} />
    </div>
  )
  return (
    <section className="calculator">
      <h2>{t.costs.calculator}</h2>
      <p>{t.costs.calculatorHelp}</p>
      <div className="cost-fields">
        {field('quizzes', '1')}
        {field('newQuestions', '1')}
        {field('questionCost', 'any')}
        {field('price', 'any')}
      </div>
      <div role="status">
        {result ? (
          <dl className="cost-figures">
            <div><dt>{t.costs.costPerQuiz}</dt><dd>{dollars(result.costPerQuiz, language)}</dd></div>
            <div><dt>{t.costs.costPerMonth}</dt><dd>{dollars(result.costPerMonth, language)}</dd></div>
            <div><dt>{t.costs.leftPerMonth}</dt><dd>{dollars(result.leftPerMonth, language)}</dd></div>
          </dl>
        ) : <p>{t.costs.missing}</p>}
      </div>
      <p className="soft">{t.costs.notIncluded}</p>
    </section>
  )
}
