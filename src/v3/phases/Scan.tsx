// Phase 1 — Scan. Pick a scope; the sandbox extracts the inventory. The full
// state set (selection count, progress, cancel, empty/error) lands in M1.

import type { ScanScope } from '../../shared/types'
import type { V3Settings } from '../state/settings'

const SCOPES: { id: ScanScope; label: string }[] = [
  { id: 'selection', label: 'Current selection' },
  { id: 'page', label: 'This page' },
  { id: 'file', label: 'Whole file' },
]

interface ScanPhaseProps {
  settings: V3Settings
  onScan: (scope: ScanScope) => void
}

export function ScanPhase({ settings, onScan }: ScanPhaseProps) {
  return (
    <section className="phase">
      <h1 className="phase__title">Build a design system</h1>
      <p className="phase__lead">Pick what LintSense should read. An AI turns it into a finished system.</p>
      <div className="phase__choices">
        {SCOPES.map((scope) => (
          <button
            key={scope.id}
            type="button"
            className="choice"
            data-active={settings.lastScope === scope.id}
            onClick={() => onScan(scope.id)}
          >
            {scope.label}
          </button>
        ))}
      </div>
    </section>
  )
}
