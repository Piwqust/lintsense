// Phase 3 — Verdict, the review window. A tabbed, one-minute read of the system the
// AI proposed: a compact Summary (what it consolidated, the palette, the type ramp,
// where it lands), then Colors / Text / Merges for the detail. Everything renders
// from the effective system (immutable validated base + the reversible overlay), and
// each token shows the placement evidence behind it — where on the canvas the raw
// values it was built from actually sat — so the user can see why a role fits.

import { useMemo, useState } from 'react'
import type { Inventory, MergeSuggestion } from '../../shared/types'
import { effectiveSystem, renameRole, toggleMerge, type DraftState, type RenameError } from '../state/draft'
import type { PreviewState } from '../state/preview'
import { colorEvidence, colorIndex, summarize, textEvidence, textIndex, type ColorEvidence } from '../state/summary'

interface VerdictPhaseProps {
  draft: DraftState
  inventory: Inventory | null
  preview: PreviewState
  onChange: (next: DraftState) => void
  onBack: () => void
  onApply: () => void
}

type VerdictTab = 'summary' | 'colors' | 'text' | 'merges'

const KIND_LABEL: Record<MergeSuggestion['kind'], string> = { color: 'Color', size: 'Text size', role: 'Role' }

const RENAME_MESSAGE: Record<RenameError, string> = {
  empty: 'Enter a name.',
  invalid: 'Use lowercase letters, numbers, slashes, and hyphens only.',
  duplicate: 'Another role already uses that name.',
}

/** A merge's confidence as a percentage, or a tier label when the AI gave none. */
function confidenceLabel(merge: MergeSuggestion): string {
  if (typeof merge.confidence === 'number') return `${Math.round(merge.confidence * 100)}% sure`
  return merge.tier === 'recommended' ? 'Recommended' : 'Optional'
}

/** A short, human "where it sits" line from the placement evidence, or '' when none. */
function evidenceText(evidence: ColorEvidence): string {
  const parts: string[] = []
  if (evidence.roles.length) parts.push(`used as ${evidence.roles.join(', ')}`)
  if (evidence.near.length) parts.push(`near “${evidence.near[0]}”`)
  return parts.join(' · ')
}

/** Keep a specimen legible at panel scale without losing the size ordering. */
function clampSize(size: number): number {
  return Math.min(22, Math.max(12, size))
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  )
}

export function VerdictPhase({ draft, inventory, preview, onChange, onBack, onApply }: VerdictPhaseProps) {
  const [tab, setTab] = useState<VerdictTab>('summary')
  const [editing, setEditing] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameError, setRenameError] = useState<RenameError | null>(null)

  const system = effectiveSystem(draft)
  const merges = draft.base.suggestedMerges ?? []
  const summary = useMemo(() => summarize(system), [system])
  const rawColors = useMemo(() => colorIndex(inventory), [inventory])
  const rawText = useMemo(() => textIndex(inventory), [inventory])
  // A role shown in the effective system may already be renamed; map its current
  // name back to the immutable base name so a rename always keys the overlay
  // correctly (and renaming an already-renamed role replaces, not stacks).
  const originalByEffective = new Map(draft.base.semanticColors.map((role) => [draft.roleRenames[role.name] ?? role.name, role.name]))

  const startEditing = (name: string) => {
    setEditing(name)
    setRenameText(name)
    setRenameError(null)
  }

  const commitRename = (original: string) => {
    const result = renameRole(draft, original, renameText)
    if (result.error) {
      setRenameError(result.error)
      return
    }
    onChange(result.state)
    setEditing(null)
    setRenameError(null)
  }

  const tabs: { id: VerdictTab; label: string }[] = [
    { id: 'summary', label: 'Summary' },
    { id: 'colors', label: 'Colors' },
    { id: 'text', label: 'Text' },
    { id: 'merges', label: merges.length ? `Merges (${merges.length})` : 'Merges' },
  ]

  const renderSummary = () => (
    <div className="vstack">
      <div className="proposal">
        <p className="proposal__line">
          <strong>{summary.scannedColors}</strong> scanned {summary.scannedColors === 1 ? 'color' : 'colors'} {'→'}{' '}
          <strong>{summary.colorTokens}</strong> color {summary.colorTokens === 1 ? 'token' : 'tokens'} and{' '}
          <strong>{summary.roleTokens}</strong> {summary.roleTokens === 1 ? 'role' : 'roles'}
        </p>
        <p className="proposal__line">
          <strong>{summary.scannedText}</strong> scanned text {summary.scannedText === 1 ? 'use' : 'uses'} {'→'}{' '}
          <strong>{summary.textTokens}</strong> text {summary.textTokens === 1 ? 'style' : 'styles'}
          {summary.modeCount > 1 ? ` · ${summary.modeCount} modes` : ''}
        </p>
      </div>

      <p className="disclaimer">
        <InfoIcon />
        <span>AI-generated and strictly validated — review the colors, text, and merges below before you apply.</span>
      </p>

      {system.colorPrimitives.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Palette</h2>
          <div className="strip">
            {system.colorPrimitives.map((primitive) => (
              <span
                key={primitive.name}
                className="strip__chip"
                style={{ background: primitive.value }}
                title={`${primitive.name} ${primitive.value}`}
              />
            ))}
          </div>
        </div>
      ) : null}

      {system.textTokens.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Type ramp</h2>
          <ul className="ramp">
            {system.textTokens.slice(0, 6).map((token) => (
              <li key={token.name} className="ramp__row">
                <span
                  className="ramp__sample"
                  style={{ fontFamily: `${token.fontFamily}, sans-serif`, fontSize: clampSize(token.fontSize) }}
                >
                  {token.name}
                </span>
                <span className="ramp__spec">{Math.round(token.fontSize)}px</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="vsection">
        <h2 className="vsection__title">Consolidations</h2>
        <p className="note">
          {merges.length === 0
            ? 'Nothing else worth merging — every scanned value is kept as its own token.'
            : `${merges.length} optional ${merges.length === 1 ? 'merge is' : 'merges are'} proposed. Review them in the Merges tab.`}
        </p>
      </div>

      <div className="vsection">
        <h2 className="vsection__title">Where it lands</h2>
        {preview.status === 'done' && preview.result ? (
          <p className="note">
            Rebinds {preview.result.rebindColors} color uses and {preview.result.rebindText} text uses, and links {preview.result.styles}{' '}
            existing styles. User-owned and unrelated content is left untouched.
          </p>
        ) : (
          <p className="note">Calculating where this lands in your file...</p>
        )}
      </div>
    </div>
  )

  const renderColors = () => (
    <div className="vstack">
      {system.colorPrimitives.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Colors</h2>
          <ul className="tokenlist">
            {system.colorPrimitives.map((primitive) => {
              const evidence = colorEvidence(primitive.fromIds, rawColors)
              const note = evidenceText(evidence)
              return (
                <li key={primitive.name} className="tokenrow" title={`${primitive.name} ${primitive.value}`}>
                  <span className="tokenrow__chip" style={{ background: primitive.value }} aria-hidden="true" />
                  <span className="tokenrow__main">
                    <span className="tokenrow__name">{primitive.name}</span>
                    {note ? <span className="tokenrow__evidence">{note}</span> : null}
                  </span>
                  <span className="tokenrow__value">{primitive.value}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      {system.semanticColors.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Roles</h2>
          <ul className="roles">
            {system.semanticColors.map((role) => {
              const original = originalByEffective.get(role.name) ?? role.name
              return (
                <li key={role.name} className="role">
                  {editing === role.name ? (
                    <span className="role__edit">
                      <input
                        className="input input--inline"
                        value={renameText}
                        autoFocus
                        aria-label={`Rename ${role.name}`}
                        onChange={(event) => setRenameText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') commitRename(original)
                          if (event.key === 'Escape') setEditing(null)
                        }}
                      />
                      <button type="button" className="btn btn--small" onClick={() => commitRename(original)}>
                        Save
                      </button>
                      {renameError ? <span className="role__error">{RENAME_MESSAGE[renameError]}</span> : null}
                    </span>
                  ) : (
                    <button type="button" className="role__name" onClick={() => startEditing(role.name)} title="Rename this role">
                      {role.name}
                    </button>
                  )}
                  <span className="role__alias">{role.alias}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )

  const renderText = () => (
    <div className="vsection">
      <h2 className="vsection__title">Text styles</h2>
      {system.textTokens.length === 0 ? (
        <p className="note">No text styles in this system.</p>
      ) : (
        <ul className="specimens">
          {system.textTokens.map((token) => {
            const roles = textEvidence(token.fromIds, rawText)
            return (
              <li key={token.name} className="specimen">
                <span
                  className="specimen__sample"
                  style={{ fontFamily: `${token.fontFamily}, sans-serif`, fontSize: clampSize(token.fontSize) }}
                >
                  {token.name}
                </span>
                <span className="specimen__meta">
                  <span className="specimen__spec">
                    {token.fontFamily} {token.fontStyle} {Math.round(token.fontSize)}px
                  </span>
                  {roles.length ? <span className="specimen__evidence">in {roles.join(', ')}</span> : null}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const renderMerges = () => (
    <div className="vsection">
      <h2 className="vsection__title">Consolidations</h2>
      {merges.length === 0 ? (
        <p className="note">The AI found nothing worth merging. Every scanned value is kept as its own token.</p>
      ) : (
        <ul className="merges">
          {merges.map((merge) => {
            const active = draft.selectedMerges.has(merge.id)
            return (
              <li key={merge.id} className="merge">
                <label className="merge__head">
                  <input type="checkbox" checked={active} onChange={() => onChange(toggleMerge(draft, merge.id))} />
                  <span className="merge__kind">{KIND_LABEL[merge.kind]}</span>
                  <span className="merge__move">
                    {merge.from.join(', ')} {'→'} {merge.into}
                  </span>
                  <span className="merge__confidence">{confidenceLabel(merge)}</span>
                </label>
                <p className="merge__why">{merge.rationale}</p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const landSummary =
    preview.status === 'done' && preview.result ? (
      <>
        Rebinds <strong>{preview.result.rebindColors + preview.result.rebindText}</strong> uses
      </>
    ) : (
      'Calculating reach…'
    )

  return (
    <section className="phase">
      <div className="phase__scroll">
        <h1 className="phase__title">Your design system</h1>
        <p className="phase__lead">
          {summary.colorTokens} colors, {summary.roleTokens} roles, {summary.textTokens} text styles,{' '}
          {summary.modeCount === 1 ? 'single mode' : `${summary.modeCount} modes`}.
        </p>

        <div className="tabs" role="tablist" aria-label="Review sections">
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className="tabs__btn"
              data-active={tab === entry.id}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div className="tabpanel" role="tabpanel">
          {tab === 'summary' ? renderSummary() : null}
          {tab === 'colors' ? renderColors() : null}
          {tab === 'text' ? renderText() : null}
          {tab === 'merges' ? renderMerges() : null}
        </div>
      </div>

      <footer className="actionbar">
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          Back
        </button>
        <span className="actionbar__summary">{landSummary}</span>
        <div className="actionbar__actions">
          <button type="button" className="btn btn--primary" onClick={onApply}>
            Apply
          </button>
        </div>
      </footer>
    </section>
  )
}
