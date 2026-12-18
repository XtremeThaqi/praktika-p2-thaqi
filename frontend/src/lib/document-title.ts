import { useEffect } from 'react'

/** "Orders · Qendër | Sofra": the screen, then what it is about once that is known. */
export function pageTitle(...parts: Array<string | null | undefined>): string {
  const named = parts.map((part) => part?.trim()).filter(Boolean)
  return named.length > 0 ? `${named.join(' · ')} | Sofra` : 'Sofra'
}

/** Names the browser tab while the page is open, and gives the site name back when it closes. */
export function useDocumentTitle(title: string) {
  useEffect(() => { document.title = title }, [title])
  useEffect(() => () => { document.title = 'Sofra' }, [])
}
