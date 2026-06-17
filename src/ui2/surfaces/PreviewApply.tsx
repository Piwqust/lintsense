// Preview-before-apply + Apply drawer (M5). Shows the read-only document impact
// (paints / text / styles that would change), blocks Apply on any naming
// validation issue, runs the write with live progress, then reports the result
// (and the optional dev VerifySnapshot). Once a draft fingerprint is applied it
// is sealed: Apply is disabled until the curation changes the draft again.

import type { ApplyProgress, ApplyResult, PreviewResult, VerifySnapshot } from '../../shared/types'
import type { NameIssue } from '../../core/validate'
import type { Translator } from '../lib/i18n'
import { Badge, Banner, Button, Drawer, Progress, Section, Spinner } from '../components'

interface PreviewApplyProps {
  t: Translator
  preview: PreviewResult | null
  previewing: boolean
  issues: NameIssue[]
  applying: boolean
  progress: ApplyProgress | null
  result: ApplyResult | null
  verify: VerifySnapshot | null
  sealed: boolean
  devMode: boolean
  onApply: () => void
  onClose: () => void
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="cluster">
      <span className="text-sm muted grow">{label}</span>
      <span className="text-sm mono">{value}</span>
    </div>
  )
}

export function PreviewApply(props: PreviewApplyProps) {
  const { t, preview, previewing, issues, applying, progress, result, verify, sealed, devMode, onApply, onClose } = props
  const blocked = issues.length > 0
  const canApply = !blocked && !applying && !sealed

  return (
    <Drawer
      title={t('previewTitle')}
      onClose={onClose}
      footer={
        result ? (
          <Button variant="primary" onClick={onClose}>
            {t('done')}
          </Button>
        ) : (
          <Button variant="primary" onClick={onApply} disabled={!canApply}>
            {sealed ? t('applied') : applying ? t('applying') : t('apply')}
          </Button>
        )
      }
    >
      {blocked ? (
        <Banner tone="warning" role="alert">
          {t('applyBlocked', { n: issues.length })}
          <ul className="issue-list">
            {issues.slice(0, 8).map((i) => (
              <li key={`${i.scope}-${i.index}-${i.kind}`}>
                {i.scope} #{i.index + 1} · {i.kind}
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}

      <Section title={t('previewImpact')}>
        {previewing ? (
          <span className="cluster">
            <Spinner />
            <span className="muted text-sm">{t('previewLoading')}</span>
          </span>
        ) : preview ? (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            <Stat label={t('previewColors')} value={preview.rebindColors} />
            <Stat label={t('previewText')} value={preview.rebindText} />
            <Stat label={t('previewStyles')} value={preview.styles} />
          </div>
        ) : (
          <p className="subtle text-sm">{t('previewEmpty')}</p>
        )}
      </Section>

      {applying ? (
        <Section title={t('applying')}>
          <Progress
            done={progress?.done ?? 0}
            total={progress?.total ?? 0}
            label={
              progress
                ? t(progress.phase === 'tokens' ? 'applyTokens' : 'applyRebind', { done: progress.done, total: progress.total })
                : t('applying')
            }
          />
        </Section>
      ) : null}

      {result ? (
        <Section title={t('applyResult')}>
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            <Stat label={t('resultVariables')} value={result.variables} />
            <Stat label={t('resultTextStyles')} value={result.textStyles} />
            <Stat label={t('resultModes')} value={result.modes} />
            <Stat label={t('resultBoundColors')} value={result.boundColors} />
            <Stat label={t('resultBoundText')} value={result.boundText} />
            {result.deprecatedManaged > 0 ? <Stat label={t('resultDeprecated')} value={result.deprecatedManaged} /> : null}
          </div>
          {result.errors.length > 0 ? (
            <Banner tone="danger" role="alert">
              {result.errors.slice(0, 5).join(' · ')}
            </Banner>
          ) : null}
          {devMode && verify ? (
            <p className="subtle text-xs">
              {t('verifySummary', {
                collections: verify.collections.length,
                variables: verify.variables.length,
                mismatches: verify.valueMismatches.length,
              })}
              {verify.valueMismatches.length > 0 ? <Badge tone="danger">{t('verifyMismatch')}</Badge> : null}
            </p>
          ) : null}
        </Section>
      ) : null}

      {sealed && !result ? <p className="subtle text-sm">{t('sealedHint')}</p> : null}
    </Drawer>
  )
}
