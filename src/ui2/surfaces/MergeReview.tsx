// The dedicated Merge Review page (M9) — a full-surface view that takes over the
// main area. The AI curates the engine's consolidation suggestions by default
// (auto with a provider key, one-click copy-paste otherwise); every decision is
// shown as a pre-checked box with the AI's rationale + confidence that the human
// can override. A secondary section resolves ambiguous semantic roles the same
// way. "Apply selection" commits the chosen merges (a reversible overlay) and
// returns to the system. The AI only ever pre-selects — it never writes to the
// document; that still flows through Preview & Apply.

import { useMemo, useState } from 'react'
import { PROVIDER_CAPABILITIES, type LiveProvider } from '../../core/ai'
import type { AiMergeDecision, AiMergePlan } from '../../core/aiMerge'
import { buildAiMergePrompt, parseAiMergeResponse } from '../../core/aiMerge'
import type { AiReviewDecision, AiReviewPlan } from '../../core/aiReview'
import { buildAiReviewPrompt, parseAiReviewResponse } from '../../core/aiReview'
import type { MergeDryRun, MergeSuggestion } from '../../shared/types'
import { keyFor, type SessionCredentials } from '../lib/aiClient'
import { copyText } from '../lib/clipboard'
import type { Translator } from '../lib/i18n'
import { Badge, Banner, Button, Field, Section, Spinner, Textarea, TextInput, Toggle } from '../components'

interface MergeReviewProps {
  t: Translator
  merges: MergeSuggestion[]
  mergeIds: Set<string>
  appliedMergeIds: Set<string>
  dryRuns: Record<string, MergeDryRun>
  plan: AiMergePlan
  decisionsById: Record<string, AiMergeDecision>
  rolePlan: AiReviewPlan
  // AI orchestration (transport lives in App; these reflect/trigger it)
  isPaste: boolean
  liveProvider: LiveProvider
  credentials: SessionCredentials
  setCredential: (provider: LiveProvider, value: string) => void
  aiBusy: boolean
  aiError: string | null
  autoRan: boolean
  onRunAi: () => void
  onApplyMergeDecisions: (decisions: AiMergeDecision[]) => void
  rolesBusy: boolean
  rolesError: string | null
  onRunRolesAi: () => void
  onApplyRoleDecisions: (decisions: AiReviewDecision[]) => void
  // merge selection
  onToggleMerge: (id: string) => void
  onSelectAll: () => void
  onReset: () => void
  // navigation
  onApplySelection: () => void
  onClose: () => void
}

export function MergeReview(props: MergeReviewProps) {
  const { t, merges, mergeIds, appliedMergeIds, dryRuns, plan, decisionsById, rolePlan } = props
  const { isPaste, liveProvider, credentials, setCredential, aiBusy, aiError, autoRan, onRunAi, onApplyMergeDecisions } = props
  const { rolesBusy, rolesError, onRunRolesAi, onApplyRoleDecisions } = props
  const { onToggleMerge, onSelectAll, onReset, onApplySelection, onClose } = props

  // Every foldable suggestion is a reviewable row — including any beyond the AI
  // payload cap (those simply render without an AI decision badge and stay
  // manually toggleable, so nothing foldable is ever hidden from review).
  const applicable = useMemo(() => merges.filter((m) => !plan.blockedIds.includes(m.id)), [merges, plan])
  const blocked = useMemo(() => merges.filter((m) => plan.blockedIds.includes(m.id)), [merges, plan])
  const selectedCount = applicable.filter((m) => mergeIds.has(m.id)).length

  return (
    <div className="page">
      <div className="page__head">
        <Button variant="ghost" onClick={onClose}>
          ← {t('mergeBack')}
        </Button>
        <span className="page__title">{t('mergeReviewTitle')}</span>
        <span className="grow" />
        <Button variant="primary" onClick={onApplySelection}>
          {t('mergeApplySelection')}
        </Button>
      </div>

      <div className="page__body">
        <p className="subtle text-sm">{t('aiBuildHint')}</p>
        {!isPaste && PROVIDER_CAPABILITIES[liveProvider].credential !== 'none' ? (
          <Field label={t('aiCredential')} hint={t('aiCredentialHint')}>
            <TextInput
              type="password"
              value={keyFor(liveProvider, credentials)}
              placeholder={
                PROVIDER_CAPABILITIES[liveProvider].credential === 'required' ? t('aiCredentialRequired') : t('aiCredentialOptional')
              }
              onChange={(e) => setCredential(liveProvider, e.target.value)}
            />
          </Field>
        ) : null}

        <Section
          title={t('mergeSectionMerges')}
          actions={
            <span className="cluster">
              <Badge tone={selectedCount ? 'info' : 'neutral'}>{t('mergeSelectedCount', { n: selectedCount })}</Badge>
              <Button size="sm" variant="ghost" onClick={onSelectAll}>
                {t('mergeSelectAll')}
              </Button>
              <Button size="sm" variant="ghost" onClick={onReset}>
                {t('mergeReset')}
              </Button>
            </span>
          }
        >
          {applicable.length === 0 ? (
            <p className="subtle text-sm">{t('mergeNoneApplicable')}</p>
          ) : (
            <>
              <div className="cluster" style={{ justifyContent: 'space-between' }}>
                <span className="text-sm muted">{t('mergeSummary', { applied: selectedCount, total: applicable.length })}</span>
              </div>
              {autoRan ? <p className="subtle text-xs">{t('mergeAutoNote')}</p> : null}

              <AiMergeControls
                t={t}
                isPaste={isPaste}
                plan={plan}
                busy={aiBusy}
                error={aiError}
                pending={plan.pendingItems.length}
                onRunAi={onRunAi}
                onApply={onApplyMergeDecisions}
              />

              <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                {applicable.map((m) => (
                  <MergeRow
                    key={m.id}
                    t={t}
                    m={m}
                    checked={mergeIds.has(m.id)}
                    applied={appliedMergeIds.has(m.id)}
                    decision={decisionsById[m.id]}
                    onToggle={() => onToggleMerge(m.id)}
                  />
                ))}
              </div>
            </>
          )}

          {blocked.length > 0 ? (
            <details className="dismissed">
              <summary className="subtle text-xs">{t('mergeBlockedTitle', { n: blocked.length })}</summary>
              <div className="stack" style={{ gap: 'var(--sp-1)', marginTop: 'var(--sp-2)' }}>
                {blocked.map((m) => (
                  <div key={m.id} className="attn-card">
                    <p className="row__meta mono">
                      {m.from.join(', ')} → {m.into}
                    </p>
                    <p className="row__meta" style={{ color: 'var(--c-danger)' }}>
                      {dryRuns[m.id]?.conflicts[0]?.message ?? m.rationale}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </Section>

        {rolePlan.allItems.length > 0 ? (
          <Section title={`${t('mergeSectionRoles')} · ${rolePlan.pendingItems.length}`}>
            <p className="subtle text-sm">{t('aiReviewHint')}</p>
            <AiRolesControls
              t={t}
              isPaste={isPaste}
              plan={rolePlan}
              busy={rolesBusy}
              error={rolesError}
              onRunAi={onRunRolesAi}
              onApply={onApplyRoleDecisions}
            />
          </Section>
        ) : null}
      </div>
    </div>
  )
}

function MergeRow({
  t,
  m,
  checked,
  applied,
  decision,
  onToggle,
}: {
  t: Translator
  m: MergeSuggestion
  checked: boolean
  applied: boolean
  decision?: AiMergeDecision
  onToggle: () => void
}) {
  const blocked = checked && !applied
  return (
    <div className="attn-card">
      <div className="cluster">
        <Toggle checked={checked} onChange={onToggle} />
        <span className="row__title grow">{m.rationale}</span>
        {applied ? (
          <Badge tone="success">{t('mergeApplied')}</Badge>
        ) : blocked ? (
          <Badge tone="danger">{t('mergeBlocked')}</Badge>
        ) : (
          <Badge tone={m.tier === 'recommended' ? 'info' : 'warning'}>
            {m.tier === 'recommended' ? t('mergeRecommended') : t('mergeOptional')}
          </Badge>
        )}
      </div>
      <p className="row__meta mono">
        {m.from.join(', ')} → {m.into}
      </p>
      {decision ? (
        <div className="cluster">
          <Badge tone={decision.apply ? 'accent' : 'neutral'}>{decision.apply ? t('mergeAiFold') : t('mergeAiKeep')}</Badge>
          <span className="text-xs subtle">{t('mergeConfidence', { pct: Math.round(decision.confidence * 100) })}</span>
          <span className="text-xs subtle mono">{decision.reasonCode}</span>
        </div>
      ) : null}
    </div>
  )
}

function AiMergeControls({
  t,
  isPaste,
  plan,
  busy,
  error,
  pending,
  onRunAi,
  onApply,
}: {
  t: Translator
  isPaste: boolean
  plan: AiMergePlan
  busy: boolean
  error: string | null
  pending: number
  onRunAi: () => void
  onApply: (decisions: AiMergeDecision[]) => void
}) {
  const prompt = useMemo(() => buildAiMergePrompt(plan), [plan])
  const [response, setResponse] = useState('')
  const [copied, setCopied] = useState(false)
  const parsed = useMemo(() => (response.trim() ? parseAiMergeResponse(response, plan) : null), [response, plan])

  if (isPaste) {
    return (
      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
        <div className="cluster">
          <Button
            size="sm"
            disabled={pending === 0}
            onClick={() => {
              copyText(prompt)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1400)
            }}
          >
            {copied ? t('copied') : t('mergeCopyPrompt')}
          </Button>
        </div>
        {pending > 0 ? (
          <Field label={t('aiResponse')}>
            <Textarea rows={4} value={response} placeholder={t('aiPasteHere')} onChange={(e) => setResponse(e.target.value)} />
          </Field>
        ) : null}
        {parsed && parsed.ok ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              onApply(parsed.decisions)
              setResponse('')
            }}
          >
            {t('mergeAiApplied', { n: parsed.decisions.length })}
          </Button>
        ) : parsed && !parsed.ok ? (
          <Banner tone="danger" role="alert">
            {parsed.errors.slice(0, 3).join('; ')}
          </Banner>
        ) : null}
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: 'var(--sp-2)' }}>
      {error ? (
        <Banner tone="danger" role="alert">
          {error}
        </Banner>
      ) : null}
      <Button size="sm" variant="primary" onClick={onRunAi} disabled={busy || pending === 0}>
        {busy ? (
          <>
            <Spinner /> {t('mergeRunningAi')}
          </>
        ) : (
          t('mergeRunAi')
        )}
      </Button>
    </div>
  )
}

function AiRolesControls({
  t,
  isPaste,
  plan,
  busy,
  error,
  onRunAi,
  onApply,
}: {
  t: Translator
  isPaste: boolean
  plan: AiReviewPlan
  busy: boolean
  error: string | null
  onRunAi: () => void
  onApply: (decisions: AiReviewDecision[]) => void
}) {
  const prompt = useMemo(() => buildAiReviewPrompt(plan), [plan])
  const [response, setResponse] = useState('')
  const [copied, setCopied] = useState(false)
  const parsed = useMemo(() => (response.trim() ? parseAiReviewResponse(response, plan) : null), [response, plan])

  if (plan.pendingItems.length === 0) {
    return <p className="subtle text-sm">{t('aiReviewNone')}</p>
  }

  if (isPaste) {
    return (
      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
        <Button
          size="sm"
          onClick={() => {
            copyText(prompt)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1400)
          }}
        >
          {copied ? t('copied') : t('aiReviewCopy')}
        </Button>
        <Field label={t('aiResponse')}>
          <Textarea rows={4} value={response} placeholder={t('aiPasteHere')} onChange={(e) => setResponse(e.target.value)} />
        </Field>
        {parsed && parsed.ok ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              onApply(parsed.decisions)
              setResponse('')
            }}
          >
            {t('aiReviewApply', { n: parsed.decisions.length })}
          </Button>
        ) : parsed && !parsed.ok ? (
          <Banner tone="danger" role="alert">
            {parsed.errors.slice(0, 3).join('; ')}
          </Banner>
        ) : null}
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: 'var(--sp-2)' }}>
      {error ? (
        <Banner tone="danger" role="alert">
          {error}
        </Banner>
      ) : null}
      <Button size="sm" variant="primary" onClick={onRunAi} disabled={busy}>
        {busy ? (
          <>
            <Spinner /> {t('mergeRunningAi')}
          </>
        ) : (
          t('aiReviewRun')
        )}
      </Button>
    </div>
  )
}
