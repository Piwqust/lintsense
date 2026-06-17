// The Overview screen: the scan distilled into a signature palette hero, a
// prominent "Generate with AI" action, consolidation counts, the optional merge
// optimizer, and the health/policy/continuous/reconciliation read-outs. The
// policy/continuous/reconciliation panels are Overview-only, so they live here;
// shared pieces come from ./common.

import { useMemo, useState } from 'react'
import { auditHealth } from '../../core/audit'
import { buildContinuousManagerReport } from '../../core/continuous'
import { buildReconciliationReport } from '../../core/library'
import { addPolicyException, evaluateTokenPolicy, removePolicyException } from '../../core/policy'
import type {
  ApplyProgress,
  ContinuousManagerReport,
  DesignSystem,
  Inventory,
  MergeSuggestion,
  PluginSettings,
  PolicyFinding,
  PolicyReport,
  ReconciliationReport,
  SnapshotHistory,
  TokenPolicy,
} from '../../shared/types'
import { ProgressBar, SparkIcon, SwatchRail } from '../components'
import type { StringKey, Translator } from '../i18n'
import type { WorkspaceRoute } from '../state/workspace'
import { HealthPanel, type MergeImpactView, RouteIntro, SuggestionPanel } from './common'

export function Overview(props: {
  t: Translator
  system: DesignSystem // current curated + merged system (counts, optimization summary)
  finalSystem: DesignSystem // exact system used by preview/export/apply (health/policy inputs)
  inventory: Inventory
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  base: DesignSystem // current curated pre-merge system for suggestion-card visuals
  suggestions: MergeSuggestion[]
  accepted: Record<string, boolean>
  onToggleMerge: (id: string) => void
  mergeImpacts: Record<string, MergeImpactView>
  onRequestMergeImpact: (suggestionId: string, key: string, before: DesignSystem, after: DesignSystem) => void
  mergeControlsSealed: boolean
  busy: boolean
  applyProgress: ApplyProgress | null
  snapshotHistory: SnapshotHistory | null
  onGenerate: () => void
  onOpenRoute: (route: WorkspaceRoute) => void
  onBack: () => void
}) {
  const {
    t,
    system,
    finalSystem,
    inventory,
    settings,
    set,
    base,
    suggestions,
    accepted,
    onToggleMerge,
    mergeImpacts,
    onRequestMergeImpact,
    mergeControlsSealed,
    busy,
    applyProgress,
    snapshotHistory,
    onGenerate,
    onOpenRoute,
    onBack,
  } = props
  const [showMerges, setShowMerges] = useState(true)
  const mergesOn = suggestions.filter((s) => accepted[s.id]).length
  // The consolidated primitive palette IS the hero — the Spectrum identity is the
  // user's own color, not the chrome.
  const paletteColors = useMemo(() => system.colorPrimitives.map((p) => p.value), [system.colorPrimitives])

  const health = useMemo(() => auditHealth(finalSystem, inventory), [finalSystem, inventory])
  const policyReport = useMemo(() => evaluateTokenPolicy(finalSystem, settings.policy), [finalSystem, settings.policy])
  const reconciliation = useMemo(() => buildReconciliationReport(finalSystem, inventory.library), [finalSystem, inventory.library])
  const continuous = useMemo(
    () => buildContinuousManagerReport(finalSystem, inventory, snapshotHistory?.snapshots[0], settings.policy),
    [finalSystem, inventory, snapshotHistory, settings.policy],
  )

  return (
    <>
      <div className="body">
        <RouteIntro t={t} route="overview" />
        <div className="overview-hero">
          <SwatchRail colors={paletteColors} label={t('paletteTitle')} />
          <div className="overview-hero-meta">
            <span className="eyebrow">{t('paletteTitle')}</span>
            <span>{t('paletteSummary', { colors: system.colorPrimitives.length, styles: system.textTokens.length })}</span>
          </div>
          <button className="btn-primary generate-cta" onClick={onGenerate}>
            <SparkIcon size={12} /> {t('generateAI')}
          </button>
          <p className="hint" style={{ margin: 0 }}>
            {t('overviewGenerateHint')}
          </p>
        </div>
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
              <div className="hint" style={{ marginTop: 6, textAlign: 'center' }} role="status" aria-live="polite">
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
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack} aria-label={t('back')}>
          ←
        </button>
        <button className="btn-primary" onClick={() => onOpenRoute('changes')}>
          {t('openChanges')}
        </button>
      </div>
    </>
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
