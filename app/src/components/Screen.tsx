import type { CSSProperties, ReactNode } from 'react'

export function Screen({
  children,
  wide = false,
  wideOnDesktop = false,
}: {
  children: ReactNode
  /** Wide (1200px) container at every breakpoint. */
  wide?: boolean
  /** Mobile layout keeps the narrow 480px cap; lg+ switches to the 1200px wide container. */
  wideOnDesktop?: boolean
}) {
  const maxWidth = wide ? 'max-w-[1200px]' : wideOnDesktop ? 'max-w-[480px] lg:max-w-[1200px]' : 'max-w-[480px]'
  return (
    <div className={`mx-auto w-full ${maxWidth} px-5 pt-6 pb-[110px] lg:pb-10`} style={{ color: 'var(--text)' }}>
      {children}
    </div>
  )
}

export function Surface({
  children,
  className = '',
  padded = true,
  style,
  onClick,
}: {
  children: ReactNode
  className?: string
  padded?: boolean
  style?: CSSProperties
  onClick?: () => void
}) {
  return (
    <div
      className={`rounded-[24px] border ${padded ? 'p-[18px]' : ''} ${className}`}
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-card)', ...style }}
      onClick={onClick}
    >
      {children}
    </div>
  )
}
