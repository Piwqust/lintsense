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
import type {
  ApplyProgress,
  ApplyResult,
  Deviation,
  DesignSystem,
  Inventory,
  KeyColors,
  LegacyTypographyCleanupPreview,
  LegacyTypographyCleanupResult,
  MergeGroup,
  PluginSettings,
  PreviewResult,
  ScanScope,
  SnapshotHistory,
  VerifySnapshot,
} from '../shared/types'
import type { ModeKey } from '../core/overlay'
import { PROVIDER_CAPABILITIES, type LiveProvider } from '../core/ai'
import {
  buildAiReviewPlan,
  buildAiReviewPrompt,
  cacheAiReviewDecisions,
  parseAiReviewResponse,
  type AiReviewDecision,
  type AiReviewPlan,
} from '../core/aiReview'
import {
  applyAiMergeDecisions,
  buildAiMergePlan,
  buildAiMergePrompt,
  cacheAiMergeDecisions,
  parseAiMergeResponse,
  type AiMergeDecision,
} from '../core/aiMerge'
import { post } from './lib/messaging'
import { makeT } from './lib/i18n'
import { DEFAULTS } from './lib/settings'
import { buildDraft, type KeyColorIds, type Naming } from './lib/pipeline'
import { suggestKeyColors } from '../core/heuristic'
import { auditHealth } from '../core/audit'
import { buildDeviationInbox, dismissDeviation, resolveDeviation, restoreDeviation } from '../core/deviations'
import { buildReconciliationReport } from '../core/library'
import { evaluateTokenPolicy } from '../core/policy'
import { validateSystem } from '../core/validate'
import {
  composeSystem,
  defaultMergeSelection,
  emptyOverlays,
  mergeImpactPair,
  seedOverlays,
  selectedMergeIds,
  setAlias,
  setRename,
  swapAliases,
  toggleMerge,
  type Overlays,
  type RenameScope,
} from './state/curation'
import { Banner, Button, Field, IconButton, Progress, Section, Segmented, Select, Spinner, Toggle } from './components'
import { GearIcon, HistoryIcon, ScanIcon, SparkleIcon } from './icons'
import { generateText, keyFor, type SessionCredentials } from './lib/aiClient'
import { SystemCanvas } from './surfaces/SystemCanvas'
import { AttentionPanel, type MergeImpactState } from './surfaces/AttentionPanel'
import { MergeReview } from './surfaces/MergeReview'
import { Inspector, type InspectTarget } from './surfaces/Inspector'
import { PreviewApply } from './surfaces/PreviewApply'
import { AiPanel } from './surfaces/AiPanel'
import { SettingsPanel } from './surfaces/SettingsPanel'
import { MaintenancePanel } from './surfaces/MaintenancePanel'
import { ResizeHandle } from './surfaces/ResizeHandle'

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
  const [groups, setGroups] = useState<MergeGroup[]>([])

  // AI: session-only provider credentials (never persisted) + panel visibility.
  const [credentials, setCredentials] = useState<SessionCredentials>({})
  const [showAi, setShowAi] = useState(false)

  // Merge review page (M9): a dedicated full-surface view that takes over the
  // main area. The AI curates consolidations into pre-checked boxes; this owns
  // the live-call status for the merge and role passes.
  const [showMergeReview, setShowMergeReview] = useState(false)
  const [aiMergeBusy, setAiMergeBusy] = useState(false)
  const [aiMergeError, setAiMergeError] = useState<string | null>(null)
  const [aiMergeAutoRan, setAiMergeAutoRan] = useState(false)
  const [aiRolesBusy, setAiRolesBusy] = useState(false)
  const [aiRolesError, setAiRolesError] = useState<string | null>(null)

  // Maintenance: snapshots history, drift, legacy cleanup.
  const [showMaintenance, setShowMaintenance] = useState(false)
  const [snapshotHistory, setSnapshotHistory] = useState<SnapshotHistory | null>(null)
  const [snapshotError, setSnapshotError] = useState<string | null>(null)
  const [cleanupPreview, setCleanupPreview] = useState<LegacyTypographyCleanupPreview | null>(null)
  const [cleanupResult, setCleanupResult] = useState<LegacyTypographyCleanupResult | null>(null)
  const [inspect, setInspect] = useState<InspectTarget | null>(null)
  const [inspectMode, setInspectMode] = useState<ModeKey>('light')
  const [impacts, setImpacts] = useState<Record<string, MergeImpactState>>({})

  // Preview + apply state. A draft fingerprint is sealed once applied.
  const [showApply, setShowApply] = useState(false)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applyProgress, setApplyProgress] = useState<ApplyProgress | null>(null)
  const [result, setResult] = useState<ApplyResult | null>(null)
  const [verify, setVerify] = useState<VerifySnapshot | null>(null)
  const [appliedFingerprints, setAppliedFingerprints] = useState<Set<string>>(() => new Set())

  const loadedRef = useRef(false)
  const scanGenerationRef = useRef(0)
  const impactNonceRef = useRef(0)
  const impactReqRef = useRef<Record<string, number>>({})
  const previewNonceRef = useRef(0)
  const aiMergeAutoRef = useRef<string | null>(null)
  const applyRequestRef = useRef(0)
  const activeApplyRef = useRef<{ requestId: number; draftFingerprint: string } | null>(null)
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
      } else if (msg.type === 'preview-result') {
        if (msg.nonce === undefined || msg.nonce === previewNonceRef.current) {
          setPreview(msg.result)
          setPreviewing(false)
        }
      } else if (msg.type === 'apply-progress') {
        const active = activeApplyRef.current
        if (active && msg.requestId !== undefined && msg.requestId !== active.requestId) return
        setApplyProgress(msg.progress)
      } else if (msg.type === 'apply-result') {
        const active = activeApplyRef.current
        if (
          active &&
          ((msg.requestId !== undefined && msg.requestId !== active.requestId) ||
            (msg.draftFingerprint !== undefined && msg.draftFingerprint !== active.draftFingerprint))
        ) {
          return
        }
        const fp = msg.draftFingerprint ?? active?.draftFingerprint
        setApplying(false)
        setApplyProgress(null)
        setResult(msg.result)
        setVerify(msg.verify ?? null)
        if (fp) setAppliedFingerprints((prev) => new Set(prev).add(fp))
        activeApplyRef.current = null
      } else if (msg.type === 'snapshots-result') {
        setSnapshotError(null)
        setSnapshotHistory(msg.history)
      } else if (msg.type === 'snapshots-error') {
        setSnapshotError(msg.code)
      } else if (msg.type === 'legacy-typography-cleanup-preview') {
        setCleanupPreview(msg.preview)
      } else if (msg.type === 'legacy-typography-cleanup-result') {
        setCleanupResult(msg.result)
        setCleanupPreview(null)
      } else if (msg.type === 'error') {
        setBusy(false)
        setScanProgress(null)
        setApplying(false)
        setApplyProgress(null)
        setPreviewing(false)
        activeApplyRef.current = null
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
        setGroups(draft.groups)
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

  // A change to the curated state invalidates any cached document-impact and the
  // stale preview / apply result for the previous draft.
  useEffect(() => {
    setImpacts({})
    impactReqRef.current = {}
    setPreview(null)
    setResult(null)
    setVerify(null)
    setAiMergeAutoRan(false)
    setAiMergeError(null)
    setAiRolesError(null)
  }, [composed?.fingerprint])

  const draftFingerprint = composed?.fingerprint ?? null
  const validationIssues = useMemo(() => (final ? validateSystem(final) : []), [final])
  const sealed = draftFingerprint !== null && appliedFingerprints.has(draftFingerprint)

  // Key-color hexes for the AI prompt, resolved from the role→id overrides.
  const keyHexes = useMemo<KeyColors>(() => {
    const hexOf = (id?: string) => (id ? inventory?.colors.find((c) => c.id === id)?.hex : undefined)
    return { brand: hexOf(keyColorIds.brand), background: hexOf(keyColorIds.background), text: hexOf(keyColorIds.text) }
  }, [keyColorIds, inventory])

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

  // AI merge curation (M9). The plan is computed against the curated base the
  // suggestions reference; cached decisions are reused by evidence fingerprint.
  const aiMergePlan = useMemo(
    () => (composed && inventory ? buildAiMergePlan(composed.curatedBase, inventory, settings.aiMergeCache) : null),
    [composed, inventory, settings.aiMergeCache],
  )
  const mergeDecisionsById = useMemo(() => {
    const map: Record<string, AiMergeDecision> = {}
    for (const d of aiMergePlan?.cachedDecisions ?? []) map[d.id] = d
    return map
  }, [aiMergePlan])
  const rolePlan = useMemo(
    () => (final && inventory ? buildAiReviewPlan(final, inventory, settings.policy, settings.aiReviewCache) : null),
    [final, inventory, settings.policy, settings.aiReviewCache],
  )
  // Live-provider gating for the auto-run + page controls.
  const isPaste = settings.provider === 'copy-paste'
  const liveProvider = (isPaste ? 'anthropic' : settings.provider) as LiveProvider
  const hasLiveKey =
    !isPaste && (PROVIDER_CAPABILITIES[liveProvider].credential !== 'required' || keyFor(liveProvider, credentials).length > 0)

  // Auto-run AI merge curation once per draft when a live provider key is set —
  // the "AI handles it by default" path. Copy-paste and key-less providers wait
  // for an explicit click on the Merge Review page. Guarded by a per-fingerprint
  // ref so a re-render never re-fires the call.
  useEffect(() => {
    if (!aiMergePlan || !hasLiveKey) return
    const fp = aiMergePlan.systemFingerprint
    if (aiMergeAutoRef.current === fp) return
    if (aiMergePlan.pendingItems.length === 0) {
      aiMergeAutoRef.current = fp
      return
    }
    aiMergeAutoRef.current = fp
    setAiMergeAutoRan(true)
    void runAiMerge(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the per-fingerprint ref gates re-firing, not runAiMerge identity
  }, [aiMergePlan, hasLiveKey])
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
    setShowApply(false)
    setResult(null)
    setVerify(null)
    setPreview(null)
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

  // --- AI handlers ---
  const setCredential = (provider: LiveProvider, value: string) => setCredentials((c) => ({ ...c, [provider]: value }))

  // An AI-generated system becomes the new immutable base (curation reseeds).
  const onUseSystem = (system: DesignSystem) => {
    setBaseSystem(system)
    setOverlays(seedOverlays(system))
    setShowAi(false)
  }

  // Cache the decisions by fingerprint and apply each 'assign' as a semantic
  // rename overlay, keyed by the role's canonical name so it stacks on edits.
  const onReviewResolved = (plan: AiReviewPlan, decisions: AiReviewDecision[]) => {
    set('aiReviewCache', cacheAiReviewDecisions(settings.aiReviewCache, plan, decisions))
    const canonicalSem = (current: string) =>
      Object.entries(overlays.renames.sem).find(([, renamed]) => renamed === current)?.[0] ?? current
    setOverlays((o) => {
      let next = o
      for (const d of decisions) {
        if (d.action !== 'assign' || !d.target) continue
        next = setRename(next, 'sem', canonicalSem(d.id.replace(/^semantic:/, '')), d.target)
      }
      return next
    })
  }

  // --- AI merge curation handlers (M9) ---
  // Cache the decisions by fingerprint and fold them onto the desired merge set
  // (a reversible overlay): apply=true selects a suggestion, apply=false clears
  // it. The AI never writes — it only pre-checks the boxes here.
  const onApplyMergeDecisions = (decisions: AiMergeDecision[]) => {
    if (!aiMergePlan) return
    set('aiMergeCache', cacheAiMergeDecisions(settings.aiMergeCache, aiMergePlan, decisions))
    setOverlays((o) => ({ ...o, mergeIds: applyAiMergeDecisions(o.mergeIds, decisions) }))
  }

  // `auto` marks the unattended run fired by the effect below. On failure it
  // releases the per-fingerprint guard so a later draft/key change can retry —
  // otherwise a single transient error would silently disable auto-curation for
  // the whole draft (the manual button still works regardless).
  const runAiMerge = async (auto = false) => {
    if (!aiMergePlan || aiMergePlan.pendingItems.length === 0 || aiMergeBusy) return
    const fp = aiMergePlan.systemFingerprint
    const releaseGuard = () => {
      if (auto && aiMergeAutoRef.current === fp) aiMergeAutoRef.current = null
    }
    setAiMergeBusy(true)
    setAiMergeError(null)
    const gen = await generateText(liveProvider, buildAiMergePrompt(aiMergePlan), settings, credentials)
    if (!gen.ok) {
      setAiMergeBusy(false)
      setAiMergeError(gen.error)
      releaseGuard()
      return
    }
    const parsed = parseAiMergeResponse(gen.text, aiMergePlan)
    setAiMergeBusy(false)
    if (parsed.ok) onApplyMergeDecisions(parsed.decisions)
    else {
      setAiMergeError(parsed.errors.slice(0, 2).join('; '))
      releaseGuard()
    }
  }

  const runAiRoles = async () => {
    if (!rolePlan || rolePlan.pendingItems.length === 0 || aiRolesBusy) return
    setAiRolesBusy(true)
    setAiRolesError(null)
    const gen = await generateText(liveProvider, buildAiReviewPrompt(rolePlan), settings, credentials)
    if (!gen.ok) {
      setAiRolesBusy(false)
      setAiRolesError(gen.error)
      return
    }
    const parsed = parseAiReviewResponse(gen.text, rolePlan)
    setAiRolesBusy(false)
    if (parsed.ok) onReviewResolved(rolePlan, parsed.decisions)
    else setAiRolesError(parsed.errors.slice(0, 2).join('; '))
  }

  const onSelectAllMerges = () => {
    if (!aiMergePlan) return
    // Every foldable (non-blocked) suggestion, not just the AI-capped slice, so
    // "Select all" never silently leaves an over-cap consolidation deselected.
    const blocked = new Set(aiMergePlan.blockedIds)
    setOverlays((o) => ({ ...o, mergeIds: new Set(merges.filter((m) => !blocked.has(m.id)).map((m) => m.id)) }))
  }
  const onResetMerges = () => {
    if (!composed) return
    setOverlays((o) => ({ ...o, mergeIds: selectedMergeIds(defaultMergeSelection(composed.curatedBase)) }))
  }
  const onApplyMergeSelection = () => {
    setShowMergeReview(false)
    openApply()
  }

  // --- maintenance handlers ---
  function openMaintenance() {
    setShowMaintenance(true)
    setSnapshotHistory(null)
    setCleanupPreview(null)
    setCleanupResult(null)
    post({ type: 'load-snapshots' })
  }
  const onSaveSnapshot = () => {
    if (!final) return
    post({ type: 'save-snapshot', system: final, inventory: inv, policyExceptionCount: settings.policy.exceptions.length })
  }
  const onDeleteSnapshot = (id: string) => post({ type: 'delete-snapshot', id })
  const onPreviewCleanup = () => post({ type: 'preview-legacy-typography-cleanup' })
  const onRunCleanup = (ids: string[]) => post({ type: 'apply-legacy-typography-cleanup', ids })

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

  // Open the preview-before-apply drawer and request a fresh read-only preview.
  function openApply() {
    setShowApply(true)
    if (!final) return
    setPreview(null)
    setPreviewing(true)
    const nonce = ++previewNonceRef.current
    post({
      type: 'preview',
      system: final,
      nonce,
      options: {
        hidePrimitives: settings.hidePrimitives,
        rebindLayers: settings.rebindLayers,
        mergeDeltaE: settings.mergeDeltaE,
        rebindAllPages: inventory?.meta.scope === 'file',
        createStyles: settings.createStyles,
      },
    })
  }

  // Apply writes Variables/Text Styles. Guarded by requestId + draftFingerprint
  // so a stale result for a superseded draft is rejected; blocked while naming
  // issues exist, already applying, or the draft is sealed.
  function onApply() {
    if (!final || !draftFingerprint) return
    if (validationIssues.length > 0 || applying || sealed) return
    const requestId = ++applyRequestRef.current
    activeApplyRef.current = { requestId, draftFingerprint }
    setApplying(true)
    setApplyProgress(null)
    setResult(null)
    setVerify(null)
    post({
      type: 'apply',
      system: final,
      requestId,
      draftFingerprint,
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
        {inventory ? (
          <IconButton label={t('aiTitle')} onClick={() => setShowAi(true)}>
            <SparkleIcon />
          </IconButton>
        ) : null}
        {final ? (
          <IconButton label={t('maintTitle')} onClick={openMaintenance}>
            <HistoryIcon />
          </IconButton>
        ) : null}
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
        <span className={`statedot ${sealed ? 'statedot--applied' : inventory ? 'statedot--draft' : ''}`} />
        <span>{sealed ? t('stateApplied') : inventory ? t('stateDraft') : t('stateNone')}</span>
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
            {merges.length > 0 ? (
              <Button icon={<SparkleIcon />} onClick={() => setShowMergeReview(true)}>
                {t('mergeReviewOpen')}
              </Button>
            ) : null}
            <Button variant="primary" onClick={openApply} disabled={applying}>
              {sealed ? t('applied') : t('previewAndApply')}
            </Button>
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
                onOpenReview={() => setShowMergeReview(true)}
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

      {showApply ? (
        <PreviewApply
          t={t}
          preview={preview}
          previewing={previewing}
          issues={validationIssues}
          applying={applying}
          progress={applyProgress}
          result={result}
          verify={verify}
          sealed={sealed}
          devMode={settings.devMode}
          onApply={onApply}
          onClose={() => setShowApply(false)}
        />
      ) : null}

      {showAi && inventory && final ? (
        <AiPanel
          t={t}
          settings={settings}
          set={set}
          credentials={credentials}
          setCredential={setCredential}
          inventory={inventory}
          groups={groups}
          keyHexes={keyHexes}
          final={final}
          onUseSystem={onUseSystem}
          onReviewResolved={onReviewResolved}
          onClose={() => setShowAi(false)}
        />
      ) : null}

      {showMaintenance && final && inventory ? (
        <MaintenancePanel
          t={t}
          settings={settings}
          system={final}
          inventory={inventory}
          history={snapshotHistory}
          snapshotError={snapshotError}
          cleanupPreview={cleanupPreview}
          cleanupResult={cleanupResult}
          onSaveSnapshot={onSaveSnapshot}
          onDeleteSnapshot={onDeleteSnapshot}
          onPreviewCleanup={onPreviewCleanup}
          onRunCleanup={onRunCleanup}
          onClose={() => setShowMaintenance(false)}
        />
      ) : null}

      {showSettings ? <SettingsPanel t={t} settings={settings} set={set} onClose={() => setShowSettings(false)} /> : null}

      {showMergeReview && composed && inventory && aiMergePlan && rolePlan ? (
        <MergeReview
          t={t}
          merges={merges}
          mergeIds={overlays.mergeIds}
          appliedMergeIds={appliedMergeIds}
          dryRuns={composed.dryRuns}
          plan={aiMergePlan}
          decisionsById={mergeDecisionsById}
          rolePlan={rolePlan}
          isPaste={isPaste}
          liveProvider={liveProvider}
          credentials={credentials}
          setCredential={setCredential}
          aiBusy={aiMergeBusy}
          aiError={aiMergeError}
          autoRan={aiMergeAutoRan}
          onRunAi={runAiMerge}
          onApplyMergeDecisions={onApplyMergeDecisions}
          rolesBusy={aiRolesBusy}
          rolesError={aiRolesError}
          onRunRolesAi={runAiRoles}
          onApplyRoleDecisions={(decisions) => onReviewResolved(rolePlan, decisions)}
          onToggleMerge={onToggleMerge}
          onSelectAll={onSelectAllMerges}
          onReset={onResetMerges}
          onApplySelection={onApplyMergeSelection}
          onClose={() => setShowMergeReview(false)}
        />
      ) : null}

      <ResizeHandle label={t('resize')} />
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
