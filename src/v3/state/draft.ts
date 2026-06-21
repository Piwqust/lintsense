// The verdict's reversible-adjustment spine. The validated AI reply is an
// IMMUTABLE base; the only things the user can change are an overlay: which
// suggested merges are active, and a few role renames. The effective system the
// verdict shows (and Apply consumes) is always re-derived from the base + overlay,
// so every adjustment is reversible and the base is never mutated.
//
// Kept pure (no React, no figma) so the immutability guarantee is unit-testable.

import { applyMergeSuggestions } from '../../core/merge'
import { validateTokenName } from '../../core/validate'
import type { DesignSystem } from '../../shared/types'

export interface DraftState {
  /** The strictly validated reply. Never mutated after Consult hands it up. */
  readonly base: DesignSystem
  /** suggestedMerge ids that are currently folded into the effective system. */
  readonly selectedMerges: ReadonlySet<string>
  /** semanticColor original-name -> chosen new name. Absent = keep the AI name. */
  readonly roleRenames: Readonly<Record<string, string>>
}

/** Seed a draft from a validated reply: the safe/recommended merges
 *  (`defaultSelected`) start active, so the default verdict needs no editing. */
export function initDraft(base: DesignSystem): DraftState {
  const selected = new Set((base.suggestedMerges ?? []).filter((merge) => merge.defaultSelected).map((merge) => merge.id))
  return { base, selectedMerges: selected, roleRenames: {} }
}

/** Toggle one suggested merge on or off. */
export function toggleMerge(state: DraftState, id: string): DraftState {
  const next = new Set(state.selectedMerges)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return { ...state, selectedMerges: next }
}

/** Why a role rename was refused, or null when it is accepted/cleared. */
export type RenameError = 'empty' | 'invalid' | 'duplicate'

/** Result of attempting a role rename: the next state, plus any rejection reason
 *  (the state is returned unchanged on rejection so the UI can surface `error`). */
export interface RenameResult {
  state: DraftState
  error: RenameError | null
}

/** Rename one semantic role. Clearing it (empty or back to the original) drops the
 *  overlay entry. A malformed name or a collision with another role is refused. */
export function renameRole(state: DraftState, original: string, name: string): RenameResult {
  const trimmed = name.trim()
  const roleRenames = { ...state.roleRenames }
  if (!trimmed || trimmed === original) {
    delete roleRenames[original]
    return { state: { ...state, roleRenames }, error: null }
  }
  if (validateTokenName(trimmed)) return { state, error: 'invalid' }
  // The new name must not collide with another role's effective name.
  const taken = new Set(
    state.base.semanticColors.filter((role) => role.name !== original).map((role) => roleRenames[role.name] ?? role.name),
  )
  if (taken.has(trimmed)) return { state, error: 'duplicate' }
  roleRenames[original] = trimmed
  return { state: { ...state, roleRenames }, error: null }
}

/** Apply the role-rename overlay to a system without touching anything else. */
function applyRoleRenames(system: DesignSystem, renames: Readonly<Record<string, string>>): DesignSystem {
  if (Object.keys(renames).length === 0) return system
  return {
    ...system,
    semanticColors: system.semanticColors.map((role) => (renames[role.name] ? { ...role, name: renames[role.name] } : role)),
  }
}

/** The system the verdict renders and Apply consumes: base + active merges +
 *  role renames. Always derived fresh; never a mutation of the base. */
export function effectiveSystem(state: DraftState): DesignSystem {
  const merged = applyMergeSuggestions(state.base, state.selectedMerges)
  return applyRoleRenames(merged, state.roleRenames)
}
