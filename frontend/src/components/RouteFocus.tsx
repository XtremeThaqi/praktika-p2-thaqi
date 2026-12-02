import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Move keyboard/screen-reader focus to the new page region after a client-side
 * navigation. Anchor-only changes stay put so the menu's in-page category
 * navigation keeps its own focus target.
 */
export function RouteFocus({ mainId }: { mainId: string }) {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)

  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    document.getElementById(mainId)?.focus({ preventScroll: true })
  }, [mainId, pathname])

  return null
}
