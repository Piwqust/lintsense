// Root of the LintSense 2.5 UI — the "System Studio" shell. Owns the
// postMessage send/receive loop and the top-level session state; composes the
// topbar, command bar, the main surface (canvas + attention panel), and the
// overlay drawers. Imports only src/core/** + src/shared/** and its own
// src/ui2/** code.
//
// Async-safety: scan results are guarded by a monotonic `generation` (stale or
// cancelled scans never replace a valid inventory); settings load once on
// mount; the merge document-impact request is guarded by a per-suggestion
// `nonce` (a stale result for an old curation state is dropped). Apply/preview
// guards (requestId / draftFingerprint / preview nonce) arrive in M5.
//
// Curation discipline: the offline pipeline produces an immutable BASE system;
// every edit is a reversible overlay (rename / repoint / swap / merge toggle /
// dark-mode / key colors) composed deterministically on top via composeSystem
// (theme → alias → rename → merge replay → normalize). Resolving a deviation is
// the one action that re-bases (and reseeds overlays), mirroring the engine.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { PluginToUI } from '../shared/messages'
import type { Deviation, DesignSystem, Inventory, PluginSettings, ScanScope } from '../shared/types'
import type { ModeKey } from '../core/overlay'
import { post } from './lib/messaging'
import { makeT, type Locale } from './lib/i18n'
import { DEFAULTS } from './lib/settings'
import { buildDraft, type KeyColorIds, type Naming } from './lib/pipeline'
import { suggestKeyColors } from '../core/heuristic'
import { auditHealth } from '../core/audit'
import { buildDeviationInbox, dismissDeviation, resolveDeviation, restoreDeviation } from '../core/deviations'
import { buildReconciliationReport } from '../core/library'
import { evaluateTokenPolicy } from '../core/policy'
import {
  composeSystem,
  emptyOverlays,
  mergeImpactPair,
  seedOverlays,
  setAlias,
  setRename,
  swapAliases,
  toggleMerge,
  type Overlays,
  type RenameScope,
} from './state/curation'
import { Banner, Button, Drawer, Field, IconButton, Progress, Section, Segmented, Select, Spinner, Toggle } from './components'
import { GearIcon, ScanIcon } from './icons'
import { SystemCanvas } from './surfaces/SystemCanvas'
import { AttentionPanel, type MergeImpactState } from './surfaces/AttentionPanel'
import { Inspector, type InspectTarget } from './surfaces/Inspector'

export function App() {
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const [scope, setScope] = useState<ScanScope>('page')
  const [selCount, setSelCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [baseSystem, setBaseSystem] = useState<DesignSystem | null>(null)
  const [building, setBuilding] = useState(false)

  // Curation overlays + the per-role key-color overrides that seed the base.
  const [overlays, setOverlays] = useState<Overlays>(emptyOverlays)
  const [keyColorIds, setKeyColorIds] = useState<KeyColorIds>({})
  const [inspect, setInspect] = useState<InspectTarget | null>(null)
  const [inspectMode, setInspectMode] = useState<ModeKey>('light')
  const [impacts, setImpacts] = useState<Record<string, MergeImpactState>>({})

  const loadedRef = useRef(false)
  const scanGenerationRef = useRef(0)
  const impactNonceRef = useRef(0)
  const impactReqRef = useRef<Record<string, number>>({})
  const t = useMemo(() => makeT(settings.locale), [settings.locale])

  function set<K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }))
  }

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as PluginToUI | undefined
      if (!msg) return
      if (msg.type === 'settings') {
        if (loadedRef.current) return
        if (msg.settings) {
          setSettings({
            ...DEFAULTS,
            ...msg.settings,
            models: { ...DEFAULTS.models, ...msg.settings.models },
            policy: msg.settings.policy ?? DEFAULTS.policy,
          })
        }
        loadedRef.current = true
      } else if (msg.type === 'selection-count') {
        setSelCount(msg.count)
      } else if (msg.type === 'scan-progress') {
        if (msg.generation !== undefined && msg.generation !== scanGenerationRef.current) return
        setScanProgress({ done: msg.done, total: msg.total })
      } else if (msg.type === 'inventory') {
        if (msg.generation !== undefined && msg.generation !== scanGenerationRef.current) return
        setBusy(false)
        setScanProgress(null)
        setError(null)
        setInventory(msg.inventory)
        setKeyColorIds(suggestKeyColors(msg.inventory))
      } else if (msg.type === 'scan-cancelled') {
        if (msg.generation !== undefined && msg.generation !== scanGenerationRef.current) return
        setBusy(false)
        setScanProgress(null)
      } else if (msg.type === 'merge-impact-result') {
        if (impactReqRef.current[msg.suggestionId] !== msg.nonce) return
        setImpacts((current) => ({ ...current, [msg.suggestionId]: { pending: false, result: msg.result } }))
      } else if (msg.type === 'error') {
        setBusy(false)
        setScanProgress(null)
        setError(msg.message)
      }
    }
    window.addEventListener('message', onMessage)
    post({ type: 'load-settings' })
    post({ type: 'get-selection-count' })
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!loadedRef.current) return
    post({ type: 'save-settings', settings })
  }, [settings])

  const naming = useMemo<Naming>(
    () => ({ scale: settings.scale, neutralFamily: settings.neutralFamily }),
    [settings.scale, settings.neutralFamily],
  )

  // Build the immutable base system from the inventory, fully offline. Re-runs
  // when the inventory or the inputs that shape it (ΔE, semantic, naming, key
  // colors) change. A new base reseeds the curation overlays (default merges
  // pre-selected). Stale builds are cancelled so only the latest result shows.
  useEffect(() => {
    if (!inventory) {
      setBaseSystem(null)
      return
    }
    let cancelled = false
    setBuilding(true)
    buildDraft(inventory, { mergeDeltaE: settings.mergeDeltaE, semantic: settings.semantic, naming, keyColorIds })
      .then((draft) => {
        if (cancelled) return
        setBaseSystem(draft.system)
        setOverlays(seedOverlays(draft.system))
        setBuilding(false)
      })
      .catch((e) => {
        if (cancelled) return
        setError(e instanceof Error ? e.message : String(e))
        setBuilding(false)
      })
    return () => {
      cancelled = true
    }
  }, [inventory, settings.mergeDeltaE, settings.semantic, naming, keyColorIds])

  // Compose the curated system over the immutable base, deterministically.
  const composed = useMemo(
    () =>
      baseSystem
        ? composeSystem(baseSystem, overlays, {
            themeMode: settings.themeMode,
            semantic: settings.semantic,
            naming,
            inventory: inventory ?? undefined,
          })
        : null,
    [baseSystem, overlays, settings.themeMode, settings.semantic, naming, inventory],
  )
  const display = composed?.display ?? null
  const final = composed?.final ?? null

  // A change to the curated state invalidates any cached document-impact.
  useEffect(() => {
    setImpacts({})
    impactReqRef.current = {}
  }, [composed?.fingerprint])

  // Read-only review surfaces, all derived from the curated final system.
  const inv = inventory ?? undefined
  const health = useMemo(() => (final ? auditHealth(final, inv) : null), [final, inv])
  const policyReport = useMemo(() => (final ? evaluateTokenPolicy(final, settings.policy) : null), [final, settings.policy])
  const inbox = useMemo(
    () => (final && inventory ? buildDeviationInbox(final, inventory, settings.deviationResolutions, policyReport ?? undefined) : null),
    [final, inventory, settings.deviationResolutions, policyReport],
  )
  const recon = useMemo(() => (final ? buildReconciliationReport(final, inv?.library) : null), [final, inv])
  const merges = composed?.curatedBase.suggestedMerges ?? []
  const appliedMergeIds = useMemo(() => new Set(composed?.appliedMergeIds ?? []), [composed?.appliedMergeIds])
  const issueCount =
    (inbox?.visible.length ?? 0) +
    (policyReport?.findings.filter((f) => !f.excepted).length ?? 0) +
    (health?.findings.filter((f) => f.level !== 'info').length ?? 0)

  function onScan() {
    setError(null)
    setBusy(true)
    setScanProgress(null)
    setBaseSystem(null)
    setInspect(null)
    scanGenerationRef.current += 1
    post({ type: 'scan', scope, generation: scanGenerationRef.current })
  }

  function onCancel() {
    post({ type: 'cancel-scan' })
  }

  // --- curation handlers (all reversible overlay edits) ---
  const onRename = (s: RenameScope, key: string, value: string) => setOverlays((o) => setRename(o, s, key, value))
  const onRepoint = (mode: ModeKey, role: string, primitive: string) => setOverlays((o) => setAlias(o, mode, role, primitive))
  const onSwap = (mode: ModeKey, roleA: string, roleB: string) => {
    if (composed) setOverlays((o) => swapAliases(composed.themed, o, mode, roleA, roleB))
  }
  const onToggleMerge = (id: string) => setOverlays((o) => toggleMerge(o, id))

  // Resolving a deviation commits it into a fresh base and reseeds overlays —
  // the only edit that is not a pure overlay (mirrors the old UI).
  const onResolveDeviation = (item: Deviation, action: 'accept' | 'map' | 'merge') => {
    if (!final || !inventory) return
    const next = resolveDeviation(final, inventory, item, action)
    setBaseSystem(next)
    setOverlays(seedOverlays(next))
  }
  const onDismissDeviation = (item: Deviation) => set('deviationResolutions', dismissDeviation(settings.deviationResolutions, item))
  const onRestoreDeviation = (id: string) => set('deviationResolutions', restoreDeviation(settings.deviationResolutions, id))

  // Read-only document impact of one suggestion: replay the curated base with /
  // without it and ask the sandbox to estimate the binding delta (nonce-guarded).
  const onRequestImpact = (id: string) => {
    if (!composed) return
    const { before, after } = mergeImpactPair(composed.curatedBase, appliedMergeIds, id)
    const nonce = ++impactNonceRef.current
    impactReqRef.current[id] = nonce
    setImpacts((current) => ({ ...current, [id]: { pending: true } }))
    post({
      type: 'preview-merge-impact',
      suggestionId: id,
      before,
      after,
      nonce,
      options: {
        hidePrimitives: settings.hidePrimitives,
        rebindLayers: settings.rebindLayers,
        mergeDeltaE: settings.mergeDeltaE,
        rebindAllPages: inventory?.meta.scope === 'file',
      },
    })
  }

  const scopeOptions: Array<{ value: ScanScope; label: string }> = [
    { value: 'page', label: t('scopePage') },
    { value: 'selection', label: t('scopeSelection') },
    { value: 'file', label: t('scopeFile') },
  ]

  const hasDark = (composed?.display.modes ?? []).some((m) => m.toLowerCase() === 'dark')

  return (
    <div className="app">
      <header className="topbar">
        <span className="topbar__brand">
          {t('appName')}
          <span className="brand-badge">{t('versionBadge')}</span>
        </span>
        <span className="topbar__spacer" />
        <IconButton label={t('settings')} onClick={() => setShowSettings(true)}>
          <GearIcon />
        </IconButton>
      </header>

      <div className="commandbar">
        <Segmented value={scope} options={scopeOptions} onChange={setScope} ariaLabel={t('scopeLabel')} />
        {scope === 'selection' ? <span className="commandbar__meta">{t('selectionCount', { n: selCount })}</span> : null}
        <span className="commandbar__spacer" />
        <Button variant="primary" icon={<ScanIcon />} onClick={onScan} disabled={busy}>
          {inventory ? t('rescan') : t('scan')}
        </Button>
      </div>

      <div className="commandbar statebar">
        <span className={`statedot ${inventory ? 'statedot--draft' : ''}`} />
        <span>{inventory ? t('stateDraft') : t('stateNone')}</span>
        {display ? (
          <>
            <span className="grow" />
            {final?.semanticColors.length ? (
              <Toggle
                checked={settings.themeMode === 'light-dark'}
                onChange={(on) => set('themeMode', on ? 'light-dark' : 'single')}
                label={t('darkPreview')}
              />
            ) : null}
            <span className="text-sm subtle">
              {t('issuesCount', { n: issueCount })} · {t('suggestionsCount', { n: merges.length })}
            </span>
          </>
        ) : null}
      </div>

      <main className="main">
        {error ? (
          <Banner tone="danger" role="alert">
            {error}
          </Banner>
        ) : null}

        {busy ? (
          <Section title={t('scanning')}>
            <Progress
              done={scanProgress?.done ?? 0}
              total={scanProgress?.total ?? 0}
              label={scanProgress ? t('scanProgress', { done: scanProgress.done, total: scanProgress.total }) : t('scanning')}
            />
            <Button variant="ghost" onClick={onCancel}>
              {t('cancel')}
            </Button>
          </Section>
        ) : building ? (
          <Section title={t('building')}>
            <span className="cluster">
              <Spinner />
              <span className="muted text-sm">{t('building')}</span>
            </span>
          </Section>
        ) : display ? (
          <>
            {inventory ? <KeyColorsControl t={t} inventory={inventory} ids={keyColorIds} onChange={setKeyColorIds} /> : null}
            <SystemCanvas system={display} t={t} onInspect={setInspect} />
            {health && policyReport && inbox && recon ? (
              <AttentionPanel
                t={t}
                health={health}
                policy={policyReport}
                inbox={inbox}
                recon={recon}
                merges={merges}
                mergeIds={overlays.mergeIds}
                appliedMergeIds={appliedMergeIds}
                dryRuns={composed?.dryRuns ?? {}}
                impacts={impacts}
                onToggleMerge={onToggleMerge}
                onRequestImpact={onRequestImpact}
                onResolveDeviation={onResolveDeviation}
                onDismissDeviation={onDismissDeviation}
                onRestoreDeviation={onRestoreDeviation}
              />
            ) : null}
          </>
        ) : (
          <EmptyScan onScan={onScan} t={t} />
        )}
      </main>

      {inspect && composed && display ? (
        <Inspector
          target={inspect}
          display={display}
          canonical={composed.themed}
          overlays={overlays}
          inventory={inv}
          hasDark={hasDark}
          mode={hasDark ? inspectMode : 'light'}
          onMode={setInspectMode}
          onRename={onRename}
          onRepoint={onRepoint}
          onSwap={onSwap}
          onClose={() => setInspect(null)}
          t={t}
        />
      ) : null}

      {showSettings ? (
        <Drawer
          title={t('settings')}
          onClose={() => setShowSettings(false)}
          footer={
            <Button variant="primary" onClick={() => setShowSettings(false)}>
              {t('done')}
            </Button>
          }
        >
          <Field label={t('language')}>
            <Select
              value={settings.locale}
              onChange={(e) => set('locale', e.target.value as Locale)}
              options={[
                { value: 'en', label: 'English' },
                { value: 'ru', label: 'Русский' },
              ]}
            />
          </Field>
          <p className="subtle text-sm">{t('settingsMore')}</p>
        </Drawer>
      ) : null}
    </div>
  )
}

function KeyColorsControl({
  t,
  inventory,
  ids,
  onChange,
}: {
  t: ReturnType<typeof makeT>
  inventory: Inventory
  ids: KeyColorIds
  onChange: (next: KeyColorIds) => void
}) {
  const [open, setOpen] = useState(false)
  const options = [{ value: '', label: t('keyColorAuto') }, ...inventory.colors.map((c) => ({ value: c.id, label: c.hex.toLowerCase() }))]
  const roles: Array<{ role: keyof KeyColorIds; label: string }> = [
    { role: 'brand', label: t('keyBrand') },
    { role: 'background', label: t('keyBackground') },
    { role: 'text', label: t('keyText') },
  ]
  return (
    <Section title={t('keyColors')} open={open} onToggle={() => setOpen((v) => !v)}>
      <p className="subtle text-xs">{t('keyColorsHint')}</p>
      {roles.map(({ role, label }) => (
        <Field key={role} label={label}>
          <Select value={ids[role] ?? ''} onChange={(e) => onChange({ ...ids, [role]: e.target.value || undefined })} options={options} />
        </Field>
      ))}
    </Section>
  )
}

function EmptyScan({ onScan, t }: { onScan: () => void; t: ReturnType<typeof makeT> }) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <ScanIcon size={28} />
      </span>
      <span className="empty__title">{t('emptyTitle')}</span>
      <span className="empty__body">{t('emptyBody')}</span>
      <Button variant="primary" icon={<ScanIcon />} onClick={onScan}>
        {t('scan')}
      </Button>
    </div>
  )
}
