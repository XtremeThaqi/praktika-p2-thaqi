import { createServer } from 'vite'
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

/**
 * Day 28 customer-experience browser regression harness.
 *
 * The Vite dev server is started inside this script and every `/api/**` call is
 * fulfilled with deterministic fixtures. No Laravel backend, database or live
 * credentials are used. Product images are served locally through Playwright
 * routing, never fetched from a third-party host.
 */

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const VIEWPORTS = [
  { width: 320, height: 800 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 820, height: 900 },
  { width: 1024, height: 900 },
  { width: 1280, height: 900 },
  { width: 1440, height: 900 },
]

const SVG_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#7f0508"/><circle cx="400" cy="250" r="120" fill="#d9b382"/></svg>`

const results = []
const problems = []
const consoleErrors = []
const pass = (name, detail = '') => { results.push({ name, detail }); console.log(`PASS: ${name}${detail ? ` — ${detail}` : ''}`) }
const fail = (name, detail = '') => { problems.push(`${name}${detail ? `: ${detail}` : ''}`); console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`) }
const check = (name, condition, detail = '') => condition ? pass(name, detail) : fail(name, detail)

process.env.VITE_REVERB_APP_KEY = ''

const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 5199, strictPort: false },
})
await server.listen()
const FRONTEND = (server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:5199').replace(/\/$/, '')

let authMode = 'signed-in'
let menuImage = '/fixtures/dish.svg'
// When set, the menu fixture also lists a sold-out dish (is_available: false).
let menuSoldOut = false
// When set, the restaurant has a second branch to switch to.
let menuTwoBranches = false
// When set, the signed-in profile is a platform administrator (C11).
let adminMode = false
let adminCategories = []
const categoryRequests = []
let notificationPath = '/orders/1'
let currentOrder = null

const nowIso = () => new Date().toISOString()

function orderFixture(overrides = {}) {
  return {
    id: 1,
    branch_id: 1,
    branch: { id: 1, name: 'Demo Kitchen', city: 'Lipjan', timezone: 'Europe/Belgrade', pickup_instructions: 'Collect at the counter.' },
    pickup_mode: 'asap',
    requested_pickup_at_utc: null,
    estimated_ready_at_utc: null,
    preparation_started_at_utc: null,
    status: 'pending',
    status_version: 1,
    total_cents: 800,
    server_time_utc: nowIso(),
    created_at: nowIso(),
    payment: { status: 'unpaid' },
    items: [{
      id: 11,
      product_name_snapshot: 'Demo Dish',
      quantity: 1,
      unit_price_cents: 800,
      line_total_cents: 800,
      note: null,
      options: [],
    }],
    status_history: [{ version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: nowIso() }],
    ready_time_history: [],
    ...overrides,
  }
}

function menuFixture(imageUrl, branchId = 1) {
  const branches = [
    { id: 1, name: 'Lipjan Counter', slug: 'lipjan-counter', city: 'Lipjan', open_now: true },
    { id: 2, name: 'Station Counter', slug: 'station-counter', city: 'Prishtinë', open_now: false },
  ]
  return {
    data: {
      restaurant: { id: 1, name: 'Demo Kitchen', slug: 'demo-kitchen', description: 'A calm test kitchen.', branches: menuTwoBranches ? branches : [branches[0]] },
      branch: {
        id: menuTwoBranches ? branchId : 1,
        name: menuTwoBranches && branchId === 2 ? 'Station Counter' : 'Lipjan Counter',
        slug: 'lipjan-counter',
        address_line_1: 'Rruga Demo 1',
        address_line_2: null,
        city: 'Lipjan',
        postal_code: '14000',
        contact_phone: null,
        timezone: 'Europe/Belgrade',
        opening_hours: [
          { weekday: 1, opens_at: '09:00', closes_at: '18:00', closes_next_day: false },
          { weekday: 2, opens_at: '09:00', closes_at: '18:00', closes_next_day: false },
          { weekday: 3, opens_at: '09:00', closes_at: '18:00', closes_next_day: false },
          { weekday: 4, opens_at: '09:00', closes_at: '18:00', closes_next_day: false },
          { weekday: 5, opens_at: '09:00', closes_at: '18:00', closes_next_day: false },
        ],
      },
      categories: [{
        id: 10,
        name: 'Pizza',
        slug: 'pizza',
        description: null,
        products: [{
          id: 101,
          name: 'Demo Dish',
          slug: 'demo-dish',
          description: 'A real fixture dish.',
          ingredients: null,
          allergens: null,
          price_cents: 800,
          prep_minutes: 10,
          image_url: imageUrl,
          is_available: true,
          groups: [],
        }, ...(menuSoldOut ? [{
          id: 102,
          name: 'Sold Out Dish',
          slug: 'sold-out-dish',
          description: 'Back tomorrow.',
          ingredients: null,
          allergens: null,
          price_cents: 650,
          prep_minutes: 10,
          image_url: imageUrl,
          is_available: false,
          groups: [],
        }] : [])],
      }],
    },
  }
}

// Directory fixture for the discovery filters: three types, two cities (or one, when singleCity is set).
const directoryCategories = { pizzeria: 'Pizzeria', bakery: 'Bakery', cafe: 'Cafe' }
let singleCity = false
const directoryRequests = []
// Hours for the open-now checks, fixed relative to today in the branch timezone:
// all day every day (open), only three days from now (closed), none (unknown).
const harnessWeekday = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  .indexOf(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', weekday: 'long' }).format(new Date())) + 1
const allWeek = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opens_at: '00:00', closes_at: '23:59', closes_next_day: false }))
const laterThisWeek = [{ weekday: ((harnessWeekday + 2) % 7) + 1, opens_at: '09:00', closes_at: '17:00', closes_next_day: false }]
const directoryHours = { Qendra: allWeek, Stacioni: allWeek, 'Beta Bakery': laterThisWeek, Sheshi: [] }
function directoryBranches() {
  const rows = [
    ['Alpha Pizza', 'pizzeria', 'Qendra', 'Lipjan', 5],
    ['Alpha Pizza', 'pizzeria', 'Stacioni', 'Ferizaj', 2],
    ['Beta Bakery', 'bakery', 'Qendra', 'Lipjan', 3],
    ['Gamma Cafe', 'cafe', 'Sheshi', 'Ferizaj', 1],
  ]
  return rows.map(([restaurant, category, name, city, dishes], index) => ({
    id: 100 + index,
    name,
    slug: `${name.toLowerCase()}-${index}`,
    address_line_1: `Rruga Test ${index + 1}`,
    city: singleCity ? 'Lipjan' : city,
    restaurant: { id: 50 + index, name: restaurant, slug: restaurant.toLowerCase().replace(/\s+/g, '-'), description: 'Fictional restaurant for the regression harness.', business_category: { slug: category, name: directoryCategories[category] } },
    available_products_count: dishes,
    timezone: 'Europe/Belgrade',
    opening_hours: restaurant === 'Beta Bakery' ? directoryHours['Beta Bakery'] : directoryHours[name],
    open_now: restaurant === 'Beta Bakery' ? false : name === 'Sheshi' ? null : true,
  }))
}
function directoryResponse(params) {
  directoryRequests.push(params.toString())
  const search = (params.get('search') ?? '').toLowerCase()
  const category = params.get('category') ?? ''
  const city = params.get('city') ?? ''
  const matches = (branch, except) => (!search || `${branch.restaurant.name} ${branch.name} ${branch.city}`.toLowerCase().includes(search))
    && (except === 'category' || !category || branch.restaurant.business_category.slug === category)
    && (except === 'city' || !city || branch.city === city)
    && (params.get('open_now') !== '1' || branch.open_now === true)
  const all = directoryBranches()
  const data = all.filter((branch) => matches(branch))
  if (params.get('sort') === 'dishes') data.sort((a, b) => b.available_products_count - a.available_products_count)
  const categories = Object.entries(directoryCategories).sort((a, b) => a[1].localeCompare(b[1]))
    .map(([slug, name]) => ({ slug, name, count: all.filter((branch) => branch.restaurant.business_category.slug === slug && matches(branch, 'category')).length }))
  const cities = [...new Set(all.map((branch) => branch.city))].sort()
    .map((name) => ({ name, count: all.filter((branch) => branch.city === name && matches(branch, 'city')).length }))
  return { data, meta: { current_page: 1, last_page: 1, total: data.length, filters: { categories, cities } } }
}

const profile = { id: 7, name: 'Test Customer', email: 'customer@example.invalid', is_platform_admin: false, memberships: [] }

const corsHeaders = (route) => ({
  'access-control-allow-origin': route.request().headers().origin || FRONTEND,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, accept, x-xsrf-token, idempotency-key, x-requested-with',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'cache-control': 'no-store',
})

const fulfillJson = (route, body, status = 200) => route.fulfill({
  status,
  headers: { ...corsHeaders(route), 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

async function installRoutes(context) {
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const pathname = url.pathname

    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders(route), body: '' })
    }

    if (pathname === '/fixtures/dish.svg') {
      return route.fulfill({ status: 200, headers: { ...corsHeaders(route), 'content-type': 'image/svg+xml' }, body: SVG_IMAGE })
    }
    if (pathname === '/fixtures/broken.svg') {
      return route.fulfill({ status: 404, headers: { ...corsHeaders(route), 'content-type': 'text/plain' }, body: 'missing' })
    }

    if (pathname.startsWith('/api/')) {
      if (pathname === '/api/auth/me') {
        return authMode === 'signed-in' ? fulfillJson(route, { data: { ...profile, is_platform_admin: adminMode } }) : fulfillJson(route, { data: null })
      }
      if (pathname === '/api/admin/categories' || pathname.startsWith('/api/admin/categories/')) {
        if (!adminMode) return fulfillJson(route, { message: 'Forbidden' }, 403)
        const method = request.method()
        const body = method === 'GET' ? null : JSON.parse(request.postData() || '{}')
        categoryRequests.push({ method, pathname, body })
        if (method === 'POST') {
          const created = { id: 100 + adminCategories.length, name: body.name, slug: body.slug, description: body.description, is_active: true, restaurants_count: 0 }
          adminCategories.push(created)
          return fulfillJson(route, { data: created }, 201)
        }
        if (method === 'PATCH') {
          const target = adminCategories.find((entry) => entry.id === Number(pathname.split('/').pop()))
          Object.assign(target, body)
          return fulfillJson(route, { data: target })
        }
        const sorted = [...adminCategories].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name))
        return fulfillJson(route, { data: sorted })
      }
      if (pathname === '/api/notifications/unread-count') {
        return fulfillJson(route, { data: { unread_count: 1 } })
      }
      if (pathname === '/api/notifications') {
        return fulfillJson(route, {
          data: [{
            id: 'n1',
            title: 'Order update',
            message: 'Your order has an update.',
            kind: 'order',
            order_id: 1,
            estimated_ready_at_utc: null,
            tracking_path: notificationPath,
            read_at: null,
            created_at: nowIso(),
          }],
          meta: { unread_count: 1 },
        })
      }
      if (/^\/api\/orders\/\d+\/pickup-code$/.test(pathname)) {
        const status = currentOrder?.status ?? 'pending'
        return fulfillJson(route, { data: { order_id: 1, status, available: false, used: false, code: null, message: 'No active pickup code.' } })
      }
      if (/^\/api\/orders\/\d+$/.test(pathname)) {
        return currentOrder ? fulfillJson(route, { data: currentOrder }) : fulfillJson(route, {}, 404)
      }
      if (pathname === '/api/orders') {
        return fulfillJson(route, { data: { data: currentOrder ? [currentOrder] : [] }, meta: { current_page: 1, last_page: 1, total: currentOrder ? 1 : 0 } })
      }
      if (/^\/api\/public\/branches\/\d+\/menu$/.test(pathname)) {
        return fulfillJson(route, menuFixture(menuImage, Number(pathname.split('/')[4])))
      }
      if (pathname === '/api/public/branches') {
        return fulfillJson(route, directoryResponse(url.searchParams))
      }
      if (pathname === '/api/broadcasting/auth') {
        return fulfillJson(route, { message: 'Unauthorized' }, 403)
      }
      return fulfillJson(route, { message: 'Not mocked.' }, 404)
    }

    return route.continue()
  })
}

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const context = await browser.newContext()
await installRoutes(context)
const page = await context.newPage()

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(`PAGEERROR: ${error.message}`))

async function gotoMenu() {
  await page.goto(`${FRONTEND}/menu/1`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => Boolean(document.querySelector('main section h1')), null, { timeout: 15000 })
}

async function waitForHeroSettled(expectImage) {
  await page.waitForFunction((wantImage) => {
    const section = document.querySelector('main section')
    const image = section?.querySelector('img')
    if (!wantImage) return !image
    return Boolean(image && image.complete && image.naturalWidth > 0)
  }, expectImage, { timeout: 15000 })
}

async function readHero() {
  return page.evaluate(() => {
    const section = document.querySelector('main section')
    const heading = section?.querySelector('h1')
    const image = section?.querySelector('img')
    const wrapper = image?.parentElement
    return {
      sectionRect: section?.getBoundingClientRect().toJSON() ?? null,
      headingRect: heading?.getBoundingClientRect().toJSON() ?? null,
      imageCount: section?.querySelectorAll('img').length ?? 0,
      imageNaturalWidth: image?.naturalWidth ?? 0,
      imageSrc: image?.getAttribute('src') ?? null,
      imageObjectFit: image ? getComputedStyle(image).objectFit : null,
      wrapperPosition: wrapper ? getComputedStyle(wrapper).position : null,
      wrapperZIndex: wrapper ? getComputedStyle(wrapper).zIndex : null,
      sectionIsolation: section ? getComputedStyle(section).isolation : null,
    }
  })
}

function isBenignConsoleError(text) {
  return /Failed to load resource|net::ERR|WebSocket|favicon|pusher/i.test(text)
}

async function runHeroRegression() {
  console.log('\n=== C01/C02: menu hero with a real persisted image ===')
  menuImage = '/fixtures/dish.svg'
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoMenu()
  await waitForHeroSettled(true)
  const withImage = await readHero()

  menuImage = null
  await gotoMenu()
  const withoutImage = await readHero()

  check('real image rendered', withImage.imageCount === 1 && withImage.imageNaturalWidth > 0, `naturalWidth=${withImage.imageNaturalWidth}`)
  check('hero media wrapper is absolutely positioned', withImage.wrapperPosition === 'absolute', `position=${withImage.wrapperPosition}`)
  check('hero media sits behind content', Number(withImage.wrapperZIndex) < 0 && withImage.sectionIsolation === 'isolate', `z=${withImage.wrapperZIndex}, isolation=${withImage.sectionIsolation}`)
  check('hero image keeps object-fit cover', withImage.imageObjectFit === 'cover', `object-fit=${withImage.imageObjectFit}`)

  const heightDelta = Math.abs(withImage.sectionRect.height - withoutImage.sectionRect.height)
  const headingDelta = Math.abs(withImage.headingRect.top - withoutImage.headingRect.top)
  check('hero does not expand with an image', heightDelta <= 8, `with=${withImage.sectionRect.height.toFixed(1)}px without=${withoutImage.sectionRect.height.toFixed(1)}px delta=${heightDelta.toFixed(1)}px`)
  check('heading is not pushed below the hero', headingDelta <= 8 && withImage.headingRect.top - withImage.sectionRect.top < 400, `delta=${headingDelta.toFixed(1)}px, offset=${(withImage.headingRect.top - withImage.sectionRect.top).toFixed(1)}px`)

  results.hero = {
    withImage: { height: withImage.sectionRect.height, headingTop: withImage.headingRect.top, naturalWidth: withImage.imageNaturalWidth },
    withoutImage: { height: withoutImage.sectionRect.height, headingTop: withoutImage.headingRect.top },
  }

  console.log('\n=== C07: broken image fallback ===')
  menuImage = '/fixtures/broken.svg'
  await gotoMenu()
  await page.waitForFunction(() => {
    const section = document.querySelector('main section')
    const row = document.querySelector('[id^="menu-product-"]')?.closest('li')
    return Boolean(section && !section.querySelector('img') && row && row.querySelector('span[aria-hidden="true"] svg'))
  }, null, { timeout: 15000 })
  const broken = await readHero()
  check('broken hero image leaves no oversized block', broken.sectionRect.height < 500, `height=${broken.sectionRect.height.toFixed(1)}px`)
  const fallback = await page.evaluate(() => {
    const row = document.querySelector('[id^="menu-product-"]')?.closest('li')
    const mark = row?.querySelector('[data-media-placeholder] svg')
    return { hasMark: Boolean(mark), hasImage: Boolean(row?.querySelector('img')) }
  })
  check('row falls back to the illustrated plate placeholder', fallback.hasMark && !fallback.hasImage, JSON.stringify(fallback))
}

async function readOrderState() {
  await page.waitForFunction(() => Boolean(document.querySelector('#status-heading')), null, { timeout: 15000 })
  return page.evaluate(() => {
    const statusSection = document.querySelector('section[aria-labelledby="status-heading"]')
    const paymentSection = document.querySelector('section[aria-labelledby="preparation-heading"]')
    const paymentLabel = [...(paymentSection?.querySelectorAll('dt') ?? [])].find((dt) => dt.textContent?.trim() === 'Payment')
    return {
      status: document.querySelector('#status-heading')?.textContent?.trim() ?? null,
      statusText: statusSection?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      payment: paymentLabel?.nextElementSibling?.textContent?.trim() ?? null,
    }
  })
}

async function openOrder(fixture) {
  currentOrder = fixture
  await page.goto(`${FRONTEND}/orders/1`, { waitUntil: 'networkidle' })
  return readOrderState()
}

async function runPaymentMatrix() {
  console.log('\n=== C03: payment presentation matrix ===')
  const now = nowIso()
  const history = (statuses) => statuses.map((status, index) => ({
    version: index + 1,
    from_status: index === 0 ? null : statuses[index - 1],
    to_status: status,
    reason: null,
    changed_at_utc: now,
  }))

  const cases = [
    {
      name: 'rejected/unpaid',
      fixture: orderFixture({ status: 'rejected', payment: { status: 'unpaid' }, status_history: history(['pending', 'rejected']) }),
      status: 'Rejected',
      payment: 'No payment was collected.',
      banner: 'No payment was collected.',
    },
    {
      name: 'cancelled/unpaid',
      fixture: orderFixture({ status: 'cancelled', payment: { status: 'unpaid' }, status_history: history(['pending', 'cancelled']) }),
      status: 'Cancelled',
      payment: 'No payment was collected.',
      banner: 'No payment was collected.',
    },
    {
      name: 'cancelled/paid',
      fixture: orderFixture({ status: 'cancelled', payment: { status: 'paid' }, status_history: history(['pending', 'accepted', 'ready', 'cancelled']) }),
      status: 'Cancelled',
      payment: 'Paid before it was cancelled. Contact the restaurant about a refund.',
      banner: 'Paid before it was cancelled. Contact the restaurant about a refund.',
    },
    {
      name: 'pending/unpaid',
      fixture: orderFixture({ status: 'pending', payment: { status: 'unpaid' } }),
      status: 'Placed',
      payment: 'Not paid. Pay at the counter.',
      banner: null,
    },
    {
      name: 'completed/paid',
      fixture: orderFixture({ status: 'completed', payment: { status: 'paid' }, status_history: history(['pending', 'accepted', 'preparing', 'ready', 'completed']) }),
      status: 'Collected',
      payment: 'Paid.',
      banner: null,
    },
  ]

  for (const testCase of cases) {
    const state = await openOrder(testCase.fixture)
    check(`payment ${testCase.name}: status`, state.status === testCase.status, `expected ${testCase.status}, saw ${state.status}`)
    check(`payment ${testCase.name}: detail row`, state.payment === testCase.payment, `saw ${state.payment}`)
    if (testCase.banner) {
      check(`payment ${testCase.name}: banner`, state.statusText.includes(testCase.banner), state.statusText.slice(0, 160))
    }
    const contradiction = state.statusText.includes('No payment was collected.') && (state.payment === 'Not paid. Pay at the counter.' || state.payment === 'Paid.')
    check(`payment ${testCase.name}: no contradiction`, !contradiction, `${state.statusText.slice(0, 120)} | ${state.payment}`)
    results[`payment_${testCase.name}`] = state
  }
}

async function runProgressAccessibility() {
  console.log('\n=== C04: accessible order progress ===')
  const fixture = orderFixture({
    status: 'preparing',
    payment: { status: 'unpaid' },
    status_history: [
      { version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: nowIso() },
      { version: 2, from_status: 'pending', to_status: 'accepted', reason: null, changed_at_utc: nowIso() },
      { version: 3, from_status: 'accepted', to_status: 'preparing', reason: null, changed_at_utc: nowIso() },
    ],
  })
  await openOrder(fixture)
  const stages = await page.$$eval('ol[aria-label="Order progress"] li', (nodes) => nodes.map((node) => ({
    current: node.getAttribute('aria-current'),
    text: node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  })))
  results.progressStages = stages
  const current = stages.filter((stage) => stage.current === 'step')
  check('exactly one stage is aria-current=step', current.length === 1, JSON.stringify(stages))
  check('current stage announces "Current step"', current[0]?.text.includes('Current step') === true, current[0]?.text ?? 'missing')
  check('completed stages announce "Done"', stages[0]?.text.includes('Done') === true && stages[1]?.text.includes('Done') === true, JSON.stringify(stages.slice(0, 2)))
  check('upcoming stages announce "Upcoming"', stages[3]?.text.includes('Upcoming') === true && stages[4]?.text.includes('Upcoming') === true, JSON.stringify(stages.slice(3)))
  check('visual "now" marker is hidden from assistive tech', !current[0]?.text.includes('· now'), current[0]?.text ?? 'missing')
}

async function runNotificationSecurity() {
  console.log('\n=== C05: notification navigation security ===')
  authMode = 'signed-in'
  menuImage = '/fixtures/dish.svg'
  notificationPath = '/\\evil.example'
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Notifications/ }).first().click()
  const anchor = page.locator('section[aria-label="Notifications"] a').first()
  await anchor.waitFor({ state: 'visible', timeout: 10000 })
  const href = await anchor.getAttribute('href')
  const resolved = await anchor.evaluate((element) => element.href)
  const origin = new URL(FRONTEND).origin
  const resolvedUrl = new URL(resolved)
  check('backslash notification is rejected', href === '/orders/1', `href=${href}`)
  check('notification target stays same-origin', resolvedUrl.origin === origin, resolved)
  check('notification target is not the attacker host', !resolved.includes('evil.example'), resolved)

  notificationPath = '/orders/1?ref=notification'
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Notifications/ }).first().click()
  const validAnchor = page.locator('section[aria-label="Notifications"] a').first()
  await validAnchor.waitFor({ state: 'visible', timeout: 10000 })
  const validHref = await validAnchor.getAttribute('href')
  check('valid internal notification path is preserved', validHref === '/orders/1?ref=notification', `href=${validHref}`)
}

async function runCustomerNavigation() {
  console.log('\n=== C06: customer navigation ===')
  menuImage = '/fixtures/dish.svg'
  notificationPath = '/orders/1'

  authMode = 'signed-out'
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => Boolean(document.querySelector('a[href="/login"]')), null, { timeout: 10000 })
  const signedOut = await page.evaluate(() => ({
    signIn: Boolean(document.querySelector('a[href="/login"]')),
    register: Boolean(document.querySelector('a[href="/register"]')),
    account: Boolean(document.querySelector('nav[aria-label="Main"] a[href="/account"]')),
    signOut: [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Sign out'),
  }))
  check('signed-out header shows sign-in and registration', signedOut.signIn && signedOut.register, JSON.stringify(signedOut))
  check('signed-out header hides account and sign-out', !signedOut.account && !signedOut.signOut, JSON.stringify(signedOut))

  authMode = 'signed-in'
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Sign out'), null, { timeout: 10000 })
  const signedIn = await page.evaluate(() => ({
    join: Boolean(document.querySelector('a[href="/register"]')),
    account: Boolean(document.querySelector('nav[aria-label="Main"] a[href="/account"]')),
    signOut: [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Sign out'),
    notifications: [...document.querySelectorAll('button')].some((button) => /Notifications/.test(button.textContent ?? '')),
  }))
  check('signed-in header shows account and sign-out', signedIn.account && signedIn.signOut, JSON.stringify(signedIn))
  check('signed-in header hides registration prompts', !signedIn.join, JSON.stringify(signedIn))
  check('signed-in header shows notifications', signedIn.notifications, JSON.stringify(signedIn))
}

async function runResponsiveAudit() {
  console.log('\n=== C07: responsive customer audit ===')
  const widths = []
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    menuImage = '/fixtures/dish.svg'
    await gotoMenu()
    await waitForHeroSettled(true)
    const measurement = await readHero()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    widths.push({
      width: viewport.width,
      overflow,
      heroHeight: measurement.sectionRect.height,
      headingOffset: measurement.headingRect.top - measurement.sectionRect.top,
      position: measurement.wrapperPosition,
    })
    check(`${viewport.width}px: no horizontal overflow`, overflow <= 1, `overflow=${overflow}px`)
    check(`${viewport.width}px: hero image stays absolute`, measurement.wrapperPosition === 'absolute', `position=${measurement.wrapperPosition}`)
    check(`${viewport.width}px: hero content stays inside the hero`, measurement.headingRect.top - measurement.sectionRect.top < 400, `offset=${(measurement.headingRect.top - measurement.sectionRect.top).toFixed(1)}px`)
  }
  results.responsive = widths

  console.log('\n=== C07: dialogs remain usable ===')
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    menuImage = '/fixtures/dish.svg'
    await gotoMenu()
    await waitForHeroSettled(true)
    await page.locator('[id^="menu-product-"]').first().click()
    const dialog = page.locator('dialog[open]')
    await dialog.waitFor({ state: 'visible', timeout: 10000 })
    const box = await dialog.boundingBox()
    const addVisible = await dialog.getByRole('button', { name: /Add to cart/ }).isVisible()
    check(`${width}px: dialog fits the viewport`, Boolean(box && box.width <= width + 1), box ? `width=${box.width}` : 'no box')
    check(`${width}px: dialog add button usable`, addVisible)
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 10000 })
  }

  console.log('\n=== C07: terminal payment copy at mobile width ===')
  await page.setViewportSize({ width: 320, height: 800 })
  const mobileState = await openOrder(orderFixture({ status: 'rejected', payment: { status: 'unpaid' }, status_history: [
    { version: 1, from_status: null, to_status: 'pending', reason: null, changed_at_utc: nowIso() },
    { version: 2, from_status: 'pending', to_status: 'rejected', reason: 'Test', changed_at_utc: nowIso() },
  ] }))
  check('320px: rejected payment copy stays consistent', mobileState.payment === 'No payment was collected.' && mobileState.statusText.includes('No payment was collected.'), JSON.stringify(mobileState))
}

async function runHoursPresentation() {
  console.log('\n=== C06: grouped opening-hours presentation ===')
  await page.setViewportSize({ width: 1280, height: 900 })
  menuImage = null
  await gotoMenu()
  const hours = await page.evaluate(() => {
    const aside = document.querySelector('aside')
    return aside?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  })
  check('grouped weekday hours render', hours.includes('Monday–Friday') && hours.includes('09:00–18:00'), hours.slice(0, 220))
}

async function runDirectoryFilters() {
  console.log('\n=== C07: directory filters (category, city, sort) ===')
  const heading = page.locator('#results-heading')
  const settle = async (text) => { await page.waitForFunction((expected) => document.querySelector('#results-heading')?.textContent?.includes(expected), text, { timeout: 8000 }) }

  for (const [width, height] of [[390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
    await settle('4 restaurants')
    const layout = await page.evaluate(() => {
      const card = document.querySelector('main ul li a')?.getBoundingClientRect()
      const chips = document.querySelector('[role="group"][aria-label="Restaurant type"]')?.getBoundingClientRect()
      return { cardTop: card?.top ?? 9999, chipsHeight: chips?.height ?? 0, overflow: document.documentElement.scrollWidth - window.innerWidth }
    })
    check(`first result starts above the fold at ${width}x${height}`, layout.cardTop < height - 120, `card top ${Math.round(layout.cardTop)}px`)
    check(`category chips stay one row at ${width}px`, layout.chipsHeight > 0 && layout.chipsHeight < 56, `${Math.round(layout.chipsHeight)}px tall`)
    check(`directory has no horizontal overflow at ${width}px`, layout.overflow <= 0, `${layout.overflow}px`)
  }

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await settle('4 restaurants')
  check('cards show the restaurant type', (await page.locator('main ul li a').first().textContent())?.startsWith('Pizzeria') === true)
  check('city choice shown when there are two cities', await page.getByLabel('City').isVisible())

  await page.getByRole('button', { name: /^Pizzeria/ }).click()
  await settle('2 restaurants · Pizzeria')
  check('category chip filters and is pressed', new URL(page.url()).searchParams.get('category') === 'pizzeria'
    && await page.getByRole('button', { name: /^Pizzeria/ }).getAttribute('aria-pressed') === 'true', page.url())
  check('category goes to the API', directoryRequests.at(-1)?.includes('category=pizzeria') === true, directoryRequests.at(-1))

  await page.getByLabel('City').selectOption('Ferizaj')
  await settle('1 restaurant · Pizzeria in Ferizaj')
  check('city combines with category', (await heading.textContent()) === '1 restaurant · Pizzeria in Ferizaj')
  check('a type with nothing left is disabled, not hidden', await page.getByRole('button', { name: /^Bakery/ }).isDisabled())

  const sorted = page.waitForRequest((request) => request.url().includes('/api/public/branches') && request.url().includes('sort=dishes'))
  await page.getByLabel('Sort').selectOption('dishes')
  await page.waitForURL(/sort=dishes/)
  const sortRequest = new URL((await sorted).url())
  check('sort goes to the URL and the API', sortRequest.searchParams.get('sort') === 'dishes' && sortRequest.searchParams.get('city') === 'Ferizaj', sortRequest.search)

  await page.goBack()
  await page.waitForURL((url) => !url.searchParams.has('sort'))
  await page.goBack()
  await settle('2 restaurants · Pizzeria')
  check('Back undoes one filter at a time', !new URL(page.url()).searchParams.has('city'), page.url())

  await page.goto(`${FRONTEND}/menu?category=bakery&city=Ferizaj`, { waitUntil: 'networkidle' })
  await settle('0 restaurants')
  check('a shared filtered link restores the filters', await page.getByRole('button', { name: /^Bakery/ }).getAttribute('aria-pressed') === 'true'
    && await page.getByLabel('City').inputValue() === 'Ferizaj')
  check('empty state names the filters', (await page.locator('main').textContent())?.includes('No bakery in Ferizaj is taking orders right now.') === true)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await settle('4 restaurants')
  check('clear filters returns the full list', new URL(page.url()).search === '', page.url())

  singleCity = true
  await page.goto(`${FRONTEND}/menu`, { waitUntil: 'networkidle' })
  await settle('4 restaurants')
  check('no city choice when there is only one city', await page.getByLabel('City').count() === 0)
  singleCity = false

  console.log('\n=== C08: open now ===')
  const cardText = async (name) => (await page.locator('main ul li a', { hasText: name }).first().textContent()) ?? ''
  check('an all-day branch says it is open 24 hours', (await cardText('Qendra')).includes('Open 24 hours'))
  check('a branch closed today says so', (await cardText('Beta Bakery')).includes('Closed now'))
  check('a branch without hours makes no claim', !/Open|Closed/.test(await cardText('Gamma Cafe')))

  const openNow = page.getByRole('button', { name: 'Open now' })
  const openRequest = page.waitForRequest((request) => request.url().includes('/api/public/branches') && request.url().includes('open_now=1'))
  await openNow.click()
  await settle('2 restaurants · open now')
  check('open now filters through the URL and the API', new URL(page.url()).searchParams.get('open_now') === '1'
    && new URL((await openRequest).url()).searchParams.get('open_now') === '1', page.url())
  check('open now is a pressed toggle, apart from the type chips', await openNow.getAttribute('aria-pressed') === 'true'
    && await page.locator('[role="group"][aria-label="Restaurant type"]').getByRole('button', { name: 'Open now' }).count() === 0)
  check('only open branches remain', (await page.locator('main ul li a').count()) === 2)

  await openNow.click()
  await settle('4 restaurants')
  check('open now turns off again', !new URL(page.url()).searchParams.has('open_now') && await openNow.getAttribute('aria-pressed') === 'false', page.url())

  await page.goto(`${FRONTEND}/menu?open_now=1&category=bakery`, { waitUntil: 'networkidle' })
  await settle('0 restaurants')
  check('empty state says nothing of that kind is open', (await page.locator('main').textContent())?.includes('No bakery is open right now.') === true)

  for (const [width, height] of [[390, 844], [360, 740]]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${FRONTEND}/menu?open_now=1`, { waitUntil: 'networkidle' })
    await settle('2 restaurants · open now')
    const layout = await page.evaluate(() => {
      const row = document.querySelector('[role="group"][aria-label="Restaurant type"]')?.parentElement?.getBoundingClientRect()
      const card = document.querySelector('main ul li a')?.getBoundingClientRect()
      return { rowHeight: row?.height ?? 0, cardTop: card?.top ?? 9999, overflow: document.documentElement.scrollWidth - window.innerWidth }
    })
    check(`open now keeps the chip row to one line at ${width}px`, layout.rowHeight > 0 && layout.rowHeight < 56, `${Math.round(layout.rowHeight)}px tall`)
    check(`with open now on, the first result is above the fold at ${width}x${height}`, layout.cardTop < height - 120 && layout.overflow <= 0, `card top ${Math.round(layout.cardTop)}px, overflow ${layout.overflow}px`)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function runSoldOut() {
  console.log('\n=== C09: sold-out dishes are labelled, not hidden ===')
  menuSoldOut = true
  menuImage = '/fixtures/dish.svg'
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    await page.setViewportSize({ width, height })
    await gotoMenu()
    const state = await page.evaluate(() => {
      const card = document.getElementById('menu-product-102')
      const available = document.getElementById('menu-product-101')
      const hero = document.querySelector('main section')?.textContent ?? ''
      const rect = card?.getBoundingClientRect()
      return {
        listed: Boolean(card),
        label: card?.textContent?.includes('Sold out') ?? false,
        price: card?.textContent?.includes('6.50') ?? false,
        interactive: Boolean(card && (card.tagName === 'BUTTON' || card.querySelector('button, a'))),
        availableIsButton: available?.tagName === 'BUTTON',
        heroCount: hero.includes('1 available · 1 sold out'),
        fits: rect ? rect.right <= window.innerWidth : false,
      }
    })
    check(`sold-out dish is listed at ${width}px`, state.listed && state.label && state.price, JSON.stringify(state))
    check(`sold-out dish cannot be opened or added at ${width}px`, !state.interactive && state.availableIsButton, JSON.stringify(state))
    check(`menu header counts orderable and sold-out dishes at ${width}px`, state.heroCount, JSON.stringify(state))
    check(`sold-out card fits the screen at ${width}px`, state.fits, JSON.stringify(state))
  }
  await page.locator('#menu-product-102').click({ force: true })
  check('clicking a sold-out dish opens no dialog', (await page.locator('dialog[open]').count()) === 0)
  menuSoldOut = false
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function runBranchSwitching() {
  console.log('\n=== C10: switching branch on the restaurant page ===')
  menuImage = '/fixtures/dish.svg'
  await page.setViewportSize({ width: 1280, height: 900 })
  await gotoMenu()
  check('a single-branch restaurant shows no location switcher', (await page.locator('nav[aria-labelledby="branch-switcher-title"]').count()) === 0)
  menuTwoBranches = true
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    await page.setViewportSize({ width, height })
    await gotoMenu()
    const state = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-labelledby="branch-switcher-title"]')
      const current = nav?.querySelector('[aria-current="page"]')
      const link = nav?.querySelector('a[href="/menu/2"]')
      const rect = nav?.getBoundingClientRect()
      return {
        title: nav?.querySelector('#branch-switcher-title')?.textContent ?? '',
        current: current?.textContent ?? '',
        link: link?.textContent ?? '',
        tapHeight: link?.getBoundingClientRect().height ?? 0,
        fits: rect ? rect.right <= window.innerWidth + 0.5 : false,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    check(`the switcher names both locations at ${width}px`, state.title.startsWith('2 locations') && state.current.includes('Lipjan Counter') && state.link.includes('Station Counter'), JSON.stringify(state))
    check(`the other location says it is closed to screen readers at ${width}px`, state.link.includes('closed now') && state.current.includes('open now'), JSON.stringify(state))
    check(`location links are at least 44px tall and fit at ${width}px`, state.tapHeight >= 44 && state.fits && state.overflow <= 0, JSON.stringify(state))
  }
  await page.locator('nav[aria-labelledby="branch-switcher-title"] a[href="/menu/2"]').click()
  await page.waitForFunction(() => location.pathname === '/menu/2' && document.querySelector('nav[aria-labelledby="branch-switcher-title"] [aria-current="page"]')?.textContent?.includes('Station Counter'), null, { timeout: 10000 })
  check('choosing a location opens that branch menu', (await page.locator('main section p').first().textContent())?.includes('Station Counter') === true)
  await page.goBack({ waitUntil: 'networkidle' })
  await page.waitForFunction(() => location.pathname === '/menu/1', null, { timeout: 10000 })
  check('Back returns to the first location', (await page.locator('main section p').first().textContent())?.includes('Lipjan Counter') === true)
  menuTwoBranches = false
  await page.setViewportSize({ width: 1280, height: 900 })
}

async function runAdminCategories() {
  console.log('\n=== C11: administrator restaurant types ===')
  adminCategories = [
    { id: 1, name: 'Bakery', slug: 'bakery', description: 'Bread and pastries.', is_active: true, restaurants_count: 2 },
    { id: 2, name: 'Pizzeria', slug: 'pizzeria', description: null, is_active: true, restaurants_count: 1 },
    { id: 3, name: 'Archived', slug: 'archived', description: null, is_active: false, restaurants_count: 0 },
  ]
  await page.goto(`${FRONTEND}/admin/categories`, { waitUntil: 'networkidle' })
  check('a customer sees the restricted message, not the types', (await page.getByText('You do not have access to this area.').count()) === 1 && (await page.getByText('Bread and pastries.').count()) === 0)
  adminMode = true
  for (const [width, height] of [[360, 740], [1280, 900]]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${FRONTEND}/admin/categories`, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'All types' }).waitFor({ timeout: 10000 })
    const state = await page.evaluate(() => ({
      names: [...document.querySelectorAll('main li h3')].map((node) => node.textContent),
      summary: document.querySelector('main')?.textContent?.includes('2 active types · 1 inactive') ?? false,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }))
    check(`types are listed active first with a summary at ${width}px`, state.names.join(',') === 'Bakery,Pizzeria,Archived' && state.summary, JSON.stringify(state))
    check(`the types page fits the screen at ${width}px`, state.overflow <= 0, `overflow ${state.overflow}px`)
  }
  const addForm = page.locator('form[aria-labelledby="add-type-title"]')
  await addForm.getByRole('textbox', { name: /^Name/ }).fill('Bakery')
  await addForm.getByRole('button', { name: 'Add type' }).click()
  check('a duplicate name is caught before sending', (await addForm.getByText('Another type already has this name.').count()) === 1 && !categoryRequests.some((entry) => entry.method === 'POST'))
  await addForm.getByRole('textbox', { name: /^Name/ }).fill('Ëmbëlsira & Kafe')
  await addForm.getByRole('button', { name: 'Add type' }).click()
  await page.getByText('Ëmbëlsira & Kafe added.').waitFor({ timeout: 10000 })
  const posted = categoryRequests.find((entry) => entry.method === 'POST')?.body
  // The form has no web address field: the name typed above decides it.
  check('the web address name follows the name', posted?.slug === 'embelsira-kafe', JSON.stringify(posted))
  check('adding a type sends only name, slug and description', JSON.stringify(posted) === JSON.stringify({ name: 'Ëmbëlsira & Kafe', slug: 'embelsira-kafe', description: null }), JSON.stringify(posted))
  await page.locator('main li', { hasText: 'Bakery' }).getByRole('button', { name: 'Deactivate' }).click()
  const dialog = page.getByRole('dialog')
  check('deactivating explains that restaurants keep the type', ((await dialog.textContent()) ?? '').includes('2 restaurants keep this type'))
  await dialog.getByRole('button', { name: 'Deactivate' }).click()
  await page.getByText('Bakery is inactive.').waitFor({ timeout: 10000 })
  const patched = categoryRequests.find((entry) => entry.method === 'PATCH')
  check('deactivating sends is_active false for that type only', patched?.pathname === '/api/admin/categories/1' && JSON.stringify(patched.body) === '{"is_active":false}', JSON.stringify(patched))
  adminMode = false
  await page.setViewportSize({ width: 1280, height: 900 })
}

try {
  await runHeroRegression()
  await runPaymentMatrix()
  await runProgressAccessibility()
  await runNotificationSecurity()
  await runCustomerNavigation()
  await runResponsiveAudit()
  await runHoursPresentation()
  await runDirectoryFilters()
  await runSoldOut()
  await runBranchSwitching()
  await runAdminCategories()
} catch (error) {
  fail('harness error', error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error))
} finally {
  const remainingErrors = consoleErrors.filter((text) => !isBenignConsoleError(text))
  check('no application-originated console errors', remainingErrors.length === 0, remainingErrors.slice(0, 3).join(' | '))
  results.consoleErrors = consoleErrors
  console.log('\n=== Result ===')
  results.pass = problems.length === 0
  results.problems = problems
  console.log(JSON.stringify(results, null, 2))
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
  await server.close().catch(() => {})
}

process.exitCode = problems.length === 0 ? 0 : 1
