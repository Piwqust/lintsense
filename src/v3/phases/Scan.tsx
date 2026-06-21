// Phase 1 — Scan. Pick a scope; the sandbox extracts the inventory. Covers the
// scanning (progress + cancel), empty-result, and idle states; the stale-scan
// guard lives in the pure reducer (state/scan.ts). The primary action is pinned to
// a footer bar that summarizes the live selection beside it.

import { useState } from 'react'
import type { ScanScope } from '../../shared/types'
import { isEmptyInventory, type ScanState } from '../state/scan'

const SCOPES: { id: ScanScope; label: string; hint: string }[] = [
  { id: 'selection', label: 'Current selection', hint: 'Only the layers you have selected' },
  { id: 'page', label: 'This page', hint: 'Every layer on the current page' },
  { id: 'file', label: 'Whole file', hint: 'All pages in the document' },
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

function ScopeIcon({ scope }: { scope: ScanScope }) {
  if (scope === 'selection') {
    return (
      <svg className="scope__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3" />
        <rect x="9" y="9" width="6" height="6" rx="1" />
      </svg>
    )
  }
  if (scope === 'page') {
    return (
      <svg className="scope__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M6 2h8l4 4v16H6z" />
        <path d="M14 2v4h4" />
      </svg>
    )
  }
  return (
    <svg className="scope__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 7l4-3h10l4 3v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
      <path d="M3 7h18M9 11h6" />
    </svg>
  )
}

export function ScanPhase({ scan, selectionCount, lastScope, onScan, onCancel }: ScanPhaseProps) {
  const [scope, setScope] = useState<ScanScope>(() => (lastScope === 'selection' && selectionCount === 0 ? 'page' : lastScope))

  if (scan.status === 'scanning') {
    const { progress } = scan
    const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null
    return (
      <section className="phase">
        <div className="phase__scroll">
          <h1 className="phase__title">Scanning</h1>
          <p className="phase__lead">Reading colors and text from your {scopeNoun(scope)}.</p>
          <div className="applyProgress">
            {pct === null ? (
              <div className="spinner" role="status" aria-label="Scanning" />
            ) : (
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="progress__fill" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        </div>
        <footer className="actionbar">
          <span className="actionbar__summary">This can take a moment on a large file.</span>
          <div className="actionbar__actions">
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </footer>
      </section>
    )
  }

  const showEmpty = scan.status === 'done' && scan.inventory != null && isEmptyInventory(scan.inventory)
  const selectionDisabled = selectionCount === 0
  const scanDisabled = scope === 'selection' && selectionDisabled

  return (
    <section className="phase">
      <div className="phase__scroll">
        <div className="hero">
          <svg className="hero__art" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="6" y="6" width="36" height="36" rx="6" />
            <circle cx="17" cy="17" r="4" fill="currentColor" stroke="none" />
            <path d="M6 33l9-9 7 7 6-6 14 14" />
          </svg>
          <h1 className="hero__title">Build a design system</h1>
          <p className="hero__sub">Scan what is on the canvas and an AI turns the colors and text into a finished, named system.</p>
        </div>

        {showEmpty ? (
          <p className="note" role="status">
            {emptyMessage(scan.emptyReason)}
          </p>
        ) : null}

        <fieldset className="scopes">
          <legend className="scopes__legend">What should LintSense read</legend>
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
                <ScopeIcon scope={option.id} />
                <span className="scope__label">{option.label}</span>
                {option.id === 'selection' && selectionCount != null ? (
                  <span className="scope__hint">
                    {selectionCount} {selectionCount === 1 ? 'layer' : 'layers'}
                  </span>
                ) : (
                  <span className="scope__hint">{option.hint}</span>
                )}
              </label>
            )
          })}
        </fieldset>
      </div>

      <footer className="actionbar">
        <span className="actionbar__summary">
          {scope === 'selection' && selectionCount != null ? (
            <>
              <strong>{selectionCount}</strong> {selectionCount === 1 ? 'layer' : 'layers'} selected
            </>
          ) : (
            <>
              Scanning <strong>{scopeNoun(scope)}</strong>
            </>
          )}
        </span>
        <div className="actionbar__actions">
          <button type="button" className="btn btn--primary" onClick={() => onScan(scope)} disabled={scanDisabled}>
            Scan
          </button>
        </div>
      </footer>
    </section>
  )
}
