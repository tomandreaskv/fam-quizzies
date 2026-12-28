interface Props<T extends string | number> {
  label: string
  value: T
  options: { value: T; text: string }[]
  onChange: (value: T) => void
}

/** A row of radio buttons drawn as one bar. */
export function Choice<T extends string | number>({ label, value, options, onChange }: Props<T>) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'on' : ''}>
            <input type="radio" name={label} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.text}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface MultiProps<T extends string> {
  label: string
  values: T[]
  options: { value: T; text: string }[]
  onChange: (values: T[]) => void
}

/** Like Choice, but with checkboxes. */
export function MultiChoice<T extends string>({ label, values, options, onChange }: MultiProps<T>) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => {
          const on = values.includes(o.value)
          return (
            <label key={o.value} className={on ? 'on' : ''}>
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
              />
              {o.text}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
