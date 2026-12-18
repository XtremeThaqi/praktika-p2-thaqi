import { useEffect, useId, useRef, useState } from 'react'
import { ui } from '../lib/management-ui'
import { pickupCodeFromScan } from '../lib/pickup'
import { cameraErrorMessage, createQrReader, INSECURE_CAMERA_MESSAGE } from '../lib/qr-scan'

/** Time between two looks at the camera picture. */
const SCAN_INTERVAL_MS = 150

type Props = {
  /** A full pickup code was read. The camera is already off. */
  onCode: (code: string) => void
  /** Closed without a code: cancelled, or (typeInstead) the camera could not be used. */
  onClose: (typeInstead: boolean) => void
}

/**
 * Reads the customer's pickup QR with the device camera. The code field next
 * to it keeps working, and is what to use when this can't.
 */
export function PickupQrScanner({ onCode, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  const [phase, setPhase] = useState<'starting' | 'scanning' | 'failed'>('starting')
  const [failure, setFailure] = useState('')
  const [wrongCode, setWrongCode] = useState(false)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => { onCodeRef.current = onCode }, [onCode])

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const stopCamera = () => { stream?.getTracks().forEach((track) => track.stop()); stream = null }
    const fail = (message: string) => { if (!stopped) { setFailure(message); setPhase('failed') } }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { fail(INSECURE_CAMERA_MESSAGE); return }
      // The reader loads while the browser asks for the camera.
      const reader = createQrReader()
      reader.catch(() => undefined)
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })
      } catch (cause) {
        fail(cameraErrorMessage(cause))
        return
      }
      const video = videoRef.current
      if (stopped || !video) { stopCamera(); return }
      try {
        const qr = await reader
        video.srcObject = stream
        await video.play()
        if (stopped) return
        setPhase('scanning')

        const look = async () => {
          if (stopped) return
          let text: string | null = null
          try { text = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? await qr.read(video) : null } catch { text = null }
          if (stopped) return
          if (text) {
            const code = pickupCodeFromScan(text)
            if (code) {
              stopped = true
              stopCamera()
              onCodeRef.current(code)
              return
            }
            setWrongCode(true)
          }
          timer = window.setTimeout(() => void look(), SCAN_INTERVAL_MS)
        }
        void look()
      } catch {
        stopCamera()
        fail('The QR reader could not be loaded. Check the connection and try again, or type the code.')
      }
    }
    void start()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stopCamera()
      if (dialog?.open) dialog.close()
    }
  }, [])

  return <dialog
    ref={dialogRef}
    aria-labelledby={titleId}
    aria-describedby={descriptionId}
    onCancel={(event) => { event.preventDefault(); onClose(phase === 'failed') }}
    className={ui.dialog}
  >
    <div className="p-5 sm:p-7">
      <h2 id={titleId} className={ui.dialogTitle}>Scan the pickup code</h2>
      <p id={descriptionId} className={ui.dialogDescription}>Hold the customer’s QR code inside the frame. It is checked as soon as it is read.</p>

      {phase !== 'failed' && <div className="relative mt-5 aspect-square w-full overflow-hidden rounded-sofra bg-sofra-teal-deep">
        <video ref={videoRef} muted playsInline aria-hidden="true" className="h-full w-full object-cover" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-[12%] rounded-sofra border-2 border-white/85 shadow-[0_0_0_100vmax_rgba(9,43,51,0.35)]" />
        {phase === 'starting' && <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-sofra-on-teal">Starting the camera…</p>}
      </div>}

      <p role="status" className="mt-3 min-h-6 text-sm leading-6 text-sofra-muted">
        {phase === 'scanning' && (wrongCode ? 'That QR code is not a Sofra pickup code. Ask the customer to open their order and show the code there.' : 'Looking for a QR code…')}
      </p>
      {phase === 'failed' && <p role="alert" className={ui.dialogError}>{failure}</p>}

      <div className="mt-5 flex justify-end">
        <button type="button" autoFocus className={ui.secondary} onClick={() => onClose(phase === 'failed')}>{phase === 'failed' ? 'Type the code instead' : 'Cancel'}</button>
      </div>
    </div>
  </dialog>
}
