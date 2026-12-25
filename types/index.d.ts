/** The sizes set by /math-size; one left out is the plugin option's. */
export type Sizes = { inline?: number; display?: number }

/** The block of text that is being written now, drawn in the placed row `id`; empty between blocks. */
export type Live = { id: string; text: string; isFirst: boolean }

declare module 'claude-code' {
  interface PluginState {
    'trmnl-latex': { sizes: Sizes; live: Live }
  }
}
