import { useEffect, useState } from 'react'

/**
 * State that survives a reload in the middle of the quiz. It is forgotten when the part of the screen it belongs to
 * closes, which does not happen in a reload. `name` must be different for each question or step it is used for.
 */
export function useKept<T>(name: string, initial: T | (() => T)) {
  const key = `kept:${name}`
  const [value, setValue] = useState<T>(() => {
    const kept = sessionStorage.getItem(key)
    return kept !== null ? JSON.parse(kept) : initial instanceof Function ? initial() : initial
  })
  useEffect(() => sessionStorage.setItem(key, JSON.stringify(value)), [key, value])
  useEffect(() => () => sessionStorage.removeItem(key), [key])
  return [value, setValue] as const
}
