import type { WheelField } from './api'

/** The fields differ in lightness as well as in colour, so they can be told apart with any kind of colour vision. */
export const WHEEL_COLOURS: Record<WheelField, { background: string; ink: string }> = {
  PLUS_TWO: { background: '#2340D9', ink: '#FFFFFF' },
  STEAL_ONE: { background: '#BE2E19', ink: '#FFFFFF' },
  SWAP: { background: '#8AD4FF', ink: '#1B1730' },
  MINUS_ONE: { background: '#1B1730', ink: '#FFFFFF' },
  DARE: { background: '#FFF1C9', ink: '#1B1730' },
}

/**
 * For the categories without a colour of their own, by where they are in the quiz. Every other one is dark, so the ones
 * beside each other can be told apart with any kind of colour vision, also next to music, which usually comes first.
 */
export const CATEGORY_COLOURS = ['closest', 'choice', 'cream', 'truth', 'sky', 'wine', 'orange', 'written'] as const
