export type Language = 'nb' | 'en'
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export type Audience = 'KIDS' | 'FAMILY' | 'ADULTS'
export type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'CLOSEST_NUMBER'
export const QUESTION_TYPES: QuestionType[] = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'CLOSEST_NUMBER']

export interface Brief {
  title: string
  occasion: string
  categories: string[]
  audience: Audience
  difficulty: Difficulty | null
  language: Language
  types: QuestionType[]
  count: number
  clipSeconds: number
}

export interface FollowUp {
  question: string
  suggestions: string[]
}

export interface Answer {
  question: string
  answer: string
}

export interface Music {
  title: string
  artist: string
  startSeconds: number
}

export interface Question {
  id: string
  type: QuestionType
  language: Language
  category: string
  text: string
  options: { id: string; text: string }[]
  correctOptionId: string | null
  number: { value: number; unit: string } | null
  explanation: string
  music: Music | null
  personal: boolean
  audit: { status: 'UNCHECKED' | 'VERIFIED' | 'REJECTED'; sources: string[] }
}

export interface QuizSummary {
  id: string
  title: string
  questions: Pick<Question, 'id' | 'type' | 'category' | 'music'>[]
}

/** What the quizmaster wants changed, and the new version that the AI suggests. */
export interface Note {
  questionId: string
  comment: string
  proposal: Question | null
  failed: boolean
}

export type Player = 'FILE' | 'SPOTIFY'

interface AiJob {
  running: boolean
  problem: Problem | null
}

export interface Quiz {
  id: string
  brief: Brief
  /** `player` is how the quiz can play the song by itself, if it can. */
  questions: { question: Question; player: Player | null; spotifyTrackId: string | null }[]
  filling: AiJob | null
  notes: Note[]
  revising: AiJob | null
  findingSongs: AiJob | null
  /** Whether the computer the quiz runs on can play songs in Spotify. */
  spotifyAvailable: boolean
}

export interface OwnQuestion {
  type: QuestionType
  category: string
  text: string
  correctAnswer: string
  wrongAnswers: string[]
  unit: string
  explanation: string
  music: Music | null
}

export interface FamilyTemplate {
  id: string
  type: QuestionType
  text: string
  unit: string
}

export const PROBLEMS = [
  'KEY_REJECTED', 'BUSY', 'UNREACHABLE', 'NO_ANSWER', 'NONE_PASSED', 'SPOTIFY_MISSING', 'SPOTIFY_DENIED',
  'SPOTIFY_FAILED', 'NOT_FOUND', 'SERVER_DOWN', 'OTHER',
] as const
export type Problem = (typeof PROBLEMS)[number]

/** Something went wrong, and the screens have a text for it in every language. */
export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem)
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('SERVER_DOWN')
  }
  if (!res.ok) {
    const problem = (await res.json().catch(() => null))?.problem
    throw new ApiError(PROBLEMS.includes(problem) ? problem : res.status === 404 ? 'NOT_FOUND' : 'OTHER')
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  categories: () => call<string[]>('GET', '/categories'),
  hideCategory: (name: string) => call<void>('DELETE', `/categories?name=${encodeURIComponent(name)}`),
  quizzes: () => call<QuizSummary[]>('GET', '/quizzes'),
  quiz: (id: string) => call<Quiz>('GET', `/quizzes/${id}`),
  followUps: (brief: Brief) => call<FollowUp[]>('POST', '/follow-ups', brief),
  create: (brief: Brief, answers: Answer[]) => call<Quiz>('POST', '/quizzes', { brief, answers }),
  fillFromStore: (id: string) => call<Quiz>('POST', `/quizzes/${id}/fill-from-store`),
  fillWithAi: (id: string) => call<Quiz>('POST', `/quizzes/${id}/fill-with-ai`),
  arrange: (id: string, title: string, clipSeconds: number, questionIds: string[]) =>
    call<Quiz>('PUT', `/quizzes/${id}`, { title, clipSeconds, questionIds }),
  delete: (id: string) => call<void>('DELETE', `/quizzes/${id}`),
  swap: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/swap/${questionId}`),
  played: (id: string) => call<void>('POST', `/quizzes/${id}/played`),
  addOwn: (id: string, question: OwnQuestion) => call<Quiz>('POST', `/quizzes/${id}/questions`, question),
  edit: (id: string, questionId: string, question: OwnQuestion) =>
    call<Quiz>('PUT', `/quizzes/${id}/questions/${questionId}`, question),
  comment: (id: string, questionId: string, comment: string) =>
    call<Quiz>('PUT', `/quizzes/${id}/comments/${questionId}`, { comment }),
  revise: (id: string) => call<Quiz>('POST', `/quizzes/${id}/revise`),
  acceptProposal: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/comments/${questionId}/accept`),
  reject: (questionId: string) => call<void>('POST', `/questions/${questionId}/reject`),
  findSongs: (id: string) => call<Quiz>('POST', `/quizzes/${id}/find-songs`),
  linkSong: (questionId: string, link: string) => call<void>('PUT', `/questions/${questionId}/spotify-track`, { link }),
  playInSpotify: (questionId: string) =>
    call<{ artist: string; title: string }>('POST', `/questions/${questionId}/spotify-play`),
  pauseSpotify: () => call<void>('POST', '/spotify-pause'),
  templates: (language: Language) => call<FamilyTemplate[]>('GET', `/family-templates?language=${language}`),
  newTemplates: (language: Language, audience: Audience) =>
    call<FamilyTemplate[]>('POST', '/family-templates', { language, audience }),
}
