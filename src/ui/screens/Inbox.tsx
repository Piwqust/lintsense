// The Inbox screen: evidence-first triage of unresolved deviations and policy
// exceptions, plus the compact semantic AI review. Both panels were lifted out
// of the old monolithic `Refine` inbox branch. The reports derive from the same
// finalSystem + inventory + settings the rest of the workspace uses, so the nav
// badge count and this list always agree.

import { useMemo, useState } from 'react'
import {
  buildAiReviewPlan,
  buildAiReviewPrompt,
  cacheAiReviewDecisions,
  parseAiReviewResponse,
  type AiReviewDecision,
  type AiReviewPlan,
} from '../../core/aiReview'
import { buildDeviationInbox, dismissDeviation } from '../../core/deviations'
import type { RenameMaps } from '../../core/overlay'
import { addPolicyException, evaluateTokenPolicy } from '../../core/policy'
import type { DesignSystem, Deviation, DeviationAction, DeviationInbox, Inventory, PluginSettings } from '../../shared/types'
import { generateText, type SessionCredentials } from '../aiClient'
import { copyText } from '../clipboard'
import { Field } from '../components'
import type { Translator } from '../i18n'
import type { WorkspaceRoute } from '../state/workspace'
import { RouteIntro } from './common'

export function Inbox(props: {
  t: Translator
  finalSystem: DesignSystem // exact system used by preview/export/apply (deviation + policy inputs)
  inventory: Inventory
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  credentials: SessionCredentials
  renames: RenameMaps
  onResolveDeviation: (item: Deviation, action: Extract<DeviationAction, 'accept' | 'map' | 'merge'>) => void
  onRename: (scope: keyof RenameMaps, key: string, value: string) => void
  onReview: (target: Deviation['target']) => void
  onOpenRoute: (route: WorkspaceRoute) => void
  onBack: () => void
}) {
  const { t, finalSystem, inventory, settings, set, credentials, renames, onResolveDeviation, onRename, onReview, onOpenRoute, onBack } =
    props
  const policyReport = useMemo(() => evaluateTokenPolicy(finalSystem, settings.policy), [finalSystem, settings.policy])
  const deviationInbox = useMemo(
    () => buildDeviationInbox(finalSystem, inventory, settings.deviationResolutions, policyReport),
    [finalSystem, inventory, settings.deviationResolutions, policyReport],
  )
  const aiReviewPlan = useMemo(
    () => buildAiReviewPlan(finalSystem, inventory, settings.policy, settings.aiReviewCache),
    [finalSystem, inventory, settings.policy, settings.aiReviewCache],
  )
  // Map a current (possibly renamed) semantic name back to its canonical name so
  // an AI-suggested rename stacks on the same overlay key the user edits.
  const canonicalName = (scope: keyof RenameMaps, current: string) =>
    Object.entries(renames[scope]).find(([, renamed]) => renamed === current)?.[0] ?? current

  return (
    <>
      <div className="body">
        <RouteIntro t={t} route="inbox" />
        <DeviationInboxPanel
          t={t}
          inbox={deviationInbox}
          onOpen={(target) => {
            if (target === 'colors' || target === 'type' || target === 'semantic') onReview(target)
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
