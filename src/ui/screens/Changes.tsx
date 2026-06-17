// The Changes screen: the Apply boundary. Before Apply it shows the staged write
// plan (Plan | History subviews), the Apply controls, validation blockers, DTCG
// export, and legacy-typography cleanup. After Apply it seals into the result
// summary (counts, health, skipped/errors, dev report) with snapshot history.
// Consolidates the old Refine `changes` branch and the `Done` screen.

import { useEffect, useMemo, useState } from 'react'
import { auditHealth } from '../../core/audit'
import { toDTCG } from '../../core/export'
import { diffSnapshots } from '../../core/snapshot'
import { validateSystem } from '../../core/validate'
import type {
  ApplyProgress,
  ApplyResult,
  DesignSystem,
  Inventory,
  LegacyTypographyCleanupPreview,
  LegacyTypographyCleanupResult,
  PluginSettings,
  PreviewResult,
  SnapshotDomain,
  SnapshotHistory,
  SnapshotOperation,
  SnapshotStorageErrorCode,
  VerifySnapshot,
} from '../../shared/types'
import { copyText } from '../clipboard'
import type { DraftChangeSet } from '../model/changeSet'
import { CheckIcon, CopyIcon, ProgressBar, Section, Segmented, Toggle } from '../components'
import type { Locale, StringKey, Translator } from '../i18n'
import { redactSettings } from '../settings'
import type { WorkspaceRoute } from '../state/workspace'
import { HealthPanel, RouteIntro } from './common'

type ChangesTab = 'plan' | 'history'

export function Changes(props: {
  t: Translator
  system: DesignSystem // displaySystem — drives the staged mode-count summary
  finalSystem: DesignSystem // exact system written by Apply / exported / audited
  inventory: Inventory | null
  result: ApplyResult | null
  verify: VerifySnapshot | null
  applied: boolean
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  preview: PreviewResult | null
  busy: boolean
  applyProgress: ApplyProgress | null
  draftChangeSet: DraftChangeSet
  snapshotHistory: SnapshotHistory | null
  snapshotPending: SnapshotOperation | null
  snapshotError: SnapshotStorageErrorCode | null
  cleanupPreview: LegacyTypographyCleanupPreview | null
  cleanupResult: LegacyTypographyCleanupResult | null
  cleanupPending: boolean
  onPreviewCleanup: () => void
  onApplyCleanup: (ids: string[]) => void
  onLoadSnapshots: () => void
  onSaveSnapshot: () => void
  onDeleteSnapshot: (id: string) => void
  onReveal: () => void
  onApply: () => void
  onReset: () => void
  onOpenRoute: (route: WorkspaceRoute) => void
}) {
  const {
    t,
    system,
    finalSystem,
    inventory,
    result,
    verify,
    applied,
    settings,
    set,
    preview,
    busy,
    applyProgress,
    draftChangeSet,
    snapshotHistory,
    snapshotPending,
    snapshotError,
    cleanupPreview,
    cleanupResult,
    cleanupPending,
    onPreviewCleanup,
    onApplyCleanup,
    onLoadSnapshots,
    onSaveSnapshot,
    onDeleteSnapshot,
    onReveal,
    onApply,
    onReset,
    onOpenRoute,
  } = props
  const [changesTab, setChangesTab] = useState<ChangesTab>('plan')
  const hasDark = (system.modes?.length ?? 1) > 1
  // Validate the FINAL (merged + renamed) names — that's what Apply will write.
  const issues = useMemo(() => validateSystem(finalSystem), [finalSystem])

  if (applied && result) {
    return (
      <Applied
        t={t}
        result={result}
        system={finalSystem}
        inventory={inventory}
        verify={verify}
        settings={settings}
        snapshotHistory={snapshotHistory}
        snapshotPending={snapshotPending}
        snapshotError={snapshotError}
        onLoadSnapshots={onLoadSnapshots}
        onSaveSnapshot={onSaveSnapshot}
        onDeleteSnapshot={onDeleteSnapshot}
        onReveal={onReveal}
        onReset={onReset}
        onOpenRoute={onOpenRoute}
      />
    )
  }

  return (
    <>
      <div className="body">
        <RouteIntro t={t} route="changes" />
        <Segmented
          value={changesTab}
          onChange={setChangesTab}
          options={[
            { label: t('changesPlanTab'), value: 'plan' },
            { label: t('changesHistoryTab'), value: 'history' },
          ]}
        />
        <div style={{ height: 12 }} />
        {changesTab === 'plan' && (
          <>
            <ChangePlanPanel t={t} changeSet={draftChangeSet} />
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
            <div className="apply-zone">
              <Section>{t('applyTitle')}</Section>
              {system.semanticColors.length > 0 && (
                <div className="row" style={{ marginBottom: 8 }}>
                  <span className="row-label">{t('themeLabel')}</span>
                  <Segmented
                    value={settings.themeMode}
                    onChange={(v) => set('themeMode', v)}
                    options={[
                      { label: t('themeSingle'), value: 'single' },
                      { label: t('themeLightDark'), value: 'light-dark' },
                    ]}
                  />
                </div>
              )}
              <div className="row" style={{ marginBottom: 2 }}>
                <span className="row-label">{t('hidePrimitivesLabel')}</span>
                <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('hidePrimitivesLabel')} />
              </div>
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="row-label">{t('applyToLayers')}</span>
                <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('applyToLayers')} />
              </div>
              <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
                <span className="k">{t('willCreate')}</span>
                <span className="v">
                  {t('createCounts', {
                    v: finalSystem.colorPrimitives.length,
                    s: finalSystem.semanticColors.length,
                    x: finalSystem.textTokens.length,
                  })}
                </span>
              </div>
              {hasDark && (
                <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
                  <span className="k">{t('themeLabel')}</span>
                  <span className="v">{t('modesTwo')}</span>
                </div>
              )}
              {settings.rebindLayers && (
                <div className="stat" style={{ borderBottom: 'none', padding: '2px 0' }}>
                  <span className="k">{t('willRebind')}</span>
                  <span className="v">
                    {preview ? t('rebindCounts', { c: preview.rebindColors, t: preview.rebindText, s: preview.styles }) : '…'}
                  </span>
                </div>
              )}
              {issues.length > 0 && (
                <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
                  {issues.slice(0, 4).map((iss, k) => (
                    <div key={k}>
                      · {iss.scope} #{iss.index + 1}: {iss.kind}
                    </div>
                  ))}
                  {issues.length > 4 && <div className="hint">+{issues.length - 4} more</div>}
                </div>
              )}
            </div>
          </>
        )}
        {changesTab === 'history' && (
          <VersionsPanel
            t={t}
            locale={settings.locale}
            history={snapshotHistory}
            pending={snapshotPending}
            error={snapshotError}
            onLoad={onLoadSnapshots}
            onSave={onSaveSnapshot}
            onDelete={onDeleteSnapshot}
          />
        )}
        {changesTab === 'plan' && (
          <LegacyCleanupPanel
            t={t}
            preview={cleanupPreview}
            result={cleanupResult}
            pending={cleanupPending}
            onPreview={onPreviewCleanup}
            onApply={onApplyCleanup}
          />
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onReset} aria-label={t('back')}>
          ←
        </button>
        <button className="btn" onClick={() => copyText(toDTCG(finalSystem))}>
          {t('exportDtcg')}
        </button>
        <button
          className="btn-primary"
          disabled={busy || issues.length > 0}
          onClick={onApply}
          title={issues.length > 0 ? t('fixIssues', { n: issues.length }) : undefined}
        >
          {busy ? t('applying') : t('apply')}
        </button>
      </div>
    </>
  )
}

// --- sealed post-Apply result (was the `Done` screen) -----------------------

function Applied(props: {
  t: Translator
  result: ApplyResult
  system: DesignSystem
  inventory: Inventory | null
  verify: VerifySnapshot | null
  settings: PluginSettings
  snapshotHistory: SnapshotHistory | null
  snapshotPending: SnapshotOperation | null
  snapshotError: SnapshotStorageErrorCode | null
  onLoadSnapshots: () => void
  onSaveSnapshot: () => void
  onDeleteSnapshot: (id: string) => void
  onReveal: () => void
  onReset: () => void
  onOpenRoute: (route: WorkspaceRoute) => void
}) {
  const {
    t,
    result,
    system,
    inventory,
    verify,
    settings,
    snapshotHistory,
    snapshotPending,
    snapshotError,
    onLoadSnapshots,
    onSaveSnapshot,
    onDeleteSnapshot,
    onReveal,
    onReset,
    onOpenRoute,
  } = props
  const devMode = settings.devMode
  const health = useMemo(() => (system ? auditHealth(system, inventory ?? undefined) : null), [system, inventory])
  // Dev mode: the same pure health findings plus an assembled JSON report to
  // hand to a developer for an independent double-check of the applied result.
  const findings = useMemo(() => health?.findings ?? [], [health])
  const report = useMemo(
    () => ({
      meta: { plugin: 'LintSense', version: '2.0.0', kind: 'apply-report' },
      settings: redactSettings(settings),
      inventory,
      system,
      apply: result,
      verify,
      audit: findings,
      health: health?.metrics ?? null,
    }),
    [settings, inventory, system, result, verify, findings, health?.metrics],
  )
  const errorCount = findings.filter((f) => f.level === 'error').length
  const warnCount = findings.filter((f) => f.level === 'warn').length
  const verifyClean = !verify || (verify.valueMismatches.length === 0 && verify.rebind.unboundMatchable === 0)
  const reportClean = findings.length === 0 && verifyClean
  return (
    <>
      <div className="body">
        <div className="center">
          <div className="big-check">
            <CheckIcon size={26} />
          </div>
          <div className="done-title">{t('doneTitle')}</div>
        </div>

        <div className="preflight">
          <div className="stat">
            <span className="k">{t('statCollections')}</span>
            <span className="v">{result.collections}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statVariables')}</span>
            <span className="v">{result.variables}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statColorStyles')}</span>
            <span className="v">{result.paintStyles}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statTextStyles')}</span>
            <span className="v">{result.textStyles}</span>
          </div>
          {result.modes > 1 && (
            <div className="stat">
              <span className="k">{t('statModes')}</span>
              <span className="v">{t('modesTwo')}</span>
            </div>
          )}
          {result.boundStyles > 0 && (
            <div className="stat">
              <span className="k">{t('statStylesLinked')}</span>
              <span className="v">{result.boundStyles}</span>
            </div>
          )}
          {(result.boundColors > 0 || result.boundText > 0) && (
            <div className="stat">
              <span className="k">{t('statRebound')}</span>
              <span className="v">
                {result.boundColors} · {result.boundText}
              </span>
            </div>
          )}
          {result.skippedRemoteStyles > 0 && (
            <div className="stat">
              <span className="k">{t('statSkippedRemote')}</span>
              <span className="v">{result.skippedRemoteStyles}</span>
            </div>
          )}
          {(result.reusedManaged > 0 || result.reusedUserOwned > 0) && (
            <div className="stat">
              <span className="k">{t('statReused')}</span>
              <span className="v">
                {result.reusedManaged} · {result.reusedUserOwned}
              </span>
            </div>
          )}
          {result.renamedConflicts > 0 && (
            <div className="stat">
              <span className="k">{t('statConflictsPreserved')}</span>
              <span className="v">{result.renamedConflicts}</span>
            </div>
          )}
          {result.deprecatedManaged > 0 && (
            <div className="stat">
              <span className="k">{t('statDeprecated')}</span>
              <span className="v">{result.deprecatedManaged}</span>
            </div>
          )}
        </div>

        {health && <HealthPanel t={t} report={health} placement="done" />}
        {system && (
          <VersionsPanel
            t={t}
            locale={settings.locale}
            history={snapshotHistory}
            pending={snapshotPending}
            error={snapshotError}
            onLoad={onLoadSnapshots}
            onSave={onSaveSnapshot}
            onDelete={onDeleteSnapshot}
          />
        )}

        <div className="next-actions">
          <button className="link-row" onClick={onReveal}>
            <span>{t('revealVariables')}</span>
            <span className="hint" style={{ margin: 0 }}>
              →
            </span>
          </button>
          {system && (
            <button className="link-row" onClick={() => copyText(toDTCG(system))}>
              <span>{t('exportDtcg')}</span>
              <CopyIcon size={14} />
            </button>
          )}
        </div>

        <p className="undo-note" style={{ textAlign: 'center', marginTop: 12 }}>
          {t('undoNote')}
        </p>

        {result.errors.length > 0 && (
          <>
            <p className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
              {t('doneSkipped', { n: result.errors.length })}
            </p>
            {/* Always surfaced (not gated by dev mode) so a partial apply is never silently green. */}
            <details className="advanced" style={{ marginTop: 4 }} open={devMode}>
              <summary>{t('skippedDetails', { n: result.errors.length })}</summary>
              <div className="banner" style={{ textAlign: 'left' }}>
                {result.errors.slice(0, 50).map((e, i) => (
                  <div key={i}>· {e}</div>
                ))}
              </div>
            </details>
          </>
        )}

        {devMode && (
          <div style={{ marginTop: 16 }}>
            <Section>{t('devReport')}</Section>
            <p className="hint" style={{ marginTop: 0 }}>
              {t('reportHint')}
            </p>
            {reportClean ? (
              <div className="validate ok">
                <CheckIcon size={13} /> {t('auditClean')}
              </div>
            ) : (
              <>
                <div className="summary" style={{ marginTop: 4 }}>
                  {t('auditSummary', { e: errorCount, w: warnCount })}
                </div>
                <div style={{ fontSize: 11, lineHeight: 1.6, marginTop: 4 }}>
                  {verify && verify.valueMismatches.length > 0 && (
                    <div style={{ color: 'var(--danger)' }}>· {t('verifyMismatch', { n: verify.valueMismatches.length })}</div>
                  )}
                  {verify && verify.rebind.unboundMatchable > 0 && (
                    <div style={{ color: 'var(--warn)' }}>· {t('verifyUnbound', { n: verify.rebind.unboundMatchable })}</div>
                  )}
                  {findings.slice(0, 20).map((x, i) => (
                    <div
                      key={i}
                      style={{ color: x.level === 'error' ? 'var(--danger)' : x.level === 'warn' ? 'var(--warn)' : 'var(--faint)' }}
                    >
                      · {x.message}
                    </div>
                  ))}
                  {findings.length > 20 && <div className="hint">+{findings.length - 20} more</div>}
                </div>
              </>
            )}
            <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => copyText(JSON.stringify(report, null, 2))}>
              <CopyIcon size={14} /> {t('copyReport')}
            </button>
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={() => onOpenRoute('library')} aria-label={t('back')}>
          ←
        </button>
        <button className="btn-primary" onClick={onReset}>
          {t('runAgain')}
        </button>
      </div>
    </>
  )
}

// --- staged change-plan summary ---------------------------------------------

function ChangePlanPanel({ t, changeSet }: { t: Translator; changeSet: DraftChangeSet }) {
  const mergeCount = Math.max(changeSet.requestedMergeCount, changeSet.appliedMergeCount)
  const rows: { key: StringKey; value: number }[] = [
    { key: 'changeRenames', value: changeSet.renameCount },
    { key: 'changeAliases', value: changeSet.aliasOverrideCount },
    { key: 'changeMerges', value: mergeCount },
    { key: 'changeInbox', value: changeSet.visibleDeviationCount },
    { key: 'changePolicy', value: changeSet.activePolicyFindingCount },
    { key: 'changeValidation', value: changeSet.validationIssueCount },
    { key: 'changeRebind', value: changeSet.previewRebindCount },
  ]
  return (
    <div className="change-plan">
      <Section>{t('changePlanTitle')}</Section>
      <p className="hint" style={{ marginTop: 0 }}>
        {t('changePlanHint')}
      </p>
      <div className="preflight">
        {rows.map((row) => (
          <div className="stat" key={row.key}>
            <span className="k">{t(row.key)}</span>
            <span className="v">{row.value}</span>
          </div>
        ))}
      </div>
      {changeSet.hasBlockers && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('changeBlocked')}
        </div>
      )}
    </div>
  )
}

// --- legacy typography cleanup (previewed + explicitly confirmed) ------------

function LegacyCleanupPanel(props: {
  t: Translator
  preview: LegacyTypographyCleanupPreview | null
  result: LegacyTypographyCleanupResult | null
  pending: boolean
  onPreview: () => void
  onApply: (ids: string[]) => void
}) {
  const { t, preview, result, pending, onPreview, onApply } = props
  const [confirmed, setConfirmed] = useState(false)
  const candidates = preview?.candidates ?? []
  return (
    <details className="advanced" style={{ marginTop: 12 }}>
      <summary>{t('cleanupTitle')}</summary>
      <p className="hint" style={{ marginTop: 6 }}>
        {t('cleanupHint')}
      </p>
      {!preview && (
        <button className="btn-ghost" disabled={pending} onClick={onPreview}>
          {pending ? t('generating') : t('cleanupPreview')}
        </button>
      )}
      {preview && candidates.length === 0 && <div className="hint">{t('cleanupEmpty')}</div>}
      {candidates.length > 0 && (
        <>
          {candidates.slice(0, 12).map((candidate) => (
            <div className="stat" key={candidate.id}>
              <span className="k">{candidate.name}</span>
              <span className="v">{candidate.collection}</span>
            </div>
          ))}
          <Toggle checked={confirmed} onChange={setConfirmed} label={t('cleanupConfirm')} />
          <button
            className="btn"
            style={{ width: '100%', marginTop: 8 }}
            disabled={pending || !confirmed}
            onClick={() => onApply(candidates.map((candidate) => candidate.id))}
          >
            {t('cleanupApply', { n: candidates.length })}
          </button>
        </>
      )}
      {result && (
        <div className="hint" style={{ marginTop: 8 }}>
          {t('cleanupResult', { removed: result.removed, skipped: result.skipped })}
        </div>
      )}
    </details>
  )
}

// --- snapshot history + diff ------------------------------------------------

const SNAPSHOT_DOMAIN_KEYS: Record<SnapshotDomain, StringKey> = {
  colorPrimitive: 'versionDomainColorPrimitive',
  semanticColor: 'versionDomainSemanticColor',
  fontFamily: 'versionDomainFontFamily',
  fontWeight: 'versionDomainFontWeight',
  fontSize: 'versionDomainFontSize',
  lineHeight: 'versionDomainLineHeight',
  letterSpacing: 'versionDomainLetterSpacing',
  textToken: 'versionDomainTextToken',
}

function snapshotErrorText(t: Translator, code: SnapshotStorageErrorCode): string {
  if (code === 'save-failed') return t('versionSaveError')
  if (code === 'delete-failed') return t('versionDeleteError')
  return t('versionLoadError')
}

function shortSnapshotValue(value: string): string {
  return value.length > 120 ? `${value.slice(0, 117)}...` : value
}

function VersionsPanel(props: {
  t: Translator
  locale: Locale
  history: SnapshotHistory | null
  pending: SnapshotOperation | null
  error: SnapshotStorageErrorCode | null
  onLoad: () => void
  onSave: () => void
  onDelete: (id: string) => void
}) {
  const { t, locale, history, pending, error, onLoad, onSave, onDelete } = props
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const snapshots = useMemo(() => history?.snapshots ?? [], [history])
  const selectedIndex = Math.max(
    0,
    snapshots.findIndex((snapshot) => snapshot.id === selectedId),
  )
  const selected = snapshots[selectedIndex]
  const previous = selected ? snapshots[selectedIndex + 1] : undefined
  const diff = useMemo(() => (selected && previous ? diffSnapshots(previous, selected) : null), [selected, previous])

  useEffect(() => {
    if (snapshots.length === 0) {
      setSelectedId(null)
    } else if (!snapshots.some((snapshot) => snapshot.id === selectedId)) {
      setSelectedId(snapshots[0].id)
    }
  }, [snapshots, selectedId])

  const diffCount = diff
    ? diff.added.length + diff.removed.length + diff.renamed.length + diff.valueChanged.length + diff.aliasChanged.length
    : 0
  return (
    <div style={{ marginTop: 16 }}>
      <Section>{t('versionsTitle')}</Section>
      <p className="hint" style={{ marginTop: 0 }}>
        {t('versionsHint')}
      </p>
      <button className="btn" style={{ width: '100%' }} disabled={pending !== null} onClick={onSave}>
        {pending === 'save' ? t('versionSaving') : t('versionSave')}
      </button>

      {error && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          <div>{snapshotErrorText(t, error)}</div>
          {error === 'read-failed' && (
            <button className="btn" style={{ marginTop: 8 }} disabled={pending !== null} onClick={onLoad}>
              {t('versionRetry')}
            </button>
          )}
        </div>
      )}
      {history?.warning === 'corrupt-root' && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('versionCorruptWarning')}
        </div>
      )}
      {history?.warning === 'skipped-entries' && (
        <div className="banner" style={{ marginTop: 8, textAlign: 'left' }}>
          {t('versionSkippedWarning', { n: history.skipped })}
        </div>
      )}

      {!history && pending === 'load' && <p className="hint">{t('versionLoading')}</p>}
      {history && snapshots.length === 0 && <p className="hint">{t('versionEmpty')}</p>}
      {snapshots.length > 0 && (
        <>
          <div className="next-actions" style={{ marginTop: 10 }}>
            {snapshots.map((snapshot) => (
              <div key={snapshot.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  className="link-row"
                  style={{ flex: 1, background: snapshot.id === selected?.id ? 'var(--surface-2)' : undefined }}
                  onClick={() => setSelectedId(snapshot.id)}
                >
                  <span>{new Date(snapshot.createdAt).toLocaleString(locale)}</span>
                  <span className="hint" style={{ margin: 0 }}>
                    {snapshot.id === selected?.id ? t('versionSelected') : '›'}
                  </span>
                </button>
                <button
                  className="btn-ghost"
                  disabled={pending !== null}
                  onClick={() => onDelete(snapshot.id)}
                  title={t('versionDelete')}
                  aria-label={t('versionDelete')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <Section>{t('versionChanges')}</Section>
            {!previous && <p className="hint">{t('versionNoPrevious')}</p>}
            {diff && diffCount === 0 && <p className="hint">{t('versionNoChanges')}</p>}
            {diff && diff.added.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionAdded', { n: diff.added.length })}</div>
                {diff.added.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.name}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">{change.name}</span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.removed.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionRemoved', { n: diff.removed.length })}</div>
                {diff.removed.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.name}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">{change.name}</span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.renamed.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionRenamed', { n: diff.renamed.length })}</div>
                {diff.renamed.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.beforeName}:${change.afterName}`}>
                    <span className="k">{t(SNAPSHOT_DOMAIN_KEYS[change.domain])}</span>
                    <span className="v">
                      {change.beforeName} → {change.afterName}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.valueChanged.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionValueChanged', { n: diff.valueChanged.length })}</div>
                {diff.valueChanged.map((change) => (
                  <div className="stat" key={`${change.domain}:${change.beforeName}:${change.afterName}`}>
                    <span className="k">
                      {t(SNAPSHOT_DOMAIN_KEYS[change.domain])} · {change.afterName}
                    </span>
                    <span className="v">
                      {shortSnapshotValue(change.before)} → {shortSnapshotValue(change.after)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {diff && diff.aliasChanged.length > 0 && (
              <div className="preflight" style={{ marginBottom: 8 }}>
                <div className="summary">{t('versionAliasChanged', { n: diff.aliasChanged.length })}</div>
                {diff.aliasChanged.map((change) => (
                  <div className="stat" key={change.name}>
                    <span className="k">{change.name}</span>
                    <span className="v">
                      L: {change.lightBefore} → {change.lightAfter}; D: {change.darkBefore} → {change.darkAfter}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
