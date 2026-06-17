// Root of the LintSense 2.5 UI — the "System Studio" shell. Owns the
// postMessage send/receive loop and the top-level session state; composes the
// topbar, command bar, the main surface, and overlay drawers. Imports only
// src/core/** + src/shared/** and its own src/ui2/** code.
//
// Async-safety: scan results are guarded by a monotonic `generation` (stale or
// cancelled scans never replace a valid inventory); settings load once on
// mount. Apply/preview/merge guards (requestId / draftFingerprint / nonce)
// arrive with their handlers in M4–M5.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { PluginToUI } from '../shared/messages'
import type { DesignSystem, Inventory, PluginSettings, ScanScope } from '../shared/types'
import { post } from './lib/messaging'
import { makeT, type Locale } from './lib/i18n'
import { DEFAULTS } from './lib/settings'
import { buildDraft, type Naming } from './lib/pipeline'
import { auditHealth } from '../core/audit'
import { buildDeviationInbox } from '../core/deviations'
import { buildReconciliationReport } from '../core/library'
import { evaluateTokenPolicy } from '../core/policy'
import { Banner, Button, Drawer, Field, IconButton, Progress, Section, Segmented, Select, Spinner } from './components'
import { GearIcon, ScanIcon } from './icons'
import { SystemCanvas } from './surfaces/SystemCanvas'
import { AttentionPanel } from './surfaces/AttentionPanel'

export function App() {
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const [scope, setScope] = useState<ScanScope>('page')
  const [selCount, setSelCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [system, setSystem] = useState<DesignSystem | null>(null)
  const [building, setBuilding] = useState(false)

  const loadedRef = useRef(false)
  const scanGenerationRef = useRef(0)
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
      } else if (msg.type === 'scan-cancelled') {
        if (msg.generation !== undefined && msg.generation !== scanGenerationRef.current) return
        setBusy(false)
        setScanProgress(null)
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
  // when the inventory or the inputs that shape it (ΔE, semantic, naming) change.
  // Cancels stale builds so only the latest result is shown.
  useEffect(() => {
    if (!inventory) {
      setSystem(null)
      return
    }
    let cancelled = false
    setBuilding(true)
    buildDraft(inventory, { mergeDeltaE: settings.mergeDeltaE, semantic: settings.semantic, naming })
      .then((draft) => {
        if (cancelled) return
        setSystem(draft.system)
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
  }, [inventory, settings.mergeDeltaE, settings.semantic, naming])

  // Read-only review surfaces, all derived from the immutable base (pure core).
  const inv = inventory ?? undefined
  const health = useMemo(() => (system ? auditHealth(system, inv) : null), [system, inv])
  const policyReport = useMemo(() => (system ? evaluateTokenPolicy(system, settings.policy) : null), [system, settings.policy])
  const inbox = useMemo(
    () => (system && inventory ? buildDeviationInbox(system, inventory, settings.deviationResolutions, policyReport ?? undefined) : null),
    [system, inventory, settings.deviationResolutions, policyReport],
  )
  const recon = useMemo(() => (system ? buildReconciliationReport(system, inv?.library) : null), [system, inv])
  const merges = system?.suggestedMerges ?? []
  const issueCount =
    (inbox?.visible.length ?? 0) +
    (policyReport?.findings.filter((f) => !f.excepted).length ?? 0) +
    (health?.findings.filter((f) => f.level !== 'info').length ?? 0)

  function onScan() {
    setError(null)
    setBusy(true)
    setScanProgress(null)
    setSystem(null)
    scanGenerationRef.current += 1
    post({ type: 'scan', scope, generation: scanGenerationRef.current })
  }

  function onCancel() {
    post({ type: 'cancel-scan' })
  }

  const scopeOptions: Array<{ value: ScanScope; label: string }> = [
    { value: 'page', label: t('scopePage') },
    { value: 'selection', label: t('scopeSelection') },
    { value: 'file', label: t('scopeFile') },
  ]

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
        {system ? (
          <>
            <span className="grow" />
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
        ) : system ? (
          <>
            <SystemCanvas system={system} t={t} />
            {health && policyReport && inbox && recon ? (
              <AttentionPanel t={t} health={health} policy={policyReport} inbox={inbox} recon={recon} merges={merges} />
            ) : null}
          </>
        ) : (
          <EmptyScan onScan={onScan} t={t} />
        )}
      </main>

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
