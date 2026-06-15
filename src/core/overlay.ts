// Pure overlay transforms applied on top of the merged/themed DesignSystem in
// Refine. Kept out of ui.tsx so they're unit-testable: the alias/rename cascade
// has subtle interactions with dark-mode (darkAlias) that need coverage.

import type { DesignSystem } from '../shared/types'

export type ModeKey = 'light' | 'dark'

/** A name-keyed rename overlay applied on top of the merged system. Keyed by the
 *  item's canonical (post-merge) name so it survives merge-suggestion toggling. */
export type RenameMaps = { prim: Record<string, string>; sem: Record<string, string>; text: Record<string, string> }

/** Per-mode role→primitive repoint overlays, keyed by canonical role name. */
export type AliasOverrides = { light: Record<string, string>; dark: Record<string, string> }

/** Repoint semantic roles to a chosen primitive (canonical name), per mode.
 *  Applied before renames so a later primitive rename still cascades into the
 *  new alias. */
export function applyAliases(s: DesignSystem, o: AliasOverrides): DesignSystem {
  return {
    ...s,
    semanticColors: s.semanticColors.map((c) => ({
      ...c,
      alias: o.light[c.name] ?? c.alias,
      darkAlias: o.dark[c.name] ?? c.darkAlias,
    })),
  }
}

/** Apply the rename overlay. A primitive rename must cascade into BOTH the
 *  light `alias` AND the `darkAlias` of every role that resolves to it —
 *  otherwise a renamed primitive leaves `darkAlias` dangling and the Dark mode
 *  silently falls back to the Light color at apply time. */
export function applyRenames(s: DesignSystem, r: RenameMaps): DesignSystem {
  const pm = (n: string | undefined) => (n === undefined ? undefined : (r.prim[n] ?? n))
  return {
    ...s,
    colorPrimitives: s.colorPrimitives.map((p) => ({ ...p, name: pm(p.name)! })),
    semanticColors: s.semanticColors.map((c) => ({
      ...c,
      name: r.sem[c.name] ?? c.name,
      alias: pm(c.alias)!,
      darkAlias: pm(c.darkAlias),
    })),
    textTokens: s.textTokens.map((tk) => ({ ...tk, name: r.text[tk.name] ?? tk.name })),
  }
}
