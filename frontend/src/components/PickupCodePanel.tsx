import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { errorMessage, ui } from '../lib/management-ui'
import {
  customerPickupCode,
  formatPickupCode,
  pickupCodeMessage,
  type PickupCode,
} from '../lib/pickup'

type Props = {
  orderId: number
}

/**
 * Owner-only pickup credential. The QR encodes only the random token; it
 * contains no order id, customer name, contact details or prices.
 */
export function PickupCodePanel({ orderId }: Props) {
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

  const active = Boolean(code?.available && code.code)

  function retry() {
    setLoading(true)
    setError('')
    setAttempt((value) => value + 1)
  }

  return <section className={`${ui.card} mt-6`} aria-labelledby="pickup-code-heading" aria-busy={loading}>
    <h2 id="pickup-code-heading" className="font-display text-2xl leading-tight text-sofra-teal">Pickup code</h2>
    <p className="mt-2 text-sm text-sofra-muted">Keep this code private. It is unique to this order and can be used once. The QR contains only the random pickup token, never personal data.</p>

    {loading && !code && <p role="status" className="mt-4 text-sofra-muted">Loading your pickup code…</p>}
    {error && <div role="alert" className="mt-4 rounded-sofra border border-sofra-error/25 bg-sofra-error/10 p-3 text-sm text-sofra-error"><p>{error}</p><button type="button" onClick={retry} className="mt-2 font-semibold underline underline-offset-4">Try again</button></div>}

    {code && <div className="mt-4 grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center">
      {active && code.code ? <div className="justify-self-start rounded-sofra border border-sofra-line bg-sofra-paper p-3 shadow-sm">
        <QRCodeSVG
          value={code.code}
          size={168}
          level="M"
          bgColor="#ffffff"
          fgColor="#0f3f49"
          title="QR code for your pickup token"
          aria-label={`QR code for pickup code ${formatPickupCode(code.code)}`}
        />
      </div> : null}
      <div>
        <p className="text-sm font-semibold text-sofra-ink/80">Manual code</p>
        {active && code.code
          ? <p className="mt-1 select-all break-words font-mono text-base font-bold tracking-[0.18em] text-sofra-ink sm:text-lg" aria-label={`Pickup code ${formatPickupCode(code.code)}`}>{formatPickupCode(code.code)}</p>
          : <p className="mt-1 text-sofra-ink/80">{pickupCodeMessage(code)}</p>}
        {active && <p className="mt-3 text-sm text-sofra-muted">{pickupCodeMessage(code)}</p>}
        {code.status !== 'completed' && !code.used && active && <p className="mt-1 text-xs text-sofra-muted">Staff can verify it at the pickup point. Verifying does not close the order; payment and handover are separate steps.</p>}
      </div>
    </div>}
  </section>
}
