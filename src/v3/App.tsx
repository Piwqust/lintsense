// V3 root: the four-phase state machine (scan -> consult -> verdict -> apply)
// and the async-safety guards. M1 implements the Scan phase end to end; the
// later phases fill in across M2-M4.

import { useEffect, useRef, useState } from 'react'
import type { DesignSystem, ScanScope } from '../shared/types'
import { onPluginMessage, post } from './messaging'
import { DEFAULT_V3_SETTINGS, migrateSettings, type V3Settings } from './state/settings'
import { beginScan, cancelScan, initialScanState, isEmptyInventory, reduceScanMessage, type ScanState } from './state/scan'
import { effectiveSystem, initDraft, type DraftState } from './state/draft'
import { initialPreviewState, reducePreviewMessage, type PreviewState } from './state/preview'
import { ScanPhase } from './phases/Scan'
import { ConsultPhase } from './phases/Consult'
import { VerdictPhase } from './phases/Verdict'
import { ApplyPhase } from './phases/Apply'

type Phase = 'scan' | 'consult' | 'verdict' | 'apply'

export function App() {
  const [phase, setPhase] = useState<Phase>('scan')
  const [settings, setSettings] = useState<V3Settings>(DEFAULT_V3_SETTINGS)
  const [scan, setScan] = useState<ScanState>(initialScanState)
  // The validated draft produced by Consult, wrapped in its reversible-overlay
  // state. The base is always a strictly parsed system (never the raw AI reply),
  // so every later phase works from trusted data.
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [preview, setPreview] = useState<PreviewState>(initialPreviewState)
  const [selectionCount, setSelectionCount] = useState<number | null>(null)
  // Mirror the latest scan state so the imperative scan/cancel handlers can read
  // the current generation without going stale in a closure.
  const scanRef = useRef(scan)
  scanRef.current = scan
  // Monotonic preview nonce: the latest request's nonce is the only one whose
  // result the reducer will accept (stale-preview guard).
  const previewNonce = useRef(0)

  useEffect(() => {
    const off = onPluginMessage((message) => {
      if (message.type === 'settings') {
        setSettings(migrateSettings(message.settings))
        return
      }
      if (message.type === 'selection-count') {
        setSelectionCount(message.count)
        return
      }
      if (message.type === 'preview-result') {
        setPreview((prev) => reducePreviewMessage(prev, message))
        return
      }
      setScan((prev) => reduceScanMessage(prev, message))
    })
    post({ type: 'load-settings' })
    post({ type: 'get-selection-count' })
    return off
  }, [])

  // Advance to the verdict path only when a scan succeeds with real content.
  // An empty result stays on Scan and shows its own guidance.
  useEffect(() => {
    if (scan.status === 'done' && scan.inventory && !isEmptyInventory(scan.inventory)) {
      setPhase('consult')
    }
  }, [scan.status, scan.inventory])

  // Request a nonce-tagged preview whenever the effective draft changes on the
  // verdict (entry, a merge toggle, a role rename). Only the latest nonce's result
  // is accepted, so a preview for a superseded draft can never overwrite the counts.
  useEffect(() => {
    if (phase !== 'verdict' || !draft) return
    const nonce = previewNonce.current + 1
    previewNonce.current = nonce
    setPreview({ status: 'loading', nonce, result: null })
    post({
      type: 'preview',
      system: effectiveSystem(draft),
      options: { hidePrimitives: false, rebindLayers: settings.rebindLayers },
      nonce,
    })
  }, [phase, draft, settings.rebindLayers])

  const startScan = (scope: ScanScope) => {
    const next = beginScan(scanRef.current)
    setScan(next)
    post({ type: 'scan', scope, generation: next.generation })
  }

  const stopScan = () => {
    setScan(cancelScan(scanRef.current))
    post({ type: 'cancel-scan' })
  }

  const backToScan = () => {
    setScan((prev) => ({ ...initialScanState, generation: prev.generation }))
    setDraft(null)
    setPreview(initialPreviewState)
    setPhase('scan')
  }

  // Consult hands up a validated system; seed the reversible draft and move on.
  const acceptSystem = (system: DesignSystem) => {
    setDraft(initDraft(system))
    setPhase('verdict')
  }

  return (
    <div className="app">
      <header className="app__bar">
        <span className="app__brand">LintSense</span>
      </header>
      {scan.error ? (
        <div className="app__error" role="alert">
          {scan.error}
        </div>
      ) : null}
      <main className="app__body">
        {phase === 'scan' ? (
          <ScanPhase scan={scan} selectionCount={selectionCount} lastScope={settings.lastScope} onScan={startScan} onCancel={stopScan} />
        ) : null}
        {phase === 'consult' ? (
          <ConsultPhase
            inventory={scan.inventory}
            initialProvider={settings.provider}
            initialModel={settings.model}
            onSystem={acceptSystem}
            onBack={backToScan}
          />
        ) : null}
        {phase === 'verdict' && draft ? (
          <VerdictPhase
            draft={draft}
            preview={preview}
            onChange={setDraft}
            onBack={() => setPhase('consult')}
            onApply={() => setPhase('apply')}
          />
        ) : null}
        {phase === 'apply' ? <ApplyPhase /> : null}
      </main>
    </div>
  )
}
