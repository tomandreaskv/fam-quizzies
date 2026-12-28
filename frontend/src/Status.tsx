import type { Problem } from './api'
import { useTexts } from './texts'

export function Status({ busy, problem }: { busy: string | null; problem: Problem | null }) {
  const t = useTexts()
  return (
    <>
      {busy && <p className="status" role="status">{busy}</p>}
      {problem && <p className="error" role="alert">{t.problem[problem]}</p>}
    </>
  )
}
