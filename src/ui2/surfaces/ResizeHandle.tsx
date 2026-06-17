// User-resizable iframe grip (M7). Dragging posts a `resize` message; the
// sandbox calls figma.ui.resize. Clamped to the 360×480 minimum the foundation
// holds. Keyboard-operable (arrow keys nudge by 16px) for a11y.

import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { post } from '../lib/messaging'

const MIN_W = 360
const MIN_H = 480

function resizeTo(width: number, height: number) {
  post({ type: 'resize', width: Math.max(MIN_W, Math.round(width)), height: Math.max(MIN_H, Math.round(height)) })
}

export function ResizeHandle({ label }: { label: string }) {
  const start = useRef<{ x: number; y: number; w: number; h: number } | null>(null)

  function onPointerDown(e: PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, w: window.innerWidth, h: window.innerHeight }
  }
  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const s = start.current
    if (!s) return
    resizeTo(s.w + (e.clientX - s.x), s.h + (e.clientY - s.y))
  }
  function onPointerUp(e: PointerEvent<HTMLButtonElement>) {
    start.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const step = 16
    const w = window.innerWidth
    const h = window.innerHeight
    if (e.key === 'ArrowRight') resizeTo(w + step, h)
    else if (e.key === 'ArrowLeft') resizeTo(w - step, h)
    else if (e.key === 'ArrowDown') resizeTo(w, h + step)
    else if (e.key === 'ArrowUp') resizeTo(w, h - step)
    else return
    e.preventDefault()
  }

  return (
    <button
      type="button"
      className="resize-handle"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
    />
  )
}
