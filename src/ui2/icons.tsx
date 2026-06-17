// Inline SVG icons for the 2.5 UI. Single-file plugin → no icon font / external
// assets. All icons inherit `currentColor` and default to 16px; pass `size` to
// override. Stroke-based, 24px viewBox.

interface IconProps {
  size?: number
  className?: string
}

function svg(path: React.ReactNode, props: IconProps) {
  const s = props.size ?? 16
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={props.className}
      aria-hidden="true"
    >
      {path}
    </svg>
  )
}

export function ScanIcon(props: IconProps) {
  return svg(
    <>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M4 12h16" />
    </>,
    props,
  )
}

export function SparkleIcon(props: IconProps) {
  return svg(
    <path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM19 14l.8 2.2 2.2.8-2.2.8L19 20l-.8-2.2-2.2-.8 2.2-.8L19 14z" />,
    props,
  )
}

export function GearIcon(props: IconProps) {
  return svg(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>,
    props,
  )
}

export function CloseIcon(props: IconProps) {
  return svg(<path d="M18 6L6 18M6 6l12 12" />, props)
}

export function CheckIcon(props: IconProps) {
  return svg(<path d="M20 6L9 17l-5-5" />, props)
}

export function ChevronDownIcon(props: IconProps) {
  return svg(<path d="M6 9l6 6 6-6" />, props)
}

export function ChevronRightIcon(props: IconProps) {
  return svg(<path d="M9 6l6 6-6 6" />, props)
}

export function AlertIcon(props: IconProps) {
  return svg(
    <>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <path d="M12 9v4M12 17h.01" />
    </>,
    props,
  )
}

export function InfoIcon(props: IconProps) {
  return svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </>,
    props,
  )
}

export function PaletteIcon(props: IconProps) {
  return svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="8.5" cy="9.5" r="1" fill="currentColor" />
      <circle cx="15.5" cy="9.5" r="1" fill="currentColor" />
      <circle cx="9" cy="15" r="1" fill="currentColor" />
    </>,
    props,
  )
}

export function TypeIcon(props: IconProps) {
  return svg(<path d="M4 7V5h16v2M9 19h6M12 5v14" />, props)
}

export function LayersIcon(props: IconProps) {
  return svg(
    <>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 13l9 5 9-5M3 18l9 5 9-5" opacity="0.5" />
    </>,
    props,
  )
}

export function InboxIcon(props: IconProps) {
  return svg(
    <>
      <path d="M3 13h5l1.5 2.5h5L21 13" />
      <path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
    </>,
    props,
  )
}

export function HistoryIcon(props: IconProps) {
  return svg(
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 4v4h4M12 8v4l3 2" />
    </>,
    props,
  )
}

export function CopyIcon(props: IconProps) {
  return svg(
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>,
    props,
  )
}
