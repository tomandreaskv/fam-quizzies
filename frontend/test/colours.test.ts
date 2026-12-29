import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CATEGORY_COLOURS, WHEEL_COLOURS } from '../src/colours.ts'

type Rgb = [number, number, number]

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const variable = (name: string) => css.match(new RegExp(`${name}: (#[0-9a-f]{6});`, 'i'))![1]
const hex = (value: string) => {
  const colour = value.startsWith('var(') ? variable(value.slice(4, -1)) : value
  return colour.length === 4 ? `#${[...colour.slice(1)].map((c) => c + c).join('')}` : colour
}
const linear = (colour: string) =>
  [1, 3, 5].map((i) => parseInt(hex(colour).slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb
const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0)

const luminance = (colour: string) => dot(linear(colour), [0.2126, 0.7152, 0.0722])
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** How colours look without one of the three kinds of cones. From Machado, Oliveira and Fernandes, 2009. */
const VISION: Record<string, number[][]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}

/** CIELAB, where the distance is roughly how different two colours look. */
function lab(colour: string, vision: string) {
  const seen = VISION[vision].map((row) => Math.min(1, Math.max(0, dot(row, linear(colour)))))
  const [x, y, z] = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]
    .map((row, i) => dot(row, seen) / [0.9505, 1, 1.089][i])
    .map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116))
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

test('text can be read on every colour, by WCAG AA for text of any size', () => {
  const kinds = [...css.matchAll(/^\.kind-(\w+) \{ background: ([^;]+); color: ([^;]+); \}/gm)]
  assert.ok(kinds.length >= 9)
  for (const [, name, background, ink] of kinds) assert.ok(contrast(background, ink) >= 4.5, name)
  for (const [field, { background, ink }] of Object.entries(WHEEL_COLOURS)) assert.ok(contrast(background, ink) >= 4.5, field)
})

const distance = (a: string, b: string, vision: string) => {
  const [p, q] = [lab(a, vision), lab(b, vision)]
  return Math.hypot(...p.map((v, k) => v - q[k]))
}

test('categories after each other look different with every kind of colour vision', () => {
  const background = (kind: string) => css.match(new RegExp(`^\\.kind-${kind} \\{ background: ([^;]+);`, 'm'))![1]
  for (const vision of Object.keys(VISION)) {
    CATEGORY_COLOURS.forEach((one, i) => {
      const next = CATEGORY_COLOURS[(i + 1) % CATEGORY_COLOURS.length]
      assert.ok(distance(background(one), background(next), vision) >= 35, `${one} and ${next} with ${vision}`)
      CATEGORY_COLOURS.slice(i + 1).forEach((other) => assert.ok(distance(background(one), background(other), vision) >= 15, `${one} and ${other} with ${vision}`))
    })
    assert.ok(distance(background('music'), background(CATEGORY_COLOURS[1]), vision) >= 35, `music with ${vision}`)
  }
})

test('the fields on the wheel look different with every kind of colour vision', () => {
  const fields = Object.entries(WHEEL_COLOURS)
  for (const vision of Object.keys(VISION)) {
    fields.forEach(([a, one], i) => fields.slice(i + 1).forEach(([b, other]) => {
      const apart = distance(one.background, other.background, vision)
      assert.ok(apart >= 35, `${a} and ${b} with ${vision}: ${apart.toFixed()}`)
    }))
  }
})
