import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// The PDF requires demo data to stay labelled. The footer is on every page (both layouts render it).
test('the site footer carries one discreet demo data note, and both layouts render the footer', () => {
  const footer = readFileSync(new URL('../src/components/ui/SiteFooter.tsx', import.meta.url), 'utf8')
  assert.equal(footer.match(/Demo data:/g)?.length, 1)
  assert.match(footer, /restaurants, dishes, orders and accounts shown here are fictional/)
  for (const layout of ['SiteLayout.tsx', 'PublicMenuLayout.tsx']) {
    const source = readFileSync(new URL(`../src/components/${layout}`, import.meta.url), 'utf8')
    assert.match(source, /<SiteFooter \/>/, layout)
  }
})
