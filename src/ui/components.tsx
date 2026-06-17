// Reusable UI primitives styled by the "Spectrum" design system in
// src/ui/styles.css. Chrome is neutral near-black; color comes from the user's
// scanned content (SwatchRail / SwatchChip), not from the UI itself.

import { Fragment, useEffect, useRef, type ReactNode } from 'react'

// --- icons (inline SVG, currentColor) --------------------------------------

export function GearIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

export function LayersIcon({ size = 56 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M12 3 3 8l9 5 9-5-9-5z" />
      <path d="M3 13l9 5 9-5" />
      <path d="M3 18l9 5 9-5" opacity="0.55" />
    </svg>
  )
}

export function SparkIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7L12 2z" />
    </svg>
  )
}

export function CopyIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </svg>
  )
}

export function CheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function CloseIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

export function RestartIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  )
}

// --- step rail --------------------------------------------------------------

export function StepRail({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="rail">
      {steps.map((label, i) => (
        <Fragment key={label}>
          {i > 0 && <span className={`rail-line${i <= current ? ' done' : ''}`} />}
          <span className={`rail-step${i === current ? ' active' : i < current ? ' done' : ''}`}>
            <span className="rail-num">{i < current ? '✓' : i + 1}</span>
            <span className="rail-label">{label}</span>
          </span>
        </Fragment>
      ))}
    </div>
  )
}

// --- form primitives --------------------------------------------------------

export interface Option<T extends string> {
  label: string
  value: T
}

export function Segmented<T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          className={`seg-item${o.value === value ? ' active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      className={`toggle${checked ? ' on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span className="knob" />
    </button>
  )
}

export function Select<T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Field(props: {
  value: string
  onChange?: (v: string) => void
  placeholder?: string
  password?: boolean
  readOnly?: boolean
  rows?: number
  ariaLabel?: string
}) {
  if (props.rows) {
    return (
      <textarea
        className="field"
        rows={props.rows}
        value={props.value}
        placeholder={props.placeholder}
        readOnly={props.readOnly}
        aria-label={props.ariaLabel}
        onChange={(e) => props.onChange?.(e.target.value)}
      />
    )
  }
  return (
    <input
      className="field"
      type={props.password ? 'password' : 'text'}
      value={props.value}
      placeholder={props.placeholder}
      readOnly={props.readOnly}
      aria-label={props.ariaLabel}
      onChange={(e) => props.onChange?.(e.target.value)}
    />
  )
}

export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  return (
    <div className="stepper">
      <button
        type="button"
        className="step-btn"
        aria-label="Decrease"
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
      >
        −
      </button>
      <input
        value={value}
        inputMode="decimal"
        aria-label="Value"
        onChange={(e) => {
          const n = Number(e.target.value)
          if (!Number.isNaN(n)) onChange(clamp(n))
        }}
      />
      <button
        type="button"
        className="step-btn"
        aria-label="Increase"
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
      >
        +
      </button>
    </div>
  )
}

// --- layout primitives ------------------------------------------------------

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <span className="row-control">{children}</span>
    </div>
  )
}

export function Section({ children }: { children: ReactNode }) {
  return <div className="section">{children}</div>
}

// --- preview primitives -----------------------------------------------------

/** Indeterminate progress bar (scan / apply in flight). */
export function ProgressBar() {
  return (
    <div className="progress" role="progressbar" aria-busy="true">
      <span />
    </div>
  )
}

export interface RampMember {
  id: string
  hex: string
  step: number
}

/** Legible ink (+ matching shadow) for a step number painted over a swatch —
 *  dark text on light swatches, light text on dark ones. */
function swatchInk(hex: string): { color: string; textShadow: string } {
  const c = hex.replace('#', '')
  const r = parseInt(c.slice(0, 2), 16)
  const g = parseInt(c.slice(2, 4), 16)
  const b = parseInt(c.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6
    ? { color: 'rgba(0,0,0,0.82)', textShadow: '0 1px 1px rgba(255,255,255,0.5)' }
    : { color: 'rgba(255,255,255,0.95)', textShadow: '0 1px 1px rgba(0,0,0,0.6)' }
}

/** A single hue family rendered as a horizontal swatch strip with step numbers. */
export function Ramp({
  family,
  members,
  onPick,
  selectedId,
}: {
  family: string
  members: RampMember[]
  onPick?: (id: string) => void
  selectedId?: string
}) {
  return (
    <div className="ramp">
      <div className="ramp-head">
        <span className="ramp-fam">{family}</span>
        <span className="ramp-count">{members.length}</span>
      </div>
      <div className="ramp-strip">
        {members.map((m) =>
          onPick ? (
            // A real <button> so swatches are keyboard-reachable and announced.
            <button
              key={m.id}
              type="button"
              className={`ramp-step click${selectedId === m.id ? ' sel' : ''}`}
              style={{ background: m.hex }}
              title={`${family}/${m.step} · ${m.hex}`}
              aria-label={`${family}/${m.step} ${m.hex}`}
              aria-pressed={selectedId === m.id}
              onClick={() => onPick(m.id)}
            >
              <span className="sw-num" aria-hidden="true" style={swatchInk(m.hex)}>
                {m.step}
              </span>
            </button>
          ) : (
            <div
              key={m.id}
              className={`ramp-step${selectedId === m.id ? ' sel' : ''}`}
              style={{ background: m.hex }}
              title={`${family}/${m.step} · ${m.hex}`}
            >
              <span className="sw-num" style={swatchInk(m.hex)}>
                {m.step}
              </span>
            </div>
          ),
        )}
      </div>
    </div>
  )
}

/** A type specimen: sample text rendered in the captured family/size/weight. */
export function Specimen({
  sample,
  fontFamily,
  fontStyle,
  fontSize,
  meta,
}: {
  sample: string
  fontFamily: string
  fontStyle: string
  fontSize: number
  meta: ReactNode
}) {
  // The iframe lacks Figma fonts, so this is a faithful fallback preview. We
  // clamp the rendered size so big display sizes still fit one row.
  const previewSize = Math.max(11, Math.min(22, fontSize))
  const weight = /thin|hairline/i.test(fontStyle)
    ? 100
    : /extralight|ultralight/i.test(fontStyle)
      ? 200
      : /light/i.test(fontStyle)
        ? 300
        : /medium/i.test(fontStyle)
          ? 500
          : /semibold|demibold/i.test(fontStyle)
            ? 600
            : /extrabold|ultrabold/i.test(fontStyle)
              ? 800
              : /black|heavy/i.test(fontStyle)
                ? 900
                : /bold/i.test(fontStyle)
                  ? 700
                  : 400
  return (
    <div className="specimen" role="img" aria-label={`${fontFamily} ${fontStyle}, ${Math.round(fontSize)}px`}>
      <span
        className="specimen-text"
        aria-hidden="true"
        style={{
          fontFamily: `${JSON.stringify(fontFamily)}, Inter, sans-serif`,
          fontSize: previewSize,
          fontWeight: weight,
          fontStyle: /italic|oblique/i.test(fontStyle) ? 'italic' : 'normal',
        }}
      >
        {sample}
      </span>
      <span className="specimen-meta" aria-hidden="true">
        {meta}
      </span>
    </div>
  )
}

/** WCAG AA contrast badge for a foreground/background pair. `title` lets the
 *  caller pass a localized tooltip; falls back to an English default. */
export function ContrastBadge({ ratio, large = false, title }: { ratio: number; large?: boolean; title?: string }) {
  const threshold = large ? 3 : 4.5
  const pass = ratio >= threshold
  return (
    <span
      className={`contrast ${pass ? 'pass' : 'fail'}`}
      title={title ?? `Contrast ${ratio.toFixed(2)}:1 (AA ${large ? 'large' : 'text'} needs ${threshold}:1)`}
    >
      {pass ? 'AA' : '!'} {ratio.toFixed(1)}
    </span>
  )
}

// --- spectrum primitives ----------------------------------------------------
// The user's scanned palette IS the visual identity. These render real content
// color so the neutral chrome can stay out of the way.

/** Full-bleed rail of scanned colors — the signature hero on Start/Overview,
 *  echoed (compact) inside rows. Renders an empty placeholder before a scan. */
export function SwatchRail({ colors, compact = false, label }: { colors: string[]; compact?: boolean; label?: string }) {
  if (colors.length === 0) {
    return (
      <div className="swatch-rail empty" role="img" aria-label={label ?? 'No colors yet'}>
        {label ?? '—'}
      </div>
    )
  }
  return (
    <div className={`swatch-rail${compact ? ' compact' : ''}`} role="img" aria-label={label ?? `${colors.length} colors`}>
      {colors.map((hex, i) => (
        <span key={`${hex}-${i}`} className="swatch-rail-seg" style={{ background: hex }} title={hex} />
      ))}
    </div>
  )
}

/** A single color chip with monospaced hex and an optional name. */
export function SwatchChip({ hex, name, small = false }: { hex: string; name?: ReactNode; small?: boolean }) {
  return (
    <span className="swatch-chip">
      <span className={`swatch-chip-dot${small ? ' sm' : ''}`} style={{ background: hex }} aria-hidden="true" />
      <span className="swatch-chip-meta">
        <span className="swatch-chip-hex">{hex}</span>
        {name != null && <span className="swatch-chip-name">{name}</span>}
      </span>
    </span>
  )
}

/** Right-anchored inspector drawer (Library). Slides in over the workspace;
 *  scrim, the close button, or Escape dismiss it. On open focus moves into the
 *  panel and Tab is kept inside; on close focus returns to the opener. */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!open) return
    openerRef.current = (document.activeElement as HTMLElement | null) ?? null
    panelRef.current?.focus()
    function focusables(): HTMLElement[] {
      const panel = panelRef.current
      if (!panel) return []
      return [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute('disabled'),
      )
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      openerRef.current?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <>
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <div className="drawer-head">
          <span className="drawer-title">{title}</span>
          <button type="button" className="drawer-close" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  )
}
