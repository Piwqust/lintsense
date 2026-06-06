// Fills page provenance onto a generated system by unioning the pages of each
// token's source ids (fromIds) from the inventory. Runs after generation so it
// works for both the heuristic and AI paths (neither needs to know about pages).

import type { DesignSystem, Inventory } from '../shared/types'

function unionPages(fromIds: string[], pagesById: Map<string, string[]>): string[] {
  const set = new Set<string>()
  for (const id of fromIds) {
    for (const p of pagesById.get(id) ?? []) set.add(p)
  }
  return [...set]
}

/** Returns a copy of the system with `pages` filled on color primitives and
 *  text tokens. Inventory entries lacking page data yield empty arrays. */
export function annotatePages(system: DesignSystem, inventory: Inventory): DesignSystem {
  const colorPages = new Map(inventory.colors.map((c) => [c.id, c.pages ?? []]))
  const typePages = new Map(inventory.type.map((t) => [t.id, t.pages ?? []]))
  return {
    ...system,
    colorPrimitives: system.colorPrimitives.map((p) => ({ ...p, pages: unionPages(p.fromIds, colorPages) })),
    textTokens: system.textTokens.map((t) => ({ ...t, pages: unionPages(t.fromIds, typePages) })),
  }
}
