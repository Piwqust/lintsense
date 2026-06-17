// The entry screen: pick a scan scope and start. No document is touched here —
// scanning is read-only. Extracted verbatim from the old `Scan` component.

import type { PluginSettings, ScanScope } from '../../shared/types'
import { LayersIcon, ProgressBar, Segmented } from '../components'
import type { Translator } from '../i18n'

export function Start({
  t,
  busy,
  scope,
  selCount,
  settings,
  setScope,
  onScan,
  onCancel,
  progress,
}: {
  t: Translator
  busy: boolean
  scope: ScanScope
  selCount: number
  settings: PluginSettings
  setScope: (s: ScanScope) => void
  onScan: () => void
  onCancel: () => void
  progress: { done: number; total: number } | null
}) {
  const selectionEmpty = scope === 'selection' && selCount === 0
  const hasLastRun = settings.lastColors > 0 || settings.lastType > 0
  return (
    <>
      <div className="body">
        <div className="hero">
          <div className="hero-copy">
            <div className="eyebrow">{t('startEyebrow')}</div>
            <h2>{t('landingTitle')}</h2>
            <p>{t('landingBody')}</p>
          </div>
          <div className="source-panel">
            <div className="source-head">
              <span>{t('scanSource')}</span>
              <LayersIcon size={13} />
            </div>
            <div className="source">
              <Segmented
                value={scope}
                onChange={setScope}
                options={[
                  { label: t('scopePage'), value: 'page' },
                  { label: t('scopeSelection'), value: 'selection' },
                  { label: t('scopeFile'), value: 'file' },
                ]}
              />
              <div className={`count-badge${selectionEmpty ? ' warn' : ''}`}>
                {scope === 'selection'
                  ? selectionEmpty
                    ? t('selectionEmpty')
                    : t('selectionCount', { n: selCount })
                  : scope === 'file'
                    ? t('fileHint')
                    : t('wholePageHint')}
              </div>
            </div>
            {hasLastRun && <div className="last-run">{t('lastRun', { c: settings.lastColors, t: settings.lastType })}</div>}
          </div>
          <div className="trust-row">
            <span>{t('localFirst')}</span>
            <span>{t('noWritesBeforeApply')}</span>
          </div>
          <div className="start-flow">
            <div>
              <span>01</span>
              <b>{t('flowFind')}</b>
              <small>{t('flowFindHint')}</small>
            </div>
            <div>
              <span>02</span>
              <b>{t('flowConsolidate')}</b>
              <small>{t('flowConsolidateHint')}</small>
            </div>
            <div>
              <span>03</span>
              <b>{t('flowApply')}</b>
              <small>{t('flowApplyHint')}</small>
            </div>
          </div>
        </div>
        {busy && (
          <div style={{ marginTop: 4 }}>
            <ProgressBar />
            <div className="hint" style={{ textAlign: 'center', marginTop: 8 }} role="status" aria-live="polite">
              {progress && progress.total > 0 ? t('scanProgress', { done: progress.done, total: progress.total }) : t('scanning')}
            </div>
          </div>
        )}
      </div>
      <div className="footer">
        {busy ? (
          <button className="btn-ghost" onClick={onCancel}>
            {t('cancelScan')}
          </button>
        ) : (
          <button className="btn-primary" disabled={selectionEmpty} onClick={onScan}>
            {t('scan')}
          </button>
        )}
      </div>
    </>
  )
}
