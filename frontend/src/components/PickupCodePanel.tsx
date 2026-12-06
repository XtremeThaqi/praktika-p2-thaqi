import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { errorMessage } from '../lib/management-ui'
import {
  customerPickupCode,
  formatPickupCode,
  pickupCodeMessage,
  type PickupCode,
} from '../lib/pickup'

type Variant = 'hero' | 'compact'

/** The code's groups of four, read left to right, top to bottom. */
function CodeGroups({ code, large }: { code: string; large: boolean }) {
  const formatted = formatPickupCode(code)
  return <div>
    <p className="sr-only">Pickup code {formatted}</p>
    <p aria-hidden="true" className={`grid w-fit grid-cols-3 font-mono font-bold tabular-nums text-sofra-ink ${large ? 'gap-x-5 gap-y-1.5 text-2xl tracking-[0.12em] sm:text-3xl' : 'gap-x-4 gap-y-1 text-base tracking-widest'}`}>
      {formatted.split(' ').map((group, index) => <span key={index} className="select-all">{group}</span>)}
    </p>
  </div>
}

/**
 * The customer's pickup code. Before the order is ready it waits in a small
 * section ("compact"); once ready it is the focus of the status card ("hero").
 * The QR encodes only the code itself.
 */
export function PickupCodePanel({ orderId, variant }: { orderId: number; variant: Variant }) {
  const [code, setCode] = useState<PickupCode | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    customerPickupCode(orderId)
      .then((data) => {
        if (!active) return
        setCode(data)
        setError('')
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [orderId, attempt])

  function retry() {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }

  const value = code?.available && code.code ? code.code : null
  const hero = variant === 'hero'

  const body = <>
    {loading && !code && !error && <p role="status" className="text-sm text-sofra-muted">Loading your pickup code...</p>}
    {error && <div role="alert" className="text-sm text-sofra-error">
      <p>We couldn’t load your pickup code. {error}</p>
      <button type="button" onClick={retry} className="mt-1 font-semibold underline underline-offset-4">Try again</button>
    </div>}
    {code && !value && <p className="text-sm text-sofra-muted">{pickupCodeMessage(code)}</p>}
    {value && <div className={hero ? 'flex flex-col items-center gap-5 text-center' : 'flex flex-wrap items-center gap-5'}>
      <QRCodeSVG
        value={value}
        size={hero ? 240 : 128}
        level="M"
        marginSize={hero ? 2 : 1}
        bgColor="#ffffff"
        fgColor="#092b33"
        title="QR code for your pickup code"
        className={hero ? 'h-auto w-full max-w-[15rem] shrink-0' : 'h-auto w-28 shrink-0'}
      />
      <div className={hero ? 'flex min-w-0 flex-col items-center' : 'min-w-0'}>
        <p className={hero ? 'text-sm font-semibold text-sofra-muted' : 'text-xs font-semibold text-sofra-muted'}>Or read out this code</p>
        <div className="mt-1.5"><CodeGroups code={value} large={hero} /></div>
        <p className="mt-3 text-xs leading-5 text-sofra-muted">Keep it to yourself. It works once, for this order only.</p>
      </div>
    </div>}
  </>

  if (hero) {
    return <section aria-labelledby="pickup-code-heading" aria-busy={loading} className="rounded-sofra-lg bg-white p-5 text-sofra-ink shadow-sofra-lg sm:p-7">
      <h2 id="pickup-code-heading" className="sr-only">Pickup code</h2>
      {body}
    </section>
  }

  return <details className="group rounded-sofra border border-sofra-line bg-sofra-field shadow-sofra-sm">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
      <span>
        <span id="pickup-code-heading" className="block font-display text-lg text-sofra-teal">Your pickup code</span>
        <span className="mt-0.5 block text-sm text-sofra-muted">You’ll show it at the counter. It moves to the top when your order is ready.</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-sm font-semibold text-sofra-paprika-text"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
    </summary>
    <section aria-labelledby="pickup-code-heading" aria-busy={loading} className="border-t border-sofra-line p-5">{body}</section>
  </details>
}
