// Pure, deterministic merge analysis and replay. This module never touches
// Figma and never mutates the base system or suggestion objects.

import type {
  DesignSystem,
  MergeAliasChange,
  MergeAxisRemoval,
  MergeConflict,
  MergeConflictCode,
  MergeDryRun,
  MergeJournalEntry,
  MergeReplay,
  MergeRevertResult,
  MergeSuggestion,
  MergeTokenCounts,
} from '../shared/types'

function cloneSystem(base: DesignSystem): DesignSystem {
  return {
    ...base,
    colorPrimitives: base.colorPrimitives.map((p) => ({ ...p, fromIds: [...p.fromIds], pages: p.pages && [...p.pages] })),
    semanticColors: base.semanticColors.map((s) => ({ ...s })),
    fontFamilies: base.fontFamilies.map((f) => ({ ...f })),
    fontWeights: base.fontWeights.map((w) => ({ ...w })),
    fontSizes: base.fontSizes.map((s) => ({ ...s })),
    lineHeights: base.lineHeights?.map((l) => ({ ...l })),
    letterSpacings: base.letterSpacings?.map((l) => ({ ...l })),
    textTokens: base.textTokens.map((t) => ({ ...t, fromIds: [...t.fromIds], pages: t.pages && [...t.pages] })),
    modes: base.modes && [...base.modes],
    suggestedMerges: base.suggestedMerges?.map((s) => ({ ...s, from: [...s.from] })),
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    )
  }
  return value
}

export function fingerprintSystem(system: DesignSystem): string {
  return JSON.stringify(canonical(system))
}

function counts(system: DesignSystem): MergeTokenCounts {
  return {
    colorPrimitives: system.colorPrimitives.length,
    semanticColors: system.semanticColors.length,
    textTokens: system.textTokens.length,
    fontFamilies: system.fontFamilies.length,
    fontWeights: system.fontWeights.length,
    fontSizes: system.fontSizes.length,
    lineHeights: system.lineHeights?.length ?? 0,
    letterSpacings: system.letterSpacings?.length ?? 0,
  }
}

function alphaOf(value: string): number {
  return /^#[0-9a-f]{8}$/i.test(value) ? parseInt(value.slice(7, 9), 16) : 255
}

function sourceNames(suggestion: MergeSuggestion): string[] {
  return [...new Set(suggestion.from.filter((name) => name !== suggestion.into))]
}

function addConflict(conflicts: MergeConflict[], code: MergeConflictCode, message: string, item?: string): void {
  if (!conflicts.some((conflict) => conflict.code === code && conflict.item === item)) {
    conflicts.push({ code, message, item })
  }
}

function aliasesForColor(system: DesignSystem, from: Set<string>, into: string): MergeAliasChange[] {
  const changes: MergeAliasChange[] = []
  const hasDarkMode = (system.modes?.length ?? 1) > 1
  for (const role of system.semanticColors) {
    if (from.has(role.alias)) {
      changes.push({ role: role.name, mode: 'light', from: role.alias, to: into })
    }
    const dark = role.darkAlias ?? role.alias
    if ((hasDarkMode || role.darkAlias !== undefined) && from.has(dark)) {
      changes.push({ role: role.name, mode: 'dark', from: dark, to: into })
    }
  }
  return changes
}

function cleanTypographyAxes(system: DesignSystem): DesignSystem {
  const familyKeys = new Set(system.textTokens.map((token) => token.familyKey))
  const weightKeys = new Set(system.textTokens.map((token) => token.weightKey))
  const sizeKeys = new Set(system.textTokens.map((token) => token.sizeKey))
  const lineHeightKeys = new Set(system.textTokens.flatMap((token) => (token.lineHeightKey ? [token.lineHeightKey] : [])))
  const letterSpacingKeys = new Set(system.textTokens.flatMap((token) => (token.letterSpacingKey ? [token.letterSpacingKey] : [])))
  return {
    ...system,
    fontFamilies: system.fontFamilies.filter((axis) => familyKeys.has(axis.key)),
    fontWeights: system.fontWeights.filter((axis) => weightKeys.has(axis.key)),
    fontSizes: system.fontSizes.filter((axis) => sizeKeys.has(axis.key)),
    lineHeights: system.lineHeights?.filter((axis) => lineHeightKeys.has(axis.key)),
    letterSpacings: system.letterSpacings?.filter((axis) => letterSpacingKeys.has(axis.key)),
  }
}

function foldCandidate(system: DesignSystem, suggestion: MergeSuggestion): DesignSystem {
  const next = cloneSystem(system)
  const from = new Set(sourceNames(suggestion))

  if (suggestion.kind === 'color') {
    const survivor = next.colorPrimitives.find((item) => item.name === suggestion.into)
    const removed = next.colorPrimitives.filter((item) => from.has(item.name))
    if (!survivor || removed.length !== from.size) return next
    survivor.fromIds = [...new Set([...survivor.fromIds, ...removed.flatMap((item) => item.fromIds)])]
    next.colorPrimitives = next.colorPrimitives.filter((item) => !from.has(item.name))
    next.semanticColors = next.semanticColors.map((role) => ({
      ...role,
      alias: from.has(role.alias) ? suggestion.into : role.alias,
      darkAlias: role.darkAlias && from.has(role.darkAlias) ? suggestion.into : role.darkAlias,
    }))
    return next
  }

  if (suggestion.kind === 'size') {
    const survivor = next.textTokens.find((item) => item.name === suggestion.into)
    const removed = next.textTokens.filter((item) => from.has(item.name))
    if (!survivor || removed.length !== from.size) return next
    survivor.fromIds = [...new Set([...survivor.fromIds, ...removed.flatMap((item) => item.fromIds)])]
    next.textTokens = next.textTokens.filter((item) => !from.has(item.name))
    return cleanTypographyAxes(next)
  }

  next.semanticColors = next.semanticColors.filter((item) => !from.has(item.name))
  return next
}

function duplicateKeys(system: DesignSystem): string[] {
  const duplicateValues = (values: string[], label: string) => {
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const value of values) {
      if (seen.has(value)) duplicates.add(`${label}:${value}`)
      seen.add(value)
    }
    return [...duplicates]
  }
  return [
    ...duplicateValues(
      system.colorPrimitives.map((item) => item.name),
      'color',
    ),
    ...duplicateValues(
      system.semanticColors.map((item) => item.name),
      'role',
    ),
    ...duplicateValues(
      system.textTokens.map((item) => item.name),
      'text',
    ),
    ...duplicateValues(
      system.fontFamilies.map((item) => item.key),
      'family',
    ),
    ...duplicateValues(
      system.fontWeights.map((item) => item.key),
      'weight',
    ),
    ...duplicateValues(
      system.fontSizes.map((item) => item.key),
      'size',
    ),
    ...duplicateValues(system.lineHeights?.map((item) => item.key) ?? [], 'line-height'),
    ...duplicateValues(system.letterSpacings?.map((item) => item.key) ?? [], 'letter-spacing'),
  ]
}

function hasAliasCycle(system: DesignSystem): boolean {
  // Semantic aliases point only to primitives in the current two-tier model.
  // Inspect a malformed future primitive-alias shape defensively, but never
  // mistake semantic token names for graph edges.
  const primitiveNames = new Set(system.colorPrimitives.map((primitive) => primitive.name))
  const graph = new Map<string, string[]>()
  for (const primitive of system.colorPrimitives) {
    const alias = (primitive as unknown as { alias?: unknown }).alias
    graph.set(primitive.name, typeof alias === 'string' && primitiveNames.has(alias) ? [alias] : [])
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (name: string): boolean => {
    if (visiting.has(name)) return true
    if (visited.has(name)) return false
    visiting.add(name)
    if ((graph.get(name) ?? []).some(visit)) return true
    visiting.delete(name)
    visited.add(name)
    return false
  }
  return [...primitiveNames].some(visit)
}

function removedAxes(before: DesignSystem, after: DesignSystem): MergeAxisRemoval[] {
  const diff = (axis: MergeAxisRemoval['axis'], previous: { key: string }[] | undefined, current: { key: string }[] | undefined) => {
    const kept = new Set((current ?? []).map((item) => item.key))
    return (previous ?? []).filter((item) => !kept.has(item.key)).map((item) => ({ axis, key: item.key }))
  }
  return [
    ...diff('fontFamilies', before.fontFamilies, after.fontFamilies),
    ...diff('fontWeights', before.fontWeights, after.fontWeights),
    ...diff('fontSizes', before.fontSizes, after.fontSizes),
    ...diff('lineHeights', before.lineHeights, after.lineHeights),
    ...diff('letterSpacings', before.letterSpacings, after.letterSpacings),
  ]
}

function poolFor(system: DesignSystem, kind: MergeSuggestion['kind']): { name: string }[] {
  if (kind === 'color') return system.colorPrimitives
  if (kind === 'size') return system.textTokens
  return system.semanticColors
}

export function dryRunMerge(system: DesignSystem, suggestion: MergeSuggestion): MergeDryRun {
  const before = cloneSystem(system)
  const conflicts: MergeConflict[] = []
  const pool = poolFor(before, suggestion.kind)
  const byName = new Map(pool.map((item) => [item.name, item]))
  const fromNames = sourceNames(suggestion)

  if (!byName.has(suggestion.into)) {
    addConflict(conflicts, 'dest-missing', `Destination "${suggestion.into}" no longer exists.`, suggestion.into)
  }
  for (const name of fromNames) {
    if (!byName.has(name)) addConflict(conflicts, 'source-missing', `Source "${name}" no longer exists.`, name)
  }

  if (suggestion.kind === 'color' && byName.has(suggestion.into)) {
    const destination = before.colorPrimitives.find((item) => item.name === suggestion.into)!
    for (const name of fromNames) {
      const source = before.colorPrimitives.find((item) => item.name === name)
      if (source && alphaOf(source.value) !== alphaOf(destination.value)) {
        addConflict(conflicts, 'opacity-mismatch', `"${name}" and "${suggestion.into}" use different opacity values.`, name)
      }
    }
  }

  if (suggestion.kind === 'size' && byName.has(suggestion.into)) {
    const destination = before.textTokens.find((item) => item.name === suggestion.into)!
    for (const name of fromNames) {
      const source = before.textTokens.find((item) => item.name === name)
      if (
        source &&
        (source.fontFamily !== destination.fontFamily ||
          source.fontStyle !== destination.fontStyle ||
          source.textCase !== destination.textCase ||
          source.textDecoration !== destination.textDecoration)
      ) {
        addConflict(conflicts, 'font-mismatch', `"${name}" differs in family, weight, italic, case, or decoration.`, name)
      }
    }
  }

  if (suggestion.kind === 'role' && byName.has(suggestion.into)) {
    const destination = before.semanticColors.find((item) => item.name === suggestion.into)!
    for (const name of fromNames) {
      const source = before.semanticColors.find((item) => item.name === name)
      if (
        source &&
        (source.alias !== destination.alias || (source.darkAlias ?? source.alias) !== (destination.darkAlias ?? destination.alias))
      ) {
        addConflict(conflicts, 'mode-mismatch', `"${name}" and "${suggestion.into}" resolve to different Light or Dark values.`, name)
      }
    }
  }

  if (hasAliasCycle(before)) {
    addConflict(conflicts, 'alias-cycle', 'Semantic aliases contain a cycle.')
  }

  const hasAllItems = byName.has(suggestion.into) && fromNames.every((name) => byName.has(name))
  const candidate = hasAllItems ? foldCandidate(before, suggestion) : before
  if (hasAliasCycle(candidate)) {
    addConflict(conflicts, 'alias-cycle', 'This merge would leave a semantic alias cycle.')
  }
  const existingDuplicates = new Set(duplicateKeys(before))
  const introducedDuplicates = duplicateKeys(candidate).filter((duplicate) => !existingDuplicates.has(duplicate))
  for (const duplicate of introducedDuplicates) {
    addConflict(conflicts, 'duplicate-after-merge', `The merge would leave duplicate token or axis key "${duplicate}".`, duplicate)
  }
  const relevantNames = new Set([suggestion.into, ...fromNames])
  const relevantLabel = suggestion.kind === 'color' ? 'color' : suggestion.kind === 'size' ? 'text' : 'role'
  for (const duplicate of existingDuplicates) {
    const [label, name] = duplicate.split(':', 2)
    if (label === relevantLabel && relevantNames.has(name)) {
      addConflict(conflicts, 'duplicate-after-merge', `The merge is ambiguous because "${name}" is duplicated.`, duplicate)
    }
  }

  const from = new Set(fromNames)
  const moved =
    suggestion.kind === 'color'
      ? (() => {
          const existing = new Set(before.colorPrimitives.find((item) => item.name === suggestion.into)?.fromIds ?? [])
          return before.colorPrimitives
            .filter((item) => from.has(item.name))
            .flatMap((item) => item.fromIds)
            .filter((id) => !existing.has(id))
        })()
      : suggestion.kind === 'size'
        ? (() => {
            const existing = new Set(before.textTokens.find((item) => item.name === suggestion.into)?.fromIds ?? [])
            return before.textTokens
              .filter((item) => from.has(item.name))
              .flatMap((item) => item.fromIds)
              .filter((id) => !existing.has(id))
          })()
        : []
  const aliasesRepointed = suggestion.kind === 'color' ? aliasesForColor(before, from, suggestion.into) : []
  return {
    suggestionId: suggestion.id,
    wouldFold: fromNames,
    sourceIdsMoved: [...new Set(moved)],
    aliasesRepointed,
    removedAxisKeys: removedAxes(before, candidate),
    before: counts(before),
    after: counts(candidate),
    conflicts,
    canApply: conflicts.length === 0 && fromNames.length > 0,
  }
}

function valueFor(system: DesignSystem, suggestion: MergeSuggestion, name: string): unknown {
  return poolFor(system, suggestion.kind).find((item) => item.name === name)
}

export function applyMerge(
  system: DesignSystem,
  suggestion: MergeSuggestion,
): { system: DesignSystem; dryRun: MergeDryRun; journal: MergeJournalEntry | null } {
  const before = cloneSystem(system)
  const dryRun = dryRunMerge(before, suggestion)
  if (!dryRun.canApply) return { system: before, dryRun, journal: null }

  const after = foldCandidate(before, suggestion)
  const journal: MergeJournalEntry = {
    suggestionId: suggestion.id,
    beforeFingerprint: fingerprintSystem(before),
    afterFingerprint: fingerprintSystem(after),
    removedValues: dryRun.wouldFold.map((name) => ({
      kind: suggestion.kind,
      name,
      value: structuredCloneValue(valueFor(before, suggestion, name)),
    })),
    survivorState: {
      before: structuredCloneValue(valueFor(before, suggestion, suggestion.into)),
      after: structuredCloneValue(valueFor(after, suggestion, suggestion.into)),
    },
    aliasChanges: dryRun.aliasesRepointed.map((change) => ({ ...change })),
    removedAxes: dryRun.removedAxisKeys.map((axis) => ({ ...axis })),
    beforeSystem: cloneSystem(before),
  }
  return { system: after, dryRun, journal }
}

function structuredCloneValue<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T)
}

export function replayMergeSuggestions(base: DesignSystem, activeSuggestionIds: ReadonlySet<string>): MergeReplay {
  let system = cloneSystem(base)
  const journal: MergeJournalEntry[] = []
  const dryRuns: Record<string, MergeDryRun> = {}
  for (const suggestion of base.suggestedMerges ?? []) {
    if (!activeSuggestionIds.has(suggestion.id)) continue
    const applied = applyMerge(system, suggestion)
    dryRuns[suggestion.id] = applied.dryRun
    system = applied.system
    if (applied.journal) journal.push(applied.journal)
  }
  return {
    system,
    journal,
    appliedSuggestionIds: journal.map((entry) => entry.suggestionId),
    dryRuns,
  }
}

export function applyMergeSuggestions(base: DesignSystem, accepted: ReadonlySet<string>): DesignSystem {
  return replayMergeSuggestions(base, accepted).system
}

export function revertMerge(system: DesignSystem, entry: MergeJournalEntry): MergeRevertResult {
  if (fingerprintSystem(system) !== entry.afterFingerprint) {
    return { ok: false, reason: 'stale-journal', system: cloneSystem(system) }
  }
  return { ok: true, system: cloneSystem(entry.beforeSystem) }
}
