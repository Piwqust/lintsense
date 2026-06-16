import type { PreviewResult } from '../../shared/types'

export interface DraftChangeInput {
  renames?: Record<string, Record<string, string>>
  aliasOverrides?: Record<string, Record<string, string>>
  requestedMergeIds?: Iterable<string>
  appliedMergeIds?: Iterable<string>
  visibleDeviationCount?: number
  activePolicyFindingCount?: number
  validationIssueCount?: number
  preview?: PreviewResult | null
}

export interface DraftChangeSet {
  renameCount: number
  aliasOverrideCount: number
  requestedMergeCount: number
  appliedMergeCount: number
  visibleDeviationCount: number
  activePolicyFindingCount: number
  validationIssueCount: number
  previewRebindCount: number
  hasBlockers: boolean
}

function countChangedValues(groups?: Record<string, Record<string, string>>): number {
  if (!groups) return 0
  let total = 0
  for (const entries of Object.values(groups)) {
    for (const [before, after] of Object.entries(entries)) {
      if (before !== after) total++
    }
  }
  return total
}

function countIterable(values?: Iterable<string>): number {
  if (!values) return 0
  let total = 0
  for (const _value of values) total++
  return total
}

export function buildDraftChangeSet(input: DraftChangeInput): DraftChangeSet {
  const validationIssueCount = input.validationIssueCount ?? 0
  const previewRebindCount = input.preview ? input.preview.rebindColors + input.preview.rebindText : 0
  return {
    renameCount: countChangedValues(input.renames),
    aliasOverrideCount: countChangedValues(input.aliasOverrides),
    requestedMergeCount: countIterable(input.requestedMergeIds),
    appliedMergeCount: countIterable(input.appliedMergeIds),
    visibleDeviationCount: input.visibleDeviationCount ?? 0,
    activePolicyFindingCount: input.activePolicyFindingCount ?? 0,
    validationIssueCount,
    previewRebindCount,
    hasBlockers: validationIssueCount > 0,
  }
}
