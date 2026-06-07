// Fills a text token's precise line-height / letter-spacing / case / decoration
// from its source ids, so the AI prompt can omit them entirely (cheaper, fewer
// chances to get them wrong). The heuristic already sets the same values, so
// applying this to both paths is a no-op there and a correctness win for AI.

import type { DesignSystem, Inventory, RawTextToken } from '../shared/types'

export function reconcileText(system: DesignSystem, inventory: Inventory): DesignSystem {
  const byId = new Map(inventory.type.map((t) => [t.id, t]))
  return {
    ...system,
    textTokens: system.textTokens.map((tk) => {
      const members = tk.fromIds.map((id) => byId.get(id)).filter((m): m is RawTextToken => !!m)
      if (!members.length) return tk
      // Use the most-used source token as the representative for these details.
      const rep = members.reduce((a, b) => (b.usage > a.usage ? b : a))
      return {
        ...tk,
        lineHeight: rep.lineHeight,
        letterSpacing: rep.letterSpacing,
        textCase: rep.textCase,
        textDecoration: rep.textDecoration,
      }
    }),
  }
}
