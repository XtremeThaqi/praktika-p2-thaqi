import { Outlet } from 'react-router-dom'
import { RouteFocus } from './RouteFocus'
import { SiteFooter } from './ui/SiteFooter'
import { SiteHeader } from './ui/SiteHeader'

export function PublicMenuLayout() {
  return (
    <div className="sofra-on-dark flex min-h-screen flex-col bg-sofra-teal-deep text-sofra-ivory">
      <SiteHeader variant="dark" mainId="public-main-region" />
      <RouteFocus mainId="public-main-region" />
      <div id="public-main-region" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <Outlet />
      </div>
      <SiteFooter />
    </div>
  )
}
