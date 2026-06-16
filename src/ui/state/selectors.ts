import type { ApplyResult, DesignSystem, DeviationInbox, Inventory, PolicyReport, PreviewResult } from '../../shared/types'

export interface TransformationCounts {
  foundColors: number
  foundTextStyles: number
  proposedColorPrimitives: number
  proposedSemanticColors: number
  proposedTextStyles: number
  appliedVariables: number | null
  appliedTextStyles: number | null
}

export interface ManagerBadges {
  inbox: number
  library: number
  changes: number
}

export function selectTransformationCounts(
  inventory: Inventory | null,
  system: DesignSystem | null,
  result?: ApplyResult | null,
): TransformationCounts {
  return {
    foundColors: inventory?.colors.length ?? 0,
    foundTextStyles: inventory?.type.length ?? 0,
    proposedColorPrimitives: system?.colorPrimitives.length ?? 0,
    proposedSemanticColors: system?.semanticColors.length ?? 0,
    proposedTextStyles: system?.textTokens.length ?? 0,
    appliedVariables: result ? result.variables : null,
    appliedTextStyles: result ? result.textStyles : null,
  }
}

export function selectManagerBadges(
  inbox: DeviationInbox | null,
  policy: PolicyReport | null,
  preview: PreviewResult | null,
): ManagerBadges {
  return {
    inbox: (inbox?.visible.length ?? 0) + (policy?.findings.filter((finding) => !finding.excepted).length ?? 0),
    library: 0,
    changes: preview ? preview.rebindColors + preview.rebindText + preview.styles : 0,
  }
}

export function formatAppliedState(counts: TransformationCounts): 'not-applied' | 'applied' {
  return counts.appliedVariables === null && counts.appliedTextStyles === null ? 'not-applied' : 'applied'
}
