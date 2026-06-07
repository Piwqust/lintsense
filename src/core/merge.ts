// Deterministic, reversible application of same-purpose merge SUGGESTIONS on top
// of a base DesignSystem. Pure logic (no figma APIs) — runs in the UI as the user
// toggles suggestions in Refine, and is unit-tested. Applying the empty set
// returns the base unchanged, so toggling a suggestion off fully reverses it.

import type { DesignSystem, MergeSuggestion } from '../shared/types'

/** Clone the arrays we may mutate so the base system is never touched. */
function clone(base: DesignSystem): DesignSystem {
  return {
    ...base,
    colorPrimitives: base.colorPrimitives.map((p) => ({ ...p, fromIds: [...p.fromIds] })),
    semanticColors: base.semanticColors.map((s) => ({ ...s })),
    fontFamilies: base.fontFamilies.map((f) => ({ ...f })),
    fontWeights: base.fontWeights.map((w) => ({ ...w })),
    fontSizes: base.fontSizes.map((s) => ({ ...s })),
    lineHeights: base.lineHeights?.map((l) => ({ ...l })),
    letterSpacings: base.letterSpacings?.map((l) => ({ ...l })),
    textTokens: base.textTokens.map((t) => ({ ...t, fromIds: [...t.fromIds] })),
  }
}

export function applyMergeSuggestions(base: DesignSystem, accepted: Set<string>): DesignSystem {
  const suggestions = base.suggestedMerges ?? []
  let system = clone(base)
  for (const s of suggestions) {
    if (!accepted.has(s.id)) continue
    if (s.kind === 'color') system = foldColors(system, s)
    else if (s.kind === 'size') system = foldTextTokens(system, s)
    else if (s.kind === 'role') system = foldRoles(system, s)
  }
  return dedupe(system)
}

/** Names to fold away, excluding the survivor itself. */
function fromSetOf(s: MergeSuggestion): Set<string> {
  return new Set(s.from.filter((n) => n !== s.into))
}

/** Fold `from` color primitives into `into`: combine fromIds, repoint aliases. */
function foldColors(system: DesignSystem, s: MergeSuggestion): DesignSystem {
  const into = system.colorPrimitives.find((p) => p.name === s.into)
  if (!into) return system
  const fromSet = fromSetOf(s)
  const folded = system.colorPrimitives.filter((p) => fromSet.has(p.name))
  if (!folded.length) return system

  const intoIds = new Set(into.fromIds)
  for (const p of folded) for (const id of p.fromIds) intoIds.add(id)

  const colorPrimitives = system.colorPrimitives
    .filter((p) => !fromSet.has(p.name))
    .map((p) => (p.name === into.name ? { ...p, fromIds: [...intoIds] } : p))
  const semanticColors = system.semanticColors.map((sem) =>
    fromSet.has(sem.alias) ? { ...sem, alias: into.name } : sem,
  )
  return { ...system, colorPrimitives, semanticColors }
}

/** Fold `from` text tokens into `into`: combine fromIds, then drop sizes that no
 *  surviving token references anymore. */
function foldTextTokens(system: DesignSystem, s: MergeSuggestion): DesignSystem {
  const into = system.textTokens.find((t) => t.name === s.into)
  if (!into) return system
  const fromSet = fromSetOf(s)
  // Font-safety: only ever fold tokens of the identical family + weight, so a
  // size merge can never silently change a typeface (defends every entry path).
  // Case + decoration must also match, or a fold would silently drop an
  // uppercase/underlined variant into a plain one.
  const folded = system.textTokens.filter(
    (t) =>
      fromSet.has(t.name) &&
      t.fontFamily === into.fontFamily &&
      t.fontStyle === into.fontStyle &&
      t.textCase === into.textCase &&
      t.textDecoration === into.textDecoration,
  )
  if (!folded.length) return system

  const intoIds = new Set(into.fromIds)
  for (const t of folded) for (const id of t.fromIds) intoIds.add(id)

  // Remove only the tokens we actually folded (a cross-font member that was
  // skipped above stays put rather than vanishing).
  const foldedNames = new Set(folded.map((t) => t.name))
  const textTokens = system.textTokens
    .filter((t) => !foldedNames.has(t.name))
    .map((t) => (t.name === into.name ? { ...t, fromIds: [...intoIds] } : t))
  const usedSizeKeys = new Set(textTokens.map((t) => t.sizeKey))
  const fontSizes = system.fontSizes.filter((sz) => usedSizeKeys.has(sz.key))
  return { ...system, textTokens, fontSizes }
}

/** Fold redundant `from` semantic roles away, keeping `into`. */
function foldRoles(system: DesignSystem, s: MergeSuggestion): DesignSystem {
  if (!system.semanticColors.some((sem) => sem.name === s.into)) return system
  const fromSet = fromSetOf(s)
  if (!fromSet.size) return system
  return { ...system, semanticColors: system.semanticColors.filter((sem) => !fromSet.has(sem.name)) }
}

/** Defensive: if folding ever leaves two same-named primitives/tokens, combine
 *  their fromIds into the first occurrence (keeps names unique for apply). */
function dedupe(system: DesignSystem): DesignSystem {
  const mergeByName = <T extends { name: string; fromIds: string[] }>(items: T[]): T[] => {
    const byName = new Map<string, T>()
    for (const it of items) {
      const prev = byName.get(it.name)
      if (prev) prev.fromIds = [...new Set([...prev.fromIds, ...it.fromIds])]
      else byName.set(it.name, { ...it, fromIds: [...it.fromIds] })
    }
    return [...byName.values()]
  }
  return {
    ...system,
    colorPrimitives: mergeByName(system.colorPrimitives),
    textTokens: mergeByName(system.textTokens),
  }
}
