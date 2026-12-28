import type { ClockTime } from './answerTime'
import type { ArtName } from './Art'
import type { Game, Question, WheelField } from './api'
import type { SquareChange } from './board'
import type { Kind } from './kind'
import type { TeamChange } from './ScoreChange'
import { guessOf, hasPoint, standings, totalOf } from './score.ts'

/** What the TV window shows. It only holds what the guests may see, so the TV can't give anything away. */
export type Scene =
  | ({ kind: 'question'; question: Question; revealed: boolean; picked: string | null; aloud: boolean; song: SceneSong | null; time: ClockTime | null } & Surroundings)
  | { kind: 'text'; colour: Colour; title: string; strong?: string; text: string; limits?: { name: string; text: string }[] }
  | ({ kind: 'cover' } & Cover)
  | { kind: 'standings'; title: string; text: string; places: { place: number; names: string[]; points: number }[] }
  | { kind: 'wheel'; title: string; text: string; segments: WheelField[]; landed: number | null; legend?: WheelField[]; names?: string[]; changes?: TeamChange[] }
  /** `settled` is set when the draw is over, or the quizmaster skips it. */
  | { kind: 'draw'; title: string; teams: { id: string; name: string }[]; starter: string | null; settled: boolean }
  | { kind: 'joker'; title: string; category: string; text: string }
  | { kind: 'board'; title: string; side: string; categories: string[]; rows: (SceneSquare | null)[][]; teams: SceneTeam[] }

export type Colour = Kind | 'final' | 'sky' | 'orange' | 'mint'

/** A screen with a drawing and no question. */
export interface Cover {
  colour: Colour
  art: ArtName
  title: string
  text: string
  label?: string
  /** One block for each category, and which of them this is. */
  rounds?: { colours: Colour[]; current: number }
  /** What the quiz has, by name. */
  parts?: { name: string; colour: Colour }[]
  /** `members` is empty when the quizmaster has not said who is on the team. */
  teams?: { name: string; members: string }[]
}

/** What the screen has around a question. */
export interface Surroundings {
  colour: Colour
  top: string
  side?: string
  blocks?: { questions: Outline[]; current: number }
  /** Only when the quizmaster has turned it on. */
  bonus?: string | null
  teams?: SceneTeam[]
  /** On the Jeopardy board: who may answer, and what the answer did to the points. */
  note?: string
  change?: SquareChange | null
}

export type Outline = Pick<Question, 'id' | 'type' | 'category' | 'music'>

export interface SceneSong {
  left: number | null
  total: number
}

/** `text` is shown instead of the points, such as when a team is out. */
export interface SceneTeam {
  id: string
  name: string
  text: string
  guess: number | null
  on: boolean
}

/** `winner` is set once the square is used, and empty if no points moved. */
export interface SceneSquare {
  value: number
  winner: string | null
  /** What the square gave or took. */
  points: number
}

const NO_SONG = { title: '', artist: '', startSeconds: 0 }

/** The question as the guests may see it. The answer and the song are left out until the answer is shown. */
export function forGuests(q: Question, revealed: boolean): Question {
  const shown = { ...q, audit: { ...q.audit, sources: [] }, written: q.written && { text: q.written.text, accepted: [] } }
  if (revealed) return shown
  return {
    ...shown,
    correctOptionId: null,
    number: q.number && { value: 0, unit: '' },
    written: q.written && { text: '', accepted: [] },
    explanation: '',
    music: q.music && NO_SONG,
  }
}

/** Just enough for the coloured blocks, without the names of songs that are still to come. */
export const outlineOf = ({ id, type, category, music }: Question): Outline => ({ id, type, category, music: music && NO_SONG })

/** The teams under a question. Who was right, and what they guessed, comes with the answer. */
export function teamsOf(game: Game, question: Question | null, revealed: boolean): SceneTeam[] {
  // Points given before the answer is shown would tell who was right.
  const shown = question && !revealed ? { ...game, points: game.points.filter((p) => p.questionId !== question.id) } : game
  return game.teams.map((team) => ({
    id: team.id,
    name: team.name,
    text: `${totalOf(shown, team)}`,
    guess: question && revealed ? guessOf(game, team.id, question.id) : null,
    on: !!question && revealed && hasPoint(game, team.id, question.id, false),
  }))
}

export const placesOf = (game: Game) =>
  standings(game).map(({ place, teams, points }) => ({ place, names: teams.map((team) => team.name), points }))
