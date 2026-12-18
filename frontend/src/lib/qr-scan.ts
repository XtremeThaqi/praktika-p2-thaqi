/**
 * Reads QR codes from camera frames for the pickup counter. The browser's own
 * BarcodeDetector is used where it reads QR codes (Chrome on Android, macOS,
 * ChromeOS); elsewhere, iPhone Safari among them, jsQR is loaded on demand.
 */

type DetectedBarcode = { rawValue: string }
type BarcodeDetectorInstance = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> }
type BarcodeDetectorConstructor = {
  new (options?: { formats: string[] }): BarcodeDetectorInstance
  getSupportedFormats(): Promise<string[]>
}

export type QrFrameSource = HTMLVideoElement | HTMLCanvasElement
export type QrReader = {
  engine: 'barcode-detector' | 'jsqr'
  /** The text of a QR code in this frame, or null when none is found. */
  read(source: QrFrameSource): Promise<string | null>
}

/** Frames are scaled down to this many pixels on the longer side before jsQR reads them. */
const JSQR_MAX_SIDE = 720

async function barcodeDetectorReader(): Promise<QrReader | null> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
  if (!Detector) return null
  try {
    if (!(await Detector.getSupportedFormats()).includes('qr_code')) return null
    const detector = new Detector({ formats: ['qr_code'] })
    return {
      engine: 'barcode-detector',
      async read(source) {
        const codes = await detector.detect(source)
        return codes.find((code) => code.rawValue)?.rawValue ?? null
      },
    }
  } catch {
    return null
  }
}

async function jsqrReader(): Promise<QrReader> {
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser cannot read camera pictures.')
  return {
    engine: 'jsqr',
    async read(source) {
      const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width
      const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height
      if (!width || !height) return null
      const scale = Math.min(1, JSQR_MAX_SIDE / Math.max(width, height))
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
      const image = context.getImageData(0, 0, canvas.width, canvas.height)
      return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data || null
    },
  }
}

export async function createQrReader(): Promise<QrReader> {
  return (await barcodeDetectorReader()) ?? jsqrReader()
}

/** What to tell the counter when the camera cannot be used; typing the code always still works. */
export function cameraErrorMessage(cause: unknown): string {
  const name = typeof cause === 'object' && cause !== null && 'name' in cause ? String(cause.name) : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow the camera for this site in the browser settings, or type the code.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Type the code instead.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera is being used by another app. Close it and try again, or type the code.'
  return 'The camera could not be started. Type the code instead.'
}

export const INSECURE_CAMERA_MESSAGE = 'The camera only works when the site is opened over a secure (https) connection. Type the code instead.'
