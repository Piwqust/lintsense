// Maintenance drawer (M7): local snapshots (save / load-into-baseline / delete),
// drift since the newest snapshot (buildContinuousManagerReport), the safe
// legacy-typography cleanup (preview → confirm → run), and DTCG export. All
// document reads/writes go through the message contract; the diff/report/export
// math is pure core.

import { useMemo, useState } from 'react'
import { buildContinuousManagerReport } from '../../core/continuous'
import { toDTCG } from '../../core/export'
import type {
  DesignSystem,
  Inventory,
  LegacyTypographyCleanupPreview,
  LegacyTypographyCleanupResult,
  PluginSettings,
  SnapshotHistory,
} from '../../shared/types'
import { copyText } from '../lib/clipboard'
import type { Translator } from '../lib/i18n'
import { Badge, Banner, Button, Drawer, Row, Section, Spinner } from '../components'

interface MaintenanceProps {
  t: Translator
  settings: PluginSettings
  system: DesignSystem
  inventory: Inventory
  history: SnapshotHistory | null
  snapshotError: string | null
  cleanupPreview: LegacyTypographyCleanupPreview | null
  cleanupResult: LegacyTypographyCleanupResult | null
  onSaveSnapshot: () => void
  onDeleteSnapshot: (id: string) => void
  onPreviewCleanup: () => void
  onRunCleanup: (ids: string[]) => void
  onClose: () => void
}

export function MaintenancePanel(props: MaintenanceProps) {
  const { t, settings, system, inventory, history, snapshotError, cleanupPreview, cleanupResult } = props
  const { onSaveSnapshot, onDeleteSnapshot, onPreviewCleanup, onRunCleanup, onClose } = props
  const [exported, setExported] = useState(false)

  const baseline = history?.snapshots[0]
  const drift = useMemo(
    () => buildContinuousManagerReport(system, inventory, baseline, settings.policy),
    [system, inventory, baseline, settings.policy],
  )

  const trendLabel = (n: number) => (n > 0 ? `+${n}` : String(n))

  return (
    <Drawer title={t('maintTitle')} onClose={onClose} footer={<Button onClick={onClose}>{t('done')}</Button>}>
      {snapshotError ? (
        <Banner tone="danger" role="alert">
          {snapshotError}
        </Banner>
      ) : null}

      <Section
        title={t('snapTitle')}
        actions={
          <Button size="sm" onClick={onSaveSnapshot}>
            {t('snapSave')}
          </Button>
        }
      >
        {!history ? (
          <span className="cluster">
            <Spinner />
            <span className="muted text-sm">{t('loading')}</span>
          </span>
        ) : history.snapshots.length === 0 ? (
          <p className="subtle text-sm">{t('snapEmpty')}</p>
        ) : (
          <div>
            {history.snapshots.map((s) => (
              <Row
                key={s.id}
                title={new Date(s.createdAt).toLocaleString()}
                meta={t('snapCounts', {
                  c: s.system.colorPrimitives.length,
                  r: s.system.semanticColors.length,
                  x: s.system.textTokens.length,
                })}
                trailing={
                  <Button size="sm" variant="ghost" onClick={() => onDeleteSnapshot(s.id)}>
                    {t('snapDelete')}
                  </Button>
                }
              />
            ))}
          </div>
        )}
      </Section>

      <Section title={t('driftTitle')}>
        {drift.baseline === 'none' ? (
          <p className="subtle text-sm">{t('driftNoBaseline')}</p>
        ) : drift.unchanged ? (
          <Badge tone="success">{t('driftUnchanged')}</Badge>
        ) : (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            <div className="cluster">
              {drift.newColorFingerprints.length ? (
                <Badge tone="warning">{t('driftNewColors', { n: drift.newColorFingerprints.length })}</Badge>
              ) : null}
              {drift.newTextFingerprints.length ? (
                <Badge tone="warning">{t('driftNewText', { n: drift.newTextFingerprints.length })}</Badge>
              ) : null}
            </div>
            <p className="text-xs subtle mono">
              {t('driftTrend', {
                c: trendLabel(drift.tokenTrend.colorPrimitives),
                r: trendLabel(drift.tokenTrend.semanticRoles),
                x: trendLabel(drift.tokenTrend.textStyles),
              })}
            </p>
          </div>
        )}
      </Section>

      <Section title={t('cleanupTitle')}>
        <p className="subtle text-xs">{t('cleanupHint')}</p>
        {cleanupResult ? (
          <Banner tone={cleanupResult.errors.length ? 'danger' : 'info'}>
            {t('cleanupDone', { removed: cleanupResult.removed, skipped: cleanupResult.skipped })}
          </Banner>
        ) : null}
        {!cleanupPreview ? (
          <Button size="sm" onClick={onPreviewCleanup}>
            {t('cleanupPreview')}
          </Button>
        ) : cleanupPreview.candidates.length === 0 ? (
          <p className="subtle text-sm">{t('cleanupNone')}</p>
        ) : (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            <div>
              {cleanupPreview.candidates.map((c) => (
                <Row key={c.id} title={c.name} meta={c.collection} />
              ))}
            </div>
            <Button variant="danger" size="sm" onClick={() => onRunCleanup(cleanupPreview.candidates.map((c) => c.id))}>
              {t('cleanupRun', { n: cleanupPreview.candidates.length })}
            </Button>
          </div>
        )}
      </Section>

      <Section title={t('exportTitle')}>
        <p className="subtle text-xs">{t('exportHint')}</p>
        <Button
          size="sm"
          onClick={() => {
            copyText(toDTCG(system))
            setExported(true)
            window.setTimeout(() => setExported(false), 1400)
          }}
        >
          {exported ? t('copied') : t('exportDtcg')}
        </Button>
      </Section>
    </Drawer>
  )
}
