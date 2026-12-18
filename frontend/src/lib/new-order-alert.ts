// A short two-note chime for new orders, made in the browser (no sound file).
// Browsers only allow sound after someone has clicked the page, so the sound
// switch's own click unlocks it; a saved "on" waits for the first click.

const STORAGE_KEY = 'sofra:new-order-sound'

type AudioContextConstructor = typeof AudioContext

export function savedSoundPreference(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) === 'on' } catch { return false }
}

export function saveSoundPreference(on: boolean): void {
  try { window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off') } catch { /* private mode: the switch still works for this visit */ }
}

export function createChime() {
  let context: AudioContext | null = null

  function audio(): AudioContext | null {
    if (context) return context
    const Constructor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext) as AudioContextConstructor | undefined
    if (!Constructor) return null
    context = new Constructor()
    return context
  }

  function note(ctx: AudioContext, frequency: number, start: number, length: number) {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(start)
    oscillator.stop(start + length + 0.05)
  }

  return {
    /** Call from a click: lets later chimes play. */
    unlock(): void {
      const ctx = audio()
      if (ctx?.state === 'suspended') void ctx.resume().catch(() => undefined)
    },
    play(): void {
      const ctx = audio()
      if (!ctx) return
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
      const start = ctx.currentTime + 0.01
      note(ctx, 880, start, 0.18)
      note(ctx, 1318.5, start + 0.16, 0.3)
    },
    close(): void {
      void context?.close().catch(() => undefined)
      context = null
    },
  }
}
