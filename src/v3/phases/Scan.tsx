// Phase 1 — Scan. Pick a scope; the sandbox extracts the inventory. Covers the
// scanning (progress + cancel), empty-result, and idle states; the stale-scan
// guard lives in the pure reducer (state/scan.ts).

import { useState } from 'react'
import type { ScanScope } from '../../shared/types'
import { isEmptyInventory, type ScanState } from '../state/scan'

const SCOPES: { id: ScanScope; label: string }[] = [
  { id: 'selection', label: 'Current selection' },
  { id: 'page', label: 'This page' },
  { id: 'file', label: 'Whole file' },
]

interface ScanPhaseProps {
  scan: ScanState
  selectionCount: number | null
  lastScope: ScanScope
  onScan: (scope: ScanScope) => void
  onCancel: () => void
}

function emptyMessage(reason: ScanState['emptyReason']): string {
  switch (reason) {
    case 'empty_selection':
      return 'That selection has no colors or text. Select some layers and scan again.'
    case 'empty_page':
      return 'This page has no colors or text to extract.'
    case 'empty_file':
      return 'This file has no colors or text to extract.'
    default:
      return 'The scan found no colors or text. Try a different scope.'
  }
}

function scopeNoun(scope: ScanScope): string {
  return scope === 'file' ? 'file' : scope === 'page' ? 'page' : 'selection'
}

export function ScanPhase({ scan, selectionCount, lastScope, onScan, onCancel }: ScanPhaseProps) {
  const [scope, setScope] = useState<ScanScope>(() => (lastScope === 'selection' && selectionCount === 0 ? 'page' : lastScope))

  if (scan.status === 'scanning') {
    const { progress } = scan
    const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null
    return (
      <section className="phase">
        <h1 className="phase__title">Scanning</h1>
        <p className="phase__lead">Reading colors and text from your {scopeNoun(scope)}.</p>
        {pct === null ? (
          <div className="spinner" role="status" aria-label="Scanning" />
        ) : (
          <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress__fill" style={{ width: `${pct}%` }} />
          </div>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </section>
    )
  }

  const showEmpty = scan.status === 'done' && scan.inventory != null && isEmptyInventory(scan.inventory)
  const selectionDisabled = selectionCount === 0

  return (
    <section className="phase">
      <h1 className="phase__title">Build a design system</h1>
      <p className="phase__lead">Pick what LintSense should read. An AI turns it into a finished system.</p>
      {showEmpty ? (
        <p className="note" role="status">
          {emptyMessage(scan.emptyReason)}
        </p>
      ) : null}
      <fieldset className="scopes">
        <legend className="scopes__legend">Scope</legend>
        {SCOPES.map((option) => {
          const disabled = option.id === 'selection' && selectionDisabled
          return (
            <label key={option.id} className="scope" data-disabled={disabled}>
              <input
                type="radio"
                name="scope"
                value={option.id}
                checked={scope === option.id}
                disabled={disabled}
                onChange={() => setScope(option.id)}
              />
              <span className="scope__label">{option.label}</span>
              {option.id === 'selection' && selectionCount != null ? (
                <span className="scope__hint">
                  {selectionCount} {selectionCount === 1 ? 'layer' : 'layers'}
                </span>
              ) : null}
            </label>
          )
        })}
      </fieldset>
      <button
        type="button"
        className="btn btn--primary"
        onClick={() => onScan(scope)}
        disabled={scope === 'selection' && selectionDisabled}
      >
        Scan
      </button>
    </section>
  )
}
