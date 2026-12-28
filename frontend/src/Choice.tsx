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
