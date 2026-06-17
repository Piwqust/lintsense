// Shared building blocks used by more than one workspace screen: the route
// header, the system-health panel, and the merge-suggestion list. These were
// lifted out of the old monolithic `Refine` so each screen file can stay
// presentational. Overview-only panels (policy/continuous/reconciliation) live
// with their screen; anything reused across screens lives here.

import { useEffect, useState } from 'react'
import { HEALTH_FINDING_LEVELS } from '../../core/audit'
import { applyMerge, fingerprintSystem, replayMergeSuggestions } from '../../core/merge'
import type {
  DesignSystem,
  HealthRatio,
  HealthReport,
  MergeDocumentImpact,
  MergeDryRun,
  MergeSuggestion,
  NamingConsistencyMetric,
} from '../../shared/types'
import { Section } from '../components'
import type { StringKey, Translator } from '../i18n'
import type { WorkspaceRoute } from '../state/workspace'

const SAMPLE = 'The quick brown fox'

export const MANAGER_ROUTES: WorkspaceRoute[] = ['overview', 'inbox', 'library', 'changes']
export const MANAGER_ROUTE_LABELS: Record<WorkspaceRoute, StringKey> = {
  overview: 'routeOverview',
  inbox: 'routeInbox',
  library: 'routeLibrary',
  changes: 'routeChanges',
}

/** A pending/resolved document-impact dry run for one merge suggestion. */
export interface MergeImpactView {
  key: string
  pending: boolean
  result?: MergeDocumentImpact
}

export function RouteIntro({ t, route }: { t: Translator; route: WorkspaceRoute }) {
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

export function healthRatioText(t: Translator, metric: HealthRatio | NamingConsistencyMetric): string {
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

export function HealthPanel(props: { t: Translator; report: HealthReport; placement: 'refine' | 'done' }) {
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

/** Tiered panel of the AI/heuristic same-purpose merge suggestions. Recommended
 *  ones default on, optional off; each is reversible (untoggling re-derives). */
export function SuggestionPanel(props: {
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
