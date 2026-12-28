import type { Question } from './api'
import { useTexts, type Texts } from './texts'

/** What a question looks like. Music and family questions stand out more than their type does. */
export type Kind = 'choice' | 'truth' | 'closest' | 'written' | 'music' | 'family'

const KIND_OF_TYPE = { MULTIPLE_CHOICE: 'choice', TRUE_FALSE: 'truth', CLOSEST_NUMBER: 'closest', WRITTEN: 'written' } as const

export function kindOf(q: Pick<Question, 'type' | 'category' | 'music'>): Kind {
  if (q.music) return 'music'
  return q.category === 'family' ? 'family' : KIND_OF_TYPE[q.type]
}

export function kindName(t: Texts, q: Pick<Question, 'type' | 'category' | 'music'>): string {
  const kind = kindOf(q)
  return kind === 'music' || kind === 'family' ? t.category[kind] : t.type[q.type]
}

/** Every other one is dark, so the ones beside each other differ in more than the colour itself. */
const OTHER_COLOURS = ['choice', 'closest', 'truth', 'sky', 'written', 'orange'] as const

/** The colour of the screens for a category. Two categories after each other never share one. */
export function colourOfCategory(category: string, index: number): Kind | 'sky' | 'orange' {
  return category === 'music' || category === 'family' ? category : OTHER_COLOURS[index % OTHER_COLOURS.length]
}

export type IconName = keyof typeof PATHS

const PATHS = {
  choice: 'M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9',
  truth: 'M3 12l4 4 7-9M15 14l6 6M21 14l-6 6',
  closest: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 12h.01',
  written: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4M13 20h7',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  family: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  check: 'M4 12.5l5.5 5.5L20 7',
  cross: 'M5 5l14 14M19 5L5 19',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  // What the fields on the wheel do.
  get: 'M12 4v16M4 12h16',
  lose: 'M4 12h16',
  steal: 'M20 12H5M11 5l-7 7 7 7',
  swap: 'M4 8h15M14 3l5 5-5 5M20 17H5M10 12l-5 5 5 5',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
}

export function Icon({ name, ...at }: { name: IconName; x?: number; y?: number; width?: number; height?: number }) {
  return (
    <svg className="icon" {...at} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** One coloured block for each question, so a quiz can be recognised at a glance. */
export function Blocks({ questions, icons = false, current }: {
  questions: Pick<Question, 'id' | 'type' | 'category' | 'music'>[]
  icons?: boolean
  current?: number
}) {
  return (
    <div className={icons ? 'blocks with-icons' : 'blocks'} aria-hidden="true">
      {questions.map((q, i) => (
        <div key={q.id} className={`kind-${kindOf(q)}${i === current ? ' current' : ''}${current !== undefined && i < current ? ' played' : ''}`}>
          {icons && <Icon name={kindOf(q)} />}
        </div>
      ))}
    </div>
  )
}

export function KindLabel({ question }: { question: Question }) {
  const t = useTexts()
  return (
    <div className="kind-label">
      <Icon name={kindOf(question)} />
      {kindName(t, question)}
    </div>
  )
}
