import type { ReactNode } from 'react'
import { DesktopNav } from './DesktopNav'
import { BottomNav } from './BottomNav'

/**
 * Persistent app shell. On mobile this is a no-op wrapper (just the routed
 * content + the floating BottomNav, unchanged). At lg+ it adds the fixed
 * DesktopNav rail on the left and pushes content over to make room for it;
 * BottomNav hides itself at lg+ via its own `lg:hidden` class, so only one
 * nav is ever visible at a time.
 */
export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DesktopNav />
      <div className="lg:pl-[240px]">{children}</div>
      <BottomNav />
    </>
  )
}
