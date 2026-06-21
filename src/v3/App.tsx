// V3 root: the four-phase state machine (scan -> consult -> verdict -> apply)
// and the async-safety guards. M1 implements the Scan phase end to end; the
// later phases fill in across M2-M4.

import { useEffect, useRef, useState } from 'react'
import type { DesignSystem, ScanScope } from '../shared/types'
import { onPluginMessage, post } from './messaging'
import { DEFAULT_V3_SETTINGS, migrateSettings, type V3Settings } from './state/settings'
import { beginScan, cancelScan, initialScanState, isEmptyInventory, reduceScanMessage, type ScanState } from './state/scan'
import { ScanPhase } from './phases/Scan'
import { ConsultPhase } from './phases/Consult'
import { VerdictPhase } from './phases/Verdict'
import { ApplyPhase } from './phases/Apply'

type Phase = 'scan' | 'consult' | 'verdict' | 'apply'

export function App() {
  const [phase, setPhase] = useState<Phase>('scan')
  const [settings, setSettings] = useState<V3Settings>(DEFAULT_V3_SETTINGS)
  const [scan, setScan] = useState<ScanState>(initialScanState)
  // The validated draft produced by Consult. Always a strictly parsed system,
  // never the raw AI reply, so every later phase works from trusted data.
  const [draft, setDraft] = useState<DesignSystem | null>(null)
  const [selectionCount, setSelectionCount] = useState<number | null>(null)
  // Mirror the latest scan state so the imperative scan/cancel handlers can read
  // the current generation without going stale in a closure.
  const scanRef = useRef(scan)
  scanRef.current = scan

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
    setPhase('scan')
  }

  // Consult hands up a validated system; hold it and move to the verdict.
  const acceptSystem = (system: DesignSystem) => {
    setDraft(system)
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
        {phase === 'verdict' ? <VerdictPhase draft={draft} onBack={() => setPhase('consult')} /> : null}
        {phase === 'apply' ? <ApplyPhase /> : null}
      </main>
    </div>
  )
}
