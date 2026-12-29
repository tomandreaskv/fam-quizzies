import { INTERLUDES, WHEEL_FIELDS, type Twists } from './api'
import { MultiChoice } from './Choice'
import { Icon } from './kind'
import { Status } from './Status'
import { categoryName, useTexts } from './texts'
import type { TaskStatus } from './useTask'

const MAX_DARES = 20

/** The fun extras the quizmaster can turn on for a quiz. */
export function TwistSettings({ twists, hasStandings, board, categories, disabled, status, onChange }: {
  twists: Twists
  /** False when no answers come before the end. Then there is no team in last place, and nothing can come in between. */
  hasStandings: boolean
  /** Where the Jeopardy board is made, whether it is, and how many squares are too like a question in the quiz. */
  board: { link: string; made: boolean; alike: number }
  /** The ones something can come after. */
  categories: string[]
  disabled: boolean
  status: TaskStatus
  onChange: (twists: Twists) => void
}) {
  const t = useTexts()
  const breaks = hasStandings ? categories : []
  const kindAfter = (category: string) => twists.interludes.find((i) => i.afterCategory === category)?.kind ?? ''
  const dares = twists.dares.length > 0 ? twists.dares : t.dareExamples
  /** Without any, the suggestions come back. */
  const saveDares = (changed: string[]) => onChange({ ...twists, dares: changed.map((dare) => dare.trim()).filter((dare) => dare !== '') })
  function choose(category: string, value: string) {
    const kind = INTERLUDES.find((k) => k === value)
    const others = twists.interludes.filter((i) => i.afterCategory !== category)
    onChange({ ...twists, interludes: kind ? [...others, { afterCategory: category, kind }] : others })
  }
  return (
    <section className="page twists">
      <h2>{t.twistsTitle}</h2>
      <p>{t.twistsHelp}</p>
      <fieldset disabled={disabled}>
        <h3>{t.interludes}</h3>
        <p className="soft">{!hasStandings ? t.interludesNeedStandings : categories.length > 0 ? t.interludesHelp : t.noBreaks}</p>
        <div className="interludes">
          {breaks.map((category) => (
            <label key={category}>
              {t.after(categoryName(t, category))}
              <select value={kindAfter(category)} onChange={(e) => choose(category, e.target.value)}>
                <option value="">{t.noInterlude}</option>
                {INTERLUDES.map((kind) => <option key={kind} value={kind}>{t.interlude[kind]}</option>)}
              </select>
            </label>
          ))}
        </div>
        {breaks.some((category) => kindAfter(category) === 'BOARD') && (
          <p className="row board-link">
            {!board.made && <strong>{t.board.notMade}</strong>}
            {board.alike > 0 && <strong className="heard">{t.board.alike(board.alike)}</strong>}
            <a className="button" href={board.link}>{board.made ? t.board.editLink : t.board.makeLink}</a>
          </p>
        )}
        {breaks.some((category) => kindAfter(category) === 'WHEEL') && (
          <div className="wheel-settings">
            <MultiChoice
              label={t.wheelFields}
              values={twists.wheelFields}
              options={WHEEL_FIELDS.map((value) => ({ value, text: t.wheelField[value] }))}
              onChange={(wheelFields) => wheelFields.length > 0 && onChange({ ...twists, wheelFields })}
            />
            {twists.wheelFields.includes('DARE') && (
              <div>
                <h3>{t.daresTitle}</h3>
                <p className="soft">{t.daresHelp}</p>
                <ul className="dares">
                  {dares.map((dare, i) => (
                    <li key={`${i} ${dare}`}>
                      <input aria-label={t.dareNumber(i + 1)} maxLength={100} defaultValue={dare} onBlur={(e) => e.target.value.trim() !== dare && saveDares(dares.with(i, e.target.value))} />
                      <button type="button" aria-label={t.removeDare(dare)} title={t.removeDare(dare)} onClick={() => saveDares(dares.filter((_, other) => other !== i))}><Icon name="cross" /></button>
                    </li>
                  ))}
                  {dares.length < MAX_DARES && (
                    <li key={`new ${dares.length}`}>
                      <input aria-label={t.newDare} placeholder={t.newDare} maxLength={100} onBlur={(e) => e.target.value.trim() && saveDares([...dares, e.target.value])} />
                    </li>
                  )}
                </ul>
                {twists.dares.length > 0 && <button type="button" className="link" onClick={() => saveDares([])}>{t.suggestedDares}</button>}
              </div>
            )}
          </div>
        )}
        <h3>{t.ending}</h3>
        <label className="pill">
          <input type="checkbox" checked={twists.allIn} onChange={() => onChange({ ...twists, allIn: !twists.allIn })} />
          {t.allIn}
        </label>
        <p className="soft">{t.allInHelp}</p>
      </fieldset>
      <Status {...status} />
    </section>
  )
}
