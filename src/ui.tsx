// UI iframe entry point. Borrows the reference's *visual language* (dark
// surface, lime-green accent, segmented controls, toggles) but uses LintSense's
// own IA: a guided step-rail pipeline (Scan → Review → Generate → Refine → ✓),
// preview-driven token review, and a single grouped settings sheet.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ANTHROPIC_MODELS, DEFAULT_ANTHROPIC_MODEL, PROVIDER_META, type LiveProvider } from './core/ai'
import { clusterAll } from './core/cluster'
import { contrastRatio } from './core/color'
import { estimateResult } from './core/estimate'
import { toDTCG } from './core/export'
import { buildHeuristicSystem, suggestKeyColors } from './core/heuristic'
import { applyMergeSuggestions } from './core/merge'
import { deriveDarkMode } from './core/modes'
import { primitiveNameCandidates, semanticRoleCandidates, textNameCandidates } from './core/naming'
import { auditSystem } from './core/audit'
import { normalizeSystem } from './core/normalize'
import { annotatePages } from './core/pages'
import { applyAliases, applyRenames, type AliasOverrides, type ModeKey, type RenameMaps } from './core/overlay'
import { buildPrompt, parseSystem } from './core/prompt'
import { reconcileText } from './core/reconcile'
import { groupByHue, groupPrimitives } from './core/ramp'
import { validateSystem } from './core/validate'
import { generateSystem, keyFor, modelFor } from './ui/aiClient'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { ApplyResult, DesignSystem, Inventory, KeyColors, MergeGroup, MergeSuggestion, PluginSettings, PreviewResult, ScanScope, VerifySnapshot } from './shared/types'
import {
  CheckIcon,
  ContrastBadge,
  CopyIcon,
  Field,
  GearIcon,
  LayersIcon,
  ProgressBar,
  Ramp,
  RestartIcon,
  Row,
  Section,
  Segmented,
  Select,
  Specimen,
  SparkIcon,
  Stepper,
  StepRail,
  Toggle,
} from './ui/components'
import { makeT, type Locale, type Translator } from './ui/i18n'

function post(message: UIToPlugin): void {
  parent.postMessage({ pluginMessage: message }, '*')
}

function fallbackCopyText(text: string): void {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    document.execCommand('copy')
  } catch {
    /* manual selection fallback */
  }
  document.body.removeChild(ta)
}

function copyText(text: string): void {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text))
  } else {
    fallbackCopyText(text)
  }
}

const SAMPLE = 'The quick brown fox'

type Stage = 'scan' | 'review' | 'generate' | 'refine' | 'done'
type KeyRole = 'brand' | 'background' | 'text'
const KEY_ROLES: KeyRole[] = ['brand', 'background', 'text']
// Four rail nodes; `done` maps past the last so every step reads complete. The
// Generate step hosts the AI prompt; Instant draft skips it straight to Refine
// (so Generate then reads as done — the rail never lies).
const STAGE_INDEX: Record<Stage, number> = { scan: 0, review: 1, generate: 2, refine: 3, done: 4 }

const DEFAULTS: PluginSettings = {
  scale: 'tailwind',
  neutralFamily: 'neutral',
  mergeDeltaE: 2,
  semantic: true,
  hidePrimitives: true,
  rebindLayers: true,
  createStyles: false,
  themeMode: 'single',
  customRules: '',
  provider: 'copy-paste',
  apiKey: '',
  apiKeys: {},
  models: {},
  model: '',
  baseUrl: 'http://localhost:11434',
  useRelay: false,
  relayUrl: 'http://localhost:8787',
  temp: '0.5',
  devMode: false,
  locale: 'en',
  lastColors: 0,
  lastType: 0,
}

/** Settings safe to put on the clipboard — never includes any API key. */
function redactSettings(s: PluginSettings): Partial<PluginSettings> {
  const copy: Partial<PluginSettings> = { ...s }
  delete copy.apiKey
  delete copy.apiKeys
  return copy
}

function App() {
  const [showSettings, setShowSettings] = useState(false)
  const [stage, setStage] = useState<Stage>('scan')
  const [scope, setScope] = useState<ScanScope>('page')
  const [selCount, setSelCount] = useState(0)
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const t = useMemo(() => makeT(settings.locale), [settings.locale])
  const loadedRef = useRef(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [groups, setGroups] = useState<MergeGroup[]>([])
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  // Key colors the user assigns in Review (role -> RawColor id), so role detection
  // isn't left to guessing. `activeRole` is the slot a swatch tap fills.
  const [keyColors, setKeyColors] = useState<Partial<Record<KeyRole, string>>>({})
  const [activeRole, setActiveRole] = useState<KeyRole>('brand')
  const [system, setSystem] = useState<DesignSystem | null>(null)
  // Curation state for the generated system: which merge suggestions are applied,
  // and a name-keyed rename overlay applied AFTER merges (so toggling a merge
  // re-derives cleanly and still-valid renames survive).
  const [mergeAccepted, setMergeAccepted] = useState<Record<string, boolean>>({})
  const [renames, setRenames] = useState<RenameMaps>({ prim: {}, sem: {}, text: {} })
  // Per-role, per-mode primitive override: repoint a semantic role (e.g. fix a
  // wrong brand/primary) or swap two roles' colors, separately for Light and Dark.
  const [aliasOverrides, setAliasOverrides] = useState<AliasOverrides>({ light: {}, dark: {} })
  const [result, setResult] = useState<ApplyResult | null>(null)
  // Developer-mode post-apply verification snapshot (null unless dev mode ran).
  const [verify, setVerify] = useState<VerifySnapshot | null>(null)
  // Read-only dry run shown in Refine's Apply zone (null = pending/unavailable).
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  // Live scan progress (done/total nodes) for large pages; cleared between runs.
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null)
  // `semantic` is snapshotted at scan time, so toggling the setting mid-flow can't
  // silently strip the semantic layer from a system that's already being built.
  const [semanticAtScan, setSemanticAtScan] = useState(DEFAULTS.semantic)
  // Monotonic id so a preview-result from a superseded request is ignored.
  const previewNonceRef = useRef(0)

  function set<K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }))
  }

  // Load persisted settings + ask for the current selection size once on mount.
  useEffect(() => {
    post({ type: 'load-settings' })
    post({ type: 'get-selection-count' })
  }, [])

  // Persist settings whenever they change (after the initial load).
  useEffect(() => {
    if (!loadedRef.current) return
    post({ type: 'save-settings', settings })
  }, [settings])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as PluginToUI | undefined
      if (!msg) return
      if (msg.type === 'inventory') {
        setBusy(false)
        setScanProgress(null)
        setPreview(null) // a prior run's preview must not leak into the new one
        setInventory(msg.inventory)
        // Pre-fill the Key Colors with suggestions from the palette (editable).
        setKeyColors(suggestKeyColors(msg.inventory))
        setError(null)
        setStage('review')
        // remember last-run counts for the landing
        set('lastColors', msg.inventory.colors.length)
        set('lastType', msg.inventory.type.length)
      } else if (msg.type === 'apply-result') {
        setBusy(false)
        setResult(msg.result)
        setVerify(msg.verify ?? null)
        setStage('done')
      } else if (msg.type === 'settings') {
        // Ignore a late/duplicate load that would clobber edits made meanwhile.
        if (loadedRef.current) return
        if (msg.settings) setSettings({ ...DEFAULTS, ...msg.settings })
        loadedRef.current = true
      } else if (msg.type === 'selection-count') {
        setSelCount(msg.count)
      } else if (msg.type === 'scan-progress') {
        setScanProgress({ done: msg.done, total: msg.total })
      } else if (msg.type === 'preview-result') {
        // Drop a result that a newer preview request has already superseded.
        if (msg.nonce === undefined || msg.nonce === previewNonceRef.current) setPreview(msg.result)
      } else if (msg.type === 'error') {
        setBusy(false)
        setScanProgress(null)
        setError(msg.message)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // Cluster whenever the inventory or the ΔE threshold changes (so adjusting
  // Merge ΔE re-runs without a rescan). Cancels stale runs.
  useEffect(() => {
    if (!inventory) return
    let cancelled = false
    clusterAll(inventory, settings.mergeDeltaE)
      .then((g) => {
        if (cancelled) return
        setGroups(g)
        setAccepted(Object.fromEntries(g.map((x) => [x.id, true])))
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [inventory, settings.mergeDeltaE])

  const acceptedGroups = useMemo(() => groups.filter((g) => accepted[g.id]), [groups, accepted])
  // The active naming preset (color scale + neutral family) — threaded into the
  // heuristic generator, the AI prompt, the dark-mode derivation, and the ramps.
  const naming = useMemo(() => ({ scale: settings.scale, neutralFamily: settings.neutralFamily }), [settings.scale, settings.neutralFamily])

  // The system the user curates in Refine: base → apply accepted merge
  // suggestions → repoint/swap role aliases → apply the rename overlay.
  // `displaySystem` (canonical names, overridden aliases) drives the Refine rows;
  // `finalSystem` (also renamed) is what Apply/export use.
  const mergedSystem = useMemo(
    () => (system ? applyMergeSuggestions(system, new Set(Object.keys(mergeAccepted).filter((id) => mergeAccepted[id]))) : null),
    [system, mergeAccepted],
  )
  // Auto-derive a Dark mode when the theme is light-dark and there are semantic
  // roles to mode. Reactive (in the chain, not baked at finalize) so toggling the
  // theme in Refine re-derives instantly. Adds dark-side primitives + darkAlias.
  const themedSystem = useMemo(
    () => (mergedSystem && settings.themeMode === 'light-dark' && mergedSystem.semanticColors.length ? deriveDarkMode(mergedSystem, naming) : mergedSystem),
    [mergedSystem, settings.themeMode, naming],
  )
  const displaySystem = useMemo(() => (themedSystem ? applyAliases(themedSystem, aliasOverrides) : null), [themedSystem, aliasOverrides])
  const finalSystem = useMemo(() => {
    if (!displaySystem) return null
    const renamed = applyRenames(displaySystem, renames)
    return semanticAtScan ? normalizeSystem(renamed, inventory ?? undefined) : renamed
  }, [displaySystem, renames, semanticAtScan, inventory])

  // When a merge folds a primitive away, drop any role override that pointed at
  // it — otherwise applyAliases would repoint the role to a name that no longer
  // exists (the role would render black and Apply would skip it). Validates both
  // modes against the themed primitive set (which includes any dark-side adds).
  useEffect(() => {
    if (!themedSystem) return
    const names = new Set(themedSystem.colorPrimitives.map((p) => p.name))
    setAliasOverrides((prev) => {
      let changed = false
      const prune = (m: Record<string, string>) => {
        const next: Record<string, string> = {}
        for (const [role, prim] of Object.entries(m)) {
          if (names.has(prim)) next[role] = prim
          else changed = true
        }
        return next
      }
      const light = prune(prev.light)
      const dark = prune(prev.dark)
      return changed ? { light, dark } : prev
    })
  }, [themedSystem])

  // Repoint one role; swap two roles' colors — per mode (current alias = override,
  // else the mode's value on the themed system).
  const onRepoint = (mode: ModeKey, role: string, primitive: string) =>
    setAliasOverrides((a) => ({ ...a, [mode]: { ...a[mode], [role]: primitive } }))
  const onSwap = (mode: ModeKey, roleA: string, roleB: string) =>
    setAliasOverrides((a) => {
      const baseAlias = (r: string) => {
        const s = themedSystem?.semanticColors.find((x) => x.name === r)
        return (mode === 'dark' ? s?.darkAlias ?? s?.alias : s?.alias) ?? ''
      }
      const aliasOf = (r: string) => a[mode][r] ?? baseAlias(r)
      return { ...a, [mode]: { ...a[mode], [roleA]: aliasOf(roleB), [roleB]: aliasOf(roleA) } }
    })

  // Refine's Apply zone shows a read-only dry run of what Apply will rebind.
  // Refresh when the stage, merged primitives, or rebind options change (renames
  // don't affect counts, so depending on mergedSystem avoids per-keystroke spam).
  useEffect(() => {
    if (stage !== 'refine' || !mergedSystem) return
    setPreview(null)
    const nonce = ++previewNonceRef.current
    post({
      type: 'preview',
      system: mergedSystem,
      nonce,
      options: {
        hidePrimitives: settings.hidePrimitives,
        rebindLayers: settings.rebindLayers,
        mergeDeltaE: settings.mergeDeltaE,
        rebindAllPages: inventory?.meta.scope === 'file',
        createStyles: settings.createStyles,
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, mergedSystem, settings.rebindLayers, settings.mergeDeltaE, inventory?.meta.scope])

  function scan() {
    setBusy(true)
    setError(null)
    setScanProgress(null)
    setPreview(null)
    setSemanticAtScan(settings.semantic) // snapshot so a later toggle can't strip semantics
    post({ type: 'scan', scope })
  }
  const keyHexes = useMemo<KeyColors>(() => {
    if (!inventory) return {}
    const hex = (id?: string) => (id ? inventory.colors.find((c) => c.id === id)?.hex : undefined)
    return { brand: hex(keyColors.brand), background: hex(keyColors.background), text: hex(keyColors.text) }
  }, [keyColors, inventory])
  function assignKeyColor(id: string) {
    setKeyColors((k) => ({ ...k, [activeRole]: k[activeRole] === id ? undefined : id }))
  }
  function instantDraft() {
    if (!inventory) return
    finalize(buildHeuristicSystem(inventory, acceptedGroups, keyHexes, naming))
  }
  function finalize(s: DesignSystem) {
    // The AI prompt omits line-height/letter-spacing/case/decoration to save
    // tokens; reconcile fills them back from each token's source nodes. This is
    // a no-op for the heuristic path (it already set the same values).
    const reconciled = inventory ? reconcileText(s, inventory) : s
    const scoped = semanticAtScan ? normalizeSystem(reconciled, inventory ?? undefined) : { ...reconciled, semanticColors: [] }
    // Tag each token with the pages it came from (written to variable/style
    // descriptions on apply) so the system carries a page-by-page breakdown.
    const annotated = inventory ? annotatePages(scoped, inventory) : scoped
    setSystem(annotated)
    // Recommended suggestions start ON, optional OFF; reset any prior renames.
    const sugg = annotated.suggestedMerges ?? []
    setMergeAccepted(Object.fromEntries(sugg.map((m) => [m.id, m.tier === 'recommended'])))
    setRenames({ prim: {}, sem: {}, text: {} })
    setAliasOverrides({ light: {}, dark: {} })
    setStage('refine')
  }
  function apply() {
    if (!finalSystem) return
    setBusy(true)
    post({
      type: 'apply',
      system: finalSystem,
      options: {
        hidePrimitives: settings.hidePrimitives,
        rebindLayers: settings.rebindLayers,
        mergeDeltaE: settings.mergeDeltaE,
        rebindAllPages: inventory?.meta.scope === 'file',
        createStyles: settings.createStyles,
        devMode: settings.devMode,
      },
    })
  }
  function reset() {
    setStage('scan')
    setInventory(null)
    setGroups([])
    setKeyColors({})
    setActiveRole('brand')
    setSystem(null)
    setMergeAccepted({})
    setRenames({ prim: {}, sem: {}, text: {} })
    setAliasOverrides({ light: {}, dark: {} })
    setResult(null)
    setVerify(null)
    setError(null)
    setPreview(null)
    setScanProgress(null)
    post({ type: 'get-selection-count' })
  }

  const railSteps = [t('stepScan'), t('stepReview'), t('stepGenerate'), t('stepRefine')]

  return (
    <div className="app">
      <header className="header">
        <div className="wordmark">
          <span className="mark">
            <SparkIcon size={13} />
          </span>
          {showSettings ? t('settings') : 'LintSense'}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {!showSettings && stage !== 'scan' && stage !== 'done' && (
            <button className="gear" title={t('rescan')} aria-label={t('rescan')} onClick={reset}>
              <RestartIcon />
            </button>
          )}
          <button
            className={`gear${showSettings ? ' active' : ''}`}
            title={t('settings')}
            aria-label={t('settings')}
            aria-pressed={showSettings}
            onClick={() => setShowSettings((v) => !v)}
          >
            <GearIcon />
          </button>
        </div>
      </header>

      {error && (
        <div style={{ padding: '10px 16px 0' }}>
          <div className="banner">{error}</div>
        </div>
      )}

      {showSettings ? (
        <SettingsSheet
          t={t}
          settings={settings}
          set={set}
          onCopy={() => copyText(JSON.stringify(redactSettings(settings), null, 2))}
          onReset={() => setSettings({ ...DEFAULTS, locale: settings.locale })}
        />
      ) : (
        <>
          <StepRail steps={railSteps} current={STAGE_INDEX[stage]} />
          <div className="stage-enter" key={stage} style={{ display: 'contents' }}>
            {stage === 'scan' && (
              <Scan t={t} busy={busy} scope={scope} selCount={selCount} settings={settings} setScope={setScope} onScan={scan} progress={scanProgress} />
            )}
            {stage === 'review' && inventory && (
              <Review
                t={t}
                inventory={inventory}
                groups={groups}
                accepted={accepted}
                semantic={semanticAtScan}
                scale={settings.scale}
                neutralFamily={settings.neutralFamily}
                keyHexes={keyHexes}
                onToggle={(id) => setAccepted((a) => ({ ...a, [id]: !a[id] }))}
                onAcceptAll={(v) => setAccepted(Object.fromEntries(groups.map((g) => [g.id, v])))}
                acceptedGroups={acceptedGroups}
                keyColors={keyColors}
                activeRole={activeRole}
                setActiveRole={setActiveRole}
                onAssignColor={assignKeyColor}
                onInstant={instantDraft}
                onGenerateAI={() => setStage('generate')}
              />
            )}
            {stage === 'generate' && inventory && (
              <Generate
                t={t}
                inventory={inventory}
                groups={acceptedGroups}
                settings={settings}
                set={set}
                keyHexes={keyHexes}
                onBack={() => setStage('review')}
                onParsed={finalize}
              />
            )}
            {stage === 'refine' && system && displaySystem && finalSystem && inventory && (
              <Refine
                t={t}
                base={system}
                system={displaySystem}
                finalSystem={finalSystem}
                inventory={inventory}
                settings={settings}
                set={set}
                renames={renames}
                onRename={(scope, key, value) => setRenames((r) => ({ ...r, [scope]: { ...r[scope], [key]: value } }))}
                onRepoint={onRepoint}
                onSwap={onSwap}
                suggestions={system.suggestedMerges ?? []}
                accepted={mergeAccepted}
                onToggleMerge={(id) => setMergeAccepted((a) => ({ ...a, [id]: !a[id] }))}
                onToggleAllMerges={(v) => setMergeAccepted(Object.fromEntries((system.suggestedMerges ?? []).map((m) => [m.id, v])))}
                preview={preview}
                busy={busy}
                onBack={() => setStage('review')}
                onApply={apply}
              />
            )}
            {stage === 'done' && result && (
              <Done t={t} result={result} system={finalSystem} inventory={inventory} verify={verify} settings={settings} devMode={settings.devMode} onReset={reset} onBack={() => setStage('refine')} />
            )}
          </div>
        </>
      )}
      <ResizeGrip />
    </div>
  )
}

/** Bottom-right drag handle → figma.ui.resize via the sandbox. */
function ResizeGrip() {
  function onDown(e: React.MouseEvent) {
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const startW = window.innerWidth
    const startH = window.innerHeight
    function move(ev: MouseEvent) {
      post({ type: 'resize', width: startW + (ev.clientX - startX), height: startH + (ev.clientY - startY) })
    }
    function up() {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  return (
    <svg className="grip" viewBox="0 0 16 16" onMouseDown={onDown} aria-hidden="true">
      <path d="M6 16L16 6M11 16L16 11" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
  )
}

// --- settings (single grouped sheet, advanced collapsed) --------------------

function SettingsSheet(props: {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  onCopy: () => void
  onReset: () => void
}) {
  const { t, settings, set, onCopy, onReset } = props
  return (
    <>
      <div className="body">
        <Section>{t('secGeneration')}</Section>
        <div className="card">
          <Row label={t('semanticTokens')}>
            <Toggle checked={settings.semantic} onChange={(v) => set('semantic', v)} label={t('semanticTokens')} />
          </Row>
          <Row label={t('applyToLayers')}>
            <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('applyToLayers')} />
          </Row>
          <Row label={t('createStyles')}>
            <Toggle checked={settings.createStyles} onChange={(v) => set('createStyles', v)} label={t('createStyles')} />
          </Row>
        </div>
        <p className="hint">{t('applyToLayersHint')}</p>
        <p className="hint">{t('createStylesHint')}</p>

        <details className="advanced">
          <summary>{t('advanced')}</summary>
          <div className="card">
            <Row label={t('mergeDeltaELabel')}>
              <Stepper value={settings.mergeDeltaE} min={0.5} max={6} step={0.5} onChange={(v) => set('mergeDeltaE', v)} />
            </Row>
            <Row label={t('hidePrimitivesLabel')}>
              <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('hidePrimitivesLabel')} />
            </Row>
          </div>
          <Section>{t('secNaming')}</Section>
          <div className="card">
            <Row label={t('scaleLabel')}>
              <Segmented
                value={settings.scale}
                onChange={(v) => set('scale', v)}
                options={[
                  { label: 'Tailwind', value: 'tailwind' },
                  { label: '100–900', value: 'numeric' },
                  { label: 'Radix', value: 'radix' },
                ]}
              />
            </Row>
            <Row label={t('neutralFamilyLabel')}>
              <Select
                value={settings.neutralFamily}
                onChange={(v) => set('neutralFamily', v)}
                options={[
                  { label: 'Neutral', value: 'neutral' },
                  { label: 'Gray', value: 'gray' },
                  { label: 'Slate', value: 'slate' },
                  { label: 'Zinc', value: 'zinc' },
                  { label: 'Stone', value: 'stone' },
                ]}
              />
            </Row>
          </div>
          <p className="hint">{t('scaleHint')}</p>

          <Section>{t('secNamingRules')}</Section>
          <Field rows={3} value={settings.customRules} onChange={(v) => set('customRules', v)} placeholder={t('namingRulesPlaceholder')} ariaLabel={t('secNamingRules')} />
          <p className="hint">{t('namingRulesHint')}</p>
        </details>

        <Section>{t('secPreferences')}</Section>
        <div className="card">
          <Row label={t('language')}>
            <Segmented
              value={settings.locale}
              onChange={(v: Locale) => set('locale', v)}
              options={[
                { label: 'EN', value: 'en' },
                { label: 'RU', value: 'ru' },
              ]}
            />
          </Row>
          <Row label={t('devMode')}>
            <Toggle checked={settings.devMode} onChange={(v) => set('devMode', v)} label={t('devMode')} />
          </Row>
        </div>
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onReset}>
          {t('reset')}
        </button>
        <button className="btn" onClick={onCopy}>
          {t('copySettings')}
        </button>
      </div>
    </>
  )
}

// --- 1. Scan ----------------------------------------------------------------

function Scan({
  t,
  busy,
  scope,
  selCount,
  settings,
  setScope,
  onScan,
  progress,
}: {
  t: Translator
  busy: boolean
  scope: ScanScope
  selCount: number
  settings: PluginSettings
  setScope: (s: ScanScope) => void
  onScan: () => void
  progress: { done: number; total: number } | null
}) {
  const selectionEmpty = scope === 'selection' && selCount === 0
  const hasLastRun = settings.lastColors > 0 || settings.lastType > 0
  return (
    <>
      <div className="body">
        <div className="hero">
          <div className="hero-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('landingTitle')}</h2>
          <p>{t('landingBody')}</p>
          <div className="source">
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { label: t('scopePage'), value: 'page' },
                { label: t('scopeSelection'), value: 'selection' },
                { label: t('scopeFile'), value: 'file' },
              ]}
            />
            <div className={`count-badge${selectionEmpty ? ' warn' : ''}`}>
              {scope === 'selection'
                ? selectionEmpty
                  ? t('selectionEmpty')
                  : t('selectionCount', { n: selCount })
                : scope === 'file'
                  ? t('fileHint')
                  : t('wholePageHint')}
            </div>
          </div>
          {hasLastRun && <div className="last-run">{t('lastRun', { c: settings.lastColors, t: settings.lastType })}</div>}
        </div>
        {busy && (
          <div style={{ marginTop: 4 }}>
            <ProgressBar />
            <div className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
              {progress && progress.total > 0 ? t('scanProgress', { done: progress.done, total: progress.total }) : t('scanning')}
            </div>
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-primary" disabled={busy || selectionEmpty} onClick={onScan}>
          {busy ? t('scanning') : t('scan')}
        </button>
      </div>
    </>
  )
}

// --- 2. Review --------------------------------------------------------------

function Review(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  accepted: Record<string, boolean>
  semantic: boolean
  scale: PluginSettings['scale']
  neutralFamily: PluginSettings['neutralFamily']
  keyHexes: KeyColors
  acceptedGroups: MergeGroup[]
  keyColors: Partial<Record<KeyRole, string>>
  activeRole: KeyRole
  setActiveRole: (r: KeyRole) => void
  onAssignColor: (id: string) => void
  onToggle: (id: string) => void
  onAcceptAll: (v: boolean) => void
  onInstant: () => void
  onGenerateAI: () => void
}) {
  const { t, inventory, groups, accepted, semantic, scale, neutralFamily, keyHexes, acceptedGroups, keyColors, activeRole, setActiveRole, onAssignColor, onToggle, onAcceptAll, onInstant, onGenerateAI } = props
  const hexOf = (id?: string) => (id ? inventory.colors.find((c) => c.id === id)?.hex : undefined)
  const colorById = useMemo(() => new Map(inventory.colors.map((c) => [c.id, c])), [inventory])
  const typeById = useMemo(() => new Map(inventory.type.map((tk) => [tk.id, tk])), [inventory])
  const hueGroups = useMemo(() => groupByHue(inventory.colors, scale), [inventory, scale])
  // Pass the same key colors + naming preset the Instant-draft builder uses, so
  // the estimate matches what Generate emits (not a default-tailwind guess).
  const est = useMemo(
    () => estimateResult(inventory, acceptedGroups, semantic, keyHexes, { scale, neutralFamily }),
    [inventory, acceptedGroups, semantic, keyHexes, scale, neutralFamily],
  )
  const pageStats = useMemo(() => {
    const pages = inventory.meta.pages ?? []
    if (pages.length <= 1) return []
    return pages.map((p) => ({
      name: p,
      colors: inventory.colors.filter((c) => (c.pages ?? []).includes(p)).length,
      type: inventory.type.filter((tk) => (tk.pages ?? []).includes(p)).length,
    }))
  }, [inventory])

  const empty = inventory.colors.length === 0 && inventory.type.length === 0
  if (empty) {
    const reason = inventory.meta.reason
    const emptyBody =
      reason === 'empty_selection'
        ? t('emptyBodySelection')
        : reason === 'empty_file'
          ? t('emptyBodyFile')
          : reason === 'empty_page'
            ? t('emptyBodyPage')
            : t('emptyBody')
    return (
      <div className="body">
        <div className="empty">
          <div className="hero-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('emptyTitle')}</h2>
          <p style={{ color: 'var(--muted)', maxWidth: 250, margin: 0 }}>{emptyBody}</p>
        </div>
      </div>
    )
  }

  const acceptedCount = groups.filter((g) => accepted[g.id]).length

  return (
    <>
      <div className="body">
        <div className="summary">
          <b>{inventory.meta.pageName}</b> · {t('reviewCounts', { colors: inventory.colors.length, type: inventory.type.length })}
        </div>
        <div className="preflight" style={{ marginBottom: pageStats.length ? 8 : 14 }}>
          <div className="stat" style={{ borderBottom: 'none', padding: '4px 0' }}>
            <span className="k">{t('willProduce')}</span>
            <span className="v">{t('estimate', { p: est.primitives, s: est.semantic, t: est.text })}</span>
          </div>
        </div>

        {pageStats.length > 0 && (
          <div className="preflight" style={{ marginBottom: 14 }}>
            <div className="section" style={{ margin: '2px 0 2px' }}>
              {t('byPage')} · {pageStats.length}
            </div>
            {pageStats.map((p) => (
              <div key={p.name} className="stat">
                <span className="k" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                <span className="v" style={{ fontWeight: 500, flex: '0 0 auto', marginLeft: 8 }}>
                  {t('pageRow', { c: p.colors, t: p.type })}
                </span>
              </div>
            ))}
          </div>
        )}

        {inventory.colors.length > 0 && (
          <>
            <Section>{t('keyColors')}</Section>
            <div className="keyslots">
              {KEY_ROLES.map((role) => {
                const hex = hexOf(keyColors[role])
                return (
                  <button key={role} className={`keyslot${activeRole === role ? ' active' : ''}`} onClick={() => setActiveRole(role)}>
                    <span className="dot" style={hex ? { background: hex } : { background: 'transparent', borderStyle: 'dashed' }} />
                    {t(`role_${role}` as never)}
                  </button>
                )
              })}
            </div>
            <p className="hint" style={{ marginBottom: 10 }}>{t('keyColorsHint', { role: t(`role_${activeRole}` as never) })}</p>

            <Section>
              {t('colors')} · {inventory.colors.length}
            </Section>
            {hueGroups.map((g) => (
              <Ramp key={g.family} family={g.family} members={g.members} onPick={onAssignColor} selectedId={keyColors[activeRole]} />
            ))}
          </>
        )}

        {inventory.type.length > 0 && (
          <>
            <Section>
              {t('typography')} · {inventory.type.length}
            </Section>
            {inventory.type.map((tk) => (
              <Specimen
                key={tk.id}
                sample={SAMPLE}
                fontFamily={tk.fontFamily}
                fontStyle={tk.fontStyle}
                fontSize={tk.fontSize}
                meta={
                  <>
                    <span>{Math.round(tk.fontSize)}px</span>
                    <span>
                      {tk.fontFamily} {tk.fontStyle}
                    </span>
                  </>
                }
              />
            ))}
          </>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <Section>
            {t('merges')} · {acceptedCount}/{groups.length}
          </Section>
          {groups.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
              <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onAcceptAll(true)}>
                {t('acceptAll')}
              </button>
              <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onAcceptAll(false)}>
                {t('acceptNone')}
              </button>
            </div>
          )}
        </div>
        {groups.length === 0 ? (
          <p className="hint">{t('noMerges')}</p>
        ) : (
          groups.map((g) => (
            <MergeCard
              key={g.id}
              group={g}
              on={!!accepted[g.id]}
              colorById={colorById}
              typeById={typeById}
              onToggle={() => onToggle(g.id)}
            />
          ))
        )}
      </div>
      <div className="footer">
        <button className="btn" onClick={onInstant}>
          {t('instantDraft')}
        </button>
        <button className="btn-primary" onClick={onGenerateAI}>
          <SparkIcon size={12} />
          {t('generateAI')}
        </button>
      </div>
    </>
  )
}

function MergeCard({
  group,
  on,
  colorById,
  typeById,
  onToggle,
}: {
  group: MergeGroup
  on: boolean
  colorById: Map<string, Inventory['colors'][number]>
  typeById: Map<string, Inventory['type'][number]>
  onToggle: () => void
}) {
  // The survivor is the most-USED member (what the heuristic keeps), not
  // members[0] — type members are sorted by size, so [0] is the largest, which
  // would preview the wrong "after" size.
  const survivorId =
    group.kind === 'type'
      ? group.members.reduce((b, id) => ((typeById.get(id)?.usage ?? 0) > (typeById.get(b)?.usage ?? 0) ? id : b), group.members[0])
      : group.members[0]
  return (
    <div className={`merge-card ${on ? 'on' : 'off'}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="merge-vis">
          <span className="merge-before">
            {group.kind === 'color'
              ? group.members.map((id) => {
                  const c = colorById.get(id)
                  return c ? <span key={id} className="dot" style={{ background: c.hex }} title={c.hex} /> : null
                })
              : group.members.map((id) => {
                  const tk = typeById.get(id)
                  return (
                    <span key={id} className="chip">
                      {tk ? `${Math.round(tk.fontSize)}px` : id}
                    </span>
                  )
                })}
          </span>
          <span className="merge-arrow">→</span>
          {group.kind === 'color' ? (
            <span className="dot" style={{ background: colorById.get(survivorId)?.hex }} />
          ) : (
            <span className="chip">{typeById.get(survivorId) ? `${Math.round(typeById.get(survivorId)!.fontSize)}px` : '1'}</span>
          )}
        </div>
        <div className="merge-reason">{group.reason}</div>
      </div>
      <span className="merge-toggle">
        <Toggle checked={on} onChange={onToggle} label={group.reason} />
      </span>
    </div>
  )
}

// --- 3. Generate (AI) -------------------------------------------------------

// Every provider is now live. Copy-paste is the fallback (no network). Hosted
// providers route through the optional local relay when settings.useRelay is on.
const PROVIDERS: { value: PluginSettings['provider']; live: boolean }[] = [
  { value: 'copy-paste', live: true },
  { value: 'anthropic', live: true },
  { value: 'openai', live: true },
  { value: 'cerebras', live: true },
  { value: 'gemini', live: true },
  { value: 'groq', live: true },
  { value: 'grok', live: true },
  { value: 'deepseek', live: true },
  { value: 'openrouter', live: true },
  { value: 'local', live: true },
]

/** Per-provider key writer that prefers the new map but mirrors to the legacy
 *  `apiKey` field so older state stays consistent for the active provider. */
function writeProviderKey(
  settings: PluginSettings,
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void,
  provider: LiveProvider,
  value: string,
) {
  const next = { ...(settings.apiKeys || {}), [provider]: value }
  set('apiKeys', next)
  if (provider === settings.provider) set('apiKey', value)
}

function writeProviderModel(
  settings: PluginSettings,
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void,
  provider: LiveProvider,
  value: string,
) {
  const next = { ...(settings.models || {}), [provider]: value }
  set('models', next)
  if (provider === settings.provider) set('model', value)
}

// --- 3. Generate (AI) — its own step, reached from Review --------------------
// Two modes by provider: copy-paste (build prompt, paste reply) or api (live
// round-trip to any of 9 backends). Hosted providers can be routed through the
// local CORS relay (npx lintsense-relay) when direct browser calls are blocked.
function Generate(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  keyHexes: KeyColors
  onBack: () => void
  onParsed: (s: DesignSystem) => void
}) {
  const { t, inventory, groups, settings, set, keyHexes, onBack, onParsed } = props
  const provider = settings.provider
  const setProvider = (p: PluginSettings['provider']) => {
    set('provider', p)
    // When switching to a live provider, also mirror its saved key/model into
    // the legacy single-field slots so the rest of the UI sees a coherent view.
    if (p !== 'copy-paste') {
      const lp = p as LiveProvider
      const k = settings.apiKeys?.[lp]
      const m = settings.models?.[lp]
      if (k !== undefined) set('apiKey', k)
      if (m !== undefined) set('model', m)
    }
  }
  const prompt = useMemo(
    () => buildPrompt(inventory, groups, keyHexes, settings.customRules, { scale: settings.scale, neutralFamily: settings.neutralFamily }),
    [inventory, groups, keyHexes, settings.customRules, settings.scale, settings.neutralFamily],
  )
  const [response, setResponse] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const [copied, setCopied] = useState(false)
  // Live-API call state.
  const [genBusy, setGenBusy] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)

  // Live validation of a pasted reply: parse on every keystroke (copy-paste mode).
  const parsed = useMemo(() => (response.trim() ? parseSystem(response) : null), [response])

  const kind: 'paste' | 'api' = provider === 'copy-paste' ? 'paste' : 'api'
  const liveProvider = (provider === 'copy-paste' ? 'anthropic' : provider) as LiveProvider
  const meta = PROVIDER_META[liveProvider]
  const currentKey = keyFor(liveProvider, settings)
  const currentModel = modelFor(liveProvider, settings)
  const anthropicModel = (ANTHROPIC_MODELS as readonly string[]).includes(currentModel) ? currentModel : DEFAULT_ANTHROPIC_MODEL

  async function runGenerate() {
    setGenBusy(true)
    setGenError(null)
    const result = await generateSystem(liveProvider, prompt, settings)
    setGenBusy(false)
    if (result.ok) onParsed(result.system)
    else setGenError(result.error)
  }

  return (
    <>
      <div className="body">
        <Section>{t('provider')}</Section>
        <div className="provider-grid">
          {PROVIDERS.map((p) => (
            <button
              key={p.value}
              className={`provider-card${provider === p.value ? ' active' : ''}`}
              onClick={() => p.live && setProvider(p.value)}
              disabled={!p.live}
              style={!p.live ? { cursor: 'default', opacity: 0.7 } : undefined}
            >
              <span className={p.live ? 'badge-live' : 'badge-soon'}>{p.live ? t('live') : t('soon')}</span>
              <div className="pname">{t(`prov_${p.value}` as never)}</div>
              <div className="pdesc">{t(`provd_${p.value}` as never)}</div>
            </button>
          ))}
        </div>

        {kind === 'paste' && (
          <>
            <Section>{t('prompt')}</Section>
            <p className="hint" style={{ marginBottom: 8 }}>
              {t('promptHint')}
            </p>
            <button
              className="btn"
              style={{ width: '100%' }}
              onClick={() => {
                copyText(prompt)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1400)
              }}
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {copied ? t('copied') : t('copyPrompt')}
            </button>
            <button className="btn-ghost" style={{ width: '100%', marginTop: 6 }} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? t('hidePrompt') : t('viewPrompt')}
            </button>
            {showPrompt && <Field rows={5} readOnly value={prompt} ariaLabel={t('prompt')} />}

            <Section>{t('response')}</Section>
            <Field rows={6} value={response} placeholder={t('pasteHere')} ariaLabel={t('response')} onChange={(v) => setResponse(v)} />
            {parsed &&
              (parsed.ok ? (
                <div className="validate ok">
                  <CheckIcon size={13} /> {t('validateOk')}
                </div>
              ) : (
                <div className="validate err">
                  <span>✕ {t('validateErr', { n: parsed.errors.length })}</span>
                </div>
              ))}
            {parsed && !parsed.ok && (
              <>
                <div className="banner" style={{ marginTop: 8 }}>
                  {parsed.errors.slice(0, 4).map((e, i) => (
                    <div key={i}>· {e}</div>
                  ))}
                  {parsed.errors.length > 4 && <div className="hint">+{parsed.errors.length - 4} more</div>}
                </div>
                <p className="hint" style={{ marginTop: 8 }}>
                  {t('aiPasteHelp')}
                </p>
              </>
            )}
          </>
        )}

        {kind === 'api' && (
          <>
            {liveProvider === 'local' ? (
              <>
                <Section>{t('baseUrl')}</Section>
                <Field value={settings.baseUrl} placeholder="http://localhost:11434" ariaLabel={t('baseUrl')} onChange={(v) => set('baseUrl', v)} />
                <p className="hint" style={{ marginTop: 6 }}>{t('baseUrlHint')}</p>
                <Section>{t('model')}</Section>
                <Field value={currentModel} placeholder={t('localModelPlaceholder')} ariaLabel={t('model')} onChange={(v) => writeProviderModel(settings, set, 'local', v)} />
                <Section>{t('apiKeyOptional')}</Section>
                <Field password value={currentKey} placeholder={t('apiKeyOptionalPlaceholder')} ariaLabel={t('apiKeyOptional')} onChange={(v) => writeProviderKey(settings, set, 'local', v)} />
              </>
            ) : liveProvider === 'anthropic' ? (
              <>
                <Section>{t('apiKey')}</Section>
                <Field password value={currentKey} placeholder={t('apiKeyPlaceholder')} ariaLabel={t('apiKey')} onChange={(v) => writeProviderKey(settings, set, 'anthropic', v)} />
                <p className="hint" style={{ marginTop: 6 }}>{t('apiKeyHint')}</p>
                <Section>{t('model')}</Section>
                <Select options={ANTHROPIC_MODELS.map((m) => ({ value: m, label: m }))} value={anthropicModel} onChange={(v) => writeProviderModel(settings, set, 'anthropic', v)} />
              </>
            ) : (
              <>
                <Section>{meta.label} {t('apiKey')}</Section>
                <Field password value={currentKey} placeholder={`${meta.label} API key`} ariaLabel={`${meta.label} ${t('apiKey')}`} onChange={(v) => writeProviderKey(settings, set, liveProvider, v)} />
                <p className="hint" style={{ marginTop: 6 }}>{t('apiKeyHint')}</p>
                <Section>{t('model')}</Section>
                {meta.models.length > 0 ? (
                  <Select
                    options={[...meta.models, ...(meta.models.includes(currentModel as never) ? [] : currentModel ? [currentModel] : [])].map((m) => ({ value: m, label: m }))}
                    value={meta.models.includes(currentModel as never) ? currentModel : meta.defaultModel}
                    onChange={(v) => writeProviderModel(settings, set, liveProvider, v)}
                  />
                ) : (
                  <Field value={currentModel} placeholder={meta.defaultModel} ariaLabel={t('model')} onChange={(v) => writeProviderModel(settings, set, liveProvider, v)} />
                )}
                <Section>{t('useRelay')}</Section>
                <Row label={t('useRelayLabel')}>
                  <Toggle checked={!!settings.useRelay} onChange={(v) => set('useRelay', v)} label={t('useRelayLabel')} />
                </Row>
                {settings.useRelay && (
                  <>
                    <Field value={settings.relayUrl || 'http://localhost:8787'} placeholder="http://localhost:8787" ariaLabel={t('relayUrl')} onChange={(v) => set('relayUrl', v)} />
                    <p className="hint" style={{ marginTop: 6 }}>{t('relayHint')}</p>
                  </>
                )}
              </>
            )}

            <button className="btn-ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? t('hidePrompt') : t('viewPrompt')}
            </button>
            {showPrompt && <Field rows={5} readOnly value={prompt} ariaLabel={t('prompt')} />}

            {genBusy && (
              <div style={{ marginTop: 12 }}>
                <ProgressBar />
                <div className="hint" style={{ textAlign: 'center', marginTop: 8 }}>{t('generating')}</div>
              </div>
            )}
            {genError && (
              <div className="banner" style={{ marginTop: 10, textAlign: 'left' }}>{genError}</div>
            )}
          </>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack}>
          ← {t('back')}
        </button>
        {kind === 'api' ? (
          <button className="btn-primary" disabled={genBusy} onClick={runGenerate}>
            <SparkIcon size={12} /> {genBusy ? t('generating') : t('generate')}
          </button>
        ) : (
          <button className="btn-primary" disabled={!parsed || !parsed.ok} onClick={() => parsed && parsed.ok && onParsed(parsed.system)}>
            {t('useSystem')}
          </button>
        )}
      </div>
    </>
  )
}

// --- merge suggestions (curated in Refine) ----------------------------------

/** Tiered panel of the AI/heuristic same-purpose merge suggestions. Recommended
 *  ones default on, optional off; each is reversible (untoggling re-derives). */
function SuggestionPanel(props: {
  t: Translator
  base: DesignSystem
  suggestions: MergeSuggestion[]
  accepted: Record<string, boolean>
  onToggle: (id: string) => void
  onToggleAll: (v: boolean) => void
  embedded?: boolean
}) {
  const { t, base, suggestions, accepted, onToggle, onToggleAll, embedded } = props
  if (!suggestions.length) return null
  const recommended = suggestions.filter((s) => s.tier === 'recommended')
  const optional = suggestions.filter((s) => s.tier !== 'recommended')
  const onCount = suggestions.filter((s) => accepted[s.id]).length
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: embedded ? 'flex-end' : 'space-between' }}>
        {!embedded && (
          <Section>
            {t('mergeSuggestions')} · {onCount}/{suggestions.length}
          </Section>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: embedded ? 6 : 12 }}>
          <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onToggleAll(true)}>
            {t('acceptAll')}
          </button>
          <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onToggleAll(false)}>
            {t('acceptNone')}
          </button>
        </div>
      </div>
      {recommended.length > 0 && <div className="role-cat">{t('tierRecommended')}</div>}
      {recommended.map((s) => (
        <SuggestionCard key={s.id} base={base} s={s} on={!!accepted[s.id]} onToggle={() => onToggle(s.id)} />
      ))}
      {optional.length > 0 && <div className="role-cat">{t('tierOptional')}</div>}
      {optional.map((s) => (
        <SuggestionCard key={s.id} base={base} s={s} on={!!accepted[s.id]} onToggle={() => onToggle(s.id)} />
      ))}
    </div>
  )
}

function SuggestionCard({ base, s, on, onToggle }: { base: DesignSystem; s: MergeSuggestion; on: boolean; onToggle: () => void }) {
  // Visuals come from the BASE system: an accepted suggestion removes its `from`
  // items from the merged system, so we'd lose the before→after picture otherwise.
  const colorVal = (name: string) => base.colorPrimitives.find((p) => p.name === name)?.value
  const sizeOf = (name: string) => base.textTokens.find((tk) => tk.name === name)?.fontSize
  const sizeChip = (name: string) => {
    const px = sizeOf(name)
    return px != null ? `${Math.round(px)}px` : name
  }
  const survivor =
    s.kind === 'color' ? (
      <span className="dot" style={{ background: colorVal(s.into) }} title={s.into} />
    ) : s.kind === 'size' ? (
      <span className="chip">{sizeChip(s.into)}</span>
    ) : (
      <span className="chip">{s.into}</span>
    )
  return (
    <div className={`merge-card ${on ? 'on' : 'off'}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="merge-vis">
          <span className="merge-before">
            {s.from.map((name) =>
              s.kind === 'color' ? (
                <span key={name} className="dot" style={{ background: colorVal(name) }} title={name} />
              ) : (
                <span key={name} className="chip">
                  {s.kind === 'size' ? sizeChip(name) : name}
                </span>
              ),
            )}
          </span>
          <span className="merge-arrow">→</span>
          {survivor}
        </div>
        <div className="merge-reason">{s.rationale || s.into}</div>
      </div>
      <span className="merge-toggle">
        <Toggle checked={on} onChange={onToggle} label={s.rationale || `${s.from.join(', ')} → ${s.into}`} />
      </span>
    </div>
  )
}

// --- 4. Refine --------------------------------------------------------------

type RefineTab = 'semantic' | 'colors' | 'type'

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

function Refine(props: {
  t: Translator
  base: DesignSystem // pre-merge system — used for suggestion-card visuals
  system: DesignSystem // merged (canonical) — used to render token rows
  finalSystem: DesignSystem // merged + renamed — used to validate/export/apply
  inventory: Inventory // source contexts for the per-token name picker
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  renames: RenameMaps
  onRename: (scope: keyof RenameMaps, key: string, value: string) => void
  onRepoint: (mode: ModeKey, role: string, primitive: string) => void
  onSwap: (mode: ModeKey, roleA: string, roleB: string) => void
  suggestions: MergeSuggestion[]
  accepted: Record<string, boolean>
  onToggleMerge: (id: string) => void
  onToggleAllMerges: (v: boolean) => void
  preview: PreviewResult | null
  busy: boolean
  onBack: () => void
  onApply: () => void
}) {
  const { t, base, system, finalSystem, inventory, settings, set, renames, onRename, onRepoint, onSwap, suggestions, accepted, onToggleMerge, onToggleAllMerges, preview, busy, onBack, onApply } = props
  const [tab, setTab] = useState<RefineTab>(system.semanticColors.length ? 'semantic' : 'colors')
  const [showMerges, setShowMerges] = useState(false)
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
  const mergesOn = suggestions.filter((s) => accepted[s.id]).length
  // Light/Dark editing: when the system has two modes, the semantic tab edits the
  // active mode (swatch, contrast, repoint, swap all reflect it).
  const hasDark = (system.modes?.length ?? 1) > 1
  const [activeMode, setActiveMode] = useState<ModeKey>('light')
  useEffect(() => { if (!hasDark) setActiveMode('light') }, [hasDark])
  // The primitive a role resolves to in the active mode.
  const aliasFor = (s: DesignSystem['semanticColors'][number]) => (activeMode === 'dark' ? s.darkAlias ?? s.alias : s.alias)
  // Swap arming: first ⇄ click selects a source role, second swaps the two colors.
  const [swapArm, setSwapArm] = useState<string | null>(null)
  // Clear an armed swap when switching tabs or modes — the role buttons differ.
  useEffect(() => setSwapArm(null), [tab, activeMode])
  // Primitive options for the repoint dropdowns (canonical value, renamed label).
  const primOptions = useMemo(
    () => system.colorPrimitives.map((p) => ({ value: p.name, label: renames.prim[p.name] ?? p.name })),
    [system.colorPrimitives, renames.prim],
  )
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

  // Each row is keyed by its canonical (post-merge) name and shows the rename
  // override; editing updates the overlay so a later merge toggle re-derives clean.
  const primName = (canonical: string) => renames.prim[canonical] ?? canonical
  const semName = (canonical: string) => renames.sem[canonical] ?? canonical
  const textName = (canonical: string) => renames.text[canonical] ?? canonical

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
        <div className="collections">
          <div className="coll">
            <div className="k">
              <span className="dot" style={{ width: 8, height: 8, background: 'var(--faint)', border: 'none' }} /> {t('collPrimitives')}
            </div>
            <div className="v">{system.colorPrimitives.length}</div>
            <div className="sub">{settings.hidePrimitives ? t('hidden') : t('visible')}</div>
          </div>
          <div className="coll">
            <div className="k">
              <span className="dot" style={{ width: 8, height: 8, background: 'var(--accent)', border: 'none' }} /> {t('collSemantic')}
            </div>
            <div className="v">{system.semanticColors.length + system.textTokens.length}</div>
            <div className="sub">{t('collSemanticSub', { c: system.semanticColors.length, t: system.textTokens.length })}</div>
          </div>
        </div>
        {suggestions.length > 0 && (
          <details className="merges-details" open={showMerges} onToggle={(e) => setShowMerges((e.target as HTMLDetailsElement).open)}>
            <summary>
              {t('mergeSuggestions')} · {mergesOn}/{suggestions.length}
            </summary>
            <SuggestionPanel embedded t={t} base={base} suggestions={suggestions} accepted={accepted} onToggle={onToggleMerge} onToggleAll={onToggleAllMerges} />
          </details>
        )}
        {busy && (
          <div style={{ marginBottom: 10 }}>
            <ProgressBar />
          </div>
        )}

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
                  <p className="hint" style={{ marginTop: 6 }}>{t('modeEditHint')}</p>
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
                            value={semName(s.name)}
                            aria-label={t('semantic')}
                            onChange={(e) => onRename('sem', s.name, e.target.value)}
                          />
                          {isText && <ContrastBadge ratio={ratio} title={t('contrastTitle', { ratio: ratio.toFixed(2) })} />}
                          <Select options={primOptions} value={alias} onChange={(v) => onRepoint(activeMode, s.name, v)} />
                          <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                          <button
                            type="button"
                            className="step-btn"
                            aria-pressed={swapArm === s.name}
                            aria-label={swapArm === s.name ? t('swapArmed', { name: s.name }) : t('swapRole')}
                            title={t('swapRole')}
                            style={swapArm === s.name ? { outline: '1px solid var(--accent)', color: 'var(--accent)' } : undefined}
                            onClick={() => tapSwap(s.name)}
                          >
                            ⇄
                          </button>
                        </div>
                        {openNames === key && <NameChips candidates={semanticRoleCandidates(s.name, primContexts(s.alias))} current={semName(s.name)} onPick={(n) => onRename('sem', s.name, n)} />}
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
                          value={primName(p.name)}
                          aria-label={t('primitives')}
                          onChange={(e) => onRename('prim', p.name, e.target.value)}
                        />
                        <span className="hint" style={{ margin: 0 }}>
                          {p.value}
                        </span>
                        <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                      </div>
                      {openNames === key && <NameChips candidates={primitiveNameCandidates(p.name, p.value)} current={primName(p.name)} onPick={(n) => onRename('prim', p.name, n)} />}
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
                      value={textName(tkn.name)}
                      aria-label={t('type')}
                      onChange={(e) => onRename('text', tkn.name, e.target.value)}
                    />
                    <span className="badge">{tkn.fontStyle}</span>
                    <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                  </div>
                  {openNames === key && <NameChips candidates={textNameCandidates(tkn.name, textContexts(tkn.fromIds ?? []))} current={textName(tkn.name)} onPick={(n) => onRename('text', tkn.name, n)} />}
                </div>
              )
            })}
          </>
        )}

        <div className="apply-zone">
          <Section>{t('applyTitle')}</Section>
          {system.semanticColors.length > 0 && (
            <div className="row" style={{ marginBottom: 8 }}>
              <span className="row-label">{t('themeLabel')}</span>
              <Segmented
                value={settings.themeMode}
                onChange={(v) => set('themeMode', v)}
                options={[
                  { label: t('themeSingle'), value: 'single' },
                  { label: t('themeLightDark'), value: 'light-dark' },
                ]}
              />
            </div>
          )}
          <div className="row" style={{ marginBottom: 2 }}>
            <span className="row-label">{t('hidePrimitivesLabel')}</span>
            <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('hidePrimitivesLabel')} />
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="row-label">{t('applyToLayers')}</span>
            <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('applyToLayers')} />
          </div>
          <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
            <span className="k">{t('willCreate')}</span>
            <span className="v">{t('createCounts', { v: finalSystem.colorPrimitives.length, s: finalSystem.semanticColors.length, x: finalSystem.textTokens.length })}</span>
          </div>
          {hasDark && (
            <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
              <span className="k">{t('themeLabel')}</span>
              <span className="v">{t('modesTwo')}</span>
            </div>
          )}
          {settings.rebindLayers && (
            <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
              <span className="k">{t('willRebind')}</span>
              <span className="v">{preview ? t('rebindCounts', { c: preview.rebindColors, t: preview.rebindText, s: preview.styles }) : '…'}</span>
            </div>
          )}
          {issues.length > 0 && (
            <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
              {issues.slice(0, 4).map((iss, k) => (
                <div key={k}>
                  · {iss.scope} #{iss.index + 1}: {iss.kind}
                </div>
              ))}
              {issues.length > 4 && <div className="hint">+{issues.length - 4} more</div>}
            </div>
          )}
        </div>
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack} aria-label={t('back')}>
          ←
        </button>
        <button className="btn" onClick={() => copyText(toDTCG(finalSystem))}>
          {t('exportDtcg')}
        </button>
        <button className="btn-primary" disabled={busy || issues.length > 0} onClick={onApply} title={issues.length > 0 ? t('fixIssues', { n: issues.length }) : undefined}>
          {busy ? t('applying') : t('apply')}
        </button>
      </div>
    </>
  )
}

// --- 5. Done ----------------------------------------------------------------

function Done(props: {
  t: Translator
  result: ApplyResult
  system: DesignSystem | null
  inventory: Inventory | null
  verify: VerifySnapshot | null
  settings: PluginSettings
  devMode: boolean
  onReset: () => void
  onBack: () => void
}) {
  const { t, result, system, inventory, verify, settings, devMode, onReset, onBack } = props
  // Dev mode: a pure system audit + an assembled JSON report to hand to a
  // developer for an independent double-check of the applied result.
  const findings = useMemo(() => (devMode && system ? auditSystem(system, inventory ?? undefined) : []), [devMode, system, inventory])
  const report = useMemo(
    () => ({
      meta: { plugin: 'LintSense', version: '2.0.0', kind: 'apply-report' },
      settings: redactSettings(settings),
      inventory,
      system,
      apply: result,
      verify,
      audit: findings,
    }),
    [settings, inventory, system, result, verify, findings],
  )
  const errorCount = findings.filter((f) => f.level === 'error').length
  const warnCount = findings.filter((f) => f.level === 'warn').length
  const verifyClean = !verify || (verify.valueMismatches.length === 0 && verify.rebind.unboundMatchable === 0)
  const reportClean = findings.length === 0 && verifyClean
  return (
    <>
      <div className="body">
        <div className="center">
          <div className="big-check">
            <CheckIcon size={26} />
          </div>
          <div className="done-title">{t('doneTitle')}</div>
        </div>

        <div className="preflight">
          <div className="stat">
            <span className="k">{t('statCollections')}</span>
            <span className="v">{result.collections}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statVariables')}</span>
            <span className="v">{result.variables}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statColorStyles')}</span>
            <span className="v">{result.paintStyles}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statTextStyles')}</span>
            <span className="v">{result.textStyles}</span>
          </div>
          {result.modes > 1 && (
            <div className="stat">
              <span className="k">{t('statModes')}</span>
              <span className="v">{t('modesTwo')}</span>
            </div>
          )}
          {result.boundStyles > 0 && (
            <div className="stat">
              <span className="k">{t('statStylesLinked')}</span>
              <span className="v">{result.boundStyles}</span>
            </div>
          )}
          {(result.boundColors > 0 || result.boundText > 0) && (
            <div className="stat">
              <span className="k">{t('statRebound')}</span>
              <span className="v">
                {result.boundColors} · {result.boundText}
              </span>
            </div>
          )}
          {result.skippedRemoteStyles > 0 && (
            <div className="stat">
              <span className="k">{t('statSkippedRemote')}</span>
              <span className="v">{result.skippedRemoteStyles}</span>
            </div>
          )}
        </div>

        <div className="next-actions">
          <button className="link-row" onClick={() => post({ type: 'reveal', target: 'primitives' })}>
            <span>{t('revealVariables')}</span>
            <span className="hint" style={{ margin: 0 }}>
              →
            </span>
          </button>
          {system && (
            <button className="link-row" onClick={() => copyText(toDTCG(system))}>
              <span>{t('exportDtcg')}</span>
              <CopyIcon size={14} />
            </button>
          )}
        </div>

        <p className="undo-note" style={{ textAlign: 'center', marginTop: 12 }}>
          {t('undoNote')}
        </p>

        {result.errors.length > 0 && (
          <>
            <p className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
              {t('doneSkipped', { n: result.errors.length })}
            </p>
            {/* Always surfaced (not gated by dev mode) so a partial apply is never silently green. */}
            <details className="advanced" style={{ marginTop: 4 }} open={devMode}>
              <summary>{t('skippedDetails', { n: result.errors.length })}</summary>
              <div className="banner" style={{ textAlign: 'left' }}>
                {result.errors.slice(0, 50).map((e, i) => (
                  <div key={i}>· {e}</div>
                ))}
              </div>
            </details>
          </>
        )}

        {devMode && (
          <div style={{ marginTop: 16 }}>
            <Section>{t('devReport')}</Section>
            <p className="hint" style={{ marginTop: 0 }}>
              {t('reportHint')}
            </p>
            {reportClean ? (
              <div className="validate ok">
                <CheckIcon size={13} /> {t('auditClean')}
              </div>
            ) : (
              <>
                <div className="summary" style={{ marginTop: 4 }}>
                  {t('auditSummary', { e: errorCount, w: warnCount })}
                </div>
                <div style={{ fontSize: 11, lineHeight: 1.6, marginTop: 4 }}>
                  {verify && verify.valueMismatches.length > 0 && (
                    <div style={{ color: 'var(--danger)' }}>· {t('verifyMismatch', { n: verify.valueMismatches.length })}</div>
                  )}
                  {verify && verify.rebind.unboundMatchable > 0 && (
                    <div style={{ color: 'var(--warn)' }}>· {t('verifyUnbound', { n: verify.rebind.unboundMatchable })}</div>
                  )}
                  {findings.slice(0, 20).map((x, i) => (
                    <div key={i} style={{ color: x.level === 'error' ? 'var(--danger)' : x.level === 'warn' ? 'var(--warn)' : 'var(--faint)' }}>
                      · {x.message}
                    </div>
                  ))}
                  {findings.length > 20 && <div className="hint">+{findings.length - 20} more</div>}
                </div>
              </>
            )}
            <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => copyText(JSON.stringify(report, null, 2))}>
              <CopyIcon size={14} /> {t('copyReport')}
            </button>
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack}>
          ← {t('backToRefine')}
        </button>
        <button className="btn-primary" onClick={onReset}>
          {t('runAgain')}
        </button>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
