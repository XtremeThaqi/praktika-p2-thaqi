import { DEMO_ROLES, DEMO_STAFF_BRANCH, type DemoRole } from '../lib/demo'

type Props = { pending: DemoRole | null; disabled: boolean; error: string; onChoose: (role: DemoRole) => void }

/** One-click sign-in to the shared demo accounts. Only rendered on the public demo site. */
export function DemoSignIn({ pending, disabled, error, onChoose }: Props) {
  return <section aria-labelledby="demo-sign-in" className="mt-6 rounded-sofra-lg border border-sofra-teal/20 bg-sofra-teal-soft p-5 sm:p-6">
    <h2 id="demo-sign-in" className="font-display text-2xl leading-tight text-sofra-teal">Try the live demo</h2>
    <p className="mt-2 text-sm leading-6 text-sofra-ink">Choose a role. No password needed, nothing is charged, and everything resets every night.</p>
    {error && <p role="alert" className="mt-3 text-sm font-semibold text-sofra-error">{error}</p>}
    <ul className="mt-4 grid gap-2 sm:grid-cols-2">
      {DEMO_ROLES.map(({ role, label, does }) => <li key={role}>
        <button type="button" disabled={disabled} onClick={() => onChoose(role)} className="flex min-h-14 w-full flex-col justify-center rounded-sofra border border-sofra-line-strong bg-sofra-field px-4 py-2 text-left transition-colors duration-200 hover:border-sofra-teal disabled:cursor-not-allowed disabled:opacity-60">
          <span className="text-sm font-semibold text-sofra-teal">{pending === role ? 'Signing in...' : label}</span>
          <span className="text-xs leading-5 text-sofra-muted">{does}</span>
        </button>
      </li>)}
    </ul>
    <p className="mt-4 text-sm leading-6 text-sofra-ink">The demo staff work at <span className="font-semibold">{DEMO_STAFF_BRANCH.label}</span>. Order there to see your order arrive live.</p>
    <p className="mt-2 text-xs leading-5 text-sofra-muted">To watch an order update live, open a second role in a private window or on your phone. One browser holds one sign-in.</p>
  </section>
}
