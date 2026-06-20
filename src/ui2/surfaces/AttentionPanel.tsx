// The contextual "attention" surface that docks beside the system canvas:
// everything the engine computed that may need a decision — the deviation inbox,
// consolidation suggestions, token health, growth policy, and existing-library
// reconciliation. M4 makes the inbox and suggestions actionable: deviations
// resolve / dismiss / restore in place, and merge suggestions toggle with a live
// dry-run plus an on-demand read-only document-impact estimate. Health, policy,
// and reconciliation stay read-only here.

import type {
  Deviation,
  DeviationAction,
  DeviationInbox,
  HealthReport,
  MergeDocumentImpact,
  MergeDryRun,
  MergeSuggestion,
  PolicyReport,
  ReconciliationReport,
} from '../../shared/types'
import type { Translator } from '../lib/i18n'
import { Badge, Button, IconButton, Row, Section, Toggle } from '../components'
import { CloseIcon } from '../icons'

type Tone = 'danger' | 'warning' | 'info'

function levelTone(level: 'error' | 'warn' | 'info'): Tone {
  return level === 'error' ? 'danger' : level === 'warn' ? 'warning' : 'info'
}

function ratio(covered: number, total: number, pct: number | null): string {
  return `${covered}/${total}${pct === null ? '' : ` · ${pct}%`}`
}

export interface MergeImpactState {
  pending: boolean
  result?: MergeDocumentImpact
}

type ResolveAction = Extract<DeviationAction, 'accept' | 'map' | 'merge'>
const RESOLVE_ACTIONS: ResolveAction[] = ['accept', 'map', 'merge']

interface AttentionProps {
  t: Translator
  health: HealthReport
  policy: PolicyReport
  inbox: DeviationInbox
  recon: ReconciliationReport
  merges: MergeSuggestion[]
  mergeIds: Set<string>
  appliedMergeIds: Set<string>
  dryRuns: Record<string, MergeDryRun>
  impacts: Record<string, MergeImpactState>
  onToggleMerge: (id: string) => void
  onRequestImpact: (id: string) => void
  onResolveDeviation: (item: Deviation, action: ResolveAction) => void
  onDismissDeviation: (item: Deviation) => void
  onRestoreDeviation: (id: string) => void
  onOpenReview: () => void
}

export function AttentionPanel(props: AttentionProps) {
  const { t, health, policy, inbox, recon, merges } = props
  const { mergeIds, appliedMergeIds, dryRuns, impacts, onToggleMerge, onRequestImpact } = props
  const { onResolveDeviation, onDismissDeviation, onRestoreDeviation, onOpenReview } = props

  const dismissedItems = inbox.all.filter((d) => !inbox.visible.some((v) => v.id === d.id))

  return (
    <>
      <Section title={`${t('inboxTitle')} · ${inbox.visible.length}`}>
        {inbox.visible.length === 0 ? (
          <p className="subtle text-sm">{t('noIssues')}</p>
        ) : (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            {inbox.visible.map((d) => (
              <DeviationCard key={d.id} t={t} d={d} onResolve={onResolveDeviation} onDismiss={() => onDismissDeviation(d)} />
            ))}
          </div>
        )}
        {dismissedItems.length > 0 ? (
          <details className="dismissed">
            <summary className="subtle text-xs">{t('dismissedCount', { n: dismissedItems.length })}</summary>
            <div className="stack" style={{ gap: 'var(--sp-1)', marginTop: 'var(--sp-2)' }}>
              {dismissedItems.map((d) => (
                <Row
                  key={d.id}
                  title={<span className="subtle">{d.title}</span>}
                  trailing={
                    <Button size="sm" variant="ghost" onClick={() => onRestoreDeviation(d.id)}>
                      {t('restore')}
                    </Button>
                  }
                />
              ))}
            </div>
          </details>
        ) : null}
      </Section>

      <Section
        title={`${t('mergesTitle')} · ${merges.length}`}
        actions={
          merges.length > 0 ? (
            <Button size="sm" onClick={onOpenReview}>
              {t('mergeReviewOpen')}
            </Button>
          ) : undefined
        }
      >
        {merges.length === 0 ? (
          <p className="subtle text-sm">{t('noSuggestions')}</p>
        ) : (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            {merges.map((m) => (
              <MergeCard
                key={m.id}
                t={t}
                m={m}
                desired={mergeIds.has(m.id)}
                applied={appliedMergeIds.has(m.id)}
                dryRun={dryRuns[m.id]}
                impact={impacts[m.id]}
                onToggle={() => onToggleMerge(m.id)}
                onRequestImpact={() => onRequestImpact(m.id)}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title={t('healthTitle')}>
        <div className="stack" style={{ gap: 'var(--sp-2)' }}>
          <StatLine
            label={t('colorCoverage')}
            value={ratio(health.metrics.colorCoverage.covered, health.metrics.colorCoverage.total, health.metrics.colorCoverage.pct)}
          />
          <StatLine
            label={t('typeCoverage')}
            value={ratio(health.metrics.typeCoverage.covered, health.metrics.typeCoverage.total, health.metrics.typeCoverage.pct)}
          />
          <StatLine label={t('contrastFailures')} value={String(health.metrics.contrastFailureCount)} />
        </div>
        {health.findings.length > 0 ? (
          <div>
            {health.findings.map((f) => (
              <Row key={f.code + f.message} leading={<Badge tone={levelTone(f.level)}>{f.level}</Badge>} title={f.message} />
            ))}
          </div>
        ) : null}
      </Section>

      <Section title={t('policyTitle')}>
        {policy.findings.length === 0 ? (
          <p className="subtle text-sm">{t('policyOk')}</p>
        ) : (
          <div>
            {policy.findings.map((f) => (
              <Row
                key={f.id}
                leading={<Badge tone={f.excepted ? 'info' : levelTone(f.level)}>{f.excepted ? t('exception') : f.level}</Badge>}
                title={f.message}
                meta={f.excepted ? f.exceptionReason : undefined}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title={t('reconTitle')}>
        <div className="cluster">
          {Object.entries(recon.counts).map(([action, count]) => (
            <Badge key={action}>
              {action}: {count}
            </Badge>
          ))}
          {recon.conflicts > 0 ? <Badge tone="warning">{t('reconConflicts', { n: recon.conflicts })}</Badge> : null}
        </div>
      </Section>
    </>
  )
}

function DeviationCard({
  t,
  d,
  onResolve,
  onDismiss,
}: {
  t: Translator
  d: Deviation
  onResolve: (item: Deviation, action: ResolveAction) => void
  onDismiss: () => void
}) {
  const resolveActions = RESOLVE_ACTIONS.filter((a) => d.actions.includes(a))
  return (
    <div className="attn-card">
      <div className="cluster">
        <Badge tone={levelTone(d.level)}>{d.level}</Badge>
        <span className="row__title grow">{d.title}</span>
        {d.actions.includes('ignore') ? (
          <IconButton label={t('dismiss')} onClick={onDismiss}>
            <CloseIcon />
          </IconButton>
        ) : null}
      </div>
      {d.impact || d.detail ? <p className="row__meta">{d.impact || d.detail}</p> : null}
      {resolveActions.length ? (
        <div className="cluster">
          {resolveActions.map((a) => (
            <Button key={a} size="sm" onClick={() => onResolve(d, a)}>
              {t(`deviation_${a}` as Parameters<Translator>[0])}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function MergeCard({
  t,
  m,
  desired,
  applied,
  dryRun,
  impact,
  onToggle,
  onRequestImpact,
}: {
  t: Translator
  m: MergeSuggestion
  desired: boolean
  applied: boolean
  dryRun?: MergeDryRun
  impact?: MergeImpactState
  onToggle: () => void
  onRequestImpact: () => void
}) {
  const blocked = desired && !applied
  const conflict = dryRun?.conflicts[0]?.message
  const changed = impact?.result?.changed
  return (
    <div className="attn-card">
      <div className="cluster">
        <Toggle checked={desired} onChange={onToggle} />
        <span className="row__title grow">{m.rationale}</span>
        {applied ? (
          <Badge tone="success">{t('mergeApplied')}</Badge>
        ) : blocked ? (
          <Badge tone="danger">{t('mergeBlocked')}</Badge>
        ) : (
          <Badge tone={m.tier === 'recommended' ? 'info' : 'warning'}>{m.tier}</Badge>
        )}
      </div>
      <p className="row__meta mono">
        {m.from.join(', ')} → {m.into}
      </p>
      {blocked && conflict ? (
        <p className="row__meta" style={{ color: 'var(--c-danger)' }}>
          {conflict}
        </p>
      ) : null}
      <div className="cluster">
        <Button size="sm" variant="ghost" onClick={onRequestImpact} disabled={impact?.pending}>
          {impact?.pending ? t('impactLoading') : t('impactCheck')}
        </Button>
        {changed ? (
          <span className="text-xs subtle">{t('impactSummary', { colors: changed.rebindColors, text: changed.rebindText })}</span>
        ) : null}
      </div>
    </div>
  )
}

function StatLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="cluster">
      <span className="text-sm muted grow">{label}</span>
      <span className="text-sm mono">{value}</span>
    </div>
  )
}
