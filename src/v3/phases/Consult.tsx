// Phase 2 — Consult the AI. The copy-paste and Cerebras flows land in M2; this
// shell only confirms the inventory arrived.

import type { Inventory } from '../../shared/types'

interface ConsultPhaseProps {
  inventory: Inventory | null
  onBack: () => void
}

export function ConsultPhase({ inventory, onBack }: ConsultPhaseProps) {
  return (
    <section className="phase">
      <button type="button" className="link" onClick={onBack}>
        Back
      </button>
      <h1 className="phase__title">Consult the AI</h1>
      <p className="phase__lead">
        {inventory ? `Scanned ${inventory.colors.length} colors and ${inventory.type.length} text styles.` : 'Nothing scanned yet.'}
      </p>
      <p className="phase__todo">The copy-paste and Cerebras flows arrive in M2.</p>
    </section>
  )
}
