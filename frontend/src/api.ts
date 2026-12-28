export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export type Audience = 'KIDS' | 'FAMILY' | 'ADULTS'

export interface QuizRequest {
  category: string
  difficulty: Difficulty | null
  audience: Audience
  language: 'en' | 'no'
  count: number
  topic: string
}

export interface Category {
  name: string
  questions: number
}

export interface Coverage {
  needed: number
  matching: number
  fresh: number
  missing: number
  enough: boolean
}

export interface FollowUp {
  question: string
  suggestions: string[]
}

export interface Answer {
  question: string
  answer: string
}

export interface Question {
  id: string
  text: string
  options: string[]
  correctIndex: number
  explanation: string
  music: { title: string; artist: string; startSeconds: number } | null
  hasAudioFile: boolean
  difficulty: Difficulty
  source: string
  sources: string[]
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(
      `/api${path}`,
      body === undefined
        ? undefined
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    )
  } catch {
    throw new Error('The quiz server is not answering. Check that it is running.')
  }
  if (!res.ok) {
    const problem = await res.json().catch(() => null)
    throw new Error(problem?.message ?? 'Something went wrong. Try again.')
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  categories: () => call<Category[]>('/categories'),
  coverage: (quiz: QuizRequest) => call<Coverage>('/coverage', quiz),
  followUps: (quiz: QuizRequest) => call<FollowUp[]>('/ai/follow-ups', quiz),
  generate: (quiz: QuizRequest, answers: Answer[]) => call<string[]>('/ai/questions', { quiz, answers }),
  start: (quiz: QuizRequest, preferredIds: string[]) => call<Question[]>('/quiz', { quiz, preferredIds }),
  flag: (id: string) => call<void>(`/questions/${id}/flag`, {}),
}
