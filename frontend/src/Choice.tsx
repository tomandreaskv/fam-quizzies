import type { ReactNode } from 'react'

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

export function MultiChoice<T extends string>({ label, values, options, onChange, children }: Shared<T> & {
  values: T[]
  onChange: (values: T[]) => void
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="pills">
        {options.map((o) => {
          const on = values.includes(o.value)
          return (
            <label key={o.value} className="pill">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
              />
              {o.text}
            </label>
          )
        })}
        {children}
      </div>
    </fieldset>
  )
}
