import { blocks } from './flow'
import type { Block } from './flow'
import { segments } from './math'
import { inline } from './unicode'

/** One piece of a reply, top to bottom: a block of its text, or a display formula between two. */
export type Piece = Block | { kind: 'display'; tex: string; source: string }

/** A text's pieces, top to bottom. */
export function piecesOf(text: string, inlineMath: 'image' | 'unicode'): Piece[] {
  return segments(text).flatMap((part): Piece[] => {
    if (part.kind === 'math') return [{ kind: 'display', tex: part.tex, source: part.source }]
    return inlineMath === 'image' ? blocks(part.text) : [{ kind: 'markdown', text: inline(part.text) }]
  })
}
