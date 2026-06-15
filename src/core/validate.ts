// Token-name validation for the Refine step. Enforces the locked taxonomy
// shape (lowercase segments separated by "/" or "-") and flags duplicates so
// Apply can be blocked until the system is clean.

import type { DesignSystem } from '../shared/types'

// One or more segments of [a-z0-9] joined by "/" or "-". Allows the role/size
// and family/step patterns the pipeline produces (e.g. body/md-semibold).
const NAME_RE = /^[a-z0-9]+(?:[-/][a-z0-9]+)*$/

/** Returns a problem string for a single token name, or null when it's valid. */
export function validateTokenName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'empty'
  if (/\s/.test(name)) return 'spaces'
  if (!NAME_RE.test(trimmed)) return 'chars'
  return null
}

export type IssueScope = 'primitive' | 'semantic' | 'text'
export type IssueKind = 'empty' | 'spaces' | 'chars' | 'duplicate'

export interface NameIssue {
  scope: IssueScope
  index: number
  kind: IssueKind
}

function checkScope(scope: IssueScope, names: string[], out: NameIssue[]): void {
  const seen = new Map<string, number>()
  const firstFlagged = new Set<number>()
  names.forEach((name, index) => {
    const problem = validateTokenName(name)
    if (problem) out.push({ scope, index, kind: problem as IssueKind })
    const norm = name.trim().toLowerCase()
    const prev = seen.get(norm)
    if (prev !== undefined) {
      out.push({ scope, index, kind: 'duplicate' })
      // also flag the FIRST occurrence (once), so both rows of a clash light up
      if (!firstFlagged.has(prev)) {
        out.push({ scope, index: prev, kind: 'duplicate' })
        firstFlagged.add(prev)
      }
    } else seen.set(norm, index)
  })
}

/** All naming problems in a system, across the three editable scopes. */
export function validateSystem(system: DesignSystem): NameIssue[] {
  const issues: NameIssue[] = []
  checkScope(
    'primitive',
    system.colorPrimitives.map((p) => p.name),
    issues,
  )
  checkScope(
    'semantic',
    system.semanticColors.map((s) => s.name),
    issues,
  )
  checkScope(
    'text',
    system.textTokens.map((t) => t.name),
    issues,
  )
  return issues
}
