/** The picker's current selections; '*' means any. */
export type Draft = {
  species: string
  rarity: string
  shiny: string
  eye: string
  hat: string
}

declare module 'claude-code' {
  interface PluginState {
    'buddy-skin': {
      draft: Draft
      status: string
      current: string
    }
  }
}
