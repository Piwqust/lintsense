// UI iframe entry point for LintSense 2.5 (parallel build, selected by the
// `--next` / LINTSENSE_UI=next build flag in build.mjs). This is the new shell
// only — it owns the postMessage send/receive loop and session state, and
// renders the new "System Studio" surface as it is built out, milestone by
// milestone. It imports only src/core/** and src/shared/** plus its own
// src/ui2/** code; it never touches the retired src/ui/** tree.
//
// Async-safety discipline (reproduced here as each handler lands):
//   • scan `generation` — reject stale inventory / scan-progress / scan-cancelled
//   • apply `requestId` + `draftFingerprint` — reject stale apply results
//   • preview / merge `nonce` — drop superseded read-only results
//   • settings load-once guard — apply persisted settings once on mount
//   • credentials are session-only (held in memory, never persisted)
// M0 wires the settings + selection-count + error round-trip to prove the seam;
// the scan / draft / curate / preview / apply handlers arrive in M2+.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { PluginSettings } from './shared/types'
import { makeT } from './ui2/lib/i18n'
import { DEFAULTS } from './ui2/lib/settings'

function post(message: UIToPlugin): void {
  parent.postMessage({ pluginMessage: message }, '*')
}

function App() {
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const [selCount, setSelCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const loadedRef = useRef(false)
  const t = useMemo(() => makeT(settings.locale), [settings.locale])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as PluginToUI | undefined
      if (!msg) return
      if (msg.type === 'settings') {
        // Load-once guard: ignore a late/duplicate load that would clobber edits.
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
      } else if (msg.type === 'error') {
        setError(msg.message)
      }
    }
    window.addEventListener('message', onMessage)
    post({ type: 'load-settings' })
    post({ type: 'get-selection-count' })
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <div className="scaffold">
      <div className="scaffold-card">
        <span className="scaffold-badge">{t('previewBadge')}</span>
        <h1 className="scaffold-title">{t('studioTitle')}</h1>
        <p className="scaffold-body">{t('studioBody')}</p>
        <div className="scaffold-meta">
          <span>{t('selectionCount', { n: selCount })}</span>
          <span>{settings.locale.toUpperCase()}</span>
        </div>
      </div>
      {error ? (
        <div className="scaffold-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
