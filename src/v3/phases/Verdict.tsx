// Phase 3 — Verdict. A one-minute read of the system the AI proposed: what will
// exist (primitives, roles, text styles), what it consolidated (every merge with
// its reason and confidence), and the narrow, reversible adjustments the user may
// make before Apply. Everything renders from the effective system, which is always
// re-derived from the immutable validated base plus the overlay (see state/draft).

import { useState } from 'react'
import type { MergeSuggestion } from '../../shared/types'
import { effectiveSystem, renameRole, toggleMerge, type DraftState, type RenameError } from '../state/draft'
import type { PreviewState } from '../state/preview'

interface VerdictPhaseProps {
  draft: DraftState
  preview: PreviewState
  onChange: (next: DraftState) => void
  onBack: () => void
  onApply: () => void
}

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

export function VerdictPhase({ draft, preview, onChange, onBack, onApply }: VerdictPhaseProps) {
  const [editing, setEditing] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameError, setRenameError] = useState<RenameError | null>(null)

  const system = effectiveSystem(draft)
  const merges = draft.base.suggestedMerges ?? []
  const modeCount = system.modes?.length ?? 1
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

  return (
    <section className="phase">
      <button type="button" className="link" onClick={onBack}>
        Back
      </button>
      <h1 className="phase__title">Your design system</h1>
      <p className="phase__lead">
        {system.colorPrimitives.length} colors, {system.semanticColors.length} roles, {system.textTokens.length} text styles,{' '}
        {modeCount === 1 ? 'single mode' : `${modeCount} modes`}.
      </p>

      {system.colorPrimitives.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Colors</h2>
          <div className="swatches">
            {system.colorPrimitives.map((primitive) => (
              <div key={primitive.name} className="swatch" title={`${primitive.name} ${primitive.value}`}>
                <span className="swatch__chip" style={{ background: primitive.value }} aria-hidden="true" />
                <span className="swatch__name">{primitive.name}</span>
                <span className="swatch__value">{primitive.value}</span>
              </div>
            ))}
          </div>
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

      {system.textTokens.length > 0 ? (
        <div className="vsection">
          <h2 className="vsection__title">Text styles</h2>
          <ul className="specimens">
            {system.textTokens.map((token) => (
              <li key={token.name} className="specimen">
                <span
                  className="specimen__sample"
                  style={{ fontFamily: `${token.fontFamily}, sans-serif`, fontSize: Math.min(22, Math.max(12, token.fontSize)) }}
                >
                  {token.name}
                </span>
                <span className="specimen__spec">
                  {token.fontFamily} {token.fontStyle} {Math.round(token.fontSize)}px
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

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

      <button type="button" className="btn btn--primary" onClick={onApply}>
        Apply this system
      </button>
    </section>
  )
}
