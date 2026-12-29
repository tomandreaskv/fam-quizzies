import { useEffect, useState } from 'react'

const PREFIX = 'kept:'

// Only a reload goes on where it was. When the page is opened anew, such as from the address bar, nothing has closed the
// old screens, and what they left would show up in the next quiz.
const [opened] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
if (opened?.type === 'navigate') {
  Object.keys(sessionStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => sessionStorage.removeItem(key))
}

/**
 * State that survives a reload in the middle of the quiz. It is forgotten when the part of the screen it belongs to
 * closes, which does not happen in a reload. `name` must be different for each question or step it is used for.
 */
export function useKept<T>(name: string, initial: T | (() => T)) {
  const key = `${PREFIX}${name}`
  const [value, setValue] = useState<T>(() => {
    const kept = sessionStorage.getItem(key)
    return kept !== null ? JSON.parse(kept) : initial instanceof Function ? initial() : initial
  })
  useEffect(() => sessionStorage.setItem(key, JSON.stringify(value)), [key, value])
  useEffect(() => () => sessionStorage.removeItem(key), [key])
  return [value, setValue] as const
}
