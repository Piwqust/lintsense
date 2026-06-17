import type { ScanScope } from '../../shared/types'

export type RunPhase = 'idle' | 'scanning' | 'preparing' | 'ready' | 'applying' | 'applied' | 'error' | 'cancelled'

export type WorkspaceRoute = 'overview' | 'inbox' | 'library' | 'changes'

export interface WorkspaceState {
  phase: RunPhase
  route: WorkspaceRoute
  scanScope: ScanScope
  currentScanGeneration: number
  activeScanGeneration: number | null
  activeDraftFingerprint: string | null
  appliedDraftFingerprint: string | null
  blockingError: string | null
}

export type WorkspaceAction =
  | { type: 'reset'; scanScope?: ScanScope }
  | { type: 'set-route'; route: WorkspaceRoute }
  | { type: 'start-scan'; scope: ScanScope; generation: number }
  | { type: 'cancel-scan' }
  | { type: 'receive-inventory'; generation: number }
  | { type: 'prepare-draft'; draftFingerprint: string; hasBaseline: boolean; visibleDeviationCount: number }
  | { type: 'refresh-draft'; draftFingerprint: string }
  | { type: 'start-apply'; draftFingerprint: string; validationBlockers: number }
  | { type: 'apply-success'; draftFingerprint: string }
  | { type: 'apply-failure'; message: string }
  | { type: 'clear-error' }

export function createWorkspaceState(scanScope: ScanScope = 'page'): WorkspaceState {
  return {
    phase: 'idle',
    route: 'overview',
    scanScope,
    currentScanGeneration: 0,
    activeScanGeneration: null,
    activeDraftFingerprint: null,
    appliedDraftFingerprint: null,
    blockingError: null,
  }
}

export function canEnterRoute(state: WorkspaceState, route: WorkspaceRoute): boolean {
  if (state.phase === 'applying') return route === 'changes'
  return state.phase === 'ready' || state.phase === 'applied' || state.phase === 'error'
}

export function isCurrentScanResult(state: WorkspaceState, generation: number): boolean {
  return state.phase === 'scanning' && state.activeScanGeneration === generation
}

export function routeForPreparedScan(hasBaseline: boolean, visibleDeviationCount: number): WorkspaceRoute {
  return hasBaseline && visibleDeviationCount > 0 ? 'inbox' : 'overview'
}

export function canApplyDraft(state: WorkspaceState, draftFingerprint: string, validationBlockers = 0): boolean {
  return (
    state.phase === 'ready' &&
    validationBlockers === 0 &&
    state.activeDraftFingerprint === draftFingerprint &&
    state.appliedDraftFingerprint !== draftFingerprint
  )
}

export function isAppliedDraftSealed(state: WorkspaceState, draftFingerprint: string): boolean {
  return state.phase === 'applied' && state.appliedDraftFingerprint === draftFingerprint
}

export function reduceWorkspace(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'reset':
      return createWorkspaceState(action.scanScope ?? state.scanScope)
    case 'set-route':
      return canEnterRoute(state, action.route) ? { ...state, route: action.route } : state
    case 'start-scan':
      return {
        ...state,
        phase: 'scanning',
        scanScope: action.scope,
        currentScanGeneration: action.generation,
        activeScanGeneration: action.generation,
        activeDraftFingerprint: null,
        appliedDraftFingerprint: null,
        blockingError: null,
      }
    case 'cancel-scan':
      return state.phase === 'scanning' ? { ...state, phase: 'cancelled', activeScanGeneration: null } : state
    case 'receive-inventory':
      return isCurrentScanResult(state, action.generation) ? { ...state, phase: 'preparing', activeScanGeneration: null } : state
    case 'prepare-draft':
      if (state.phase !== 'preparing') return state
      return {
        ...state,
        phase: 'ready',
        route: routeForPreparedScan(action.hasBaseline, action.visibleDeviationCount),
        activeDraftFingerprint: action.draftFingerprint,
        appliedDraftFingerprint: null,
        blockingError: null,
      }
    case 'refresh-draft':
      if (!state.activeDraftFingerprint || state.activeDraftFingerprint === action.draftFingerprint) return state
      if (state.phase !== 'ready' && state.phase !== 'applied' && state.phase !== 'error') return state
      return {
        ...state,
        phase: state.appliedDraftFingerprint === action.draftFingerprint ? 'applied' : 'ready',
        activeDraftFingerprint: action.draftFingerprint,
        blockingError: null,
      }
    case 'start-apply':
      return canApplyDraft(state, action.draftFingerprint, action.validationBlockers)
        ? { ...state, phase: 'applying', route: 'changes', blockingError: null }
        : state
    case 'apply-success':
      return state.phase === 'applying' && state.activeDraftFingerprint === action.draftFingerprint
        ? { ...state, phase: 'applied', route: 'changes', appliedDraftFingerprint: action.draftFingerprint, blockingError: null }
        : state
    case 'apply-failure':
      return { ...state, phase: 'error', route: 'changes', blockingError: action.message }
    case 'clear-error':
      return state.phase === 'error' ? { ...state, phase: state.activeDraftFingerprint ? 'ready' : 'idle', blockingError: null } : state
  }
}
