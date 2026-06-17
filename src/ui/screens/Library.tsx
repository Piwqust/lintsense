// The Library screen: edit the proposed system — semantic roles (per mode),
// color primitives, and Text Styles — with inline rename, repoint, role swap,
// contrast, and context-aware name ideas. Lifted out of the old monolithic
// `Refine` library branch; behavior (merge/alias/naming overlays) is unchanged.

import { useEffect, useMemo, useState } from 'react'
import { contrastRatio } from '../../core/color'
import type { ModeKey, RenameMaps } from '../../core/overlay'
import { primitiveNameCandidates, semanticRoleCandidates, textNameCandidates } from '../../core/naming'
import { groupPrimitives } from '../../core/ramp'
import { validateSystem } from '../../core/validate'
import type { DesignSystem, Inventory } from '../../shared/types'
import { ContrastBadge, Segmented, Select, SparkIcon, Specimen } from '../components'
import type { Translator } from '../i18n'
import type { WorkspaceRoute } from '../state/workspace'
import { RouteIntro } from './common'

const SAMPLE = 'The quick brown fox'

type LibraryTab = 'semantic' | 'colors' | 'type'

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
  // Per-token "name ideas" picker: which row's candidate chips are open, keyed
  // by `${scope}:${canonicalName}`. Context comes from each token's source nodes.
  const [openNames, setOpenNames] = useState<string | null>(null)
  const toggleNames = (key: string) => setOpenNames((k) => (k === key ? null : key))
  useEffect(() => setOpenNames(null), [tab])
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
  // Swap arming: first ⇄ click selects a source role, second swaps the two colors.
  const [swapArm, setSwapArm] = useState<string | null>(null)
  // Clear an armed swap when switching tabs or modes — the role buttons differ.
  useEffect(() => setSwapArm(null), [tab, activeMode])
  // Primitive options for the repoint dropdowns (canonical value, renamed label).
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
  const tapSwap = (role: string) => {
    if (swapArm === null) setSwapArm(role)
    else if (swapArm === role) setSwapArm(null)
    else {
      onSwap(activeMode, swapArm, role)
      setSwapArm(null)
    }
  }
  const valueOf = (name: string) => system.colorPrimitives.find((p) => p.name === name)?.value ?? '#000000'
  const primGroups = useMemo(() => groupPrimitives(system.colorPrimitives), [system.colorPrimitives])
  // Validate the FINAL (merged + renamed) names — that's what Apply will write.
  const issues = useMemo(() => validateSystem(finalSystem), [finalSystem])
  const issueFor = (scope: 'primitive' | 'semantic' | 'text', index: number) => issues.some((i) => i.scope === scope && i.index === index)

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
                    // Only check roles that actually sit on the canvas background;
                    // "on-*" / inverse roles pair with other surfaces, so a check
                    // against the canvas would be misleading.
                    const isText = /^(text|icon)\//.test(s.name) && !/\/on-|inverse/.test(s.name)
                    const alias = aliasFor(s)
                    const ratio = contrastRatio(valueOf(alias), bg)
                    const key = `sem:${s.name}`
                    return (
                      <div key={i}>
                        <div className="token-row">
                          <span className="dot" style={{ background: valueOf(alias) }} />
                          <input
                            className={`name-input${issueFor('semantic', i) ? ' bad' : ''}`}
                            value={s.name}
                            aria-label={t('semantic')}
                            onChange={(e) => onRename('sem', canonicalName('sem', s.name), e.target.value)}
                          />
                          {isText && <ContrastBadge ratio={ratio} title={t('contrastTitle', { ratio: ratio.toFixed(2) })} />}
                          <Select
                            options={primOptions}
                            value={canonicalName('prim', alias)}
                            onChange={(v) => onRepoint(activeMode, canonicalName('sem', s.name), v)}
                          />
                          <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                          <button
                            type="button"
                            className="step-btn"
                            aria-pressed={swapArm === canonicalName('sem', s.name)}
                            aria-label={swapArm === canonicalName('sem', s.name) ? t('swapArmed', { name: s.name }) : t('swapRole')}
                            title={t('swapRole')}
                            style={
                              swapArm === canonicalName('sem', s.name)
                                ? { outline: '1px solid var(--accent)', color: 'var(--accent)' }
                                : undefined
                            }
                            onClick={() => tapSwap(canonicalName('sem', s.name))}
                          >
                            ⇄
                          </button>
                        </div>
                        {openNames === key && (
                          <NameChips
                            candidates={semanticRoleCandidates(s.name, primContexts(s.alias))}
                            current={s.name}
                            onPick={(n) => onRename('sem', canonicalName('sem', s.name), n)}
                          />
                        )}
                      </div>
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
                {g.items.map((p) => {
                  const key = `prim:${p.name}`
                  return (
                    <div key={p.name}>
                      <div className="token-row">
                        <span className="dot" style={{ background: p.value }} />
                        <input
                          className={`name-input${issueFor('primitive', system.colorPrimitives.indexOf(p)) ? ' bad' : ''}`}
                          value={p.name}
                          aria-label={t('primitives')}
                          onChange={(e) => onRename('prim', canonicalName('prim', p.name), e.target.value)}
                        />
                        <span className="hint" style={{ margin: 0 }}>
                          {p.value}
                        </span>
                        <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                      </div>
                      {openNames === key && (
                        <NameChips
                          candidates={primitiveNameCandidates(p.name, p.value)}
                          current={p.name}
                          onPick={(n) => onRename('prim', canonicalName('prim', p.name), n)}
                        />
                      )}
                    </div>
                  )
                })}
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
            {system.textTokens.map((tkn, i) => {
              const key = `text:${tkn.name}`
              return (
                <div key={i} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                  <Specimen
                    sample={SAMPLE}
                    fontFamily={tkn.fontFamily}
                    fontStyle={tkn.fontStyle}
                    fontSize={tkn.fontSize}
                    meta={<span>{Math.round(tkn.fontSize)}px</span>}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6 }}>
                    <input
                      className={`name-input${issueFor('text', i) ? ' bad' : ''}`}
                      value={tkn.name}
                      aria-label={t('type')}
                      onChange={(e) => onRename('text', canonicalName('text', tkn.name), e.target.value)}
                    />
                    <span className="badge">{tkn.fontStyle}</span>
                    <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                  </div>
                  {openNames === key && (
                    <NameChips
                      candidates={textNameCandidates(tkn.name, textContexts(tkn.fromIds ?? []))}
                      current={tkn.name}
                      onPick={(n) => onRename('text', canonicalName('text', tkn.name), n)}
                    />
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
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

/** Inline chip row of context-aware alternative names for a token; the active
 *  name is highlighted, clicking another writes it through the rename overlay. */
function NameChips({ candidates, current, onPick }: { candidates: string[]; current: string; onPick: (n: string) => void }) {
  if (candidates.length <= 1) return null
  return (
    <div className="name-chips">
      {candidates.map((c) => (
        <button key={c} type="button" className={`name-chip${c === current ? ' on' : ''}`} onClick={() => onPick(c)}>
          {c}
        </button>
      ))}
    </div>
  )
}

/** A small ✦ toggle that opens a row's name-ideas chips. */
function NameIdeasButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="step-btn name-ideas"
      aria-label="Name ideas"
      aria-pressed={open}
      style={open ? { outline: '1px solid var(--accent)', color: 'var(--accent)' } : undefined}
      onClick={onClick}
    >
      <SparkIcon size={12} />
    </button>
  )
}
