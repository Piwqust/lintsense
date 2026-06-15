import type { LegacyTypographyCleanupCandidate, LegacyTypographyCleanupPreview, LegacyTypographyCleanupResult } from '../shared/types'

const MANAGED_MARK = 'LintSense'
const LEGACY_PREFIXES = ['font/family/', 'font/weight/', 'font/size/', 'font/line-height/', 'font/letter-spacing/']

function isManagedLegacy(variable: Variable, collectionName: string): boolean {
  return (
    collectionName === 'Primitives' &&
    (variable.description ?? '').includes(MANAGED_MARK) &&
    LEGACY_PREFIXES.some((prefix) => variable.name.toLowerCase().startsWith(prefix))
  )
}

export async function previewLegacyTypographyCleanup(): Promise<LegacyTypographyCleanupPreview> {
  const candidates: LegacyTypographyCleanupCandidate[] = []
  for (const collection of await figma.variables.getLocalVariableCollectionsAsync()) {
    for (const id of collection.variableIds) {
      const variable = await figma.variables.getVariableByIdAsync(id)
      if (!variable || !isManagedLegacy(variable, collection.name)) continue
      candidates.push({ id: variable.id, name: variable.name, collection: collection.name })
    }
  }
  return { candidates: candidates.sort((a, b) => a.name.localeCompare(b.name)) }
}

export async function applyLegacyTypographyCleanup(ids: readonly string[]): Promise<LegacyTypographyCleanupResult> {
  const allowed = new Map((await previewLegacyTypographyCleanup()).candidates.map((candidate) => [candidate.id, candidate]))
  const result: LegacyTypographyCleanupResult = { removed: 0, skipped: 0, errors: [] }
  for (const id of [...new Set(ids)]) {
    if (!allowed.has(id)) {
      result.skipped++
      continue
    }
    try {
      const variable = await figma.variables.getVariableByIdAsync(id)
      if (!variable) {
        result.skipped++
        continue
      }
      variable.remove()
      result.removed++
    } catch (error) {
      result.errors.push(error instanceof Error ? error.message : String(error))
    }
  }
  return result
}
