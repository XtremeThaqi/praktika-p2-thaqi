import { useEffect } from 'react'

export function pageTitle(...parts: Array<string | null | undefined>): string {
  const named = parts.map((part) => part?.trim()).filter(Boolean)
  return named.length > 0 ? `${named.join(' · ')} | Sofra` : 'Sofra'
}

export function useDocumentTitle(title: string) {
  useEffect(() => { document.title = title }, [title])
  useEffect(() => () => { document.title = 'Sofra' }, [])
}
