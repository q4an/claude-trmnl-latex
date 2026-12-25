import type { PluginOptions } from 'claude-code'

/** The plugin's options, as the user set them under /plugin, each one checked and in its unit. */
export type Settings = {
  /** auto: pictures where the terminal draws them; on: pictures everywhere; off: Unicode text. */
  images: 'auto' | 'on' | 'off'
  /** How inline math is drawn when pictures are on. */
  inline: 'image' | 'unicode'
  /** Whether Claude is told that this terminal typesets math. */
  promptSection: boolean
  /** The size of display formulas, as a multiple of the default, from 0.5 to 2. */
  scale: number
  /** The size of inline formulas, from 0.5 to 2; one taller than its row is pressed back into it. */
  inlineScale: number
  /** bold: every formula is set in the bold math fonts, whose strokes are heavier. */
  weight: 'normal' | 'bold'
  /** Whether math is typeset while Claude is still writing. */
  live: boolean
  /** Whether a mouse selection is copied with its formulas as LaTeX. */
  copySelection: boolean
  /** The largest size of the picture cache, in bytes. */
  cacheBytes: number
}

function oneOf<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.find(choice => choice === value) ?? fallback
}

function between(value: unknown, low: number, high: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback
}

export function readSettings(options: PluginOptions): Settings {
  return {
    images: oneOf(options.images, ['auto', 'on', 'off'], 'auto'),
    inline: oneOf(options.inline, ['image', 'unicode'], 'image'),
    promptSection: options.promptSection !== false,
    scale: between(options.scale, 0.5, 2, 1),
    inlineScale: between(options.inlineScale, 0.5, 2, 1),
    weight: oneOf(options.weight, ['normal', 'bold'], 'normal'),
    live: options.live !== false,
    copySelection: options.copySelection !== false,
    cacheBytes: between(options.cacheSizeMB, 1, 10000, 100) * 1024 * 1024,
  }
}
