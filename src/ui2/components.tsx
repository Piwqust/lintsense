// Component primitives for the 2.5 UI. These mirror the *capabilities* of the
// retired components.tsx (button, field, select, toggle, section, drawer,
// progress, badge, banner, swatch, row, empty-state) but share no code with it.
// Styling comes from the design tokens in styles.css.

import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDownIcon, CloseIcon } from './icons'

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/* ---------- buttons ---------- */

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'md' | 'sm'
  block?: boolean
  icon?: ReactNode
}

export function Button({ variant = 'default', size = 'md', block, icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'btn',
        variant === 'primary' && 'btn--primary',
        variant === 'ghost' && 'btn--ghost',
        variant === 'danger' && 'btn--danger',
        size === 'sm' && 'btn--sm',
        block && 'btn--block',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
}

export function IconButton({ label, className, children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button type={type} className={cx('icon-btn', className)} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  )
}

/* ---------- inputs ---------- */

interface FieldProps {
  label?: string
  hint?: string
  htmlFor?: string
  children: ReactNode
}

export function Field({ label, hint, htmlFor, children }: FieldProps) {
  return (
    <div className="field">
      {label ? (
        <label className="field__label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  )
}

export function TextInput({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('input', className)} {...rest} />
}

export function Textarea({ className, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('textarea', className)} {...rest} />
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options: Array<{ value: string; label: string }>
}

export function Select({ options, className, ...rest }: SelectProps) {
  return (
    <select className={cx('select', className)} {...rest}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (next: boolean) => void
  label?: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button type="button" className="toggle" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="toggle__track" data-on={checked}>
        <span className="toggle__thumb" />
      </span>
      {label ? <span>{label}</span> : null}
    </button>
  )
}

interface SegmentedProps<T extends string> {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (next: T) => void
  ariaLabel?: string
}

export function Segmented<T extends string>({ value, options, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" className="seg__item" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ---------- surfaces ---------- */

interface SectionProps {
  title: ReactNode
  actions?: ReactNode
  open?: boolean
  onToggle?: () => void
  children: ReactNode
}

export function Section({ title, actions, open = true, onToggle, children }: SectionProps) {
  const collapsible = typeof onToggle === 'function'
  return (
    <section className="section">
      <div className="section__head section__head--static">
        {collapsible ? (
          <button type="button" className="section__head" style={{ padding: 0 }} aria-expanded={open} onClick={onToggle}>
            <span className="section__title">{title}</span>
            <span className="section__spacer" />
            <ChevronDownIcon className="section__chev" />
          </button>
        ) : (
          <>
            <span className="section__title">{title}</span>
            <span className="section__spacer" />
            {actions}
          </>
        )}
      </div>
      {open ? <div className="section__body">{children}</div> : null}
    </section>
  )
}

type Tone = 'neutral' | 'accent' | 'danger' | 'warning' | 'success' | 'info'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('badge', tone !== 'neutral' && `badge--${tone}`)}>{children}</span>
}

export function Banner({ tone = 'info', children, role }: { tone?: 'danger' | 'warning' | 'info'; children: ReactNode; role?: string }) {
  return (
    <div className={cx('banner', `banner--${tone}`)} role={role}>
      <div className="banner__body">{children}</div>
    </div>
  )
}

export function Progress({ done, total, label }: { done: number; total: number; label?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  return (
    <div className="progress" role="status" aria-live="polite">
      {label ? <span className="progress__label">{label}</span> : null}
      <div className="progress__track">
        <div className="progress__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Swatch({ hex, size = 24 }: { hex: string; size?: number }) {
  return (
    <span className="swatch" style={{ width: size, height: size }}>
      <span className="swatch__fill" style={{ background: hex }} />
    </span>
  )
}

interface RowProps {
  leading?: ReactNode
  title: ReactNode
  meta?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
}

export function Row({ leading, title, meta, trailing, onClick }: RowProps) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className="row" {...(onClick ? { type: 'button', onClick } : {})}>
      {leading}
      <span>
        <span className="row__title">{title}</span>
        {meta ? (
          <>
            <br />
            <span className="row__meta">{meta}</span>
          </>
        ) : null}
      </span>
      <span className="row__spacer" />
      {trailing}
    </Tag>
  )
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon ? <span className="empty__icon">{icon}</span> : null}
      <span className="empty__title">{title}</span>
      {body ? <span className="empty__body">{body}</span> : null}
      {action}
    </div>
  )
}

export function Spinner() {
  return <span className="spinner" role="status" aria-label="Loading" />
}

/* ---------- drawer ---------- */

interface DrawerProps {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

export function Drawer({ title, onClose, children, footer }: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function focusable(): HTMLElement[] {
      const panel = panelRef.current
      if (!panel) return []
      return [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
      )
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      // Trap Tab focus inside the open drawer so the keyboard never escapes it.
      if (e.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement as HTMLElement | null
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    panelRef.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        tabIndex={-1}
        ref={panelRef}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="drawer__head">
          <span className="drawer__title">{title}</span>
          <IconButton label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="drawer__body">{children}</div>
        {footer ? <div className="drawer__foot">{footer}</div> : null}
      </div>
    </div>
  )
}
