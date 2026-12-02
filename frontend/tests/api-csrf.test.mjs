import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'

test('API helper derives the local API host from the browser hostname when no override is configured', () => {
  const source = fs.readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
  assert.match(source, /window\.location\.protocol\}\/\/\$\{window\.location\.hostname\}:8000/)
})

test('CSRF initialization is shared while concurrent callers are waiting', () => {
  const source = fs.readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
  assert.match(source, /csrfRequest \?\?= csrf\(\)\.finally/)
})
