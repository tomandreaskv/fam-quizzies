/** How many questions each category gets, in the order of the categories. */
export type Split = number[]

/**
 * Divides `count` questions by the shares the quizmaster chose, or evenly. It always adds up, and every category gets at
 * least one question if there are enough. A category that was added later gets an average share.
 */
export function splitOf(categories: string[], count: number, shares: Record<string, number>): Split {
  if (categories.length === 0) return []
  const chosen = categories.flatMap((c) => shares[c] ?? [])
  const average = chosen.reduce((sum, n) => sum + n, 0) / chosen.length || 1
  const weights = categories.map((c) => shares[c] ?? average)
  const total = weights.reduce((sum, n) => sum + n, 0)
  const least = count >= categories.length ? 1 : 0
  const exact = weights.map((weight) => (count * weight) / total)
  const split = exact.map((n) => Math.max(least, Math.floor(n)))
  for (let left = count - sumOf(split); left !== 0; left -= Math.sign(left)) {
    // The one that is furthest from its exact share gets one more, or one less when the smallest have been given theirs.
    const gaps = exact.map((n, i) => (left > 0 ? n - split[i] : split[i] > least ? split[i] - n : -Infinity))
    split[gaps.indexOf(Math.max(...gaps))] += Math.sign(left)
  }
  return split
}

/**
 * Moves the border after category `border` to where `before` questions are in front of it. The ones that get smaller stop
 * at one question, and then the next one gives instead.
 */
export function moveBorder(split: Split, border: number, before: number): Split {
  const moved = [...split]
  const steps = before - sumOf(split.slice(0, border + 1))
  const right = steps > 0
  const grows = right ? border : border + 1
  for (let step = 0; step < Math.abs(steps); step++) {
    let gives = right ? border + 1 : border
    while (moved[gives] <= 1) gives += right ? 1 : -1
    if (moved[gives] === undefined) break
    moved[gives]--
    moved[grows]++
  }
  return moved
}

/** One more to a category, from the one with the most, or one less, to the one with the fewest. */
export function change(split: Split, index: number, by: 1 | -1): Split {
  const others = split.map((n, i) => ({ n, i })).filter(({ i }) => i !== index)
  const other = others.reduce((a, b) => (by > 0 ? b.n > a.n : b.n < a.n) ? b : a)
  if ((by > 0 ? other.n : split[index]) <= 1) return split
  return split.map((n, i) => (i === index ? n + by : i === other.i ? n - by : n))
}

const sumOf = (split: Split) => split.reduce((sum, n) => sum + n, 0)
