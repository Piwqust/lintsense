// Phase 3 — Verdict. M2 proves the boundary by showing counts from the validated
// draft. The concise summary (swatches, type specimens, merges with reasons +
// confidence, and document impact) lands in M3.

import type { DesignSystem } from '../../shared/types'

interface VerdictPhaseProps {
  draft: DesignSystem | null
  onBack: () => void
}

export function VerdictPhase({ draft, onBack }: VerdictPhaseProps) {
  return (
    <section className="phase">
      <button type="button" className="link" onClick={onBack}>
        Back
      </button>
      <h1 className="phase__title">Your design system</h1>
      {draft ? (
        <p className="phase__lead">
          {draft.colorPrimitives.length} colors, {draft.semanticColors.length} roles, {draft.textTokens.length} text styles,{' '}
          {(draft.suggestedMerges ?? []).length} proposed merges.
        </p>
      ) : (
        <p className="phase__lead">No system yet.</p>
      )}
      <p className="phase__todo">The full verdict summary arrives in M3.</p>
    </section>
  )
}
