// Browsers only allow sound after a click, so the sound switch's own click unlocks it;
// a saved "on" waits for the first click on the page.

const STORAGE_KEY = 'sofra:new-order-sound'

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
    if (!window.AudioContext) return null
    context = new AudioContext()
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
