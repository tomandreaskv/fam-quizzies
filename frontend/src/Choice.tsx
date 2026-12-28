import type { ReactNode } from 'react'
import { Icon } from './kind'
import { useTexts } from './texts'

interface Shared<T extends string> {
  label: string
  options: { value: T; text: string }[]
  /** Shown after the options. */
  children?: ReactNode
}

export function Choice<T extends string>({ label, value, options, onChange, children }: Shared<T> & {
  value: T
  onChange: (value: T) => void
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="pills">
        {options.map((o) => (
          <label key={o.value} className="pill">
            <input type="radio" name={label} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.text}
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  )
}

export function MultiChoice<T extends string>({ label, values, options, onChange, children }: Omit<Shared<T>, 'options'> & {
  values: T[]
  /** An option with `onRemove` gets a button that takes it off the list. */
  options: { value: T; text: string; onRemove?: () => void }[]
  onChange: (values: T[]) => void
}) {
  const t = useTexts()
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="pills">
        {options.map((o) => {
          const on = values.includes(o.value)
          const pill = (
            <label key={o.value} className="pill">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
              />
              {o.text}
            </label>
          )
          if (!o.onRemove) return pill
          return (
            <span key={o.value} className="removable">
              {pill}
              <button type="button" aria-label={t.removeCategory(o.text)} title={t.removeCategory(o.text)} onClick={o.onRemove}>
                <Icon name="cross" />
              </button>
            </span>
          )
        })}
        {children}
      </div>
    </fieldset>
  )
}
