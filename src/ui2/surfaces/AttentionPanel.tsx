// The contextual "attention" surface that docks beside the system canvas:
// everything the engine computed that may need a decision — token health,
// growth policy, the deviation inbox, consolidation suggestions, and existing-
// library reconciliation. Read-only in M3; resolve / dismiss / toggle actions
// land in M4.

import type { DeviationInbox, HealthReport, MergeSuggestion, PolicyReport, ReconciliationReport } from '../../shared/types'
import type { Translator } from '../lib/i18n'
import { Badge, Row, Section } from '../components'

type Tone = 'danger' | 'warning' | 'info'

function levelTone(level: 'error' | 'warn' | 'info'): Tone {
  return level === 'error' ? 'danger' : level === 'warn' ? 'warning' : 'info'
}

function ratio(covered: number, total: number, pct: number | null): string {
  return `${covered}/${total}${pct === null ? '' : ` · ${pct}%`}`
}

interface AttentionProps {
  t: Translator
  health: HealthReport
  policy: PolicyReport
  inbox: DeviationInbox
  recon: ReconciliationReport
  merges: MergeSuggestion[]
}

export function AttentionPanel({ t, health, policy, inbox, recon, merges }: AttentionProps) {
  return (
    <>
      <Section title={t('inboxTitle')}>
        {inbox.visible.length === 0 ? (
          <p className="subtle text-sm">{t('noIssues')}</p>
        ) : (
          <div>
            {inbox.visible.map((d) => (
              <Row key={d.id} leading={<Badge tone={levelTone(d.level)}>{d.level}</Badge>} title={d.title} meta={d.impact || d.detail} />
            ))}
          </div>
        )}
        {inbox.dismissed > 0 ? <p className="subtle text-xs">{t('dismissedCount', { n: inbox.dismissed })}</p> : null}
      </Section>

      <Section title={`${t('mergesTitle')} · ${merges.length}`}>
        {merges.length === 0 ? (
          <p className="subtle text-sm">{t('noSuggestions')}</p>
        ) : (
          <div>
            {merges.map((m) => (
              <Row
                key={m.id}
                leading={<Badge tone={m.tier === 'recommended' ? 'info' : 'warning'}>{m.tier}</Badge>}
                title={m.rationale}
                meta={`${m.from.join(', ')} → ${m.into}`}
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

function StatLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="cluster">
      <span className="text-sm muted grow">{label}</span>
      <span className="text-sm mono">{value}</span>
    </div>
  )
}
