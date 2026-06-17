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
import type { Inventory, PluginSettings, ScanScope } from '../shared/types'
import { post } from './lib/messaging'
import { makeT, type Locale } from './lib/i18n'
import { DEFAULTS } from './lib/settings'
import { Banner, Button, Drawer, Field, IconButton, Progress, Section, Segmented, Select, Swatch } from './components'
import { GearIcon, ScanIcon } from './icons'

export function App() {
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const [scope, setScope] = useState<ScanScope>('page')
  const [selCount, setSelCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)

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

  function onScan() {
    setError(null)
    setBusy(true)
    setScanProgress(null)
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
        ) : inventory ? (
          <Section title={t('scannedTitle')}>
            <p className="muted text-sm">{t('scannedSummary', { colors: inventory.colors.length, type: inventory.type.length })}</p>
            <div className="cluster">
              {inventory.colors.slice(0, 16).map((c) => (
                <Swatch key={c.id} hex={c.hex} />
              ))}
            </div>
          </Section>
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
