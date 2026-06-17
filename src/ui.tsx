// UI iframe entry point. Borrows the reference's *visual language* (dark
// surface, lime-green accent, segmented controls, toggles) but uses LintSense's
// own IA: Start plus a compact manager workspace (Overview, Inbox, Library,
// Changes), preview-driven token review, and a single grouped settings sheet.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ANTHROPIC_MODELS,
  DEFAULT_ANTHROPIC_MODEL,
  LOCAL_BASE_URLS,
  normalizeLocalBaseUrl,
  PROVIDER_CAPABILITIES,
  RELAY_URL,
  type LiveProvider,
} from './core/ai'
import {
  buildAiReviewPlan,
  buildAiReviewPrompt,
  cacheAiReviewDecisions,
  parseAiReviewResponse,
  type AiReviewDecision,
  type AiReviewPlan,
} from './core/aiReview'
import { clusterAll } from './core/cluster'
import { contrastRatio } from './core/color'
import { buildContinuousManagerReport } from './core/continuous'
import { buildDeviationInbox, dismissDeviation, resolveDeviation } from './core/deviations'
import { estimateResult } from './core/estimate'
import { toDTCG } from './core/export'
import { buildHeuristicSystem, restoreDistinctInventoryValues, suggestKeyColors, withLocalMergeSuggestions } from './core/heuristic'
import { applyMerge, fingerprintSystem, replayMergeSuggestions } from './core/merge'
import { deriveDarkMode } from './core/modes'
import { primitiveNameCandidates, semanticRoleCandidates, textNameCandidates } from './core/naming'
import { auditHealth, HEALTH_FINDING_LEVELS } from './core/audit'
import { buildReconciliationReport } from './core/library'
import { addPolicyException, DEFAULT_TOKEN_POLICY, evaluateTokenPolicy, removePolicyException } from './core/policy'
import { diffSnapshots } from './core/snapshot'
import { normalizeSystem } from './core/normalize'
import { annotatePages } from './core/pages'
import { applyAliases, applyRenames, type AliasOverrides, type ModeKey, type RenameMaps } from './core/overlay'
import { buildPrompt, parseSystem } from './core/prompt'
import { reconcileText } from './core/reconcile'
import { groupByHue, groupPrimitives } from './core/ramp'
import { validateSystem } from './core/validate'
import { generateSystem, generateText, keyFor, modelFor, type SessionCredentials } from './ui/aiClient'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type {
  ApplyResult,
  ApplyProgress,
  ContinuousManagerReport,
  DesignSystem,
  Deviation,
  DeviationAction,
  DeviationInbox,
  HealthRatio,
  HealthReport,
  Inventory,
  KeyColors,
  LegacyTypographyCleanupPreview,
  LegacyTypographyCleanupResult,
  MergeDocumentImpact,
  MergeGroup,
  MergeDryRun,
  MergeSuggestion,
  NamingConsistencyMetric,
  PluginSettings,
  PolicyFinding,
  PolicyReport,
  Provider,
  PreviewResult,
  ReconciliationReport,
  ScanScope,
  SnapshotHistory,
  SnapshotDomain,
  SnapshotOperation,
  SnapshotStorageErrorCode,
  TokenPolicy,
  VerifySnapshot,
} from './shared/types'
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
  Toggle,
} from './ui/components'
import { makeT, type Locale, type StringKey, type Translator } from './ui/i18n'
import { buildDraftChangeSet, type DraftChangeSet } from './ui/model/changeSet'
import { selectManagerBadges, selectTransformationCounts } from './ui/state/selectors'
import {
  canEnterRoute,
  createWorkspaceState,
  isCurrentScanResult,
  reduceWorkspace,
  type WorkspaceRoute,
  type WorkspaceState,
} from './ui/state/workspace'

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

type KeyRole = 'brand' | 'background' | 'text'
const KEY_ROLES: KeyRole[] = ['brand', 'background', 'text']
const MANAGER_ROUTES: WorkspaceRoute[] = ['overview', 'inbox', 'library', 'changes']
const MANAGER_ROUTE_LABELS: Record<WorkspaceRoute, StringKey> = {
  overview: 'routeOverview',
  inbox: 'routeInbox',
  library: 'routeLibrary',
  changes: 'routeChanges',
}

interface MergeImpactView {
  key: string
  pending: boolean
  result?: MergeDocumentImpact
}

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
  models: {},
  baseUrl: 'http://localhost:11434',
  temp: '0.5',
  devMode: false,
  locale: 'en',
  lastColors: 0,
  lastType: 0,
  policy: DEFAULT_TOKEN_POLICY,
  deviationResolutions: [],
  aiReviewCache: [],
}

/** Settings safe to put on the clipboard — never includes any API key. */
function redactSettings(settings: PluginSettings): PluginSettings {
  return {
    ...settings,
    models: { ...settings.models },
    policy: {
      ...settings.policy,
      semanticPrefixes: [...settings.policy.semanticPrefixes],
      exceptions: settings.policy.exceptions.map((item) => ({ ...item })),
    },
    deviationResolutions: settings.deviationResolutions.map((item) => ({ ...item })),
    aiReviewCache: settings.aiReviewCache.map((item) => ({ ...item })),
  }
}

function App() {
  const [showSettings, setShowSettings] = useState(false)
  const [workspace, dispatchWorkspace] = useReducer(reduceWorkspace, undefined, () => createWorkspaceState())
  const workspaceRef = useRef<WorkspaceState>(workspace)
  const scanGenerationRef = useRef(0)
  const applyRequestRef = useRef(0)
  const activeApplyRef = useRef<{ requestId: number; draftFingerprint: string } | null>(null)
  const [scope, setScope] = useState<ScanScope>('page')
  const [selCount, setSelCount] = useState(0)
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const [credentials, setCredentials] = useState<SessionCredentials>({})
  const t = useMemo(() => makeT(settings.locale), [settings.locale])
  const loadedRef = useRef(false)
  void Review
  void Generate

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [groups, setGroups] = useState<MergeGroup[]>([])
  const [groupsReady, setGroupsReady] = useState(false)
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
  const [applyStarted, setApplyStarted] = useState(false)
  const [applyProgress, setApplyProgress] = useState<ApplyProgress | null>(null)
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
  const mergeImpactNonceRef = useRef(0)
  const mergeImpactRequestsRef = useRef<Record<string, { nonce: number; key: string }>>({})
  const [mergeImpacts, setMergeImpacts] = useState<Record<string, MergeImpactView>>({})
  const [snapshotHistory, setSnapshotHistory] = useState<SnapshotHistory | null>(null)
  const [snapshotPending, setSnapshotPending] = useState<SnapshotOperation | null>(null)
  const [snapshotError, setSnapshotError] = useState<SnapshotStorageErrorCode | null>(null)
  const snapshotLoadAttemptedRef = useRef(false)
  const [cleanupPreview, setCleanupPreview] = useState<LegacyTypographyCleanupPreview | null>(null)
  const [cleanupResult, setCleanupResult] = useState<LegacyTypographyCleanupResult | null>(null)
  const [cleanupPending, setCleanupPending] = useState(false)

  function set<K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }))
  }

  useEffect(() => {
    workspaceRef.current = workspace
  }, [workspace])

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
        if (msg.generation !== undefined && !isCurrentScanResult(workspaceRef.current, msg.generation)) return
        setBusy(false)
        setScanProgress(null)
        setPreview(null) // a prior run's preview must not leak into the new one
        setInventory(msg.inventory)
        setGroupsReady(false)
        // Pre-fill the Key Colors with suggestions from the palette (editable).
        setKeyColors(suggestKeyColors(msg.inventory))
        setError(null)
        dispatchWorkspace({ type: 'receive-inventory', generation: msg.generation ?? workspaceRef.current.currentScanGeneration })
        // remember last-run counts for the landing
        set('lastColors', msg.inventory.colors.length)
        set('lastType', msg.inventory.type.length)
      } else if (msg.type === 'scan-cancelled') {
        if (msg.generation !== undefined && msg.generation !== workspaceRef.current.currentScanGeneration) return
        setBusy(false)
        setScanProgress(null)
        setError(null)
        dispatchWorkspace({ type: 'cancel-scan' })
      } else if (msg.type === 'apply-result') {
        const active = activeApplyRef.current
        if (
          active &&
          ((msg.requestId !== undefined && msg.requestId !== active.requestId) ||
            (msg.draftFingerprint !== undefined && msg.draftFingerprint !== active.draftFingerprint))
        ) {
          return
        }
        setBusy(false)
        setApplyProgress(null)
        setResult(msg.result)
        setVerify(msg.verify ?? null)
        activeApplyRef.current = null
        dispatchWorkspace({
          type: 'apply-success',
          draftFingerprint: msg.draftFingerprint ?? active?.draftFingerprint ?? workspaceRef.current.activeDraftFingerprint ?? '',
        })
      } else if (msg.type === 'settings') {
        // Ignore a late/duplicate load that would clobber edits made meanwhile.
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
        if (msg.generation !== undefined && msg.generation !== workspaceRef.current.currentScanGeneration) return
        setScanProgress({ done: msg.done, total: msg.total })
      } else if (msg.type === 'apply-progress') {
        const active = activeApplyRef.current
        if (
          active &&
          ((msg.requestId !== undefined && msg.requestId !== active.requestId) ||
            (msg.draftFingerprint !== undefined && msg.draftFingerprint !== active.draftFingerprint))
        ) {
          return
        }
        setApplyProgress(msg.progress)
      } else if (msg.type === 'preview-result') {
        // Drop a result that a newer preview request has already superseded.
        if (msg.nonce === undefined || msg.nonce === previewNonceRef.current) setPreview(msg.result)
      } else if (msg.type === 'merge-impact-result') {
        const request = mergeImpactRequestsRef.current[msg.suggestionId]
        if (request?.nonce === msg.nonce) {
          setMergeImpacts((current) => ({
            ...current,
            [msg.suggestionId]: { key: request.key, pending: false, result: msg.result },
          }))
        }
      } else if (msg.type === 'snapshots-result') {
        snapshotLoadAttemptedRef.current = true
        setSnapshotPending(null)
        setSnapshotError(null)
        setSnapshotHistory(msg.history)
      } else if (msg.type === 'snapshots-error') {
        snapshotLoadAttemptedRef.current = true
        setSnapshotPending(null)
        setSnapshotError(msg.code)
      } else if (msg.type === 'legacy-typography-cleanup-preview') {
        setCleanupPending(false)
        setCleanupResult(null)
        setCleanupPreview(msg.preview)
      } else if (msg.type === 'legacy-typography-cleanup-result') {
        setCleanupPending(false)
        setCleanupResult(msg.result)
        setCleanupPreview({ candidates: [] })
      } else if (msg.type === 'error') {
        setBusy(false)
        setScanProgress(null)
        setError(msg.message)
        if (workspaceRef.current.phase === 'applying') {
          activeApplyRef.current = null
          dispatchWorkspace({ type: 'apply-failure', message: msg.message })
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!system || (workspace.phase !== 'ready' && workspace.phase !== 'applied') || snapshotLoadAttemptedRef.current || snapshotPending) {
      return
    }
    snapshotLoadAttemptedRef.current = true
    setSnapshotPending('load')
    post({ type: 'load-snapshots' })
  }, [system, workspace.phase, snapshotPending])

  // Cluster whenever the inventory or the ΔE threshold changes (so adjusting
  // Merge ΔE re-runs without a rescan). Cancels stale runs.
  useEffect(() => {
    if (!inventory) return
    let cancelled = false
    setGroupsReady(false)
    clusterAll(inventory, settings.mergeDeltaE)
      .then((g) => {
        if (cancelled) return
        setGroups(g)
        setAccepted(Object.fromEntries(g.map((x) => [x.id, true])))
        setGroupsReady(true)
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

  // Derive the immutable current curation first. Merge safety must see the same
  // aliases, Dark values, and names the user sees, then replay active suggestions
  // over that state in stable order.
  const themedSystem = useMemo(
    () => (system && settings.themeMode === 'light-dark' && system.semanticColors.length ? deriveDarkMode(system, naming) : system),
    [system, settings.themeMode, naming],
  )
  const aliasedSystem = useMemo(() => (themedSystem ? applyAliases(themedSystem, aliasOverrides) : null), [themedSystem, aliasOverrides])
  const curatedMergeBase = useMemo(() => {
    if (!aliasedSystem) return null
    const renamed = applyRenames(aliasedSystem, renames)
    const mapName = (suggestion: MergeSuggestion, name: string) => {
      if (suggestion.kind === 'color') return renames.prim[name] ?? name
      if (suggestion.kind === 'role') return renames.sem[name] ?? name
      return renames.text[name] ?? name
    }
    return {
      ...renamed,
      suggestedMerges: (system?.suggestedMerges ?? []).map((suggestion) => ({
        ...suggestion,
        from: suggestion.from.map((name) => mapName(suggestion, name)),
        into: mapName(suggestion, suggestion.into),
      })),
    }
  }, [aliasedSystem, renames, system?.suggestedMerges])
  const requestedMergeIds = useMemo(() => new Set(Object.keys(mergeAccepted).filter((id) => mergeAccepted[id])), [mergeAccepted])
  const mergeReplay = useMemo(
    () => (curatedMergeBase ? replayMergeSuggestions(curatedMergeBase, requestedMergeIds) : null),
    [curatedMergeBase, requestedMergeIds],
  )
  const appliedMergeIds = useMemo(() => new Set(mergeReplay?.appliedSuggestionIds ?? []), [mergeReplay?.appliedSuggestionIds])
  const displaySystem = mergeReplay?.system ?? null
  const finalSystem = useMemo(() => {
    if (!displaySystem) return null
    return semanticAtScan ? normalizeSystem(displaySystem, inventory ?? undefined) : displaySystem
  }, [displaySystem, semanticAtScan, inventory])

  // Requested merges that fail during deterministic replay are not applied UI
  // state. Drop them so a later unrelated edit cannot apply them unexpectedly.
  useEffect(() => {
    if (!mergeReplay) return
    setMergeAccepted((previous) => {
      const next = Object.fromEntries(mergeReplay.appliedSuggestionIds.map((id) => [id, true]))
      const previousIds = Object.keys(previous).filter((id) => previous[id])
      return previousIds.length === mergeReplay.appliedSuggestionIds.length && previousIds.every((id) => next[id]) ? previous : next
    })
  }, [mergeReplay])

  // Repoint one role; swap two roles' colors — per mode (current alias = override,
  // else the mode's value on the themed system).
  const onRepoint = (mode: ModeKey, role: string, primitive: string) =>
    setAliasOverrides((a) => ({ ...a, [mode]: { ...a[mode], [role]: primitive } }))
  const onSwap = (mode: ModeKey, roleA: string, roleB: string) =>
    setAliasOverrides((a) => {
      const baseAlias = (r: string) => {
        const s = themedSystem?.semanticColors.find((x) => x.name === r)
        return (mode === 'dark' ? (s?.darkAlias ?? s?.alias) : s?.alias) ?? ''
      }
      const aliasOf = (r: string) => a[mode][r] ?? baseAlias(r)
      return { ...a, [mode]: { ...a[mode], [roleA]: aliasOf(roleB), [roleB]: aliasOf(roleA) } }
    })

  // Preview the exact final system sent to Apply. The sandbox path is read-only.
  useEffect(() => {
    if ((workspace.phase !== 'ready' && workspace.phase !== 'applying' && workspace.phase !== 'applied') || !finalSystem) return
    setPreview(null)
    const nonce = ++previewNonceRef.current
    post({
      type: 'preview',
      system: finalSystem,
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
  }, [workspace.phase, finalSystem, settings.rebindLayers, settings.mergeDeltaE, inventory?.meta.scope])

  const requestMergeImpact = useCallback(
    (suggestionId: string, key: string, before: DesignSystem, after: DesignSystem) => {
      const nonce = ++mergeImpactNonceRef.current
      mergeImpactRequestsRef.current[suggestionId] = { nonce, key }
      setMergeImpacts((current) => ({ ...current, [suggestionId]: { key, pending: true } }))
      post({
        type: 'preview-merge-impact',
        suggestionId,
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
    },
    [settings.hidePrimitives, settings.rebindLayers, settings.mergeDeltaE, inventory?.meta.scope],
  )
  useEffect(() => {
    setMergeImpacts({})
    mergeImpactRequestsRef.current = {}
  }, [settings.rebindLayers, settings.mergeDeltaE, inventory?.meta.scope])

  const finalIssues = useMemo(() => (finalSystem ? validateSystem(finalSystem) : []), [finalSystem])
  const managerPolicyReport = useMemo(
    () => (finalSystem ? evaluateTokenPolicy(finalSystem, settings.policy) : null),
    [finalSystem, settings.policy],
  )
  const managerDeviationInbox = useMemo(
    () =>
      finalSystem && inventory && managerPolicyReport
        ? buildDeviationInbox(finalSystem, inventory, settings.deviationResolutions, managerPolicyReport)
        : null,
    [finalSystem, inventory, settings.deviationResolutions, managerPolicyReport],
  )
  const managerCounts = useMemo(
    () => selectTransformationCounts(inventory, finalSystem ?? system, result),
    [inventory, finalSystem, system, result],
  )
  const managerBadges = useMemo(
    () => selectManagerBadges(managerDeviationInbox, managerPolicyReport, preview),
    [managerDeviationInbox, managerPolicyReport, preview],
  )
  const draftChangeSet = useMemo(
    () =>
      buildDraftChangeSet({
        renames,
        aliasOverrides,
        requestedMergeIds,
        appliedMergeIds,
        visibleDeviationCount: managerDeviationInbox?.visible.length ?? 0,
        activePolicyFindingCount: managerPolicyReport?.findings.filter((finding) => !finding.excepted).length ?? 0,
        validationIssueCount: finalIssues.length,
        preview,
      }),
    [renames, aliasOverrides, requestedMergeIds, appliedMergeIds, managerDeviationInbox, managerPolicyReport, finalIssues.length, preview],
  )
  const keyHexes = useMemo<KeyColors>(() => {
    if (!inventory) return {}
    const hex = (id?: string) => (id ? inventory.colors.find((c) => c.id === id)?.hex : undefined)
    return { brand: hex(keyColors.brand), background: hex(keyColors.background), text: hex(keyColors.text) }
  }, [keyColors, inventory])
  const draftFingerprint = useMemo(() => (finalSystem ? fingerprintSystem(finalSystem) : null), [finalSystem])

  useEffect(() => {
    if (workspace.phase !== 'preparing' || !inventory || !groupsReady) return
    finalize(buildHeuristicSystem(inventory, acceptedGroups, keyHexes, naming))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.phase, inventory, groupsReady, acceptedGroups, keyHexes, naming])

  useEffect(() => {
    if (!draftFingerprint) return
    if (workspace.phase === 'preparing') {
      dispatchWorkspace({
        type: 'prepare-draft',
        draftFingerprint,
        hasBaseline: (snapshotHistory?.snapshots.length ?? 0) > 0,
        visibleDeviationCount: managerDeviationInbox?.visible.length ?? 0,
      })
      return
    }
    if (
      (workspace.phase === 'ready' || workspace.phase === 'applied' || workspace.phase === 'error') &&
      workspace.activeDraftFingerprint !== draftFingerprint
    ) {
      dispatchWorkspace({ type: 'refresh-draft', draftFingerprint })
    }
  }, [draftFingerprint, workspace, snapshotHistory, managerDeviationInbox])

  function scan() {
    const generation = scanGenerationRef.current + 1
    scanGenerationRef.current = generation
    dispatchWorkspace({ type: 'start-scan', scope, generation })
    setBusy(true)
    setError(null)
    setScanProgress(null)
    setPreview(null)
    setMergeImpacts({})
    mergeImpactRequestsRef.current = {}
    activeApplyRef.current = null
    setResult(null)
    setVerify(null)
    setApplyStarted(false)
    setApplyProgress(null)
    setSemanticAtScan(settings.semantic) // snapshot so a later toggle can't strip semantics
    post({ type: 'scan', scope, generation })
  }
  function cancelScan() {
    post({ type: 'cancel-scan' })
  }
  function assignKeyColor(id: string) {
    setKeyColors((k) => ({ ...k, [activeRole]: k[activeRole] === id ? undefined : id }))
  }
  function instantDraft() {
    if (!inventory) return
    finalize(buildHeuristicSystem(inventory, acceptedGroups, keyHexes, naming))
  }
  void assignKeyColor
  void instantDraft
  function finalize(s: DesignSystem) {
    // The AI prompt omits line-height/letter-spacing/case/decoration to save
    // tokens; reconcile fills them back from each token's source nodes. This is
    // a no-op for the heuristic path (it already set the same values).
    const preserved = inventory ? restoreDistinctInventoryValues(s, inventory) : s
    const reconciled = inventory ? reconcileText(preserved, inventory) : preserved
    const recommended = inventory ? withLocalMergeSuggestions(reconciled, inventory, acceptedGroups) : reconciled
    const scoped = semanticAtScan ? normalizeSystem(recommended, inventory ?? undefined) : { ...recommended, semanticColors: [] }
    // Tag each token with the pages it came from (written to variable/style
    // descriptions on apply) so the system carries a page-by-page breakdown.
    const annotated = inventory ? annotatePages(scoped, inventory) : scoped
    setSystem(annotated)
    // Safe local typography consolidation and exact redundant roles start
    // applied. Every decision remains reversible until Figma Apply starts.
    const sugg = annotated.suggestedMerges ?? []
    setMergeAccepted(Object.fromEntries(sugg.map((m) => [m.id, m.defaultSelected === true])))
    setApplyStarted(false)
    setMergeImpacts({})
    mergeImpactRequestsRef.current = {}
    setRenames({ prim: {}, sem: {}, text: {} })
    setAliasOverrides({ light: {}, dark: {} })
  }
  function apply() {
    if (!finalSystem || !draftFingerprint) return
    if (finalIssues.length > 0) return
    if (workspace.activeDraftFingerprint !== draftFingerprint || workspace.phase !== 'ready') return
    const requestId = applyRequestRef.current + 1
    applyRequestRef.current = requestId
    activeApplyRef.current = { requestId, draftFingerprint }
    dispatchWorkspace({ type: 'start-apply', draftFingerprint, validationBlockers: finalIssues.length })
    setApplyStarted(true)
    setApplyProgress(null)
    setBusy(true)
    post({
      type: 'apply',
      system: finalSystem,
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
  function handleResolveDeviation(item: Deviation, action: Extract<DeviationAction, 'accept' | 'map' | 'merge'>) {
    if (!finalSystem || !inventory) return
    setSystem(resolveDeviation(finalSystem, inventory, item, action))
    setMergeAccepted({})
    setRenames({ prim: {}, sem: {}, text: {} })
    setAliasOverrides({ light: {}, dark: {} })
    setApplyStarted(false)
    setApplyProgress(null)
  }
  function toggleMerge(id: string) {
    if (!curatedMergeBase) return
    const desired = new Set(appliedMergeIds)
    if (desired.has(id)) desired.delete(id)
    else desired.add(id)
    const replay = replayMergeSuggestions(curatedMergeBase, desired)
    setMergeAccepted(Object.fromEntries(replay.appliedSuggestionIds.map((suggestionId) => [suggestionId, true])))
  }
  function reset() {
    dispatchWorkspace({ type: 'reset', scanScope: scope })
    setInventory(null)
    setGroups([])
    setGroupsReady(false)
    setKeyColors({})
    setActiveRole('brand')
    setSystem(null)
    setMergeAccepted({})
    setApplyStarted(false)
    setApplyProgress(null)
    setRenames({ prim: {}, sem: {}, text: {} })
    setAliasOverrides({ light: {}, dark: {} })
    setResult(null)
    setVerify(null)
    setError(null)
    setPreview(null)
    setMergeImpacts({})
    mergeImpactRequestsRef.current = {}
    setScanProgress(null)
    setCleanupPreview(null)
    setCleanupResult(null)
    setCleanupPending(false)
    activeApplyRef.current = null
    post({ type: 'get-selection-count' })
  }
  function loadSnapshotHistory() {
    if (snapshotPending) return
    snapshotLoadAttemptedRef.current = true
    setSnapshotError(null)
    setSnapshotPending('load')
    post({ type: 'load-snapshots' })
  }
  function saveCurrentSnapshot() {
    if (!finalSystem || snapshotPending) return
    setSnapshotError(null)
    setSnapshotPending('save')
    post({
      type: 'save-snapshot',
      system: finalSystem,
      inventory: inventory ?? undefined,
      policyExceptionCount: settings.policy.exceptions.length,
    })
  }
  function removeSnapshot(id: string) {
    if (snapshotPending) return
    setSnapshotError(null)
    setSnapshotPending('delete')
    post({ type: 'delete-snapshot', id })
  }

  const activeRoute: WorkspaceRoute = workspace.route
  const enabledRoutes = useMemo(() => {
    return new Set<WorkspaceRoute>(MANAGER_ROUTES.filter((item) => canEnterRoute(workspace, item)))
  }, [workspace])
  const selectRoute = (nextRoute: WorkspaceRoute) => {
    if (!enabledRoutes.has(nextRoute)) return
    dispatchWorkspace({ type: 'set-route', route: nextRoute })
  }
  const managerReady =
    !!finalSystem &&
    (workspace.phase === 'ready' || workspace.phase === 'applying' || workspace.phase === 'applied' || workspace.phase === 'error')
  const showStart =
    workspace.phase === 'idle' ||
    workspace.phase === 'scanning' ||
    workspace.phase === 'preparing' ||
    workspace.phase === 'cancelled' ||
    !finalSystem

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
          {!showSettings && managerReady && (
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
          onReset={() => {
            setSettings({ ...DEFAULTS, locale: settings.locale })
            setCredentials({})
          }}
        />
      ) : (
        <>
          {managerReady && (
            <ManagerNav
              t={t}
              active={activeRoute}
              enabled={enabledRoutes}
              badges={managerBadges}
              counts={managerCounts}
              applied={workspace.phase === 'applied'}
              onSelect={selectRoute}
            />
          )}
          <div className="stage-enter" key={`${workspace.phase}:${activeRoute}`} style={{ display: 'contents' }}>
            {showStart && (
              <Scan
                t={t}
                busy={busy || workspace.phase === 'preparing'}
                scope={scope}
                selCount={selCount}
                settings={settings}
                setScope={setScope}
                onScan={scan}
                onCancel={cancelScan}
                progress={scanProgress}
              />
            )}
            {managerReady && activeRoute !== 'changes' && system && displaySystem && finalSystem && inventory && (
              <Refine
                t={t}
                route={activeRoute}
                base={curatedMergeBase ?? system}
                canonicalSystem={themedSystem ?? system}
                system={displaySystem}
                finalSystem={finalSystem}
                inventory={inventory}
                settings={settings}
                set={set}
                credentials={credentials}
                renames={renames}
                onRename={(scope, key, value) => setRenames((r) => ({ ...r, [scope]: { ...r[scope], [key]: value } }))}
                onRepoint={onRepoint}
                onSwap={onSwap}
                suggestions={curatedMergeBase?.suggestedMerges ?? []}
                accepted={Object.fromEntries([...appliedMergeIds].map((id) => [id, true]))}
                onToggleMerge={toggleMerge}
                mergeImpacts={mergeImpacts}
                onRequestMergeImpact={requestMergeImpact}
                preview={preview}
                busy={busy}
                applyProgress={applyProgress}
                mergeControlsSealed={applyStarted}
                draftChangeSet={draftChangeSet}
                snapshotHistory={snapshotHistory}
                snapshotPending={snapshotPending}
                snapshotError={snapshotError}
                cleanupPreview={cleanupPreview}
                cleanupResult={cleanupResult}
                cleanupPending={cleanupPending}
                onResolveDeviation={handleResolveDeviation}
                onPreviewCleanup={() => {
                  setCleanupPending(true)
                  post({ type: 'preview-legacy-typography-cleanup' })
                }}
                onApplyCleanup={(ids) => {
                  setCleanupPending(true)
                  post({ type: 'apply-legacy-typography-cleanup', ids })
                }}
                onLoadSnapshots={loadSnapshotHistory}
                onSaveSnapshot={saveCurrentSnapshot}
                onDeleteSnapshot={removeSnapshot}
                onOpenRoute={(nextRoute) => dispatchWorkspace({ type: 'set-route', route: nextRoute })}
                onBack={reset}
                onApply={apply}
              />
            )}
            {managerReady && activeRoute === 'changes' && result && workspace.phase === 'applied' && (
              <Done
                t={t}
                result={result}
                system={finalSystem}
                inventory={inventory}
                verify={verify}
                settings={settings}
                devMode={settings.devMode}
                snapshotHistory={snapshotHistory}
                snapshotPending={snapshotPending}
                snapshotError={snapshotError}
                onLoadSnapshots={loadSnapshotHistory}
                onSaveSnapshot={saveCurrentSnapshot}
                onDeleteSnapshot={removeSnapshot}
                onReset={reset}
                onBack={() => dispatchWorkspace({ type: 'set-route', route: 'library' })}
              />
            )}
            {managerReady &&
              activeRoute === 'changes' &&
              system &&
              displaySystem &&
              finalSystem &&
              inventory &&
              workspace.phase !== 'applied' && (
                <Refine
                  t={t}
                  route={activeRoute}
                  base={curatedMergeBase ?? system}
                  canonicalSystem={themedSystem ?? system}
                  system={displaySystem}
                  finalSystem={finalSystem}
                  inventory={inventory}
                  settings={settings}
                  set={set}
                  credentials={credentials}
                  renames={renames}
                  onRename={(renameScope, key, value) =>
                    setRenames((current) => ({ ...current, [renameScope]: { ...current[renameScope], [key]: value } }))
                  }
                  onRepoint={onRepoint}
                  onSwap={onSwap}
                  suggestions={curatedMergeBase?.suggestedMerges ?? []}
                  accepted={Object.fromEntries([...appliedMergeIds].map((id) => [id, true]))}
                  onToggleMerge={toggleMerge}
                  mergeImpacts={mergeImpacts}
                  onRequestMergeImpact={requestMergeImpact}
                  preview={preview}
                  busy={busy || workspace.phase === 'applying'}
                  applyProgress={applyProgress}
                  mergeControlsSealed={applyStarted}
                  draftChangeSet={draftChangeSet}
                  snapshotHistory={snapshotHistory}
                  snapshotPending={snapshotPending}
                  snapshotError={snapshotError}
                  cleanupPreview={cleanupPreview}
                  cleanupResult={cleanupResult}
                  cleanupPending={cleanupPending}
                  onResolveDeviation={handleResolveDeviation}
                  onPreviewCleanup={() => {
                    setCleanupPending(true)
                    post({ type: 'preview-legacy-typography-cleanup' })
                  }}
                  onApplyCleanup={(ids) => {
                    setCleanupPending(true)
                    post({ type: 'apply-legacy-typography-cleanup', ids })
                  }}
                  onLoadSnapshots={loadSnapshotHistory}
                  onSaveSnapshot={saveCurrentSnapshot}
                  onDeleteSnapshot={removeSnapshot}
                  onOpenRoute={(nextRoute) => dispatchWorkspace({ type: 'set-route', route: nextRoute })}
                  onBack={reset}
                  onApply={apply}
                />
              )}
          </div>
        </>
      )}
      <ResizeGrip />
    </div>
  )
}

function ManagerNav(props: {
  t: Translator
  active: WorkspaceRoute
  enabled: Set<WorkspaceRoute>
  badges: ReturnType<typeof selectManagerBadges>
  counts: ReturnType<typeof selectTransformationCounts>
  applied: boolean
  onSelect: (route: WorkspaceRoute) => void
}) {
  const { t, active, enabled, badges, counts, applied, onSelect } = props
  const found = counts.foundColors + counts.foundTextStyles
  const consolidated = counts.proposedColorPrimitives + counts.proposedSemanticColors + counts.proposedTextStyles
  const appliedCount = (counts.appliedVariables ?? 0) + (counts.appliedTextStyles ?? 0)
  const badgeFor = (item: WorkspaceRoute) => {
    if (item === 'inbox') return badges.inbox
    if (item === 'library') return consolidated
    if (item === 'changes') return applied ? appliedCount : badges.changes
    return found
  }
  return (
    <div className="manager">
      <div className="manager-top">
        <span>{t('workspaceLabel')}</span>
        <span>{applied ? t('workspaceAppliedState') : t('workspaceDraftState')}</span>
      </div>
      <nav className="manager-nav" aria-label={t('workspaceNav')}>
        {MANAGER_ROUTES.map((item) => {
          const disabled = !enabled.has(item)
          const badge = badgeFor(item)
          return (
            <button
              key={item}
              type="button"
              className={`manager-tab${active === item ? ' active' : ''}`}
              disabled={disabled}
              aria-current={active === item ? 'page' : undefined}
              onClick={() => onSelect(item)}
            >
              <span>{t(MANAGER_ROUTE_LABELS[item])}</span>
              {badge > 0 && <span className="manager-badge">{badge}</span>}
            </button>
          )
        })}
      </nav>
      <div className="workspace-strip" aria-live="polite">
        <span>{t('workspaceFound', { n: found })}</span>
        <span>{t('workspaceConsolidated', { n: consolidated })}</span>
        <span>{applied ? t('workspaceApplied', { n: appliedCount }) : t('workspaceStaged')}</span>
      </div>
    </div>
  )
}

function RouteIntro({ t, route }: { t: Translator; route: WorkspaceRoute }) {
  const descKey: Record<WorkspaceRoute, StringKey> = {
    overview: 'routeOverviewDesc',
    inbox: 'routeInboxDesc',
    library: 'routeLibraryDesc',
    changes: 'routeChangesDesc',
  }
  return (
    <div className="route-intro">
      <div>
        <div className="eyebrow">{t('workspaceLabel')}</div>
        <h2>{t(MANAGER_ROUTE_LABELS[route])}</h2>
      </div>
      <p>{t(descKey[route])}</p>
    </div>
  )
}

/** Bottom-right drag handle -> figma.ui.resize via the sandbox. */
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
  const setPolicy = <K extends keyof TokenPolicy>(key: K, value: TokenPolicy[K]) => set('policy', { ...settings.policy, [key]: value })
  const settingsProvider = settings.provider
  const settingsLiveProvider = (settingsProvider === 'copy-paste' ? 'anthropic' : settingsProvider) as LiveProvider
  const settingsProviderMeta = PROVIDER_CAPABILITIES[settingsLiveProvider]
  const settingsCurrentModel = modelFor(settingsLiveProvider, settings)
  const settingsLocalBaseUrl = normalizeLocalBaseUrl(settings.baseUrl)
  const settingsAnthropicModel = (ANTHROPIC_MODELS as readonly string[]).includes(settingsCurrentModel)
    ? settingsCurrentModel
    : DEFAULT_ANTHROPIC_MODEL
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

        <Section>{t('secAi')}</Section>
        <div className="card">
          <Row label={t('provider')}>
            <Select
              value={settingsProvider}
              onChange={(provider) => set('provider', provider)}
              options={PROVIDERS.map((provider) => ({ value: provider, label: t(`prov_${provider}` as StringKey) }))}
            />
          </Row>
          {settingsProvider === 'local' && (
            <>
              <Row label={t('baseUrl')}>
                <Select
                  options={[
                    ...(!settingsLocalBaseUrl && settings.baseUrl ? [{ value: settings.baseUrl, label: t('localServerUnsupported') }] : []),
                    { value: LOCAL_BASE_URLS[0], label: t('localServerOllama') },
                    { value: LOCAL_BASE_URLS[1], label: t('localServerLmStudio') },
                  ]}
                  value={settingsLocalBaseUrl ?? settings.baseUrl}
                  onChange={(value) => set('baseUrl', value)}
                />
              </Row>
              <Row label={t('model')}>
                <Field
                  value={settingsCurrentModel}
                  placeholder={t('localModelPlaceholder')}
                  ariaLabel={t('model')}
                  onChange={(value) => writeProviderModel(settings, set, 'local', value)}
                />
              </Row>
            </>
          )}
          {settingsProvider === 'anthropic' && (
            <Row label={t('model')}>
              <Select
                options={ANTHROPIC_MODELS.map((model) => ({ value: model, label: model }))}
                value={settingsAnthropicModel}
                onChange={(value) => writeProviderModel(settings, set, 'anthropic', value)}
              />
            </Row>
          )}
          {settingsProvider !== 'copy-paste' && settingsProvider !== 'local' && settingsProvider !== 'anthropic' && (
            <Row label={t('model')}>
              <Field
                value={settingsCurrentModel}
                placeholder={settingsProviderMeta.defaultModel}
                ariaLabel={t('model')}
                onChange={(value) => writeProviderModel(settings, set, settingsLiveProvider, value)}
              />
            </Row>
          )}
        </div>
        <p className="hint">{t('aiSettingsHint')}</p>
        {settingsProvider !== 'copy-paste' && settingsProvider !== 'local' && settingsProvider !== 'anthropic' && (
          <p className="hint">{settingsProviderMeta.models.join(' · ')}</p>
        )}

        <Section>{t('policySettingsTitle')}</Section>
        <div className="card">
          <Row label={t('policyColorBudget')}>
            <Stepper
              value={settings.policy.maxColorPrimitives}
              min={4}
              max={128}
              onChange={(value) => setPolicy('maxColorPrimitives', value)}
            />
          </Row>
          <Row label={t('policySemanticBudget')}>
            <Stepper
              value={settings.policy.maxSemanticRoles}
              min={4}
              max={128}
              onChange={(value) => setPolicy('maxSemanticRoles', value)}
            />
          </Row>
          <Row label={t('policyTextBudget')}>
            <Stepper value={settings.policy.maxTextStyles} min={4} max={96} onChange={(value) => setPolicy('maxTextStyles', value)} />
          </Row>
          <Row label={t('policyFamilyBudget')}>
            <Stepper
              value={settings.policy.maxColorStepsPerFamily}
              min={2}
              max={24}
              onChange={(value) => setPolicy('maxColorStepsPerFamily', value)}
            />
          </Row>
          <Row label={t('policyVocabulary')}>
            <Toggle
              checked={settings.policy.enforceSemanticVocabulary}
              onChange={(value) => setPolicy('enforceSemanticVocabulary', value)}
              label={t('policyVocabulary')}
            />
          </Row>
        </div>
        <Field
          value={settings.policy.semanticPrefixes.join(', ')}
          onChange={(value) =>
            setPolicy(
              'semanticPrefixes',
              value
                .split(',')
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean),
            )
          }
          ariaLabel={t('policyPrefixes')}
          placeholder={t('policyPrefixesPlaceholder')}
        />
        <p className="hint">{t('policySettingsHint')}</p>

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
          <Field
            rows={3}
            value={settings.customRules}
            onChange={(v) => set('customRules', v)}
            placeholder={t('namingRulesPlaceholder')}
            ariaLabel={t('secNamingRules')}
          />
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
  onCancel,
  progress,
}: {
  t: Translator
  busy: boolean
  scope: ScanScope
  selCount: number
  settings: PluginSettings
  setScope: (s: ScanScope) => void
  onScan: () => void
  onCancel: () => void
  progress: { done: number; total: number } | null
}) {
  const selectionEmpty = scope === 'selection' && selCount === 0
  const hasLastRun = settings.lastColors > 0 || settings.lastType > 0
  return (
    <>
      <div className="body">
        <div className="hero">
          <div className="hero-copy">
            <div className="eyebrow">{t('startEyebrow')}</div>
            <h2>{t('landingTitle')}</h2>
            <p>{t('landingBody')}</p>
          </div>
          <div className="source-panel">
            <div className="source-head">
              <span>{t('scanSource')}</span>
              <LayersIcon size={13} />
            </div>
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
          <div className="trust-row">
            <span>{t('localFirst')}</span>
            <span>{t('noWritesBeforeApply')}</span>
          </div>
          <div className="start-flow">
            <div>
              <span>01</span>
              <b>{t('flowFind')}</b>
              <small>{t('flowFindHint')}</small>
            </div>
            <div>
              <span>02</span>
              <b>{t('flowConsolidate')}</b>
              <small>{t('flowConsolidateHint')}</small>
            </div>
            <div>
              <span>03</span>
              <b>{t('flowApply')}</b>
              <small>{t('flowApplyHint')}</small>
            </div>
          </div>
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
        {busy ? (
          <button className="btn-ghost" onClick={onCancel}>
            {t('cancelScan')}
          </button>
        ) : (
          <button className="btn-primary" disabled={selectionEmpty} onClick={onScan}>
            {t('scan')}
          </button>
        )}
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
  const {
    t,
    inventory,
    groups,
    accepted,
    semantic,
    scale,
    neutralFamily,
    keyHexes,
    acceptedGroups,
    keyColors,
    activeRole,
    setActiveRole,
    onAssignColor,
    onToggle,
    onAcceptAll,
    onInstant,
    onGenerateAI,
  } = props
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
  const typeReduction = Math.max(0, inventory.type.length - est.text)

  return (
    <>
      <div className="body">
        <div className="summary">
          <b>{inventory.meta.pageName}</b> · {t('reviewCounts', { colors: inventory.colors.length, type: inventory.type.length })}
        </div>
        <div className="review-outcome">
          <div className="outcome-cell">
            <span>{t('sourceStyles')}</span>
            <strong>{inventory.type.length}</strong>
          </div>
          <div className="outcome-arrow">→</div>
          <div className="outcome-cell primary">
            <span>{t('proposedStyles')}</span>
            <strong>{est.text}</strong>
          </div>
          <div className={`reduction-badge${typeReduction > 0 ? ' active' : ''}`}>{t('stylesRemoved', { n: typeReduction })}</div>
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
                <span className="k" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.name}
                </span>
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
            <p className="hint" style={{ marginBottom: 10 }}>
              {t('keyColorsHint', { role: t(`role_${activeRole}` as never) })}
            </p>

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
            <p className="hint type-cleanup-hint">{t('typeCleanupHint')}</p>
            <details className="inventory-details">
              <summary>{t('rawTypography')}</summary>
              <div className="inventory-details-body">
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
              </div>
            </details>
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
        <button className="btn-primary" onClick={onInstant}>
          {t('instantDraft')}
        </button>
        <button className="btn-ghost" onClick={onGenerateAI}>
          <SparkIcon size={12} />
          {t('advancedAiDraft')}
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
  const survivor = typeById.get(survivorId)
  return (
    <div className={`merge-card ${on ? 'on' : 'off'}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="merge-kicker">
          {group.kind === 'type'
            ? `${survivor?.fontFamily ?? ''} ${survivor?.fontStyle ?? ''} · ${group.members.length} → 1`
            : `${group.members.length} → 1`}
        </div>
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
            <span className="chip">{survivor ? `${Math.round(survivor.fontSize)}px` : '1'}</span>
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

// Copy-paste is the no-network fallback. Hosted providers use the fixed relay.
const PROVIDERS = Object.keys(PROVIDER_CAPABILITIES) as Provider[]

function writeProviderModel(
  settings: PluginSettings,
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void,
  provider: LiveProvider,
  value: string,
) {
  const next = { ...settings.models, [provider]: value }
  set('models', next)
}

// --- 3. Generate (AI) — its own step, reached from Review --------------------
// Two modes: copy-paste or a live provider request using its fixed transport.
function Generate(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  credentials: SessionCredentials
  setCredential: (provider: LiveProvider, value: string) => void
  keyHexes: KeyColors
  onBack: () => void
  onParsed: (s: DesignSystem) => void
}) {
  const { t, inventory, groups, settings, set, credentials, setCredential, keyHexes, onBack, onParsed } = props
  const provider = settings.provider
  const setProvider = (nextProvider: Provider) => set('provider', nextProvider)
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
  const meta = PROVIDER_CAPABILITIES[liveProvider]
  const currentKey = keyFor(liveProvider, credentials)
  const currentModel = modelFor(liveProvider, settings)
  const localBaseUrl = normalizeLocalBaseUrl(settings.baseUrl)
  const anthropicModel = (ANTHROPIC_MODELS as readonly string[]).includes(currentModel) ? currentModel : DEFAULT_ANTHROPIC_MODEL

  async function runGenerate() {
    setGenBusy(true)
    setGenError(null)
    const result = await generateSystem(liveProvider, prompt, settings, credentials)
    setGenBusy(false)
    if (result.ok) onParsed(result.system)
    else setGenError(result.error)
  }

  return (
    <>
      <div className="body">
        <Section>{t('advancedAiDraft')}</Section>
        <p className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
          {t('advancedAiHint')}
        </p>
        <Section>{t('provider')}</Section>
        <div className="provider-grid">
          {PROVIDERS.map((p) => (
            <button key={p} className={`provider-card${provider === p ? ' active' : ''}`} onClick={() => setProvider(p)}>
              <span className="badge-live">{t('live')}</span>
              <div className="pname">{t(`prov_${p}` as never)}</div>
              <div className="pdesc">{t(`provd_${p}` as never)}</div>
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
                <Select
                  options={[
                    ...(!localBaseUrl && settings.baseUrl ? [{ value: settings.baseUrl, label: t('localServerUnsupported') }] : []),
                    { value: LOCAL_BASE_URLS[0], label: t('localServerOllama') },
                    { value: LOCAL_BASE_URLS[1], label: t('localServerLmStudio') },
                  ]}
                  value={localBaseUrl ?? settings.baseUrl}
                  onChange={(v) => set('baseUrl', v)}
                />
                <p className="hint" style={{ marginTop: 6 }}>
                  {t('baseUrlHint')}
                </p>
                <Section>{t('model')}</Section>
                <Field
                  value={currentModel}
                  placeholder={t('localModelPlaceholder')}
                  ariaLabel={t('model')}
                  onChange={(v) => writeProviderModel(settings, set, 'local', v)}
                />
                <Section>{t('apiKeyOptional')}</Section>
                <Field
                  password
                  value={currentKey}
                  placeholder={t('apiKeyOptionalPlaceholder')}
                  ariaLabel={t('apiKeyOptional')}
                  onChange={(v) => setCredential('local', v)}
                />
              </>
            ) : liveProvider === 'anthropic' ? (
              <>
                <Section>{t('apiKey')}</Section>
                <Field
                  password
                  value={currentKey}
                  placeholder={t('apiKeyPlaceholder')}
                  ariaLabel={t('apiKey')}
                  onChange={(v) => setCredential('anthropic', v)}
                />
                <p className="hint" style={{ marginTop: 6 }}>
                  {t('apiKeyHint')}
                </p>
                <Section>{t('model')}</Section>
                <Select
                  options={ANTHROPIC_MODELS.map((m) => ({ value: m, label: m }))}
                  value={anthropicModel}
                  onChange={(v) => writeProviderModel(settings, set, 'anthropic', v)}
                />
              </>
            ) : (
              <>
                <Section>
                  {meta.label} {t('apiKey')}
                </Section>
                <Field
                  password
                  value={currentKey}
                  placeholder={`${meta.label} API key`}
                  ariaLabel={`${meta.label} ${t('apiKey')}`}
                  onChange={(v) => setCredential(liveProvider, v)}
                />
                <p className="hint" style={{ marginTop: 6 }}>
                  {t('apiKeyHint')}
                </p>
                <Section>{t('model')}</Section>
                <Field
                  value={currentModel}
                  placeholder={meta.defaultModel}
                  ariaLabel={t('model')}
                  onChange={(v) => writeProviderModel(settings, set, liveProvider, v)}
                />
                <p className="hint" style={{ marginTop: 6 }}>
                  {meta.models.join(' · ')}
                </p>
                <Section>{t('useRelay')}</Section>
                <p className="hint">{t('relayHint', { url: RELAY_URL })}</p>
              </>
            )}

            <button className="btn-ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? t('hidePrompt') : t('viewPrompt')}
            </button>
            {showPrompt && <Field rows={5} readOnly value={prompt} ariaLabel={t('prompt')} />}

            {genBusy && (
              <div style={{ marginTop: 12 }}>
                <ProgressBar />
                <div className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
                  {t('generating')}
                </div>
              </div>
            )}
            {genError && (
              <div className="banner" style={{ marginTop: 10, textAlign: 'left' }}>
                {genError}
              </div>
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
        ) : kind === 'paste' ? (
          <button className="btn-primary" disabled={!parsed || !parsed.ok} onClick={() => parsed && parsed.ok && onParsed(parsed.system)}>
            {t('useSystem')}
          </button>
        ) : null}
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
  impacts: Record<string, MergeImpactView>
  onRequestImpact: (suggestionId: string, key: string, before: DesignSystem, after: DesignSystem) => void
  sealed: boolean
  embedded?: boolean
}) {
  const { t, base, suggestions, accepted, onToggle, impacts, onRequestImpact, sealed, embedded } = props
  if (!suggestions.length) return null
  const recommended = suggestions.filter((s) => s.tier === 'recommended')
  const optional = suggestions.filter((s) => s.tier !== 'recommended')
  const onCount = suggestions.filter((s) => accepted[s.id]).length
  const impactContextFor = (suggestion: MergeSuggestion) => {
    const withoutCurrent = new Set(suggestions.filter((item) => item.id !== suggestion.id && accepted[item.id]).map((item) => item.id))
    const before = replayMergeSuggestions(base, withoutCurrent).system
    const applied = applyMerge(before, suggestion)
    const key = `${fingerprintSystem(before)}>${fingerprintSystem(applied.system)}`
    return { before, after: applied.system, dryRun: applied.dryRun, key }
  }
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {!embedded && (
          <Section>
            {t('mergeSuggestions')} · {onCount}/{suggestions.length}
          </Section>
        )}
        <span className="hint" style={{ margin: embedded ? '6px 0 0' : '12px 0 0' }}>
          {sealed ? t('mergeSealed') : t('mergeRefineBoundary')}
        </span>
      </div>
      {recommended.length > 0 && <div className="role-cat">{t('tierRecommended')}</div>}
      {recommended.map((s) => {
        const context = impactContextFor(s)
        return (
          <SuggestionCard
            key={s.id}
            t={t}
            base={base}
            suggestion={s}
            dryRun={context.dryRun}
            impactBefore={context.before}
            impactAfter={context.after}
            impactKey={context.key}
            impact={impacts[s.id]}
            applied={!!accepted[s.id]}
            sealed={sealed}
            onRequestImpact={onRequestImpact}
            onToggle={() => onToggle(s.id)}
          />
        )
      })}
      {optional.length > 0 && <div className="role-cat">{t('tierOptional')}</div>}
      {optional.map((s) => {
        const context = impactContextFor(s)
        return (
          <SuggestionCard
            key={s.id}
            t={t}
            base={base}
            suggestion={s}
            dryRun={context.dryRun}
            impactBefore={context.before}
            impactAfter={context.after}
            impactKey={context.key}
            impact={impacts[s.id]}
            applied={!!accepted[s.id]}
            sealed={sealed}
            onRequestImpact={onRequestImpact}
            onToggle={() => onToggle(s.id)}
          />
        )
      })}
    </div>
  )
}

function SuggestionCard(props: {
  t: Translator
  base: DesignSystem
  suggestion: MergeSuggestion
  dryRun: MergeDryRun
  impactBefore: DesignSystem
  impactAfter: DesignSystem
  impactKey: string
  impact?: MergeImpactView
  applied: boolean
  sealed: boolean
  onRequestImpact: (suggestionId: string, key: string, before: DesignSystem, after: DesignSystem) => void
  onToggle: () => void
}) {
  const { t, base, suggestion: s, dryRun, impactBefore, impactAfter, impactKey, impact, applied, sealed, onRequestImpact, onToggle } = props
  const [expanded, setExpanded] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  useEffect(() => {
    if (expanded && dryRun.canApply && impact?.key !== impactKey) {
      onRequestImpact(s.id, impactKey, impactBefore, impactAfter)
    }
  }, [expanded, dryRun.canApply, impact?.key, impactKey, impactBefore, impactAfter, onRequestImpact, s.id])
  // Visuals come from the BASE system: an accepted suggestion removes its `from`
  // items from the merged system, so we'd lose the before→after picture otherwise.
  const colorVal = (name: string) => base.colorPrimitives.find((p) => p.name === name)?.value
  const tokenOf = (name: string) => base.textTokens.find((token) => token.name === name)
  const sizeOf = (name: string) => tokenOf(name)?.fontSize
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
  const destinationToken = s.kind === 'size' ? tokenOf(s.into) : undefined
  const removedCount =
    dryRun.before.colorPrimitives +
    dryRun.before.semanticColors +
    dryRun.before.textTokens -
    dryRun.after.colorPrimitives -
    dryRun.after.semanticColors -
    dryRun.after.textTokens
  return (
    <div
      className={`merge-card ${applied ? 'on' : 'off'}`}
      tabIndex={0}
      onMouseEnter={() => setPreviewing(true)}
      onMouseLeave={() => setPreviewing(false)}
      onFocus={() => setPreviewing(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPreviewing(false)
      }}
    >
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
        <div className="merge-reason">{s.rationale}</div>
        {previewing && s.kind === 'color' && (
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            {[...s.from, s.into].map((name) => (
              <span
                key={name}
                title={name}
                style={{ width: 28, height: 18, borderRadius: 4, background: colorVal(name), border: '1px solid var(--border)' }}
              />
            ))}
          </div>
        )}
        {previewing && destinationToken && (
          <div
            style={{
              marginTop: 6,
              fontFamily: destinationToken.fontFamily,
              fontStyle: /italic|oblique/i.test(destinationToken.fontStyle) ? 'italic' : 'normal',
              fontWeight: destinationToken.fontStyle,
              fontSize: Math.min(destinationToken.fontSize, 24),
            }}
          >
            {SAMPLE}
          </div>
        )}
        <button
          type="button"
          className="btn-ghost"
          style={{ padding: '2px 6px', fontSize: 11, marginTop: 6 }}
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {expanded ? t('mergeHideImpact') : t('mergeShowImpact')}
        </button>
        {expanded && (
          <div className="hint" style={{ marginTop: 6 }}>
            <div>{t('mergeImpactCounts', { removed: removedCount, moved: dryRun.sourceIdsMoved.length })}</div>
            <div>
              {t('mergeImpactLinks', {
                aliases: dryRun.aliasesRepointed.length,
                axes: dryRun.removedAxisKeys.length,
              })}
            </div>
            {!dryRun.canApply ? (
              <div>{t('mergeDocumentImpactUnavailable')}</div>
            ) : impact?.key !== impactKey || impact.pending || !impact.result ? (
              <div>{t('mergeDocumentImpactLoading')}</div>
            ) : (
              <>
                <div>
                  {t('mergeDocumentImpactBefore', {
                    colors: impact.result.before.rebindColors,
                    text: impact.result.before.rebindText,
                    styles: impact.result.before.styles,
                  })}
                </div>
                <div>
                  {t('mergeDocumentImpactAfter', {
                    colors: impact.result.after.rebindColors,
                    text: impact.result.after.rebindText,
                    styles: impact.result.after.styles,
                  })}
                </div>
                <div>
                  {t('mergeDocumentImpactChanged', {
                    colors: impact.result.changed.rebindColors,
                    text: impact.result.changed.rebindText,
                    styles: impact.result.changed.styles,
                  })}
                </div>
              </>
            )}
            <div>{t('mergeDocumentBoundary')}</div>
            {dryRun.conflicts.map((conflict) => (
              <div key={`${conflict.code}:${conflict.item ?? ''}`} style={{ color: 'var(--danger)' }}>
                {conflict.message}
              </div>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className={applied ? 'btn-ghost' : 'btn'}
        disabled={sealed || (!applied && !dryRun.canApply)}
        onClick={onToggle}
        title={!applied && !dryRun.canApply ? dryRun.conflicts.map((conflict) => conflict.message).join(' ') : undefined}
      >
        {applied ? t('mergeUndo') : t('mergeApply')}
      </button>
    </div>
  )
}

function healthRatioText(t: Translator, metric: HealthRatio | NamingConsistencyMetric): string {
  const covered = 'covered' in metric ? metric.covered : metric.valid
  if (metric.pct === null) {
    return t('healthRatioUnavailable', { covered, total: metric.total })
  }
  return t('healthRatioValue', {
    covered,
    total: metric.total,
    pct: Math.round(metric.pct),
  })
}

function HealthPanel(props: { t: Translator; report: HealthReport; placement: 'refine' | 'done' }) {
  const { t, report, placement } = props
  const [open, setOpen] = useState(true)
  const { metrics } = report
  const driftRows = [
    ['healthUnaliased', metrics.drift.unaliasedPrimitives],
    ['healthOrphanRoles', metrics.drift.orphanSemanticRoles],
    ['healthUnusedFamilies', metrics.drift.unusedFontFamilies],
    ['healthUnusedWeights', metrics.drift.unusedFontWeights],
    ['healthUnusedSizes', metrics.drift.unusedFontSizes],
    ['healthUnusedLineHeights', metrics.drift.unusedLineHeights],
    ['healthUnusedLetterSpacings', metrics.drift.unusedLetterSpacings],
    ['healthAliasChains', metrics.drift.aliasChains],
  ] as const
  return (
    <details
      className="advanced"
      style={{ marginTop: 12 }}
      open={open}
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>{t('healthTitle')}</summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {placement === 'refine' ? t('healthRefineHint') : t('healthDoneHint')}
      </p>
      <div className="preflight" style={{ marginTop: 8 }}>
        <div className="stat">
          <span className="k">{t('healthColorCoverage')}</span>
          <span className="v">{healthRatioText(t, metrics.colorCoverage)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('healthTypeCoverage')}</span>
          <span className="v">{healthRatioText(t, metrics.typeCoverage)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('healthNaming')}</span>
          <span className="v">{healthRatioText(t, metrics.namingConsistency)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('healthContrastFailures')}</span>
          <span className="v">{metrics.contrastFailureCount}</span>
        </div>
      </div>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('healthContrastNote')}
      </p>
      <div className="role-cat">{t('healthDrift')}</div>
      <div className="preflight">
        {driftRows.map(([label, value]) => (
          <div className="stat" key={label}>
            <span className="k">{t(label)}</span>
            <span className="v">{value}</span>
          </div>
        ))}
      </div>
      <div className="role-cat">{t('healthFindings')}</div>
      {HEALTH_FINDING_LEVELS.map((level) => {
        const findings = report.findings.filter((finding) => finding.level === level)
        return (
          <div key={level} style={{ marginTop: 8 }}>
            <div className="summary">
              {t(level === 'error' ? 'healthErrors' : level === 'warn' ? 'healthWarnings' : 'healthInfo', { n: findings.length })}
            </div>
            {findings.length === 0 ? (
              <div className="hint" style={{ marginTop: 4 }}>
                {t('healthGroupEmpty')}
              </div>
            ) : (
              <div style={{ fontSize: 11, lineHeight: 1.6, marginTop: 4 }}>
                {findings.map((finding, index) => (
                  <div
                    key={`${finding.code}:${index}`}
                    style={{
                      color: finding.level === 'error' ? 'var(--danger)' : finding.level === 'warn' ? 'var(--warn)' : 'var(--faint)',
                    }}
                  >
                    · [{finding.code}] {finding.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </details>
  )
}

function policyMetricText(count: number, limit: number): string {
  return `${count}/${limit}`
}

function PolicyFindingRow(props: {
  t: Translator
  finding: PolicyFinding
  reason: string
  onReasonChange: (value: string) => void
  onApprove: () => void
  onRemove: () => void
}) {
  const { t, finding, reason, onReasonChange, onApprove, onRemove } = props
  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
      <div style={{ fontSize: 11, lineHeight: 1.5, color: finding.excepted ? 'var(--faint)' : 'var(--warn)' }}>
        [{finding.rule}] {finding.message}
      </div>
      {finding.excepted ? (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <span className="hint" style={{ flex: 1, margin: 0 }}>
            {t('policyExceptionReason', { reason: finding.exceptionReason ?? '' })}
          </span>
          <button className="btn-ghost" style={{ padding: '3px 7px', fontSize: 10 }} onClick={onRemove}>
            {t('policyRemoveException')}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6 }}>
          <input
            className="field"
            style={{ flex: 1, minWidth: 0, padding: '5px 7px' }}
            value={reason}
            placeholder={t('policyExceptionPlaceholder')}
            aria-label={t('policyExceptionPlaceholder')}
            onChange={(event) => onReasonChange(event.target.value)}
          />
          <button className="btn-ghost" style={{ padding: '3px 7px', fontSize: 10 }} disabled={!reason.trim()} onClick={onApprove}>
            {t('policyApproveException')}
          </button>
        </div>
      )}
    </div>
  )
}

function PolicyPanel(props: { t: Translator; report: PolicyReport; policy: TokenPolicy; onPolicyChange: (policy: TokenPolicy) => void }) {
  const { t, report, policy, onPolicyChange } = props
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const unresolved = report.findings.filter((finding) => !finding.excepted).length
  const metrics = report.metrics
  return (
    <details className="advanced" style={{ marginTop: 12 }} open>
      <summary>
        {t('policyTitle')} · {unresolved}
      </summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('policyHint')}
      </p>
      <div className="preflight">
        <div className="stat">
          <span className="k">{t('policyColorBudget')}</span>
          <span className="v">{policyMetricText(metrics.colorPrimitives.count, metrics.colorPrimitives.limit)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('policySemanticBudget')}</span>
          <span className="v">{policyMetricText(metrics.semanticRoles.count, metrics.semanticRoles.limit)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('policyTextBudget')}</span>
          <span className="v">{policyMetricText(metrics.textStyles.count, metrics.textStyles.limit)}</span>
        </div>
        <div className="stat">
          <span className="k">{t('policyLargestFamily')}</span>
          <span className="v">
            {metrics.largestColorFamily.family ?? '—'} ·{' '}
            {policyMetricText(metrics.largestColorFamily.count, metrics.largestColorFamily.limit)}
          </span>
        </div>
        <div className="stat">
          <span className="k">{t('policyUnsupportedRoles')}</span>
          <span className="v">{metrics.unsupportedSemanticRoles}</span>
        </div>
      </div>
      {report.findings.length === 0 ? (
        <div className="hint" style={{ marginTop: 8 }}>
          {t('policyClean')}
        </div>
      ) : (
        report.findings.map((finding) => (
          <PolicyFindingRow
            key={finding.id}
            t={t}
            finding={finding}
            reason={reasons[finding.id] ?? ''}
            onReasonChange={(value) => setReasons((current) => ({ ...current, [finding.id]: value }))}
            onApprove={() => {
              onPolicyChange(addPolicyException(policy, finding.rule, finding.target, reasons[finding.id] ?? ''))
              setReasons((current) => ({ ...current, [finding.id]: '' }))
            }}
            onRemove={() => onPolicyChange(removePolicyException(policy, finding.id))}
          />
        ))
      )}
      <div className="hint" style={{ marginTop: 8 }}>
        {t('policyFingerprint', { fingerprint: report.fingerprint })}
      </div>
    </details>
  )
}

function ContinuousManagerPanel({ t, report }: { t: Translator; report: ContinuousManagerReport }) {
  return (
    <details className="advanced" style={{ marginTop: 12 }}>
      <summary>{t('continuousTitle')}</summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {report.baseline === 'snapshot'
          ? report.unchanged
            ? t('continuousUnchanged')
            : t('continuousChanged', {
                colors: report.newColorFingerprints.length,
                type: report.newTextFingerprints.length,
              })
          : report.baseline === 'legacy-snapshot'
            ? t('continuousLegacy')
            : t('continuousNoBaseline')}
      </p>
      <div className="stat">
        <span className="k">{t('policyColorBudget')}</span>
        <span className="v">{formatTrend(report.tokenTrend.colorPrimitives)}</span>
      </div>
      <div className="stat">
        <span className="k">{t('policySemanticBudget')}</span>
        <span className="v">{formatTrend(report.tokenTrend.semanticRoles)}</span>
      </div>
      <div className="stat">
        <span className="k">{t('policyTextBudget')}</span>
        <span className="v">{formatTrend(report.tokenTrend.textStyles)}</span>
      </div>
      <div className="stat">
        <span className="k">{t('continuousExceptions')}</span>
        <span className="v">{formatTrend(report.tokenTrend.policyExceptions)}</span>
      </div>
    </details>
  )
}

function formatTrend(value: number): string {
  return value > 0 ? `+${value}` : String(value)
}

function ReconciliationPanel({ t, report }: { t: Translator; report: ReconciliationReport }) {
  return (
    <details className="advanced" style={{ marginTop: 12 }}>
      <summary>
        {t('reconcileTitle')} · {report.conflicts}
      </summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('reconcileHint')}
      </p>
      {(
        [
          ['reuse', report.counts.reuse],
          ['reuse-user-owned', report.counts['reuse-user-owned']],
          ['create', report.counts.create],
          ['rename-create', report.counts['rename-create']],
          ['deprecate', report.counts.deprecate],
        ] as const
      ).map(([action, count]) => (
        <div className="stat" key={action}>
          <span className="k">{t(`reconcile_${action}` as StringKey)}</span>
          <span className="v">{count}</span>
        </div>
      ))}
      {report.items
        .filter((item) => item.action === 'rename-create')
        .slice(0, 8)
        .map((item) => (
          <div className="hint" key={item.id} style={{ marginTop: 4 }}>
            {item.proposedName}: {item.reason}
          </div>
        ))}
    </details>
  )
}

function DeviationInboxPanel(props: {
  t: Translator
  inbox: DeviationInbox
  onOpen: (target: Deviation['target']) => void
  onDismiss: (item: Deviation) => void
  onRestoreAll: () => void
  onResolve: (item: Deviation, action: Extract<DeviationAction, 'accept' | 'map' | 'merge'>) => void
  onApproveException: (item: Deviation, reason: string) => void
}) {
  const { t, inbox, onOpen, onDismiss, onRestoreAll, onResolve, onApproveException } = props
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const actionLabel = (action: DeviationAction) =>
    t(
      (
        {
          accept: 'inboxAccept',
          map: 'inboxMap',
          merge: 'inboxMerge',
          ignore: 'inboxDismiss',
          'approve-exception': 'policyApproveException',
          review: 'inboxReview',
        } as const
      )[action],
    )
  return (
    <details className="advanced" style={{ marginTop: 12 }} open>
      <summary>
        {t('inboxTitle')} · {inbox.visible.length}
      </summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('inboxHint')}
      </p>
      {inbox.visible.length === 0 ? (
        <div className="hint">{t('inboxEmpty')}</div>
      ) : (
        inbox.visible.map((item) => (
          <div key={`${item.id}:${item.fingerprint}`} style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
            <div style={{ fontSize: 11, fontWeight: 600 }}>{item.title}</div>
            <div className="hint" style={{ marginTop: 3 }}>
              {item.detail}
            </div>
            <div className="hint" style={{ marginTop: 3 }}>
              {item.impact}
            </div>
            {item.actions.includes('approve-exception') && (
              <Field
                value={reasons[item.id] ?? ''}
                onChange={(value) => setReasons((current) => ({ ...current, [item.id]: value }))}
                placeholder={t('policyExceptionPlaceholder')}
                ariaLabel={t('policyExceptionPlaceholder')}
              />
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              {item.actions.map((action) => (
                <button
                  key={action}
                  className="btn-ghost"
                  style={{ padding: '3px 7px', fontSize: 10 }}
                  disabled={action === 'approve-exception' && !(reasons[item.id] ?? '').trim()}
                  onClick={() => {
                    if (action === 'review') onOpen(item.target)
                    else if (action === 'ignore') onDismiss(item)
                    else if (action === 'approve-exception') onApproveException(item, reasons[item.id] ?? '')
                    else onResolve(item, action)
                  }}
                >
                  {actionLabel(action)}
                </button>
              ))}
            </div>
          </div>
        ))
      )}
      {inbox.dismissed > 0 && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
          <span className="hint" style={{ flex: 1, margin: 0 }}>
            {t('inboxDismissed', { n: inbox.dismissed })}
          </span>
          <button className="btn-ghost" style={{ padding: '3px 7px', fontSize: 10 }} onClick={onRestoreAll}>
            {t('inboxRestore')}
          </button>
        </div>
      )}
    </details>
  )
}

function LegacyCleanupPanel(props: {
  t: Translator
  preview: LegacyTypographyCleanupPreview | null
  result: LegacyTypographyCleanupResult | null
  pending: boolean
  onPreview: () => void
  onApply: (ids: string[]) => void
}) {
  const { t, preview, result, pending, onPreview, onApply } = props
  const [confirmed, setConfirmed] = useState(false)
  const candidates = preview?.candidates ?? []
  return (
    <details className="advanced" style={{ marginTop: 12 }}>
      <summary>{t('cleanupTitle')}</summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('cleanupHint')}
      </p>
      {!preview && (
        <button className="btn-ghost" disabled={pending} onClick={onPreview}>
          {pending ? t('generating') : t('cleanupPreview')}
        </button>
      )}
      {preview && candidates.length === 0 && <div className="hint">{t('cleanupEmpty')}</div>}
      {candidates.length > 0 && (
        <>
          {candidates.slice(0, 12).map((candidate) => (
            <div className="stat" key={candidate.id}>
              <span className="k">{candidate.name}</span>
              <span className="v">{candidate.collection}</span>
            </div>
          ))}
          <Toggle checked={confirmed} onChange={setConfirmed} label={t('cleanupConfirm')} />
          <button
            className="btn"
            style={{ width: '100%', marginTop: 8 }}
            disabled={pending || !confirmed}
            onClick={() => onApply(candidates.map((candidate) => candidate.id))}
          >
            {t('cleanupApply', { n: candidates.length })}
          </button>
        </>
      )}
      {result && (
        <div className="hint" style={{ marginTop: 8 }}>
          {t('cleanupResult', { removed: result.removed, skipped: result.skipped })}
        </div>
      )}
    </details>
  )
}

function AiReviewPanel(props: {
  t: Translator
  plan: AiReviewPlan
  settings: PluginSettings
  credentials: SessionCredentials
  onCache: (decisions: AiReviewDecision[]) => void
  onApply: (decisions: AiReviewDecision[]) => void
}) {
  const { t, plan, settings, credentials, onCache, onApply } = props
  const [response, setResponse] = useState('')
  const [decisions, setDecisions] = useState<AiReviewDecision[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const prompt = useMemo(() => buildAiReviewPrompt(plan), [plan])
  const allDecisions = [...new Map([...plan.cachedDecisions, ...decisions].map((decision) => [decision.id, decision])).values()]

  const acceptResponse = (text: string) => {
    const parsed = parseAiReviewResponse(text, plan)
    if (!parsed.ok) {
      setError(parsed.errors.slice(0, 3).join(' '))
      setDecisions([])
      return
    }
    setError(null)
    setDecisions(parsed.decisions)
    onCache(parsed.decisions)
  }

  const runLocal = async () => {
    if (settings.provider !== 'local' || plan.pendingItems.length === 0) return
    setPending(true)
    setError(null)
    const generated = await generateText('local', prompt, settings, credentials)
    setPending(false)
    if (!generated.ok) {
      setError(generated.error)
      return
    }
    setResponse(generated.text)
    acceptResponse(generated.text)
  }

  return (
    <details className="advanced" style={{ marginTop: 12 }}>
      <summary>
        {t('aiReviewTitle')} · {plan.pendingItems.length}
      </summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('aiReviewHint', { cached: plan.cachedDecisions.length })}
      </p>
      {plan.allItems.length === 0 ? (
        <div className="hint">{t('aiReviewEmpty')}</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button className="btn-ghost" style={{ flex: 1 }} disabled={plan.pendingItems.length === 0} onClick={() => copyText(prompt)}>
              {t('aiReviewCopy')}
            </button>
            {settings.provider === 'local' && (
              <button className="btn" style={{ flex: 1 }} disabled={pending || plan.pendingItems.length === 0} onClick={runLocal}>
                {pending ? t('generating') : t('aiReviewLocal')}
              </button>
            )}
          </div>
          {plan.pendingItems.length > 0 && (
            <>
              <Field rows={4} value={response} onChange={setResponse} placeholder={t('aiReviewPaste')} ariaLabel={t('aiReviewPaste')} />
              <button
                className="btn-ghost"
                style={{ width: '100%', marginTop: 6 }}
                disabled={!response.trim()}
                onClick={() => acceptResponse(response)}
              >
                {t('aiReviewValidate')}
              </button>
            </>
          )}
          {error && (
            <div className="banner" style={{ marginTop: 8 }}>
              {error}
            </div>
          )}
          {allDecisions.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {allDecisions.map((decision) => (
                <div key={`${decision.id}:${decision.target ?? 'keep'}`} className="stat">
                  <span className="k">{decision.id.replace(/^semantic:/, '')}</span>
                  <span className="v">
                    {decision.action === 'assign' ? decision.target : t('aiReviewKeep')} · {Math.round(decision.confidence * 100)}%
                  </span>
                </div>
              ))}
              <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => onApply(allDecisions)}>
                {t('aiReviewApply')}
              </button>
            </div>
          )}
        </>
      )}
    </details>
  )
}

function ChangePlanPanel({ t, changeSet }: { t: Translator; changeSet: DraftChangeSet }) {
  const mergeCount = Math.max(changeSet.requestedMergeCount, changeSet.appliedMergeCount)
  const rows: { key: StringKey; value: number }[] = [
    { key: 'changeRenames', value: changeSet.renameCount },
    { key: 'changeAliases', value: changeSet.aliasOverrideCount },
    { key: 'changeMerges', value: mergeCount },
    { key: 'changeInbox', value: changeSet.visibleDeviationCount },
    { key: 'changePolicy', value: changeSet.activePolicyFindingCount },
    { key: 'changeValidation', value: changeSet.validationIssueCount },
    { key: 'changeRebind', value: changeSet.previewRebindCount },
  ]
  return (
    <div className="change-plan">
      <Section>{t('changePlanTitle')}</Section>
      <p className="hint" style={{ marginTop: 0 }}>
        {t('changePlanHint')}
      </p>
      <div className="preflight">
        {rows.map((row) => (
          <div className="stat" key={row.key}>
            <span className="k">{t(row.key)}</span>
            <span className="v">{row.value}</span>
          </div>
        ))}
      </div>
      {changeSet.hasBlockers && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('changeBlocked')}
        </div>
      )}
    </div>
  )
}

// --- 4. Refine --------------------------------------------------------------

type RefineTab = 'semantic' | 'colors' | 'type'
type ChangesTab = 'plan' | 'history'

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
  route: WorkspaceRoute
  base: DesignSystem // current curated pre-merge system for card visuals/dry-runs
  canonicalSystem: DesignSystem // pre-rename names used by overlay state
  system: DesignSystem // current curated + merged system
  finalSystem: DesignSystem // exact system used by preview/export/apply
  inventory: Inventory // source contexts for the per-token name picker
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  credentials: SessionCredentials
  renames: RenameMaps
  onRename: (scope: keyof RenameMaps, key: string, value: string) => void
  onRepoint: (mode: ModeKey, role: string, primitive: string) => void
  onSwap: (mode: ModeKey, roleA: string, roleB: string) => void
  suggestions: MergeSuggestion[]
  accepted: Record<string, boolean>
  onToggleMerge: (id: string) => void
  mergeImpacts: Record<string, MergeImpactView>
  onRequestMergeImpact: (suggestionId: string, key: string, before: DesignSystem, after: DesignSystem) => void
  preview: PreviewResult | null
  busy: boolean
  applyProgress: ApplyProgress | null
  mergeControlsSealed: boolean
  draftChangeSet: DraftChangeSet
  snapshotHistory: SnapshotHistory | null
  snapshotPending: SnapshotOperation | null
  snapshotError: SnapshotStorageErrorCode | null
  cleanupPreview: LegacyTypographyCleanupPreview | null
  cleanupResult: LegacyTypographyCleanupResult | null
  cleanupPending: boolean
  onResolveDeviation: (item: Deviation, action: Extract<DeviationAction, 'accept' | 'map' | 'merge'>) => void
  onPreviewCleanup: () => void
  onApplyCleanup: (ids: string[]) => void
  onLoadSnapshots: () => void
  onSaveSnapshot: () => void
  onDeleteSnapshot: (id: string) => void
  onOpenRoute: (route: WorkspaceRoute) => void
  onBack: () => void
  onApply: () => void
}) {
  const {
    t,
    route,
    base,
    canonicalSystem,
    system,
    finalSystem,
    inventory,
    settings,
    set,
    credentials,
    renames,
    onRename,
    onRepoint,
    onSwap,
    suggestions,
    accepted,
    onToggleMerge,
    mergeImpacts,
    onRequestMergeImpact,
    preview,
    busy,
    applyProgress,
    mergeControlsSealed,
    draftChangeSet,
    snapshotHistory,
    snapshotPending,
    snapshotError,
    cleanupPreview,
    cleanupResult,
    cleanupPending,
    onResolveDeviation,
    onPreviewCleanup,
    onApplyCleanup,
    onLoadSnapshots,
    onSaveSnapshot,
    onDeleteSnapshot,
    onOpenRoute,
    onBack,
    onApply,
  } = props
  const [tab, setTab] = useState<RefineTab>(system.semanticColors.length ? 'semantic' : 'colors')
  const [changesTab, setChangesTab] = useState<ChangesTab>('plan')
  const [showMerges, setShowMerges] = useState(true)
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
  useEffect(() => {
    if (!hasDark) setActiveMode('light')
  }, [hasDark])
  // The primitive a role resolves to in the active mode.
  const aliasFor = (s: DesignSystem['semanticColors'][number]) => (activeMode === 'dark' ? (s.darkAlias ?? s.alias) : s.alias)
  // Swap arming: first ⇄ click selects a source role, second swaps the two colors.
  const [swapArm, setSwapArm] = useState<string | null>(null)
  // Clear an armed swap when switching tabs or modes — the role buttons differ.
  useEffect(() => setSwapArm(null), [tab, activeMode])
  // Primitive options for the repoint dropdowns (canonical value, renamed label).
  const currentPrimitiveNames = useMemo(() => new Set(system.colorPrimitives.map((primitive) => primitive.name)), [system.colorPrimitives])
  const primOptions = useMemo(
    () =>
      canonicalSystem.colorPrimitives
        .filter((primitive) => currentPrimitiveNames.has(renames.prim[primitive.name] ?? primitive.name))
        .map((primitive) => ({
          value: primitive.name,
          label: renames.prim[primitive.name] ?? primitive.name,
        })),
    [canonicalSystem.colorPrimitives, currentPrimitiveNames, renames.prim],
  )
  const canonicalName = (scope: keyof RenameMaps, current: string) =>
    Object.entries(renames[scope]).find(([, renamed]) => renamed === current)?.[0] ?? current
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
  const health = useMemo(() => auditHealth(finalSystem, inventory), [finalSystem, inventory])
  const policyReport = useMemo(() => evaluateTokenPolicy(finalSystem, settings.policy), [finalSystem, settings.policy])
  const deviationInbox = useMemo(
    () => buildDeviationInbox(finalSystem, inventory, settings.deviationResolutions, policyReport),
    [finalSystem, inventory, settings.deviationResolutions, policyReport],
  )
  const reconciliation = useMemo(() => buildReconciliationReport(finalSystem, inventory.library), [finalSystem, inventory.library])
  const continuous = useMemo(
    () => buildContinuousManagerReport(finalSystem, inventory, snapshotHistory?.snapshots[0], settings.policy),
    [finalSystem, inventory, snapshotHistory, settings.policy],
  )
  const aiReviewPlan = useMemo(
    () => buildAiReviewPlan(finalSystem, inventory, settings.policy, settings.aiReviewCache),
    [finalSystem, inventory, settings.policy, settings.aiReviewCache],
  )
  const issueFor = (scope: 'primitive' | 'semantic' | 'text', index: number) => issues.some((i) => i.scope === scope && i.index === index)

  // Each row is keyed by its canonical (post-merge) name and shows the rename
  // override; editing updates the overlay so a later merge toggle re-derives clean.
  const primName = (current: string) => current
  const semName = (current: string) => current
  const textName = (current: string) => current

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
        <RouteIntro t={t} route={route} />
        {route === 'overview' && (
          <>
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
              <details
                className="merges-details optimization"
                open={showMerges}
                onToggle={(e) => setShowMerges((e.target as HTMLDetailsElement).open)}
              >
                <summary>
                  <span>
                    <b>{t('optimizationTitle')}</b>
                    <small>{t('optimizationSummary', { raw: inventory.type.length, result: system.textTokens.length })}</small>
                  </span>
                  <span className="optimization-count">
                    {mergesOn}/{suggestions.length}
                  </span>
                </summary>
                <SuggestionPanel
                  embedded
                  t={t}
                  base={base}
                  suggestions={suggestions}
                  accepted={accepted}
                  onToggle={onToggleMerge}
                  impacts={mergeImpacts}
                  onRequestImpact={onRequestMergeImpact}
                  sealed={mergeControlsSealed}
                />
              </details>
            )}
            {busy && (
              <div style={{ marginBottom: 10 }}>
                <ProgressBar />
                {applyProgress && (
                  <div className="hint" style={{ marginTop: 6, textAlign: 'center' }}>
                    {t('applyProgress', {
                      phase: applyProgress.phase === 'tokens' ? t('applyProgressTokens') : t('applyProgressRebind'),
                      done: applyProgress.done,
                      total: applyProgress.total,
                    })}
                  </div>
                )}
              </div>
            )}
            <HealthPanel t={t} report={health} placement="refine" />
            <PolicyPanel t={t} report={policyReport} policy={settings.policy} onPolicyChange={(policy) => set('policy', policy)} />
            <ContinuousManagerPanel t={t} report={continuous} />
            <ReconciliationPanel t={t} report={reconciliation} />
          </>
        )}
        {route === 'inbox' && (
          <>
            <DeviationInboxPanel
              t={t}
              inbox={deviationInbox}
              onOpen={(target) => {
                if (target === 'colors' || target === 'type' || target === 'semantic') {
                  setTab(target)
                  onOpenRoute('library')
                }
              }}
              onDismiss={(item) => set('deviationResolutions', dismissDeviation(settings.deviationResolutions, item))}
              onRestoreAll={() => set('deviationResolutions', [])}
              onResolve={onResolveDeviation}
              onApproveException={(item, reason) => {
                const finding = policyReport.findings.find((entry) => entry.id === item.policyFindingId)
                if (finding) set('policy', addPolicyException(settings.policy, finding.rule, finding.target, reason))
              }}
            />
            <AiReviewPanel
              t={t}
              plan={aiReviewPlan}
              settings={settings}
              credentials={credentials}
              onCache={(decisions) => set('aiReviewCache', cacheAiReviewDecisions(settings.aiReviewCache, aiReviewPlan, decisions))}
              onApply={(decisions) => {
                for (const decision of decisions) {
                  if (decision.action !== 'assign' || !decision.target) continue
                  const current = decision.id.replace(/^semantic:/, '')
                  onRename('sem', canonicalName('sem', current), decision.target)
                }
              }}
            />
          </>
        )}
        {route === 'changes' && (
          <>
            <Segmented
              value={changesTab}
              onChange={setChangesTab}
              options={[
                { label: t('changesPlanTab'), value: 'plan' },
                { label: t('changesHistoryTab'), value: 'history' },
              ]}
            />
            <div style={{ height: 12 }} />
            {changesTab === 'plan' && (
              <>
                <ChangePlanPanel t={t} changeSet={draftChangeSet} />
                {busy && (
                  <div style={{ marginBottom: 10 }}>
                    <ProgressBar />
                    {applyProgress && (
                      <div className="hint" style={{ marginTop: 6, textAlign: 'center' }}>
                        {t('applyProgress', {
                          phase: applyProgress.phase === 'tokens' ? t('applyProgressTokens') : t('applyProgressRebind'),
                          done: applyProgress.done,
                          total: applyProgress.total,
                        })}
                      </div>
                    )}
                  </div>
                )}
                <LegacyCleanupPanel
                  t={t}
                  preview={cleanupPreview}
                  result={cleanupResult}
                  pending={cleanupPending}
                  onPreview={onPreviewCleanup}
                  onApply={onApplyCleanup}
                />
              </>
            )}
            {changesTab === 'history' && (
              <VersionsPanel
                t={t}
                locale={settings.locale}
                history={snapshotHistory}
                pending={snapshotPending}
                error={snapshotError}
                onLoad={onLoadSnapshots}
                onSave={onSaveSnapshot}
                onDelete={onDeleteSnapshot}
              />
            )}
          </>
        )}

        {route === 'library' && (
          <>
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
                      <p className="hint" style={{ marginTop: 6 }}>
                        {t('modeEditHint')}
                      </p>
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
                                onChange={(e) => onRename('sem', canonicalName('sem', s.name), e.target.value)}
                              />
                              {isText && <ContrastBadge ratio={ratio} title={t('contrastTitle', { ratio: ratio.toFixed(2) })} />}
                              <Select
                                options={primOptions}
                                value={canonicalName('prim', alias)}
                                onChange={(v) => onRepoint(activeMode, canonicalName('sem', s.name), v)}
                              />
                              <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                              <button
                                type="button"
                                className="step-btn"
                                aria-pressed={swapArm === canonicalName('sem', s.name)}
                                aria-label={swapArm === canonicalName('sem', s.name) ? t('swapArmed', { name: s.name }) : t('swapRole')}
                                title={t('swapRole')}
                                style={
                                  swapArm === canonicalName('sem', s.name)
                                    ? { outline: '1px solid var(--accent)', color: 'var(--accent)' }
                                    : undefined
                                }
                                onClick={() => tapSwap(canonicalName('sem', s.name))}
                              >
                                ⇄
                              </button>
                            </div>
                            {openNames === key && (
                              <NameChips
                                candidates={semanticRoleCandidates(s.name, primContexts(s.alias))}
                                current={semName(s.name)}
                                onPick={(n) => onRename('sem', canonicalName('sem', s.name), n)}
                              />
                            )}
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
                              onChange={(e) => onRename('prim', canonicalName('prim', p.name), e.target.value)}
                            />
                            <span className="hint" style={{ margin: 0 }}>
                              {p.value}
                            </span>
                            <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                          </div>
                          {openNames === key && (
                            <NameChips
                              candidates={primitiveNameCandidates(p.name, p.value)}
                              current={primName(p.name)}
                              onPick={(n) => onRename('prim', canonicalName('prim', p.name), n)}
                            />
                          )}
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
                          onChange={(e) => onRename('text', canonicalName('text', tkn.name), e.target.value)}
                        />
                        <span className="badge">{tkn.fontStyle}</span>
                        <NameIdeasButton open={openNames === key} onClick={() => toggleNames(key)} />
                      </div>
                      {openNames === key && (
                        <NameChips
                          candidates={textNameCandidates(tkn.name, textContexts(tkn.fromIds ?? []))}
                          current={textName(tkn.name)}
                          onPick={(n) => onRename('text', canonicalName('text', tkn.name), n)}
                        />
                      )}
                    </div>
                  )
                })}
              </>
            )}
          </>
        )}

        {route === 'changes' && changesTab === 'plan' && (
          <>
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
                <span className="v">
                  {t('createCounts', {
                    v: finalSystem.colorPrimitives.length,
                    s: finalSystem.semanticColors.length,
                    x: finalSystem.textTokens.length,
                  })}
                </span>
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
                  <span className="v">
                    {preview ? t('rebindCounts', { c: preview.rebindColors, t: preview.rebindText, s: preview.styles }) : '…'}
                  </span>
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
          </>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack} aria-label={t('back')}>
          ←
        </button>
        {route === 'changes' ? (
          <>
            <button className="btn" onClick={() => copyText(toDTCG(finalSystem))}>
              {t('exportDtcg')}
            </button>
            <button
              className="btn-primary"
              disabled={busy || issues.length > 0}
              onClick={onApply}
              title={issues.length > 0 ? t('fixIssues', { n: issues.length }) : undefined}
            >
              {busy ? t('applying') : t('apply')}
            </button>
          </>
        ) : (
          <button className="btn-primary" onClick={() => onOpenRoute('changes')}>
            {t('openChanges')}
          </button>
        )}
      </div>
    </>
  )
}

// --- 5. Done ----------------------------------------------------------------

const SNAPSHOT_DOMAIN_KEYS: Record<SnapshotDomain, StringKey> = {
  colorPrimitive: 'versionDomainColorPrimitive',
  semanticColor: 'versionDomainSemanticColor',
  fontFamily: 'versionDomainFontFamily',
  fontWeight: 'versionDomainFontWeight',
  fontSize: 'versionDomainFontSize',
  lineHeight: 'versionDomainLineHeight',
  letterSpacing: 'versionDomainLetterSpacing',
  textToken: 'versionDomainTextToken',
}

function snapshotErrorText(t: Translator, code: SnapshotStorageErrorCode): string {
  if (code === 'save-failed') return t('versionSaveError')
  if (code === 'delete-failed') return t('versionDeleteError')
  return t('versionLoadError')
}

function shortSnapshotValue(value: string): string {
  return value.length > 120 ? `${value.slice(0, 117)}...` : value
}

function VersionsPanel(props: {
  t: Translator
  locale: Locale
  history: SnapshotHistory | null
  pending: SnapshotOperation | null
  error: SnapshotStorageErrorCode | null
  onLoad: () => void
  onSave: () => void
  onDelete: (id: string) => void
}) {
  const { t, locale, history, pending, error, onLoad, onSave, onDelete } = props
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const snapshots = useMemo(() => history?.snapshots ?? [], [history])
  const selectedIndex = Math.max(
    0,
    snapshots.findIndex((snapshot) => snapshot.id === selectedId),
  )
  const selected = snapshots[selectedIndex]
  const previous = selected ? snapshots[selectedIndex + 1] : undefined
  const diff = useMemo(() => (selected && previous ? diffSnapshots(previous, selected) : null), [selected, previous])

  useEffect(() => {
    if (snapshots.length === 0) {
      setSelectedId(null)
    } else if (!snapshots.some((snapshot) => snapshot.id === selectedId)) {
      setSelectedId(snapshots[0].id)
    }
  }, [snapshots, selectedId])

  const diffCount = diff
    ? diff.added.length + diff.removed.length + diff.renamed.length + diff.valueChanged.length + diff.aliasChanged.length
    : 0
  return (
    <div style={{ marginTop: 16 }}>
      <Section>{t('versionsTitle')}</Section>
      <p className="hint" style={{ marginTop: 0 }}>
        {t('versionsHint')}
      </p>
      <button className="btn" style={{ width: '100%' }} disabled={pending !== null} onClick={onSave}>
        {pending === 'save' ? t('versionSaving') : t('versionSave')}
      </button>

      {error && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          <div>{snapshotErrorText(t, error)}</div>
          {error === 'read-failed' && (
            <button className="btn" style={{ marginTop: 8 }} disabled={pending !== null} onClick={onLoad}>
              {t('versionRetry')}
            </button>
          )}
        </div>
      )}
      {history?.warning === 'corrupt-root' && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('versionCorruptWarning')}
        </div>
      )}
      {history?.warning === 'skipped-entries' && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('versionSkippedWarning', { n: history.skipped })}
        </div>
      )}

      {!history && pending === 'load' && <p className="hint">{t('versionLoading')}</p>}
      {history && snapshots.length === 0 && <p className="hint">{t('versionEmpty')}</p>}
      {snapshots.length > 0 && (
        <>
          <div className="next-actions" style={{ marginTop: 10 }}>
            {snapshots.map((snapshot) => (
              <div key={snapshot.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  className="link-row"
                  style={{
                    flex: 1,
                    background: snapshot.id === selected?.id ? 'var(--surface-2)' : undefined,
                  }}
                  onClick={() => setSelectedId(snapshot.id)}
                >
                  <span>{new Date(snapshot.createdAt).toLocaleString(locale)}</span>
                  <span className="hint" style={{ margin: 0 }}>
                    {snapshot.id === selected?.id ? t('versionSelected') : '›'}
                  </span>
                </button>
                <button
                  className="btn-ghost"
                  disabled={pending !== null}
                  onClick={() => onDelete(snapshot.id)}
                  title={t('versionDelete')}
                  aria-label={t('versionDelete')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <Section>{t('versionChanges')}</Section>
            {!previous && <p className="hint">{t('versionNoPrevious')}</p>}
            {diff && diffCount === 0 && <p className="hint">{t('versionNoChanges')}</p>}
            {diff && diff.added.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionAdded', { n: diff.added.length })}</div>
                {diff.added.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.name}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">{change.name}</span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.removed.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionRemoved', { n: diff.removed.length })}</div>
                {diff.removed.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.name}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">{change.name}</span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.renamed.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionRenamed', { n: diff.renamed.length })}</div>
                {diff.renamed.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.beforeName}:${change.afterName}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">
                      {change.beforeName} → {change.afterName}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.valueChanged.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionValueChanged', { n: diff.valueChanged.length })}</div>
                {diff.valueChanged.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.beforeName}:${change.afterName}`}>
                    <span className="k">
                      {t(SNAPSHOT_DOMAIN_KEYS[change.domain])} · {change.afterName}
                    </span>
                    <span className="v">
                      {shortSnapshotValue(change.before)} → {shortSnapshotValue(change.after)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.aliasChanged.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionAliasChanged', { n: diff.aliasChanged.length })}</div>
                {diff.aliasChanged.map((change) => (
                  <div className="stat" key={change.name}>
                    <span className="k">{change.name}</span>
                    <span className="v">
                      L: {change.lightBefore} → {change.lightAfter}; D: {change.darkBefore} → {change.darkAfter}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Done(props: {
  t: Translator
  result: ApplyResult
  system: DesignSystem | null
  inventory: Inventory | null
  verify: VerifySnapshot | null
  settings: PluginSettings
  devMode: boolean
  snapshotHistory: SnapshotHistory | null
  snapshotPending: SnapshotOperation | null
  snapshotError: SnapshotStorageErrorCode | null
  onLoadSnapshots: () => void
  onSaveSnapshot: () => void
  onDeleteSnapshot: (id: string) => void
  onReset: () => void
  onBack: () => void
}) {
  const {
    t,
    result,
    system,
    inventory,
    verify,
    settings,
    devMode,
    snapshotHistory,
    snapshotPending,
    snapshotError,
    onLoadSnapshots,
    onSaveSnapshot,
    onDeleteSnapshot,
    onReset,
    onBack,
  } = props
  const health = useMemo(() => (system ? auditHealth(system, inventory ?? undefined) : null), [system, inventory])
  // Dev mode: the same pure health findings plus an assembled JSON report to
  // hand to a developer for an independent double-check of the applied result.
  const findings = useMemo(() => health?.findings ?? [], [health])
  const report = useMemo(
    () => ({
      meta: { plugin: 'LintSense', version: '2.0.0', kind: 'apply-report' },
      settings: redactSettings(settings),
      inventory,
      system,
      apply: result,
      verify,
      audit: findings,
      health: health?.metrics ?? null,
    }),
    [settings, inventory, system, result, verify, findings, health?.metrics],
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
          {(result.reusedManaged > 0 || result.reusedUserOwned > 0) && (
            <div className="stat">
              <span className="k">{t('statReused')}</span>
              <span className="v">
                {result.reusedManaged} · {result.reusedUserOwned}
              </span>
            </div>
          )}
          {result.renamedConflicts > 0 && (
            <div className="stat">
              <span className="k">{t('statConflictsPreserved')}</span>
              <span className="v">{result.renamedConflicts}</span>
            </div>
          )}
          {result.deprecatedManaged > 0 && (
            <div className="stat">
              <span className="k">{t('statDeprecated')}</span>
              <span className="v">{result.deprecatedManaged}</span>
            </div>
          )}
        </div>

        {health && <HealthPanel t={t} report={health} placement="done" />}
        {system && (
          <VersionsPanel
            t={t}
            locale={settings.locale}
            history={snapshotHistory}
            pending={snapshotPending}
            error={snapshotError}
            onLoad={onLoadSnapshots}
            onSave={onSaveSnapshot}
            onDelete={onDeleteSnapshot}
          />
        )}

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
                    <div
                      key={i}
                      style={{ color: x.level === 'error' ? 'var(--danger)' : x.level === 'warn' ? 'var(--warn)' : 'var(--faint)' }}
                    >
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
