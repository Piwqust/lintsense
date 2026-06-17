// Per-token inspector drawer (M4). One reversible editor for a primitive, a
// semantic role, or a text token. Every edit is an overlay on the immutable
// base — nothing here mutates a system in place.
//   primitive → rename + name ideas + value/evidence
//   role      → rename + per-mode repoint + swap + contrast + name ideas
//   text      → rename + name ideas + specimen/evidence
// Repoint/swap/rename keys are CANONICAL (pre-rename, pre-merge) names so they
// survive renaming and merge toggling; the reverse-lookup mirrors the engine
// contract that applyRenames runs before merge replay.

import type { CSSProperties } from 'react'
import { contrastRatio, hexAlpha } from '../../core/color'
import { primitiveNameCandidates, semanticRoleCandidates, textNameCandidates } from '../../core/naming'
import type { DesignSystem, Inventory, TextToken } from '../../shared/types'
import type { ModeKey } from '../../core/overlay'
import { resolvedAlias, type Overlays, type RenameScope } from '../state/curation'
import type { Translator } from '../lib/i18n'
import { Badge, Button, Drawer, Field, Section, Segmented, Select, Swatch, TextInput } from '../components'

export type InspectTarget = { kind: 'primitive' | 'role' | 'text'; name: string }

interface InspectorProps {
  target: InspectTarget
  display: DesignSystem // curated (post merge + rename) — what the canvas shows
  canonical: DesignSystem // themed base — the canonical name space edits key on
  overlays: Overlays
  inventory?: Inventory
  hasDark: boolean
  mode: ModeKey
  onMode: (mode: ModeKey) => void
  onRename: (scope: RenameScope, canonicalKey: string, value: string) => void
  onRepoint: (mode: ModeKey, role: string, primitive: string) => void
  onSwap: (mode: ModeKey, roleA: string, roleB: string) => void
  onClose: () => void
  t: Translator
}

function specimenStyle(token: TextToken): CSSProperties {
  const style = token.fontStyle.toLowerCase()
  let weight = 400
  if (style.includes('thin')) weight = 200
  else if (style.includes('light')) weight = 300
  else if (style.includes('medium')) weight = 500
  else if (style.includes('semibold') || style.includes('demibold')) weight = 600
  else if (style.includes('bold')) weight = 700
  else if (style.includes('black') || style.includes('heavy')) weight = 800
  const italic = style.includes('italic') || style.includes('oblique')
  return {
    fontFamily: `${token.fontFamily}, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`,
    fontSize: Math.min(Math.max(token.fontSize, 11), 36),
    fontWeight: weight,
    fontStyle: italic ? 'italic' : 'normal',
    lineHeight: 1.2,
    margin: 0,
  }
}

export function Inspector(props: InspectorProps) {
  const { target, display, canonical, overlays, inventory, hasDark, mode, onMode, onRename, onRepoint, onSwap, onClose, t } = props

  // Map a displayed (possibly renamed) name back to its canonical key.
  const canonicalName = (scope: RenameScope, current: string) =>
    Object.entries(overlays.renames[scope]).find(([, renamed]) => renamed === current)?.[0] ?? current

  // Contexts behind a set of source ids, for context-aware name ideas.
  const colorContexts = (fromIds: string[]) => {
    const ids = new Set(fromIds)
    return [...new Set((inventory?.colors ?? []).filter((c) => ids.has(c.id)).flatMap((c) => c.contexts ?? []))]
  }
  const textContexts = (fromIds: string[]) => {
    const ids = new Set(fromIds)
    return [...new Set((inventory?.type ?? []).filter((tk) => ids.has(tk.id)).flatMap((tk) => tk.contexts ?? []))]
  }

  const selPrim = target.kind === 'primitive' ? display.colorPrimitives.find((p) => p.name === target.name) : undefined
  const selRole = target.kind === 'role' ? display.semanticColors.find((s) => s.name === target.name) : undefined
  const selText = target.kind === 'text' ? display.textTokens.find((tk) => tk.name === target.name) : undefined

  return (
    <Drawer title={target.name} onClose={onClose} footer={<Button onClick={onClose}>{t('done')}</Button>}>
      {selPrim ? <PrimitiveBody /> : null}
      {selRole ? <RoleBody /> : null}
      {selText ? <TextBody /> : null}
      {!selPrim && !selRole && !selText ? <p className="subtle text-sm">{t('inspectGone')}</p> : null}
    </Drawer>
  )

  function NameIdeas({ scope, name, ideas }: { scope: RenameScope; name: string; ideas: string[] }) {
    const extra = ideas.filter((idea) => idea !== name)
    if (extra.length === 0) return null
    return (
      <Field label={t('nameIdeas')}>
        <div className="cluster">
          {extra.map((idea) => (
            <Button key={idea} size="sm" variant="ghost" onClick={() => onRename(scope, canonicalName(scope, name), idea)}>
              {idea}
            </Button>
          ))}
        </div>
      </Field>
    )
  }

  function Evidence({ count, pages }: { count: number; pages?: string[] }) {
    return (
      <p className="subtle text-xs">
        {t('evidenceSources', { n: count })}
        {pages && pages.length ? ` · ${pages.join(', ')}` : ''}
      </p>
    )
  }

  function PrimitiveBody() {
    const p = selPrim!
    return (
      <div className="stack">
        <div className="cluster">
          <Swatch hex={p.value} size={28} />
          <span className="mono text-sm">{p.value}</span>
        </div>
        <Field label={t('renameLabel')}>
          <TextInput defaultValue={p.name} onBlur={(e) => onRename('prim', canonicalName('prim', p.name), e.target.value)} />
        </Field>
        <NameIdeas scope="prim" name={p.name} ideas={primitiveNameCandidates(p.name, p.value)} />
        <Evidence count={p.fromIds.length} pages={p.pages} />
      </div>
    )
  }

  function RoleBody() {
    const role = selRole!
    const key = canonicalName('sem', role.name)
    // Primitive options: canonical value, renamed label, only those still present.
    const present = new Set(display.colorPrimitives.map((p) => p.name))
    const primOptions = canonical.colorPrimitives
      .filter((p) => present.has(overlays.renames.prim[p.name] ?? p.name))
      .map((p) => ({ value: p.name, label: overlays.renames.prim[p.name] ?? p.name }))
    const aliasCanonical = resolvedAlias(canonical, overlays, mode, key)
    const aliasHex = canonical.colorPrimitives.find((p) => p.name === aliasCanonical)?.value ?? '#00000000'

    // Background for contrast: the canvas/background role in this mode, else paper.
    const canvas = canonical.semanticColors.find((s) => /background\/(canvas|default)/.test(s.name))
    const bgCanonical = canvas ? resolvedAlias(canonical, overlays, mode, canvas.name) : undefined
    const bg =
      (bgCanonical && canonical.colorPrimitives.find((p) => p.name === bgCanonical)?.value) ?? (mode === 'dark' ? '#000000' : '#ffffff')
    const ratio = hexAlpha(aliasHex) >= 0.99 ? contrastRatio(aliasHex, bg) : null

    const otherRoles = display.semanticColors.filter((s) => s.name !== role.name)
    const contexts = colorContexts(canonical.colorPrimitives.find((p) => p.name === aliasCanonical)?.fromIds ?? [])

    return (
      <div className="stack">
        {hasDark ? (
          <Segmented
            value={mode}
            onChange={(m) => onMode(m as ModeKey)}
            options={[
              { value: 'light', label: t('modeLight') },
              { value: 'dark', label: t('modeDark') },
            ]}
            ariaLabel={t('modeLabel')}
          />
        ) : null}
        <div className="cluster">
          <Swatch hex={aliasHex} size={28} />
          <span className="mono text-sm">{overlays.renames.prim[aliasCanonical] ?? aliasCanonical}</span>
          {ratio !== null ? (
            <Badge tone={ratio >= 4.5 ? 'success' : ratio >= 3 ? 'warning' : 'danger'}>{t('contrastRatio', { r: ratio.toFixed(2) })}</Badge>
          ) : null}
        </div>
        <Field label={t('renameLabel')}>
          <TextInput defaultValue={role.name} onBlur={(e) => onRename('sem', key, e.target.value)} />
        </Field>
        <Field label={hasDark ? t('repointMode', { mode: mode === 'dark' ? t('modeDark') : t('modeLight') }) : t('repoint')}>
          <Select value={aliasCanonical} onChange={(e) => onRepoint(mode, key, e.target.value)} options={primOptions} />
        </Field>
        {otherRoles.length ? (
          <Field label={t('swapWith')}>
            <Select
              value=""
              onChange={(e) => {
                if (e.target.value) onSwap(mode, key, canonicalName('sem', e.target.value))
              }}
              options={[{ value: '', label: t('swapPick') }, ...otherRoles.map((s) => ({ value: s.name, label: s.name }))]}
            />
          </Field>
        ) : null}
        <NameIdeas scope="sem" name={role.name} ideas={semanticRoleCandidates(role.name, contexts)} />
      </div>
    )
  }

  function TextBody() {
    const tk = selText!
    return (
      <div className="stack">
        <Section title={t('inspectSpecimen')}>
          <p style={specimenStyle(tk)}>{tk.name}</p>
          <span className="text-xs subtle mono">
            {tk.fontFamily} · {tk.fontStyle} · {tk.fontSize}px
          </span>
        </Section>
        <Field label={t('renameLabel')}>
          <TextInput defaultValue={tk.name} onBlur={(e) => onRename('text', canonicalName('text', tk.name), e.target.value)} />
        </Field>
        <NameIdeas scope="text" name={tk.name} ideas={textNameCandidates(tk.name, textContexts(tk.fromIds))} />
        <Evidence count={tk.fromIds.length} pages={tk.pages} />
      </div>
    )
  }
}
