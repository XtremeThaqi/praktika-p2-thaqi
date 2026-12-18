import type { ReactNode } from 'react'

/** The id the read-only fieldsets point at with aria-describedby, so a disabled control says why. */
export const DEMO_READ_ONLY_ID = 'demo-read-only'

/**
 * Shown on the public demo above screens whose changes the server refuses
 * (ProtectDemo), so visitors don't fill in forms that cannot be saved.
 */
export function DemoReadOnlyNotice({ children }: { children: ReactNode }) {
  return <div id={DEMO_READ_ONLY_ID} className="mt-6 flex gap-3 rounded-sofra border border-sofra-warning/30 bg-sofra-warning-soft px-4 py-3 text-sm leading-6 text-sofra-warning">
    <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="9" width="12" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>
    <p><span className="font-semibold">Read-only in the live demo.</span> {children}</p>
  </div>
}
