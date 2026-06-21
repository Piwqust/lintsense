// Phase 3 — Verdict. The concise summary (system at a glance, merges with
// reasons + confidence, document impact) lands in M3.

interface VerdictPhaseProps {
  onBack: () => void
}

export function VerdictPhase({ onBack }: VerdictPhaseProps) {
  return (
    <section className="phase">
      <button type="button" className="link" onClick={onBack}>
        Back
      </button>
      <h1 className="phase__title">Your design system</h1>
      <p className="phase__todo">The verdict summary arrives in M3.</p>
    </section>
  )
}
