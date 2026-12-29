export type Language = 'nb' | 'en'
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export type Audience = 'KIDS' | 'FAMILY' | 'ADULTS'
export type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'CLOSEST_NUMBER' | 'WRITTEN'
export const QUESTION_TYPES: QuestionType[] = ['MULTIPLE_CHOICE', 'WRITTEN', 'TRUE_FALSE', 'CLOSEST_NUMBER']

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
  reuse: Reuse
  /** Names. Never sent to the AI. */
  guests: string[]
  /** How many questions each category gets. Empty means the same for all. */
  shares: Record<string, number>
}

/**
 * How stored questions are used when the AI makes the quiz. Without guests it depends on when a question was played. The
 * AI writes what is missing, at least half with HALF, and everything with NONE.
 */
export const REUSES = ['UNPLAYED', 'PLAYED_TOO', 'HALF', 'NONE'] as const
export type Reuse = (typeof REUSES)[number]

/** What a quiz can get from the stored questions. `playedRecently` more would fit if they had not been played. */
export interface Stock {
  categories: { category: string; wanted: number; stored: number; available: number }[]
  playedRecently: number
  /** How many stored questions about the categories the guests have heard. Null without guests. */
  heard: { byNobody: number; bySome: number; byEveryone: number; unknown: number } | null
}

/** Everyone who has been a guest, and the latest guest lists. */
export interface Guests {
  names: string[]
  groups: { title: string; guests: string[] }[]
}

export interface Evenings {
  evenings: { id: string; title: string; playedAt: string; guests: string[]; questions: number }[]
  /** Quizzes without an evening. They may have been played before the app asked who was there. */
  notPlayed: { id: string; title: string }[]
}

/** A question in the list of everything that is stored. */
export interface StoredQuestion {
  question: Question & { difficulty: Difficulty; tags: string[]; validUntil: string | null }
  timesPlayed: number
  lastPlayedAt: string | null
  /** The names of the quizzes that use it. */
  usedIn: string[]
}

export const AI_WORK = ['WRITING', 'CHECKING', 'SONGS', 'OTHER'] as const
export type AiWork = (typeof AI_WORK)[number]

/** What the AI has cost, in US dollars. */
export interface AiCosts {
  total: number
  /** Newest first, and only those where the AI was used. */
  quizzes: { id: string; title: string; questions: number; newFromAi: number; dollars: number }[]
  deleted: number
  deletedCount: number
  work: Partial<Record<AiWork, number>>
  /** Answers from a model with an unknown price, which are not counted. */
  withoutPrice: number
}

/** Two stored questions that ask nearly the same, with the names of the quizzes that use them. */
export interface SamePair {
  first: { question: Question; usedIn: string[] }
  second: { question: Question; usedIn: string[] }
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
  /** The answer when there are no options, and other forms that also give a point. */
  written: { text: string; accepted: string[] } | null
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

export interface AiJob {
  running: boolean
  problem: Problem | null
  /** What the AI is doing now, once it has started. */
  step: 'CHOOSING' | 'WRITING' | 'CHECKING' | null
}

export interface QuizQuestion {
  question: Question
  player: Player | null
  spotifyTrackId: string | null
  needsStart: boolean
  /** The guests who heard it another evening. */
  heardBy: string[]
}

/** Why a stored question is not used on the board. The quizmaster may allow the last four. */
export type Obstacle = 'IN_USE' | 'ALIKE' | 'UNCHECKED' | 'LANGUAGE' | 'NUMBER' | AllowedObstacle
export const ALLOWED_OBSTACLES = ['HEARD', 'REMOVED', 'TRUE_FALSE', 'AUDIENCE'] as const
export type AllowedObstacle = (typeof ALLOWED_OBSTACLES)[number]

/** A Jeopardy board. A square gives as many points as its row, counted from the top. */
export interface Board {
  /**
   * The question is null if the square still needs one. A square with `bet` lets the team bet its own points.
   * `resembles` is a question in the quiz itself that is too like it.
   */
  columns: { category: string; squares: { question: QuizQuestion | null; bet: boolean; resembles: string | null }[] }[]
  /** Whoever was right chooses the next square. Otherwise the teams take turns. */
  winnerChooses: boolean
  /** What the quizmaster has said is fine, to get more stored questions. */
  allowed: Obstacle[]
  /** Stored questions about the categories that lack some, and why they are not used. */
  held: { category: string; obstacles: Obstacle[]; count: number }[]
}

export interface BoardTurn {
  questionId: string
  pickedBy: string
  /** The team that got or lost the points, or null if nobody was right. */
  scoredBy: string | null
  points: number
  bet: number | null
}

export interface Quiz {
  id: string
  brief: Brief
  /** `player` is how the quiz can play the song by itself, if it can. */
  questions: QuizQuestion[]
  /** Set when a category had too few questions, and others were used to reach the number. */
  borrowed: { short: { category: string; have: number; wanted: number }[]; from: string[] } | null
  filling: AiJob | null
  /** The AI at work on a new question, by the id of the one it replaces. */
  swapping: Record<string, AiJob>
  notes: Note[]
  revising: AiJob | null
  findingSongs: AiJob | null
  /** Whether the computer the quiz runs on can play songs in Spotify. */
  spotifyAvailable: boolean
  bonuses: Bonus[]
  /** The AI at work on a bonus, by the id of the question. */
  writingBonuses: Record<string, AiJob>
  /** How it will be played, also in the rehearsal. The game keeps the one it was started with. */
  scoring: Scoring
  /** How long the teams have to write each answer, or 0 for no countdown. */
  answerSeconds: number
  twists: Twists
  /** Questions kept for a tie-break. */
  spares: Question[]
  board: Board | null
  fillingBoard: AiJob | null
  /** The layout of the answer sheets when they were last printed. */
  printedSheet: string | null
  /** The scoreboard, or null when it is played without one. */
  game: Game | null
  /** How many of the questions the AI has written since the quiz was made. */
  newFromAi: number
  /** Roughly, in US dollars. */
  aiCost: number
}

/** A question with a chance of an extra point, and what gives it. */
export interface Bonus {
  questionId: string
  text: string
  answer: Question['written']
  sources: string[]
  /** Written and checked by the AI, and not in use until it is accepted. */
  proposal: Question | null
  failed: boolean
}

/** A team, or one person playing alone. */
export interface Team {
  id: string
  name: string
  adjustment: number
  /** The guests on the team, if the quizmaster has said who they are. */
  members: string[]
}

/** In a showdown the closest guess wins. In last one standing a wrong answer puts a team out. */
export type TiebreakMode = 'SHOWDOWN' | 'LAST_STANDING'

export interface Tiebreak {
  mode: TiebreakMode
  teamIds: string[]
  outIds: string[]
  questionId: string | null
}

export const WHEEL_FIELDS = ['PLUS_TWO', 'STEAL_ONE', 'SWAP', 'MINUS_ONE', 'DARE'] as const
export type WheelField = (typeof WHEEL_FIELDS)[number]

/** What can come between two categories. */
export const INTERLUDES = ['WHEEL', 'BOARD'] as const
export type InterludeKind = (typeof INTERLUDES)[number]

export interface Interlude {
  afterCategory: string
  kind: InterludeKind
}

/** The fun extras. They are off until the quizmaster turns them on. */
export interface Twists {
  /** At most one after each category. */
  interludes: Interlude[]
  wheelFields: WheelField[]
  /** What a team can be asked to do for the points on the dare field. Empty for the suggestions in the texts. */
  dares: string[]
  /** The last question is a final where each team bets some of its points. */
  allIn: boolean
}

/** What came out of the wheel, with the points each team got or lost. */
export interface Spin {
  /** The category it came after. */
  afterCategory: string
  teamId: string
  field: WheelField
  changes: { teamId: string; points: number }[]
}

export interface Bet {
  teamId: string
  bet: number
  /** Null until the answer has been judged. */
  right: boolean | null
}

/** With sheets the answers are written on paper, and shown when a category is done. Live, each one is shown at once. */
export const SCORINGS = ['SHEETS', 'SHEETS_AT_END', 'LIVE'] as const
export type Scoring = (typeof SCORINGS)[number]

export interface Game {
  scoring: Scoring
  /** Everyone plays alone, so each team is one person. */
  solo: boolean
  teams: Team[]
  points: { teamId: string; questionId: string; bonus: boolean }[]
  /** The teams that were right on a question on the sheets, marked one by one. */
  sheetMarks: { teamId: string; category: string; questionId: string; bonus: boolean }[]
  /** A total written for a team and category. It counts instead of the marks. */
  roundPoints: { teamId: string; category: string; points: number }[]
  guesses: { teamId: string; questionId: string; value: number }[]
  /** Questions where the quizmaster has turned the bonus on. */
  activeBonusIds: string[]
  tiebreaks: Tiebreak[]
  usedSpareIds: string[]
  /** The screen the quiz has come to. */
  position: number
  /** The opened squares of the Jeopardy board, oldest first. */
  boardTurns: BoardTurn[]
  /** The team drawn to choose the first square, or null before the draw. */
  boardStarter: string | null
  spins: Spin[]
  bets: Bet[]
}

export interface OwnQuestion {
  type: QuestionType
  category: string
  text: string
  correctAnswer: string
  wrongAnswers: string[]
  acceptedAnswers: string[]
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
  'KEY_REJECTED', 'CREDIT_USED_UP', 'SPEND_LIMIT', 'BUSY', 'UNREACHABLE', 'REFUSED', 'NO_ANSWER', 'NONE_PASSED',
  'SPOTIFY_MISSING', 'SPOTIFY_DENIED', 'SPOTIFY_FAILED', 'NOT_FOUND', 'SERVER_DOWN', 'OTHER',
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
  stock: (brief: Brief) => call<Stock>('POST', '/stock', brief),
  questions: () => call<StoredQuestion[]>('GET', '/questions'),
  aiCosts: () => call<AiCosts>('GET', '/ai-costs'),
  duplicates: () => call<SamePair[]>('GET', '/duplicates'),
  removeDuplicate: (id: string, keepId: string) => call<void>('DELETE', `/duplicates/${id}?keep=${keepId}`),
  keepBoth: (id: string, otherId: string) => call<void>('POST', `/duplicates/${id}/keep-both?other=${otherId}`),
  quizzes: () => call<QuizSummary[]>('GET', '/quizzes'),
  quiz: (id: string) => call<Quiz>('GET', `/quizzes/${id}`),
  followUps: (brief: Brief) => call<FollowUp[]>('POST', '/follow-ups', brief),
  create: (brief: Brief, answers: Answer[]) => call<Quiz>('POST', '/quizzes', { brief, answers }),
  fillFromStore: (id: string, anyCategory = false) => call<Quiz>('POST', `/quizzes/${id}/fill-from-store?anyCategory=${anyCategory}`),
  fillWithAi: (id: string) => call<Quiz>('POST', `/quizzes/${id}/fill-with-ai`),
  arrange: (id: string, title: string, clipSeconds: number, questionIds: string[]) =>
    call<Quiz>('PUT', `/quizzes/${id}`, { title, clipSeconds, questionIds }),
  delete: (id: string) => call<void>('DELETE', `/quizzes/${id}`),
  swap: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/swap/${questionId}`),
  /** With `test`, the questions do not count as heard. */
  start: (id: string, teams: Team[], scoring: Scoring, test: boolean, solo: boolean) => call<Quiz>('POST', `/quizzes/${id}/start`, { teams, scoring, test, solo }),
  guests: () => call<Guests>('GET', '/guests'),
  setGuests: (id: string, guests: string[]) => call<Quiz>('PUT', `/quizzes/${id}/guests`, { guests }),
  evenings: () => call<Evenings>('GET', '/evenings'),
  addEvening: (quizId: string, guests: string[]) => call<void>('POST', '/evenings', { quizId, guests }),
  setEveningGuests: (id: string, guests: string[]) => call<void>('PUT', `/evenings/${id}`, { guests }),
  forgetEverything: () => call<void>('DELETE', '/evenings'),
  forgetEvening: (id: string) => call<void>('DELETE', `/evenings/${id}`),
  sheetPrinted: (id: string, layout: string) => call<Quiz>('PUT', `/quizzes/${id}/printed-sheet`, { layout }),
  saveGame: (id: string, game: Game) => call<void>('PUT', `/quizzes/${id}/game`, game),
  saveBonus: (id: string, questionId: string, text: string, answer: string) =>
    call<Quiz>('PUT', `/quizzes/${id}/bonuses/${questionId}`, { text, answer }),
  writeBonus: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/bonuses/${questionId}/write`),
  acceptBonus: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/bonuses/${questionId}/accept`),
  refuseBonus: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/bonuses/${questionId}/refuse`),
  removeBonus: (id: string, questionId: string) => call<Quiz>('DELETE', `/quizzes/${id}/bonuses/${questionId}`),
  setScoring: (id: string, scoring: Scoring) => call<Quiz>('PUT', `/quizzes/${id}/scoring`, { scoring }),
  setAnswerTime: (id: string, seconds: number) => call<Quiz>('PUT', `/quizzes/${id}/answer-time`, { seconds }),
  setTwists: (id: string, twists: Twists) => call<Quiz>('PUT', `/quizzes/${id}/twists`, twists),
  fillSpares: (id: string) => call<Quiz>('POST', `/quizzes/${id}/spares`),
  removeSpare: (id: string, questionId: string) => call<Quiz>('DELETE', `/quizzes/${id}/spares/${questionId}`),
  makeBoard: (id: string, categories: string[], rows: number, bets: number) =>
    call<Quiz>('PUT', `/quizzes/${id}/board`, { categories, rows, bets }),
  removeBoard: (id: string) => call<Quiz>('DELETE', `/quizzes/${id}/board`),
  fillBoardFromStore: (id: string) => call<Quiz>('POST', `/quizzes/${id}/board/fill-from-store`),
  allowOnBoard: (id: string, obstacles: Obstacle[]) => call<Quiz>('PUT', `/quizzes/${id}/board/allowed`, { obstacles }),
  fillBoardWithAi: (id: string) => call<Quiz>('POST', `/quizzes/${id}/board/fill-with-ai`),
  swapOnBoard: (id: string, questionId: string) => call<Quiz>('POST', `/quizzes/${id}/board/swap/${questionId}`),
  setBet: (id: string, questionId: string, bet: boolean) => call<Quiz>('PUT', `/quizzes/${id}/board/bets/${questionId}`, { bet }),
  setBoardTurns: (id: string, winnerChooses: boolean) => call<Quiz>('PUT', `/quizzes/${id}/board/turns`, { winnerChooses }),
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
  startSongAt: (questionId: string, seconds: number) => call<void>('PUT', `/questions/${questionId}/song-start`, { seconds }),
  playInSpotify: (questionId: string, from: number) =>
    call<{ artist: string; title: string; positionSeconds: number; lengthSeconds: number }>(
      'POST', `/questions/${questionId}/spotify-play?from=${Math.floor(from)}`,
    ),
  pauseSpotify: () => call<void>('POST', '/spotify-pause'),
  templates: (language: Language) => call<FamilyTemplate[]>('GET', `/family-templates?language=${language}`),
  newTemplates: (language: Language, audience: Audience) =>
    call<FamilyTemplate[]>('POST', '/family-templates', { language, audience }),
}
