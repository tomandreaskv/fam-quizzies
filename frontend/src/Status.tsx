import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AiJob, Problem, Question } from './api'
import { Icon } from './kind'
import { useTexts } from './texts'

/** Says what is running, that it is done, or what went wrong. Belongs next to what was changed. */
export function Status({ busy, problem, done = false }: { busy: string | null; problem: Problem | null; done?: boolean }) {
  const t = useTexts()
  return (
    <>
      {busy && <Working>{busy}</Working>}
      {done && <Done>{t.done}</Done>}
      {problem && <ProblemText problem={problem} />}
    </>
  )
}

/** Where the quizmaster can do something about it. */
const PROBLEM_LINKS: Partial<Record<Problem, { text: 'buyCredit' | 'includedCredit' | 'spendLimit' | 'keys'; href: string }[]>> = {
  CREDIT_USED_UP: [
    { text: 'buyCredit', href: 'https://platform.claude.com/spending/billing' },
    { text: 'includedCredit', href: 'https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers' },
  ],
  SPEND_LIMIT: [{ text: 'spendLimit', href: 'https://platform.claude.com/spending/spend-limits' }],
  KEY_REJECTED: [{ text: 'keys', href: 'https://platform.claude.com/settings/keys' }],
}

export function ProblemText({ problem }: { problem: Problem }) {
  const t = useTexts()
  return (
    <div className="problem" role="alert">
      <p className="error">{t.problem[problem]}</p>
      {PROBLEM_LINKS[problem]?.map(({ text, href }) => (
        <a key={href} href={href} target="_blank" rel="noreferrer">{t.problemLink[text]}</a>
      ))}
    </div>
  )
}

export function Working({ children }: { children: ReactNode }) {
  return <p className="working" role="status"><span className="spinner" aria-hidden />{children}</p>
}

export function Done({ children }: { children: ReactNode }) {
  return <p className="done" role="status"><Icon name="check" />{children}</p>
}

/** How it goes with a job the AI does in the background. */
export function AiStatus({ job, text }: { job: AiJob | null | undefined; text: string }) {
  const t = useTexts()
  if (!job?.running) return <Status busy={null} problem={job?.problem ?? null} />
  return <Working>{text} {job.step && t.aiStep[job.step]}</Working>
}

/** A longer job with many questions. It stays on the screen when it is done, since the quizmaster may have been away. */
export function Progress({ job, text, done, have, want }: { job: AiJob | null; text: string; done: string; have?: number; want?: number }) {
  const t = useTexts()
  const finished = useFinished(job)
  if (job?.running) {
    return (
      <div className="notice">
        <Working>{text} {job.step && t.aiStep[job.step]}</Working>
        {want !== undefined && <progress value={have} max={want} aria-hidden />}
        <p className="soft">{t.fillingHelp}</p>
      </div>
    )
  }
  return finished ? <div className="notice finished"><Done>{done}</Done></div> : null
}

/** Whether the job has ended well while this screen was open. */
export function useFinished(job: AiJob | null) {
  const running = job?.running ?? false
  const wasRunning = useRef(running)
  const [finished, setFinished] = useState(false)
  useEffect(() => {
    if (wasRunning.current !== running) setFinished(!running && !job?.problem)
    wasRunning.current = running
  }, [running, job?.problem])
  return finished
}

/** Tells what a question replaced while this screen was open. */
export function Replaced({ old }: { old: Question | undefined }) {
  const t = useTexts()
  return old ? <Done>{t.replaced(old.text)}</Done> : null
}

/**
 * Notices when a place in the list has got another question, also when the AI did it in the background. Returns the old
 * question by the id of the new one. `source` is what the list is made from, and changes only when it does.
 */
export function useReplaced(source: unknown, questions: (Question | null)[]) {
  const before = useRef(questions)
  const [replaced, setReplaced] = useState<Record<string, Question>>({})
  useEffect(() => {
    const old = before.current
    before.current = questions
    if (old.length !== questions.length) return
    const has = (list: (Question | null)[], id: string) => list.some((q) => q?.id === id)
    const found = questions.flatMap((q, i) => {
      const was = old[i]
      return q && was && !has(old, q.id) && !has(questions, was.id) ? [[q.id, was] as const] : []
    })
    if (found.length > 0) setReplaced((all) => ({ ...all, ...Object.fromEntries(found) }))
    // The list itself is new each time the screen is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source])
  return replaced
}
