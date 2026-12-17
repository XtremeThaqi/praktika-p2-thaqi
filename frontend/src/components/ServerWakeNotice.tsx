import { useSyncExternalStore } from 'react'
import { isDemoSite } from '../lib/demo'
import { serverWake } from '../lib/server-wake'

const demoSite = isDemoSite(import.meta.env.VITE_SOFRA_DEMO)

/** Explains the first slow load on the live demo, whose free server sleeps when nobody uses it. */
export function ServerWakeNotice() {
  const waking = useSyncExternalStore(serverWake.subscribe, serverWake.isWaking)
  // The live region is always present, so screen readers announce the text when it appears.
  return <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
    {demoSite && waking && <p className="max-w-md rounded-sofra border border-sofra-on-teal/20 bg-sofra-teal-deep px-5 py-3 text-sm leading-6 text-sofra-on-teal shadow-sofra-sm">
      <span className="font-semibold">Waking up the demo server.</span> It sleeps when nobody is here, so the first load can take a minute or two.
    </p>}
  </div>
}
