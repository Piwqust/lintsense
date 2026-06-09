// Pure color math (runs in the UI). Two conversions:
//   - hex -> OKLCH   for perceptual naming / display
//   - hex -> CIELab  for CIEDE2000 distance used in clustering

export interface OKLCH {
  l: number // 0..1
  c: number // chroma
  h: number // hue degrees 0..360
}

export interface Lab {
  L: number
  a: number
  b: number
}

export interface RGB {
  r: number
  g: number
  b: number
}

// Expects #rrggbb or #rrggbbaa; an alpha byte is intentionally ignored (callers
// track opacity separately and want the opaque triplet for hue/ΔE/contrast).
export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  }
}

/** Decode a #rrggbb or #rrggbbaa hex into 0..1 RGBA. A missing alpha byte → a=1.
 *  This is the single source of truth for turning a token VALUE into the
 *  {r,g,b,a} a Figma COLOR variable stores, so transparency round-trips. */
export function hexToRgba(hex: string): { r: number; g: number; b: number; a: number } {
  const { r, g, b } = hexToRgb(hex)
  return { r, g, b, a: hexAlpha(hex) }
}

/** The alpha (0..1) encoded in a hex value: the 8th–9th nibble of #rrggbbaa, or 1
 *  when the value is a plain #rrggbb. */
export function hexAlpha(hex: string): number {
  const clean = hex.replace('#', '')
  return clean.length >= 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1
}

/** Index of the candidate nearest `hex` within `threshold` ΔE that is also at a
 *  compatible opacity (|Δalpha| ≤ alphaGate), or -1 if none qualifies. Ties on ΔE
 *  are broken by the closest alpha, so two near-identical hues that differ only in
 *  opacity bind to the RIGHT opacity token rather than whichever was listed first. */
export function nearestColorIndex(
  candidates: readonly { hex: string; alpha: number }[],
  hex: string,
  alpha: number,
  threshold: number,
  alphaGate = 0.04,
): number {
  let best = -1
  let bestD = Infinity
  let bestDA = Infinity
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    const da = Math.abs(c.alpha - alpha)
    if (da > alphaGate) continue // never bind across opacity buckets
    const d = deltaE2000(hex, c.hex)
    if (d > threshold) continue
    // ΔE is primary; on a near-tie prefer the closer alpha.
    if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && da < bestDA)) {
      bestD = d
      bestDA = da
      best = i
    }
  }
  return best
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

// --- OKLCH ------------------------------------------------------------------

export function hexToOklch(hex: string): OKLCH {
  const { r, g, b } = hexToRgb(hex)
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb

  const l_ = Math.cbrt(l)
  const m_ = Math.cbrt(m)
  const s_ = Math.cbrt(s)

  const okL = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
  const okA = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
  const okB = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_

  const c = Math.sqrt(okA * okA + okB * okB)
  let h = (Math.atan2(okB, okA) * 180) / Math.PI
  if (h < 0) h += 360
  return { l: okL, c, h }
}

// --- CIELab (D65) + CIEDE2000 ----------------------------------------------

export function hexToLab(hex: string): Lab {
  const { r, g, b } = hexToRgb(hex)
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)

  // linear sRGB -> XYZ (D65)
  let x = lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375
  let y = lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175
  let z = lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041

  // normalize by D65 white point
  x /= 0.95047
  y /= 1.0
  z /= 1.08883

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)

  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}

/** CIEDE2000 color difference between two hex colors. */
export function deltaE2000(hex1: string, hex2: string): number {
  const { L: L1, a: a1, b: b1 } = hexToLab(hex1)
  const { L: L2, a: a2, b: b2 } = hexToLab(hex2)

  const avgL = (L1 + L2) / 2
  const c1 = Math.sqrt(a1 * a1 + b1 * b1)
  const c2 = Math.sqrt(a2 * a2 + b2 * b2)
  const avgC = (c1 + c2) / 2

  const g = 0.5 * (1 - Math.sqrt(Math.pow(avgC, 7) / (Math.pow(avgC, 7) + Math.pow(25, 7))))
  const a1p = a1 * (1 + g)
  const a2p = a2 * (1 + g)
  const c1p = Math.sqrt(a1p * a1p + b1 * b1)
  const c2p = Math.sqrt(a2p * a2p + b2 * b2)
  const avgCp = (c1p + c2p) / 2

  const h1p = hueAngle(b1, a1p)
  const h2p = hueAngle(b2, a2p)

  const deltLp = L2 - L1
  const deltCp = c2p - c1p

  let delthp = 0
  if (c1p * c2p !== 0) {
    delthp = h2p - h1p
    if (delthp > 180) delthp -= 360
    else if (delthp < -180) delthp += 360
  }
  const deltHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((deg2rad(delthp)) / 2)

  let avgHp = h1p + h2p
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) avgHp += h1p + h2p < 360 ? 360 : -360
    avgHp /= 2
  }

  const t =
    1 -
    0.17 * Math.cos(deg2rad(avgHp - 30)) +
    0.24 * Math.cos(deg2rad(2 * avgHp)) +
    0.32 * Math.cos(deg2rad(3 * avgHp + 6)) -
    0.2 * Math.cos(deg2rad(4 * avgHp - 63))

  const deltRo = 30 * Math.exp(-Math.pow((avgHp - 275) / 25, 2))
  const rc = 2 * Math.sqrt(Math.pow(avgCp, 7) / (Math.pow(avgCp, 7) + Math.pow(25, 7)))
  const sl = 1 + (0.015 * Math.pow(avgL - 50, 2)) / Math.sqrt(20 + Math.pow(avgL - 50, 2))
  const sc = 1 + 0.045 * avgCp
  const sh = 1 + 0.015 * avgCp * t
  const rt = -Math.sin(deg2rad(2 * deltRo)) * rc

  return Math.sqrt(
    Math.pow(deltLp / sl, 2) +
      Math.pow(deltCp / sc, 2) +
      Math.pow(deltHp / sh, 2) +
      rt * (deltCp / sc) * (deltHp / sh),
  )
}

// --- WCAG contrast ----------------------------------------------------------

/** Relative luminance (WCAG 2.1) of an opaque sRGB hex. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  // Precise WCAG 2.1 coefficients (match the XYZ Y-row used in hexToLab).
  return 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb
}

/** WCAG contrast ratio between two opaque hex colors (1..21). */
export function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1)
  const l2 = relativeLuminance(hex2)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

function hueAngle(b: number, ap: number): number {
  if (b === 0 && ap === 0) return 0
  let angle = (Math.atan2(b, ap) * 180) / Math.PI
  if (angle < 0) angle += 360
  return angle
}

function deg2rad(deg: number): number {
  return (deg * Math.PI) / 180
}
