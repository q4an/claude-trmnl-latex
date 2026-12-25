// Claude Code leaves a picture out of the text it copies, so a selection holds only the words around
// the formulas. This finds those words in the reply and answers the same stretch with its LaTeX.

import type { Token } from './flow'
import type { Piece } from './pieces'

const LETTER = /[\p{L}\p{N}]/u
// Spaces, and the placeholder characters some versions of Claude Code leave for a picture.
const BLANK = /[\s\p{M}\p{Co}]/u
// What Markdown does not draw: the target of a link, and the language of a fence.
const UNDRAWN = /\]\([^)\n]*\)|^[ \t]*(?:```|~~~).*$/gm

/** One character of the reply, or one formula. `markup` is not drawn. */
type Unit = { kind: 'letter' | 'mark' | 'blank' | 'markup' | 'math'; text: string }

function unitsOf(pieces: readonly Piece[], isPicture: (tex: string) => boolean): Unit[] {
  const units: Unit[] = []
  const plain = (text: string) => {
    for (const one of text) units.push({ kind: LETTER.test(one) ? 'letter' : BLANK.test(one) ? 'blank' : 'mark', text: one })
  }
  const markdown = (text: string) => {
    let from = 0
    const drawn = (piece: string) => {
      for (const one of piece) /[*_`#|\\]/.test(one) ? units.push({ kind: 'markup', text: one }) : plain(one)
    }
    for (const match of text.matchAll(UNDRAWN)) {
      drawn(text.slice(from, match.index))
      units.push({ kind: 'markup', text: match[0] })
      from = match.index + match[0].length
    }
    drawn(text.slice(from))
  }
  const math = (tex: string, source: string) => (isPicture(tex) ? units.push({ kind: 'math', text: source }) : plain(source))
  const token = (one: Token) => {
    if (one.kind === 'math') math(one.tex, one.source)
    else plain(one.text)
    if (one.space) plain(' ')
  }
  pieces.forEach((piece, i) => {
    if (i > 0) plain('\n\n')
    if (piece.kind === 'display') math(piece.tex, piece.source)
    else if (piece.kind === 'markdown') markdown(piece.text)
    else {
      piece.items.forEach((item, j) => {
        plain(`${j > 0 ? '\n' : ''}${' '.repeat(item.indent)}${item.marker === '' ? '' : `${item.marker} `}`)
        item.tokens.forEach(token)
      })
    }
  })
  return units
}

/**
 * How many of `units`, which lie outward from the selection's last letter, belong to it. `edge` is
 * what the selection holds out there. Its punctuation has to match. A blank at its very end can be
 * the place of a formula, and one formula too many is easier to put right than one that is missing.
 */
function reach(units: readonly Unit[], edge: readonly string[]): number {
  const marks = edge.filter(one => !BLANK.test(one))
  const endsBlank = BLANK.test(edge.at(-1) ?? '')
  let taken = 0
  for (const [i, unit] of units.entries()) {
    if (unit.kind === 'letter') break
    if (unit.kind === 'mark') {
      if (marks.shift() !== unit.text) break
      taken = i + 1
    } else if (unit.kind === 'math' ? marks.length === 0 && endsBlank : unit.kind === 'markup' && taken === i) taken = i + 1
  }
  return taken
}

/** The selected stretch of a reply with its formulas as LaTeX, or undefined when it holds none or is not clear. */
export function withLatex(selected: string, pieces: readonly Piece[], isPicture: (tex: string) => boolean): string | undefined {
  const units = unitsOf(pieces, isPicture)
  const letters = units.flatMap((unit, i) => (unit.kind === 'letter' ? [i] : []))
  const shown = [...selected]
  const wanted = shown.filter(one => LETTER.test(one))
  if (wanted.length === 0) return undefined
  const head = shown.slice(0, shown.findIndex(one => LETTER.test(one))).reverse()
  const tail = shown.slice(shown.findLastIndex(one => LETTER.test(one)) + 1)
  const found = new Map<string, boolean>()
  for (let at = 0; at + wanted.length <= letters.length; at++) {
    if (!wanted.every((one, i) => units[letters[at + i]!]?.text === one)) continue
    const first = letters[at]!
    const last = letters[at + wanted.length - 1]!
    const stretch = units.slice(first - reach(units.slice(0, first).reverse(), head), last + 1 + reach(units.slice(last + 1), tail))
    found.set(stretch.map(unit => unit.text).join('').trim(), stretch.some(unit => unit.kind === 'math'))
  }
  // Words the reply holds twice, beside different formulas, do not say which ones were meant.
  const [only] = found
  return found.size === 1 && only?.[1] ? only[0] : undefined
}
