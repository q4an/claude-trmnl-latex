/** The sizes set by /math-size; one left out is the plugin option's. */
export type Sizes = { inline?: number; display?: number }

declare module 'claude-code' {
  interface PluginState {
    'trmnl-latex': { sizes: Sizes }
  }
}
