// Phase 4 — Apply and the done state. Curation is sealed once Apply begins (the
// verdict is no longer mounted), so the system being written cannot change under
// the request. Progress, a clean done, a partial (some writes skipped), and a hard
// failure each get a distinct, honest state.

import type { ApplyProgress } from '../../shared/types'
import type { ApplyState } from '../state/apply'

interface ApplyPhaseProps {
  apply: ApplyState
  onStartOver: () => void
  onBackToVerdict: () => void
}

function progressLabel(phase: ApplyProgress['phase']): string {
  return phase === 'rebind' ? 'Rebinding layers' : 'Writing tokens'
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="M5 13l4 4L19 7" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="M12 8v5M12 16h.01" />
      <circle cx="12" cy="12" r="9" />
    </svg>
  )
}

export function ApplyPhase({ apply, onStartOver, onBackToVerdict }: ApplyPhaseProps) {
  if (apply.status === 'applying') {
    const { progress } = apply
    const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null
    return (
      <section className="phase">
        <div className="phase__scroll">
          <h1 className="phase__title">Applying</h1>
          <p className="phase__lead">{progress ? progressLabel(progress.phase) : 'Writing your design system to the file'}.</p>
          <div className="applyProgress">
            {pct === null ? (
              <div className="spinner" role="status" aria-label="Applying" />
            ) : (
              <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="progress__fill" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        </div>
        <footer className="actionbar">
          <span className="actionbar__summary">Keep the plugin open until this finishes.</span>
        </footer>
      </section>
    )
  }

  if (apply.status === 'error') {
    return (
      <section className="phase">
        <div className="phase__scroll">
          <div className="applyState">
            <span className="applyState__mark" data-status="error" aria-hidden="true">
              <AlertIcon />
            </span>
            <h1 className="phase__title">Apply failed</h1>
            <div className="errnote" role="alert">
              {apply.error ?? 'The system could not be written to the file.'}
            </div>
            <p className="note">Nothing partial was left behind for a hard failure. Adjust and try again.</p>
          </div>
        </div>
        <footer className="actionbar">
          <div className="actionbar__actions">
            <button type="button" className="btn btn--primary" onClick={onBackToVerdict}>
              Back to the verdict
            </button>
          </div>
        </footer>
      </section>
    )
  }

  const result = apply.result
  const partial = apply.status === 'partial'
  return (
    <section className="phase">
      <div className="phase__scroll">
        <div className="applyState">
          <span className="applyState__mark" data-status={partial ? 'partial' : 'done'} aria-hidden="true">
            {partial ? <AlertIcon /> : <CheckIcon />}
          </span>
          <h1 className="phase__title">{partial ? 'Applied with some skips' : 'Design system applied'}</h1>
          <span className="pill" data-status={partial ? 'partial' : 'done'}>
            {partial ? 'Some items skipped' : 'Written to your file'}
          </span>
          {result ? (
            <ul className="result">
              <li>
                <strong>{result.variables}</strong> variables in <strong>{result.collections}</strong>{' '}
                {result.collections === 1 ? 'collection' : 'collections'}
                {result.modes > 1 ? ` (${result.modes} modes)` : ''}
              </li>
              <li>
                <strong>{result.textStyles}</strong> text {result.textStyles === 1 ? 'style' : 'styles'}
              </li>
              <li>
                <strong>{result.boundColors}</strong> color uses and <strong>{result.boundText}</strong> text uses rebound
              </li>
              {result.reusedUserOwned > 0 ? (
                <li>
                  <strong>{result.reusedUserOwned}</strong> of your existing tokens reused, none overwritten
                </li>
              ) : null}
            </ul>
          ) : null}
          {partial && result && result.errors.length > 0 ? (
            <div className="errnote" role="alert">
              <strong>Some items could not be written.</strong>
              <ul>
                {result.errors.map((message, index) => (
                  <li key={index}>{message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="note">User-owned and unrelated content was left untouched.</p>
        </div>
      </div>
      <footer className="actionbar">
        {partial ? (
          <button type="button" className="btn btn--ghost" onClick={onBackToVerdict}>
            Back to the verdict
          </button>
        ) : null}
        <div className="actionbar__actions">
          <button type="button" className="btn btn--primary" onClick={onStartOver}>
            Scan something else
          </button>
        </div>
      </footer>
    </section>
  )
}
