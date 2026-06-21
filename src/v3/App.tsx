// V3 root: the four-phase state machine (scan -> consult -> verdict -> apply)
// and the async-safety guards. The flow fills in across M1-M4; M0 stands up the
// shell, the message loop, settings load/migration, and the scan generation
// guard so later milestones build on a stable spine.

import { useEffect, useRef, useState } from 'react'
import type { Inventory, ScanScope } from '../shared/types'
import { onPluginMessage, post } from './messaging'
import { DEFAULT_V3_SETTINGS, migrateSettings, type V3Settings } from './state/settings'
import { ScanPhase } from './phases/Scan'
import { ConsultPhase } from './phases/Consult'
import { VerdictPhase } from './phases/Verdict'
import { ApplyPhase } from './phases/Apply'

type Phase = 'scan' | 'consult' | 'verdict' | 'apply'

export function App() {
  const [phase, setPhase] = useState<Phase>('scan')
  const [settings, setSettings] = useState<V3Settings>(DEFAULT_V3_SETTINGS)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Monotonic scan id: any inventory/progress for an older generation is stale
  // and must never replace current state.
  const scanGeneration = useRef(0)

  useEffect(() => {
    const off = onPluginMessage((message) => {
      switch (message.type) {
        case 'settings':
          setSettings(migrateSettings(message.settings))
          break
        case 'inventory':
          if ((message.generation ?? 0) !== scanGeneration.current) break
          setInventory(message.inventory)
          setError(null)
          setPhase('consult')
          break
        case 'error':
          setError(message.message)
          break
        default:
          break
      }
    })
    post({ type: 'load-settings' })
    return off
  }, [])

  const startScan = (scope: ScanScope) => {
    const generation = scanGeneration.current + 1
    scanGeneration.current = generation
    setError(null)
    post({ type: 'scan', scope, generation })
  }

  return (
    <div className="app">
      <header className="app__bar">
        <span className="app__brand">LintSense</span>
      </header>
      {error ? (
        <div className="app__error" role="alert">
          {error}
        </div>
      ) : null}
      <main className="app__body">
        {phase === 'scan' ? <ScanPhase settings={settings} onScan={startScan} /> : null}
        {phase === 'consult' ? <ConsultPhase inventory={inventory} onBack={() => setPhase('scan')} /> : null}
        {phase === 'verdict' ? <VerdictPhase onBack={() => setPhase('consult')} /> : null}
        {phase === 'apply' ? <ApplyPhase /> : null}
      </main>
    </div>
  )
}
