import { useEffect, useRef, useState } from 'react'
import { api, type Guests } from './api'
import { MultiChoice } from './Choice'
import { useTexts } from './texts'

/** Who is there. The same people can be chosen again with one press. */
export function GuestPicker({ label, guests, disabled = false, onChange }: {
  label: string
  guests: string[]
  disabled?: boolean
  onChange: (guests: string[]) => void
}) {
  const t = useTexts()
  const [known, setKnown] = useState<Guests>({ names: [], groups: [] })
  const [name, setName] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const addedOne = useRef(false)

  useEffect(() => {
    // Names can still be written if this fails.
    api.guests().then(setKnown, () => {})
  }, [])

  // The field is turned off while a name is saved. Then the next one can be written at once.
  useEffect(() => {
    if (disabled || !addedOne.current) return
    addedOne.current = false
    input.current?.focus()
  }, [disabled])

  const all = [...new Set([...known.names, ...guests])]

  function add() {
    const written = name.trim()
    if (!written) return
    const same = all.find((other) => other.toLowerCase() === written.toLowerCase()) ?? written
    onChange([...new Set([...guests, same])])
    setKnown((k) => ({ ...k, names: [...new Set([...k.names, same])] }))
    setName('')
  }

  return (
    <fieldset className="guests" disabled={disabled}>
      {guests.length === 0 && known.groups.length > 0 && (
        <div className="row">
          {known.groups.map((group) => (
            <button key={group.title + group.guests.join()} type="button" title={group.guests.join(', ')} onClick={() => onChange(group.guests)}>
              {t.guests.sameAs(group.title, group.guests.length)}
            </button>
          ))}
        </div>
      )}
      <MultiChoice label={label} values={guests} options={all.map((value) => ({ value, text: value }))} onChange={onChange}>
        <span className="own-category">
          <input
            ref={input}
            aria-label={t.guests.add}
            placeholder={t.guests.add}
            maxLength={40}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            // A name that was typed but not added yet counts too.
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              addedOne.current = true
              add()
            }}
          />
          <button type="button" disabled={!name.trim()} onClick={add}>{t.add}</button>
        </span>
      </MultiChoice>
    </fieldset>
  )
}
