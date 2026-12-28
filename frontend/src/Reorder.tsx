import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Icon } from './kind'
import { useTexts } from './texts'

interface Item {
  id: string
  name: string
  /** Beside the name. This is not a place to drag from. */
  children?: ReactNode
  /** Before the name. */
  mark?: ReactNode
  /** Under the name. */
  note?: ReactNode
}

interface Props {
  items: Item[]
  disabled?: boolean
  /** Gets every id in the new order. */
  onOrder: (ids: string[]) => void
}

/**
 * A list where each row can be moved by holding its name and dragging it, or with the arrow keys on its handle. While a
 * row is dragged only the look changes, because moving it in the page would let go of it.
 */
export function Reorder({ items, disabled = false, onOrder }: Props) {
  const t = useTexts()
  const ids = items.map((item) => item.id)
  const list = useRef<HTMLOListElement>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  /** Shown until the new order comes back from whoever keeps it. */
  const [shown, setShown] = useState<string[] | null>(null)
  const [moved, setMoved] = useState<string | null>(null)
  const refocus = useRef<string | null>(null)
  const order = shown ?? ids

  useEffect(() => {
    if (!disabled) setShown(null)
    // The row that was moved with the keys loses the focus when the page puts it in its new place.
    if (refocus.current) list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(refocus.current)}"] .handle`)?.focus()
    refocus.current = null
  }, [ids.join('\n'), disabled])

  function finish(id: string, next: string[]) {
    setDragged(null)
    if (next.every((other, i) => other === ids[i])) return setShown(null)
    setShown(next)
    setMoved(id)
    onOrder(next)
  }

  function grab(id: string, e: PointerEvent<HTMLElement>) {
    if (disabled || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragged(id)
    setShown(ids)
  }

  function drag(id: string, e: PointerEvent) {
    if (dragged !== id) return
    const others = order.filter((other) => other !== id)
    const above = others.filter((other) => {
      const { top, height } = list.current!.querySelector(`[data-id="${CSS.escape(other)}"]`)!.getBoundingClientRect()
      return top + height / 2 < e.clientY
    }).length
    setShown([...others.slice(0, above), id, ...others.slice(above)])
  }

  function press(id: string, e: KeyboardEvent) {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!by) return
    e.preventDefault()
    const to = ids.indexOf(id) + by
    if (disabled || to < 0 || to >= ids.length) return
    refocus.current = id
    const others = ids.filter((other) => other !== id)
    finish(id, [...others.slice(0, to), id, ...others.slice(to)])
  }

  const movedName = items.find((item) => item.id === moved)?.name
  return (
    <>
      <ol className="reorder" ref={list}>
        {items.map(({ id, name, mark, note, children }) => (
          <li key={id} data-id={id} className={dragged === id ? 'dragged' : ''} style={{ order: order.indexOf(id) }}>
            <div
              className="grip"
              onPointerDown={(e) => grab(id, e)}
              onPointerMove={(e) => drag(id, e)}
              onPointerUp={() => dragged === id && finish(id, order)}
              onPointerCancel={() => { setDragged(null); setShown(null) }}
            >
              <button type="button" className="handle" aria-label={t.order.move(name)} title={t.order.move(name)} aria-disabled={disabled} onKeyDown={(e) => press(id, e)}>
                <Icon name="grip" />
              </button>
              {mark}
              <span className="reorder-name">{name}{note}</span>
            </div>
            {children}
          </li>
        ))}
      </ol>
      <p className="visually-hidden" role="status">{movedName && !dragged && t.order.moved(movedName, order.indexOf(moved!) + 1, ids.length)}</p>
    </>
  )
}
