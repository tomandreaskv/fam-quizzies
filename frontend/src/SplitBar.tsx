import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Stock } from './api'
import { Icon } from './kind'
import { Reorder } from './Reorder'
import { change, moveBorder, type Split } from './split'
import { categoryName, useTexts } from './texts'

interface Props {
  categories: string[]
  /** The same colour for a category wherever it is moved. */
  colourOf: (category: string) => string
  split: Split
  /** Null when stored questions are not used. */
  stock: Stock | null
  onChange: (split: Split) => void
  /** The categories in the order they will be played. */
  onOrder: (categories: string[]) => void
  /** Left out when the questions are divided evenly already. */
  onEven?: () => void
}

/**
 * Lets the quizmaster choose how many questions each category gets, by dragging the borders in a bar or one at a time, and
 * the order of the categories.
 */
export function SplitBar({ categories, colourOf, split, stock, onChange, onOrder, onEven }: Props) {
  const t = useTexts()
  const bar = useRef<HTMLDivElement>(null)
  const names = categories.map((c) => categoryName(t, c))
  const colours = categories.map((c) => `kind-${colourOf(c)}`)
  const count = split.reduce((sum, n) => sum + n, 0)
  const before = (border: number) => split.slice(0, border + 1).reduce((sum, n) => sum + n, 0)
  const move = (border: number, to: number) => {
    const next = moveBorder(split, border, to)
    if (next.some((n, i) => n !== split[i])) onChange(next)
  }

  function drag(border: number, e: PointerEvent) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const { left, width } = bar.current!.getBoundingClientRect()
    move(border, Math.round(((e.clientX - left) / width) * count))
  }

  function press(border: number, e: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]
    const to = by ? before(border) + by : e.key === 'Home' ? 0 : e.key === 'End' ? count : null
    if (to === null) return
    e.preventDefault()
    move(border, to)
  }

  return (
    <fieldset>
      <legend>{t.split.title}</legend>
      <div className="split-form">
        <p className="soft">{t.split.help}</p>
        <div className="split-bar" ref={bar}>
          {split.map((n, i) => <div key={categories[i]} className={`split-part ${colours[i]}`} style={{ flexGrow: n }} aria-hidden="true">{n}</div>)}
          {split.slice(1).map((_, i) => (
            <div
              key={categories[i]}
              className="split-border"
              style={{ left: `${(before(i) / count) * 100}%` }}
              role="slider"
              tabIndex={0}
              aria-label={t.split.border(names[i], names[i + 1])}
              aria-valuemin={i + 1}
              aria-valuemax={count - (split.length - 1 - i)}
              aria-valuenow={before(i)}
              aria-valuetext={`${names[i]} ${split[i]}, ${names[i + 1]} ${split[i + 1]}`}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => drag(i, e)}
              onKeyDown={(e) => press(i, e)}
            />
          ))}
        </div>
        <Reorder
          items={categories.map((category, i) => {
            const available = stock?.categories.find((c) => c.category === category)?.available
            return {
              id: category,
              name: names[i],
              mark: <span className={`split-colour ${colours[i]}`} />,
              note: available !== undefined && available < split[i] && <small className="soft">{t.split.stored(available)}</small>,
              children: (
                <div className="stepper">
                  <button type="button" aria-label={t.split.fewer(names[i])} disabled={split[i] <= 1} onClick={() => onChange(change(split, i, -1))}><Icon name="minus" /></button>
                  <strong>{split[i]}</strong>
                  <button type="button" aria-label={t.split.more(names[i])} disabled={split[i] > count - split.length} onClick={() => onChange(change(split, i, 1))}><Icon name="plus" /></button>
                </div>
              ),
            }
          })}
          onOrder={onOrder}
        />
        {onEven && <div><button type="button" onClick={onEven}>{t.split.even}</button></div>}
      </div>
    </fieldset>
  )
}
