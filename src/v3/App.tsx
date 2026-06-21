// V3 root: the four-phase state machine (scan -> consult -> verdict -> apply)
// and the async-safety guards. Each phase has its own pure state module with a
// generation/nonce/requestId guard so a stale async result can never land.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DesignSystem, ScanScope } from '../shared/types'
import { onPluginMessage, post } from './messaging'
import { DEFAULT_V3_SETTINGS, migrateSettings, toPluginSettings, type V3Settings } from './state/settings'
import type { SystemPromptOptions } from './ai/prompt'
import { beginScan, cancelScan, initialScanState, isEmptyInventory, reduceScanMessage, type ScanState } from './state/scan'
import { effectiveSystem, initDraft, type DraftState } from './state/draft'
import { initialPreviewState, reducePreviewMessage, type PreviewState } from './state/preview'
import { beginApply, initialApplyState, reduceApplyMessage, type ApplyState } from './state/apply'
import { fingerprintSystem } from '../core/merge'
import { ScanPhase } from './phases/Scan'
import { ConsultPhase } from './phases/Consult'
import { VerdictPhase } from './phases/Verdict'
import { ApplyPhase } from './phases/Apply'
import { SettingsPanel } from './phases/Settings'

type Phase = 'scan' | 'consult' | 'verdict' | 'apply'

export function App() {
  const [phase, setPhase] = useState<Phase>('scan')
  const [settings, setSettings] = useState<V3Settings>(DEFAULT_V3_SETTINGS)
  const [showSettings, setShowSettings] = useState(false)
  const [scan, setScan] = useState<ScanState>(initialScanState)
  // The validated draft produced by Consult, wrapped in its reversible-overlay
  // state. The base is always a strictly parsed system (never the raw AI reply),
  // so every later phase works from trusted data.
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [preview, setPreview] = useState<PreviewState>(initialPreviewState)
  const [apply, setApply] = useState<ApplyState>(initialApplyState)
  const [selectionCount, setSelectionCount] = useState<number | null>(null)
  // Mirror the latest scan state so the imperative scan/cancel handlers can read
  // the current generation without going stale in a closure.
  const scanRef = useRef(scan)
  scanRef.current = scan
  // Monotonic preview nonce: the latest request's nonce is the only one whose
  // result the reducer will accept (stale-preview guard).
  const previewNonce = useRef(0)
  // Mirror apply state so the imperative apply trigger reads the live requestId.
  const applyRef = useRef(apply)
  applyRef.current = apply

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
      if (message.type === 'apply-progress' || message.type === 'apply-result') {
        setApply((prev) => reduceApplyMessage(prev, message))
        return
      }
      if (message.type === 'error') {
        // An error belongs to whichever async op is active; each reducer guards on
        // its own status, so feeding both is safe.
        setApply((prev) => reduceApplyMessage(prev, message))
        setScan((prev) => reduceScanMessage(prev, message))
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

  // Apply the chosen theme by setting a data-theme attribute the stylesheet keys
  // off; 'system' removes it so the prefers-color-scheme media query governs.
  useEffect(() => {
    const root = document.documentElement
    if (settings.theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', settings.theme)
  }, [settings.theme])

  // The naming + key-color knobs the Consult prompt folds in. Memoized on the
  // primitive fields so Consult doesn't re-cluster on unrelated renders.
  const promptOptions = useMemo<SystemPromptOptions>(
    () => ({
      naming: { scale: settings.scale, neutralFamily: settings.neutralFamily },
      customRules: settings.customRules,
      keyColors: settings.keyColors,
    }),
    [settings.scale, settings.neutralFamily, settings.customRules, settings.keyColors],
  )

  // The single writer of persisted settings: merge the patch, persist the non-secret
  // projection, and keep it in state. The load path uses setSettings directly, so
  // there is no load -> save echo.
  const updateSettings = (patch: Partial<V3Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      post({ type: 'save-settings', settings: toPluginSettings(next) })
      return next
    })
  }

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
    setApply(initialApplyState)
    setPhase('scan')
  }

  // Consult hands up a validated system; seed the reversible draft and move on.
  const acceptSystem = (system: DesignSystem) => {
    setDraft(initDraft(system))
    setPhase('verdict')
  }

  // Seal the curated draft and write it. The requestId + sealed fingerprint let
  // the reducer drop any stale progress/result from a superseded apply.
  const startApply = () => {
    if (!draft) return
    const system = effectiveSystem(draft)
    const fingerprint = fingerprintSystem(system)
    const next = beginApply(applyRef.current, fingerprint)
    setApply(next)
    post({
      type: 'apply',
      system,
      options: { hidePrimitives: false, rebindLayers: settings.rebindLayers },
      requestId: next.requestId,
      draftFingerprint: fingerprint,
    })
    setPhase('apply')
  }

  return (
    <div className="app">
      <header className="app__bar">
        <span className="app__brand">LintSense</span>
        <button
          type="button"
          className="app__gear"
          aria-label={showSettings ? 'Close settings' : 'Open settings'}
          aria-pressed={showSettings}
          onClick={() => setShowSettings((value) => !value)}
        >
          <GearIcon />
        </button>
      </header>
      {!showSettings ? <Stepper phase={phase} /> : null}
      {scan.error && !showSettings ? (
        <div className="app__error" role="alert">
          {scan.error}
        </div>
      ) : null}
      <main className="app__body">
        {showSettings ? (
          <SettingsPanel settings={settings} onChange={updateSettings} onClose={() => setShowSettings(false)} />
        ) : (
          <>
            {phase === 'scan' ? (
              <ScanPhase
                scan={scan}
                selectionCount={selectionCount}
                lastScope={settings.lastScope}
                onScan={startScan}
                onCancel={stopScan}
              />
            ) : null}
            {phase === 'consult' ? (
              <ConsultPhase
                inventory={scan.inventory}
                initialProvider={settings.provider}
                initialModel={settings.model}
                promptOptions={promptOptions}
                refineOptions={{ snapSizes: settings.snapSizes, correctRoles: settings.correctRoles }}
                onSystem={acceptSystem}
                onBack={backToScan}
                onPersist={updateSettings}
              />
            ) : null}
            {phase === 'verdict' && draft ? (
              <VerdictPhase
                draft={draft}
                inventory={scan.inventory}
                preview={preview}
                onChange={setDraft}
                onBack={() => setPhase('consult')}
                onApply={startApply}
              />
            ) : null}
            {phase === 'apply' ? <ApplyPhase apply={apply} onStartOver={backToScan} onBackToVerdict={() => setPhase('verdict')} /> : null}
          </>
        )}
      </main>
    </div>
  )
}

const PHASE_STEPS: { id: Phase; label: string }[] = [
  { id: 'scan', label: 'Scan' },
  { id: 'consult', label: 'Consult' },
  { id: 'verdict', label: 'Review' },
  { id: 'apply', label: 'Apply' },
]

/** A slim four-step indicator so the linear flow always shows where you are. */
function Stepper({ phase }: { phase: Phase }) {
  const current = PHASE_STEPS.findIndex((step) => step.id === phase)
  return (
    <nav className="stepper" aria-label="Progress">
      {PHASE_STEPS.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'active' : 'todo'
        return (
          <div key={step.id} className="stepper__step" data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
            <span className="stepper__dot">{state === 'done' ? '✓' : index + 1}</span>
            <span className="stepper__label">{step.label}</span>
          </div>
        )
      })}
    </nav>
  )
}

/** A small gear glyph for the settings toggle (inherits currentColor). */
function GearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}
