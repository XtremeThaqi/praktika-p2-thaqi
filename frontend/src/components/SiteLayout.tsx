import { Outlet } from 'react-router-dom'
import { RouteFocus } from './RouteFocus'
import { SiteFooter } from './ui/SiteFooter'
import { SiteHeader } from './ui/SiteHeader'

export function SiteLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-sofra-paper text-sofra-ink">
      <SiteHeader mainId="site-main" />
      <RouteFocus mainId="site-main" />
      <div id="site-main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <Outlet />
      </div>
      <SiteFooter />
    </div>
  )
}
