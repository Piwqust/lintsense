import { buildDraftChangeSet } from '../src/ui/model/changeSet'
import { formatAppliedState, selectManagerBadges, selectTransformationCounts } from '../src/ui/state/selectors'
import {
  canApplyDraft,
  canEnterRoute,
  createWorkspaceState,
  isAppliedDraftSealed,
  reduceWorkspace,
  routeForPreparedScan,
} from '../src/ui/state/workspace'
import type { ApplyResult, DesignSystem, DeviationInbox, Inventory, PolicyReport, PreviewResult } from '../src/shared/types'

type Check = (name: string, cond: boolean, detail?: string) => void

export function runUiModelChecks(check: Check): void {
  let state = createWorkspaceState()
  check('workspace starts before manager routes are enterable', !canEnterRoute(state, 'library'))
  state = reduceWorkspace(state, { type: 'start-scan', scope: 'page', generation: 1 })
  check('workspace records an active scan generation', state.phase === 'scanning' && state.activeScanGeneration === 1)
  state = reduceWorkspace(state, { type: 'receive-inventory', generation: 99 })
  check('workspace ignores stale scan results', state.phase === 'scanning' && state.activeScanGeneration === 1)
  state = reduceWorkspace(state, { type: 'receive-inventory', generation: 1 })
  check('workspace accepts only the current scan result', state.phase === 'preparing' && state.activeScanGeneration === null)
  state = reduceWorkspace(state, { type: 'prepare-draft', draftFingerprint: 'draft-a', hasBaseline: true, visibleDeviationCount: 2 })
  check('workspace routes repeated drift scans to Inbox', state.phase === 'ready' && state.route === 'inbox')
  state = reduceWorkspace(state, { type: 'set-route', route: 'library' })
  check('workspace allows Library after a ready draft', state.route === 'library')
  check('workspace allows Apply only for the current valid draft', canApplyDraft(state, 'draft-a') && !canApplyDraft(state, 'draft-b'))
  const blockedState = reduceWorkspace(state, { type: 'start-apply', draftFingerprint: 'draft-a', validationBlockers: 1 })
  check('workspace refuses Apply while validation blockers exist', blockedState.phase === 'ready')
  state = reduceWorkspace(state, { type: 'start-apply', draftFingerprint: 'draft-a', validationBlockers: 0 })
  check(
    'workspace locks navigation to Changes while applying',
    state.phase === 'applying' && state.route === 'changes' && !canEnterRoute(state, 'overview'),
  )
  state = reduceWorkspace(state, { type: 'apply-success', draftFingerprint: 'draft-a' })
  check('workspace seals the applied draft', isAppliedDraftSealed(state, 'draft-a') && !canApplyDraft(state, 'draft-a'))
  check('workspace routes a clean first scan to Overview', routeForPreparedScan(false, 3) === 'overview')

  // Cancellation: a cancelled scan closes manager routes and a late inventory
  // for the cancelled generation cannot revive it.
  let cancelled = reduceWorkspace(createWorkspaceState(), { type: 'start-scan', scope: 'page', generation: 5 })
  cancelled = reduceWorkspace(cancelled, { type: 'cancel-scan' })
  check(
    'workspace marks a cancelled scan and closes manager routes',
    cancelled.phase === 'cancelled' && !canEnterRoute(cancelled, 'overview'),
  )
  check(
    'workspace ignores inventory from a cancelled scan generation',
    reduceWorkspace(cancelled, { type: 'receive-inventory', generation: 5 }).phase === 'cancelled',
  )

  // Failed Apply stays visible on Changes as a blocking error, routes remain
  // reachable, and clearing the error returns to the still-valid ready draft.
  let failed = reduceWorkspace(createWorkspaceState(), { type: 'start-scan', scope: 'page', generation: 6 })
  failed = reduceWorkspace(failed, { type: 'receive-inventory', generation: 6 })
  failed = reduceWorkspace(failed, { type: 'prepare-draft', draftFingerprint: 'draft-x', hasBaseline: false, visibleDeviationCount: 0 })
  failed = reduceWorkspace(failed, { type: 'start-apply', draftFingerprint: 'draft-x', validationBlockers: 0 })
  failed = reduceWorkspace(failed, { type: 'apply-failure', message: 'apply blew up' })
  check(
    'workspace surfaces a failed Apply as a blocking error on Changes',
    failed.phase === 'error' && failed.route === 'changes' && failed.blockingError === 'apply blew up' && canEnterRoute(failed, 'library'),
  )
  const recovered = reduceWorkspace(failed, { type: 'clear-error' })
  check(
    'workspace recovers a failed Apply to the still-valid ready draft',
    recovered.phase === 'ready' && recovered.blockingError === null && canApplyDraft(recovered, 'draft-x'),
  )

  // A dependency rebuild swaps the active fingerprint without losing ready.
  const refreshed = reduceWorkspace(recovered, { type: 'refresh-draft', draftFingerprint: 'draft-y' })
  check(
    'workspace refreshes the active draft fingerprint while ready',
    refreshed.phase === 'ready' && refreshed.activeDraftFingerprint === 'draft-y' && !canApplyDraft(refreshed, 'draft-x'),
  )

  const inventory: Inventory = {
    meta: { pageName: 'UI', nodesScanned: 3, scope: 'page' },
    colors: [{ id: 'c', hex: '#ffffff', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [] }],
    type: [
      {
        id: 't',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 1,
        samples: [],
      },
    ],
  }
  const system: DesignSystem = {
    colorPrimitives: [{ name: 'neutral/0', value: '#ffffff', fromIds: ['c'] }],
    semanticColors: [{ name: 'background/canvas', alias: 'neutral/0' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t'],
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
      },
    ],
  }
  const result: ApplyResult = {
    collections: 2,
    variables: 2,
    paintStyles: 0,
    textStyles: 1,
    modes: 1,
    boundColors: 1,
    boundText: 1,
    boundStyles: 0,
    skippedRemoteStyles: 0,
    reusedManaged: 0,
    reusedUserOwned: 0,
    renamedConflicts: 0,
    deprecatedManaged: 0,
    errors: [],
  }
  const counts = selectTransformationCounts(inventory, system, result)
  check(
    'manager transformation counts connect found, proposed, and applied state',
    counts.foundColors === 1 &&
      counts.proposedSemanticColors === 1 &&
      counts.appliedVariables === 2 &&
      formatAppliedState(counts) === 'applied',
  )
  check(
    'manager reports unknown Apply state explicitly',
    formatAppliedState(selectTransformationCounts(inventory, system)) === 'not-applied',
  )

  const inbox: DeviationInbox = {
    all: [],
    visible: [
      {
        id: 'd',
        fingerprint: 'd',
        kind: 'new-color',
        target: 'colors',
        level: 'warn',
        title: 'New color',
        detail: 'detail',
        impact: 'impact',
        actions: ['accept'],
      },
    ],
    dismissed: 0,
  }
  const policy: PolicyReport = {
    policyVersion: 1,
    fingerprint: 'policy',
    metrics: {
      colorPrimitives: { count: 2, limit: 1 },
      semanticRoles: { count: 1, limit: 24 },
      textStyles: { count: 1, limit: 32 },
      largestColorFamily: { family: 'neutral', count: 2, limit: 1 },
      unsupportedSemanticRoles: 0,
      activeExceptions: 0,
    },
    findings: [
      {
        id: 'p',
        rule: 'color-budget',
        target: 'colors',
        level: 'warn',
        message: 'Too many colors',
        count: 2,
        limit: 1,
        excepted: false,
      },
    ],
  }
  const preview: PreviewResult = {
    rebindColors: 1,
    rebindText: 1,
    styles: 0,
  }
  const badges = selectManagerBadges(inbox, policy, preview)
  check('manager badges expose Inbox and pending Changes work', badges.inbox === 2 && badges.changes === 2)

  const changeSet = buildDraftChangeSet({
    renames: { sem: { 'palette/blue': 'brand/primary' } },
    aliasOverrides: { light: { 'text/default': 'neutral/900' } },
    requestedMergeIds: ['m1', 'm2'],
    appliedMergeIds: ['m1'],
    visibleDeviationCount: 1,
    activePolicyFindingCount: 1,
    validationIssueCount: 1,
    preview,
  })
  check(
    'draft change set summarizes staged changes without becoming a persisted contract',
    changeSet.renameCount === 1 &&
      changeSet.aliasOverrideCount === 1 &&
      changeSet.requestedMergeCount === 2 &&
      changeSet.appliedMergeCount === 1 &&
      changeSet.previewRebindCount === 2 &&
      changeSet.hasBlockers,
  )
}
