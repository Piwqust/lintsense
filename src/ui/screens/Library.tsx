// The Library screen: a compact, searchable-feeling list of the proposed system
// (semantic roles per mode, color primitives, Text Styles) with a right-anchored
// inspector drawer for editing one token at a time — rename, repoint/mode, role
// swap, contrast, source evidence, and context-aware name ideas. Lifted out of
// the old monolithic `Refine` library branch; merge/alias/naming overlay
// behavior is unchanged — only the editing surface moved from inline rows into
// the drawer so dense libraries fit the 360–420px viewport.

import { useEffect, useMemo, useState } from 'react'
import { contrastRatio } from '../../core/color'
import type { ModeKey, RenameMaps } from '../../core/overlay'
import { primitiveNameCandidates, semanticRoleCandidates, textNameCandidates } from '../../core/naming'
import { groupPrimitives } from '../../core/ramp'
import { validateSystem } from '../../core/validate'
import type { DesignSystem, Inventory } from '../../shared/types'
import { ContrastBadge, Drawer, Field, Segmented, Select, Specimen } from '../components'
import type { Translator } from '../i18n'
import type { WorkspaceRoute } from '../state/workspace'
import { RouteIntro } from './common'

const SAMPLE = 'The quick brown fox'

type LibraryTab = 'semantic' | 'colors' | 'type'
type Selected = { scope: keyof RenameMaps; key: string } | null

export function Library(props: {
  t: Translator
  system: DesignSystem // current curated + merged system (the rows shown/edited)
  canonicalSystem: DesignSystem // pre-rename names used by overlay state
  finalSystem: DesignSystem // exact system used by preview/export/apply (validation source)
  inventory: Inventory // source contexts for the per-token name picker
  renames: RenameMaps
  onRename: (scope: keyof RenameMaps, key: string, value: string) => void
  onRepoint: (mode: ModeKey, role: string, primitive: string) => void
  onSwap: (mode: ModeKey, roleA: string, roleB: string) => void
  onOpenRoute: (route: WorkspaceRoute) => void
  onBack: () => void
}) {
  const { t, system, canonicalSystem, finalSystem, inventory, renames, onRename, onRepoint, onSwap, onOpenRoute, onBack } = props
  const [tab, setTab] = useState<LibraryTab>(system.semanticColors.length ? 'semantic' : 'colors')
  // The token open in the inspector drawer, keyed by its stable canonical name so
  // the reference survives a rename made inside the drawer.
  const [selected, setSelected] = useState<Selected>(null)
  useEffect(() => setSelected(null), [tab])
  const colorCtxById = useMemo(() => new Map(inventory.colors.map((c) => [c.id, c.contexts ?? []])), [inventory])
  const typeCtxById = useMemo(() => new Map(inventory.type.map((tk) => [tk.id, tk.contexts ?? []])), [inventory])
  const primContexts = (primName: string) => {
    const ids = system.colorPrimitives.find((p) => p.name === primName)?.fromIds ?? []
    const set = new Set<string>()
    for (const id of ids) for (const c of colorCtxById.get(id) ?? []) set.add(c)
    return [...set]
  }
  const textContexts = (fromIds: string[]) => {
    const set = new Set<string>()
    for (const id of fromIds) for (const c of typeCtxById.get(id) ?? []) set.add(c)
    return [...set]
  }
  // Light/Dark editing: when the system has two modes, the semantic tab edits the
  // active mode (swatch, contrast, repoint, swap all reflect it).
  const hasDark = (system.modes?.length ?? 1) > 1
  const [activeMode, setActiveMode] = useState<ModeKey>('light')
  useEffect(() => {
    if (!hasDark) setActiveMode('light')
  }, [hasDark])
  // The primitive a role resolves to in the active mode.
  const aliasFor = (s: DesignSystem['semanticColors'][number]) => (activeMode === 'dark' ? (s.darkAlias ?? s.alias) : s.alias)
  // Primitive options for the repoint dropdown (canonical value, renamed label).
  const currentPrimitiveNames = useMemo(() => new Set(system.colorPrimitives.map((primitive) => primitive.name)), [system.colorPrimitives])
  const primOptions = useMemo(
    () =>
      canonicalSystem.colorPrimitives
        .filter((primitive) => currentPrimitiveNames.has(renames.prim[primitive.name] ?? primitive.name))
        .map((primitive) => ({
          value: primitive.name,
          label: renames.prim[primitive.name] ?? primitive.name,
        })),
    [canonicalSystem.colorPrimitives, currentPrimitiveNames, renames.prim],
  )
  const canonicalName = (scope: keyof RenameMaps, current: string) =>
    Object.entries(renames[scope]).find(([, renamed]) => renamed === current)?.[0] ?? current
  const valueOf = (name: string) => system.colorPrimitives.find((p) => p.name === name)?.value ?? '#000000'
  const primGroups = useMemo(() => groupPrimitives(system.colorPrimitives), [system.colorPrimitives])
  // Validate the FINAL (merged + renamed) names — that's what Apply will write.
  const issues = useMemo(() => validateSystem(finalSystem), [finalSystem])
  const issueFor = (scope: 'primitive' | 'semantic' | 'text', index: number) => issues.some((i) => i.scope === scope && i.index === index)
  const isTextRole = (name: string) => /^(text|icon)\//.test(name) && !/\/on-|inverse/.test(name)

  // Background for contrast checks: the canvas/background semantic in the ACTIVE
  // mode (so Dark roles are checked against the dark canvas), else white/black.
  const bg = useMemo(() => {
    const canvas = system.semanticColors.find((s) => /background\/(canvas|default)/.test(s.name))
    return canvas ? valueOf(aliasFor(canvas)) : activeMode === 'dark' ? '#000000' : '#ffffff'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, activeMode])

  // group semantic colors by category (text/background/border/…)
  const semByCat = useMemo(() => {
    const map = new Map<string, { s: DesignSystem['semanticColors'][number]; i: number }[]>()
    system.semanticColors.forEach((s, i) => {
      const cat = s.name.split('/')[0]
      ;(map.get(cat) ?? map.set(cat, []).get(cat)!).push({ s, i })
    })
    return [...map.entries()]
  }, [system.semanticColors])

  const open = (scope: keyof RenameMaps, name: string) => setSelected({ scope, key: canonicalName(scope, name) })
  const selSem = selected?.scope === 'sem' ? system.semanticColors.find((s) => canonicalName('sem', s.name) === selected.key) : undefined
  const selPrim =
    selected?.scope === 'prim' ? system.colorPrimitives.find((p) => canonicalName('prim', p.name) === selected.key) : undefined
  const selText = selected?.scope === 'text' ? system.textTokens.find((tk) => canonicalName('text', tk.name) === selected.key) : undefined
  const drawerOpen = !!(selSem || selPrim || selText)
  const drawerTitle = selSem?.name ?? selPrim?.name ?? selText?.name ?? ''

  return (
    <>
      <div className="body">
        <RouteIntro t={t} route="library" />
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { label: t('semantic'), value: 'semantic' },
            { label: t('primitives'), value: 'colors' },
            { label: t('type'), value: 'type' },
          ]}
        />
        <div style={{ height: 12 }} />

        {tab === 'semantic' &&
          (system.semanticColors.length === 0 ? (
            <p className="hint">{t('noSemantic')}</p>
          ) : (
            <>
              {hasDark && (
                <div style={{ marginBottom: 10 }}>
                  <Segmented
                    value={activeMode}
                    onChange={setActiveMode}
                    options={[
                      { label: t('modeLight'), value: 'light' },
                      { label: t('modeDark'), value: 'dark' },
                    ]}
                  />
                  <p className="hint" style={{ marginTop: 6 }}>
                    {t('modeEditHint')}
                  </p>
                </div>
              )}
              {semByCat.map(([cat, items]) => (
                <div key={cat}>
                  <div className="role-cat">{cat}</div>
                  {items.map(({ s, i }) => {
                    const alias = aliasFor(s)
                    const isText = isTextRole(s.name)
                    const ratio = contrastRatio(valueOf(alias), bg)
                    return (
                      <button
                        key={i}
                        type="button"
                        className="lib-row"
                        aria-label={t('libEdit', { name: s.name })}
                        onClick={() => open('sem', s.name)}
                      >
                        <span className="dot" style={{ background: valueOf(alias) }} />
                        <span className={`lib-row-name${issueFor('semantic', i) ? ' bad' : ''}`}>{s.name}</span>
                        {isText && <ContrastBadge ratio={ratio} title={t('contrastTitle', { ratio: ratio.toFixed(2) })} />}
                        <span className="lib-row-meta">{canonicalName('prim', alias)}</span>
                        <span className="lib-row-chev" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </>
          ))}

        {tab === 'colors' && (
          <>
            <p className="hint" style={{ marginBottom: 10 }}>
              {t('primitivesHint')}
            </p>
            {primGroups.map((g) => (
              <div key={g.family} className="ramp">
                <div className="ramp-head">
                  <span className="ramp-fam">{g.family}</span>
                  <span className="ramp-count">{g.items.length}</span>
                </div>
                {g.items.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    className="lib-row"
                    aria-label={t('libEdit', { name: p.name })}
                    onClick={() => open('prim', p.name)}
                  >
                    <span className="dot" style={{ background: p.value }} />
                    <span className={`lib-row-name${issueFor('primitive', system.colorPrimitives.indexOf(p)) ? ' bad' : ''}`}>
                      {p.name}
                    </span>
                    <span className="lib-row-meta mono">{p.value}</span>
                    <span className="lib-row-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </>
        )}

        {tab === 'type' && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {system.fontFamilies.map((f) => (
                <span key={f.key} className="chip">
                  {f.key}: {f.value}
                </span>
              ))}
            </div>
            {system.textTokens.map((tkn, i) => (
              <button
                key={i}
                type="button"
                className="lib-row text"
                aria-label={t('libEdit', { name: tkn.name })}
                onClick={() => open('text', tkn.name)}
              >
                <span className="lib-row-specimen" style={{ fontFamily: tkn.fontFamily }}>
                  Ag
                </span>
                <span className="lib-row-stack">
                  <span className={`lib-row-name${issueFor('text', i) ? ' bad' : ''}`}>{tkn.name}</span>
                  <span className="lib-row-sub">
                    {Math.round(tkn.fontSize)}px · {tkn.fontStyle}
                  </span>
                </span>
                <span className="lib-row-chev" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </>
        )}
      </div>

      <Drawer open={drawerOpen} title={drawerTitle} onClose={() => setSelected(null)}>
        {selSem &&
          (() => {
            const alias = aliasFor(selSem)
            const contexts = primContexts(selSem.alias)
            return (
              <>
                <div className="drawer-hero" style={{ background: valueOf(alias) }} />
                <DrawerField label={t('libName')}>
                  <Field
                    value={selSem.name}
                    ariaLabel={t('libName')}
                    onChange={(v) => onRename('sem', canonicalName('sem', selSem.name), v)}
                  />
                </DrawerField>
                {hasDark && <p className="hint">{t('libModeOf', { mode: activeMode === 'dark' ? t('modeDark') : t('modeLight') })}</p>}
                <DrawerField label={t('libResolvesTo')}>
                  <Select
                    options={primOptions}
                    value={canonicalName('prim', alias)}
                    onChange={(v) => onRepoint(activeMode, canonicalName('sem', selSem.name), v)}
                  />
                </DrawerField>
                <DrawerField label={t('swapRole')}>
                  <Select
                    options={[
                      { value: '', label: t('libSwapWith') },
                      ...system.semanticColors
                        .filter((o) => o.name !== selSem.name)
                        .map((o) => ({ value: canonicalName('sem', o.name), label: o.name })),
                    ]}
                    value=""
                    onChange={(v) => {
                      if (v) onSwap(activeMode, canonicalName('sem', selSem.name), v)
                    }}
                  />
                </DrawerField>
                {isTextRole(selSem.name) && (
                  <DrawerField label={t('libContrast')}>
                    <ContrastBadge
                      ratio={contrastRatio(valueOf(alias), bg)}
                      title={t('contrastTitle', { ratio: contrastRatio(valueOf(alias), bg).toFixed(2) })}
                    />
                  </DrawerField>
                )}
                <Evidence t={t} contexts={contexts} />
                <NameIdeas
                  t={t}
                  candidates={semanticRoleCandidates(selSem.name, contexts)}
                  current={selSem.name}
                  onPick={(n) => onRename('sem', canonicalName('sem', selSem.name), n)}
                />
              </>
            )
          })()}

        {selPrim &&
          (() => {
            const contexts = primContexts(selPrim.name)
            return (
              <>
                <div className="drawer-hero" style={{ background: selPrim.value }} />
                <DrawerField label={t('libName')}>
                  <Field
                    value={selPrim.name}
                    ariaLabel={t('libName')}
                    onChange={(v) => onRename('prim', canonicalName('prim', selPrim.name), v)}
                  />
                </DrawerField>
                <DrawerField label={t('libValue')}>
                  <span className="mono">{selPrim.value}</span>
                </DrawerField>
                <Evidence t={t} contexts={contexts} />
                <NameIdeas
                  t={t}
                  candidates={primitiveNameCandidates(selPrim.name, selPrim.value)}
                  current={selPrim.name}
                  onPick={(n) => onRename('prim', canonicalName('prim', selPrim.name), n)}
                />
              </>
            )
          })()}

        {selText &&
          (() => {
            const contexts = textContexts(selText.fromIds ?? [])
            return (
              <>
                <Specimen
                  sample={SAMPLE}
                  fontFamily={selText.fontFamily}
                  fontStyle={selText.fontStyle}
                  fontSize={selText.fontSize}
                  meta={<span>{Math.round(selText.fontSize)}px</span>}
                />
                <DrawerField label={t('libName')}>
                  <Field
                    value={selText.name}
                    ariaLabel={t('libName')}
                    onChange={(v) => onRename('text', canonicalName('text', selText.name), v)}
                  />
                </DrawerField>
                <DrawerField label={t('libFont')}>
                  <span>
                    {selText.fontFamily} · {selText.fontStyle} · {Math.round(selText.fontSize)}px
                  </span>
                </DrawerField>
                <Evidence t={t} contexts={contexts} />
                <NameIdeas
                  t={t}
                  candidates={textNameCandidates(selText.name, contexts)}
                  current={selText.name}
                  onPick={(n) => onRename('text', canonicalName('text', selText.name), n)}
                />
              </>
            )
          })()}
      </Drawer>

      <div className="footer">
        <button className="btn-ghost" onClick={onBack} aria-label={t('back')}>
          ←
        </button>
        <button className="btn-primary" onClick={() => onOpenRoute('changes')}>
          {t('openChanges')}
        </button>
      </div>
    </>
  )
}

function DrawerField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="drawer-field">
      <span className="drawer-field-label">{label}</span>
      {children}
    </div>
  )
}

function Evidence({ t, contexts }: { t: Translator; contexts: string[] }) {
  return (
    <div className="drawer-field">
      <span className="drawer-field-label">{t('libUsedIn')}</span>
      {contexts.length === 0 ? (
        <span className="hint" style={{ margin: 0 }}>
          {t('libNoSources')}
        </span>
      ) : (
        <div className="evidence-tags">
          {contexts.slice(0, 12).map((c) => (
            <span key={c} className="chip">
              {c}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** Context-aware alternative names; the active name is highlighted, clicking
 *  another writes it through the rename overlay. */
function NameIdeas({
  t,
  candidates,
  current,
  onPick,
}: {
  t: Translator
  candidates: string[]
  current: string
  onPick: (n: string) => void
}) {
  if (candidates.length <= 1) return null
  return (
    <div className="drawer-field">
      <span className="drawer-field-label">{t('libNameIdeas')}</span>
      <div className="name-chips">
        {candidates.map((c) => (
          <button key={c} type="button" className={`name-chip${c === current ? ' on' : ''}`} onClick={() => onPick(c)}>
            {c}
          </button>
        ))}
      </div>
    </div>
  )
}
