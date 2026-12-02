import { chromium } from 'playwright'

/**
 * Sofra realtime acceptance harness.
 *
 * Authentication uses the real frontend login form. Credentials are supplied
 * through environment variables and are never printed. The harness observes the
 * application's own network requests, WebSocket frames and visible UI instead of
 * recreating Echo/Pusher inside the page.
 *
 * Required environment:
 *   SOFRA_CUSTOMER_EMAIL, SOFRA_CUSTOMER_PASSWORD
 *   SOFRA_STAFF_EMAIL, SOFRA_STAFF_PASSWORD
 * Optional:
 *   SOFRA_SCENARIO (t07 | t10, default t07)
 *   SOFRA_ORDER_ID (default 19), SOFRA_STAFF_BRANCH_ID (default 4)
 *   SOFRA_OTHER_ORDER_ID (default 22) for the T07 negative authorization check
 *   SOFRA_PRODUCT_NAME (default "Demo Cheese pastry") used by T10 checkout
 *   SOFRA_FRONTEND (default http://127.0.0.1:5173)
 *   SOFRA_API (default http://127.0.0.1:8000)
 *
 * T10 creates its own order through the real checkout UI so the staff
 * transition is always valid; it never inserts rows directly.
 */

const FRONTEND = (process.env.SOFRA_FRONTEND || 'http://127.0.0.1:5173').replace(/\/$/, '')
const API = (process.env.SOFRA_API || 'http://127.0.0.1:8000').replace(/\/$/, '')
const SCENARIO = (process.env.SOFRA_SCENARIO || 't07').toLowerCase()
const ORDER_ID = Number(process.env.SOFRA_ORDER_ID || 19)
const OTHER_ORDER_ID = Number(process.env.SOFRA_OTHER_ORDER_ID || 22)
const BRANCH_ID = Number(process.env.SOFRA_STAFF_BRANCH_ID || 4)
const PRODUCT_NAME = process.env.SOFRA_PRODUCT_NAME || 'Demo Cheese pastry'
const RECOVERY_TIMEOUT_MS = 30_000

const required = ['SOFRA_CUSTOMER_EMAIL', 'SOFRA_CUSTOMER_PASSWORD', 'SOFRA_STAFF_EMAIL', 'SOFRA_STAFF_PASSWORD']
const missing = required.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(', ')}`)
  process.exit(2)
}

const results = {}
const problems = []
const fail = (message) => { problems.push(message); console.error(`FAIL: ${message}`) }
const pass = (message) => console.log(`PASS: ${message}`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForStage(check, timeoutMs, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return true
    await sleep(intervalMs)
  }
  return false
}

async function login(page, email, password, label) {
  await page.goto(`${FRONTEND}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('[id="auth-email"]', { timeout: 30000 })
  await page.fill('[id="auth-email"]', email)
  await page.fill('[id="auth-password"]', password)
  await page.click('[type="submit"]')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 })
  await page.waitForLoadState('networkidle')
  pass(`${label} login reached ${new URL(page.url()).pathname}`)
}

function readStatus(page) {
  return page.evaluate(() => document.querySelector('#status-heading')?.nextElementSibling?.textContent?.trim() ?? null)
}

function readLive(page) {
  return page.evaluate(() => {
    const span = [...document.querySelectorAll('span')].find((element) => element.textContent?.trim().startsWith('Live updates:'))
    return span ? span.textContent.trim().replace('Live updates:', '').trim() : null
  })
}

function readNavigatorOnline(page) {
  return page.evaluate(() => navigator.onLine)
}

const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-sandbox',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-features=TranslateUI,BackForwardCache,MediaRouter,OptimizationHints',
    '--renderer-process-limit=2',
  ],
})
const customerContext = await browser.newContext()
const staffContext = await browser.newContext()
// Product imagery is irrelevant to the realtime assertions; dropping it keeps
// the constrained CI host from exhausting sockets while the menu page loads.
for (const context of [customerContext, staffContext]) {
  await context.route('**/*', (route) => {
    const type = route.request().resourceType()
    if (type === 'image' || type === 'font' || type === 'media') return route.abort()
    return route.continue()
  })
}
const customerPage = await customerContext.newPage()
const staffPage = await staffContext.newPage()

const broadcast = []
customerPage.on('request', (request) => {
  if (!request.url().includes('/api/broadcasting/auth')) return
  let channel = null
  try { channel = JSON.parse(request.postData() || '{}').channel_name ?? null } catch { channel = null }
  broadcast.push({ channel, method: request.method(), url: request.url(), at: Date.now(), status: null })
})
customerPage.on('response', (response) => {
  if (!response.url().includes('/api/broadcasting/auth')) return
  const entry = [...broadcast].reverse().find((item) => item.url === response.url() && item.status === null)
  if (entry) entry.status = response.status()
})

const socketFrames = []
const socketOpened = []
customerPage.on('websocket', (socket) => {
  socketOpened.push({ url: socket.url(), at: Date.now() })
  socket.on('framereceived', (frame) => {
    const payload = typeof frame.payload === 'string' ? frame.payload : frame.payload?.toString?.('utf8') ?? ''
    if (payload.includes('OrderStateChanged')) socketFrames.push({ payload, at: Date.now() })
  })
})

const orderReads = []
customerPage.on('response', async (response) => {
  const match = response.url().match(/\/api\/orders\/(\d+)$/)
  if (!match) return
  const entry = { orderId: Number(match[1]), at: Date.now(), method: response.request().method(), status: response.status(), statusVersion: null, orderStatus: null }
  if (response.status() === 200) {
    try {
      const body = await response.json()
      entry.orderStatus = body?.data?.status ?? null
      entry.statusVersion = body?.data?.status_version ?? null
    } catch { /* body not JSON */ }
  }
  orderReads.push(entry)
})

async function openCustomerOrder(orderId = ORDER_ID) {
  await customerPage.goto(`${FRONTEND}/orders/${orderId}`)
  await customerPage.waitForLoadState('networkidle')
  await customerPage.waitForFunction(
    () => document.querySelector('#status-heading')?.nextElementSibling?.textContent?.trim(),
    null,
    { timeout: 15000 },
  )
  const timeOrigin = await customerPage.evaluate(() => performance.timeOrigin)
  return { timeOrigin, initialStatus: await readStatus(customerPage), initialLive: await readLive(customerPage) }
}

async function createOrderThroughUi() {
  await customerPage.goto(`${FRONTEND}/menu/${BRANCH_ID}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await customerPage.waitForLoadState('networkidle')
  const dish = customerPage.getByRole('button', { name: `View details for ${PRODUCT_NAME}` })
  await dish.waitFor({ state: 'visible', timeout: 15000 })
  await dish.click()
  const dialog = customerPage.locator('dialog[open]')
  await dialog.getByRole('button', { name: /Add to cart/ }).click()
  await dialog.waitFor({ state: 'hidden', timeout: 15000 })

  await customerPage.goto(`${FRONTEND}/cart`)
  await customerPage.waitForLoadState('networkidle')
  const place = customerPage.getByRole('button', { name: /^Place order/ })
  await place.waitFor({ state: 'visible', timeout: 15000 })
  await customerPage.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent?.trim().startsWith('Place order'))
    return Boolean(button && !button.disabled)
  }, null, { timeout: 20000 })
  await place.click()
  await customerPage.waitForURL(/\/orders\/\d+$/, { timeout: 20000 })
  const orderId = Number(new URL(customerPage.url()).pathname.split('/').pop())
  if (!Number.isInteger(orderId) || orderId < 1) throw new Error(`checkout returned an invalid order route: ${customerPage.url()}`)
  return orderId
}

async function openStaffOrderCard(orderId = ORDER_ID) {
  await staffPage.goto(`${FRONTEND}/manage/branches/${BRANCH_ID}/orders`)
  await staffPage.waitForLoadState('networkidle')
  const card = staffPage.locator('li', { hasText: `Order #${orderId}` }).first()
  await card.waitFor({ state: 'visible', timeout: 15000 })
  return card
}

async function runT07() {
  const { timeOrigin, initialStatus } = await openCustomerOrder()
  results.orderId = ORDER_ID
  results.initialStatus = initialStatus
  console.log(`Order ${ORDER_ID} initial status: ${initialStatus}`)

  const connected = await waitForStage(async () => (await readLive(customerPage)) === 'Connected', 15000)
  if (connected) pass('customer realtime transport connected')
  else fail('customer realtime transport never reported connected')

  const authorized = await (async () => {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      const own = broadcast.find((item) => item.channel === `private-orders.${ORDER_ID}` && item.status !== null)
      if (own) return own
      await sleep(250)
    }
    return null
  })()
  results.privateSubscription = authorized ? `${authorized.status} for ${authorized.channel}` : 'no authorization request observed'
  if (authorized?.status === 200) pass(`private channel ${authorized.channel} authorized (200)`)
  else fail(`private channel authorization did not succeed: ${results.privateSubscription}`)

  console.log('\n=== T07: staff changes status through the real UI ===')
  const card = await openStaffOrderCard()
  await card.getByRole('button', { name: 'Accept', exact: true }).click()
  await staffPage.getByRole('button', { name: 'Accept order' }).click()
  await staffPage.waitForFunction(
    (text) => document.body.textContent?.includes(text),
    `Order #${ORDER_ID} accepted.`,
    { timeout: 15000 },
  )
  pass('manager accepted the order through the staff UI')

  const startedAt = Date.now()
  const updated = await (async () => {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      const current = await readStatus(customerPage)
      if (current && current !== initialStatus) return current
      await sleep(200)
    }
    return null
  })()
  results.elapsedMs = Date.now() - startedAt
  results.newStatus = updated
  if (updated) pass(`customer UI updated to "${updated}" without interaction in ${results.elapsedMs}ms`)
  else fail('customer UI did not update within 10 seconds')

  results.eventReceived = socketFrames.length > 0
  if (results.eventReceived) pass(`OrderStateChanged received over the private channel (${socketFrames.length} frame(s))`)
  else fail('no OrderStateChanged frame received on the customer socket')

  results.updatedWithoutRefresh = await customerPage.evaluate(() => performance.timeOrigin) === timeOrigin
  if (results.updatedWithoutRefresh) pass('the customer document was not reloaded during the update')
  else fail('the customer page reloaded instead of updating in place')

  console.log('\n=== T07: unauthorized channel is rejected ===')
  const negative = await customerPage.evaluate(async ({ otherOrderId, api }) => {
    const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='))
    const token = cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : ''
    const response = await fetch(`${api}/api/broadcasting/auth`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ socket_id: '9999.8888', channel_name: `private-orders.${otherOrderId}` }),
    })
    const text = await response.text()
    return { status: response.status, hasAuth: /"auth"\s*:/.test(text), leaksOrderData: /pending|accepted|preparing|total_cents/.test(text) }
  }, { otherOrderId: OTHER_ORDER_ID, api: API })
  results.unauthorized = negative
  if (negative.status === 403 && !negative.hasAuth && !negative.leaksOrderData) {
    pass(`private-orders.${OTHER_ORDER_ID} rejected with 403 and no order data`)
  } else {
    fail(`unauthorized channel was not safely rejected: ${JSON.stringify(negative)}`)
  }
}

async function runT10() {
  console.log('\n=== T10: create a fresh pending order through the real checkout UI ===')
  const orderId = await createOrderThroughUi()
  results.orderId = orderId
  pass(`customer checkout created order #${orderId}`)

  console.log('\n=== T10: customer opens the order ===')
  const { timeOrigin, initialStatus } = await openCustomerOrder(orderId)
  results.initialStatus = initialStatus
  console.log(`Order ${orderId} initial status: ${initialStatus}`)
  if (initialStatus !== 'Pending') fail(`expected a pending order to transition, saw "${initialStatus}"`)

  const connected = await waitForStage(async () => (await readLive(customerPage)) === 'Connected', 15000)
  results.initialLive = await readLive(customerPage)
  if (connected) pass(`realtime connected before offline (${results.initialLive})`)
  else fail('realtime was not connected before the offline step')

  const framesBeforeOffline = socketFrames.length
  const readsBeforeOffline = orderReads.length
  results.framesBeforeOffline = framesBeforeOffline
  results.readsBeforeOffline = readsBeforeOffline

  console.log('\n=== T10: browser goes offline ===')
  await customerContext.setOffline(true)
  const offlineObserved = await waitForStage(async () => {
    const [online, live] = await Promise.all([readNavigatorOnline(customerPage), readLive(customerPage)])
    return online === false && (live === 'Offline' || live === 'Reconnecting')
  }, 15000)
  results.offline = {
    navigatorOnline: await readNavigatorOnline(customerPage),
    live: await readLive(customerPage),
  }
  if (offlineObserved) pass(`browser offline verified; indicator "${results.offline.live}"`)
  else fail(`offline state not observed: ${JSON.stringify(results.offline)}`)

  console.log('\n=== T10: staff accepts the order while the customer is offline ===')
  const card = await openStaffOrderCard(orderId)
  const beforeStaffStatus = (await card.innerText()).replace(/\s+/g, ' ').trim()
  await card.getByRole('button', { name: 'Accept', exact: true }).click()
  await staffPage.getByRole('button', { name: 'Accept order' }).click()
  await staffPage.waitForFunction(
    (text) => document.body.textContent?.includes(text),
    `Order #${orderId} accepted.`,
    { timeout: 15000 },
  )
  pass('manager accepted the order through the staff UI')

  const persisted = await waitForStage(async () => (await card.innerText()).includes('Accepted'), 15000)
  const staffCardText = (await card.innerText()).replace(/\s+/g, ' ').trim()
  results.staffChange = {
    before: beforeStaffStatus.slice(0, 140),
    after: staffCardText.slice(0, 140),
    persisted,
  }
  if (persisted) pass('new status persisted and re-read by the staff queue (Accepted)')
  else fail('staff queue did not show the persisted acceptance')

  console.log('\n=== T10: customer stays offline and unaware ===')
  await sleep(2000)
  const statusWhileOffline = await readStatus(customerPage)
  results.offlineHold = {
    navigatorOnline: await readNavigatorOnline(customerPage),
    status: statusWhileOffline,
    frames: socketFrames.length - framesBeforeOffline,
    orderReads: orderReads.length - readsBeforeOffline,
  }
  if (statusWhileOffline === initialStatus && results.offlineHold.frames === 0 && results.offlineHold.orderReads === 0) {
    pass(`customer remained offline showing "${statusWhileOffline}" with no live event and no order read`)
  } else {
    fail(`customer received offline data unexpectedly: ${JSON.stringify(results.offlineHold)}`)
  }

  console.log('\n=== T10: restore connectivity and measure recovery ===')
  const readsBeforeRestore = orderReads.length
  await customerContext.setOffline(false)
  const reconnectStart = Date.now()

  const transportBack = await waitForStage(async () => (await readLive(customerPage)) === 'Connected', RECOVERY_TIMEOUT_MS)
  results.transportReconnectMs = Date.now() - reconnectStart
  if (transportBack) pass(`transport reconnected in ${results.transportReconnectMs}ms`)
  else fail(`transport did not reconnect within ${RECOVERY_TIMEOUT_MS}ms`)

  const refresh = await waitForStage(async () => {
    return orderReads.slice(readsBeforeRestore).some((entry) =>
      entry.orderId === orderId &&
      entry.at >= reconnectStart &&
      entry.status === 200 &&
      String(entry.orderStatus ?? '').toLowerCase() === 'accepted',
    )
  }, RECOVERY_TIMEOUT_MS)
  const refreshEntries = orderReads.slice(readsBeforeRestore).filter((entry) => entry.orderId === orderId && entry.at >= reconnectStart)
  results.refreshes = refreshEntries
  results.authoritativeRefresh = refresh
  if (refresh) pass(`authoritative refresh returned the accepted order (${refreshEntries.length} read(s) after reconnect)`)
  else fail('no authoritative order refresh with the new status after reconnect')

  const uiUpdated = await waitForStage(async () => (await readStatus(customerPage)) === 'Accepted', RECOVERY_TIMEOUT_MS)
  results.elapsedMs = Date.now() - reconnectStart
  results.latestStatus = await readStatus(customerPage)
  if (uiUpdated) pass(`customer UI shows "${results.latestStatus}" ${results.elapsedMs}ms after reconnect`)
  else fail(`customer UI did not show the latest status within ${RECOVERY_TIMEOUT_MS}ms (${results.latestStatus})`)

  results.updatedWithoutRefresh = await customerPage.evaluate(() => performance.timeOrigin) === timeOrigin
  if (results.updatedWithoutRefresh) pass('the customer document was not reloaded during recovery')
  else fail('the customer page reloaded during recovery')

  // Watch for a regression, a flapping indicator or a refresh storm.
  const observed = new Set()
  const reconnectSpells = []
  let lastLive = await readLive(customerPage)
  const watchUntil = Date.now() + 5000
  while (Date.now() < watchUntil) {
    const status = await readStatus(customerPage)
    const live = await readLive(customerPage)
    observed.add(`${status}|${live}`)
    if (live !== lastLive) reconnectSpells.push({ at: Date.now(), live })
    lastLive = live
    await sleep(200)
  }
  results.observedStates = [...observed]
  results.indicatorChangesAfterRecovery = reconnectSpells
  results.revertedToPreviousStatus = [...observed].some((entry) => entry.startsWith(`${initialStatus}|`))

  if (!results.revertedToPreviousStatus) pass('the displayed status never reverted to the pre-reconnect value')
  else fail('the customer status reverted to the stale pre-reconnect value')

  if ((await readLive(customerPage)) === 'Connected' && reconnectSpells.length === 0) pass('the reconnecting indicator cleared and stayed cleared')
  else fail(`connection indicator did not stay connected: ${JSON.stringify(results.indicatorChangesAfterRecovery)}`)

  const duplicateWindow = orderReads.filter((entry) => entry.orderId === orderId && entry.at >= reconnectStart && entry.at <= reconnectStart + 8000)
  results.authoritativeReadsIn8s = duplicateWindow.length
  results.duplicateRefresh = duplicateWindow.length > 2
  if (!results.duplicateRefresh) pass(`no duplicate refresh loop (${duplicateWindow.length} authoritative read(s) in 8s)`)
  else fail(`duplicate refresh loop suspected (${duplicateWindow.length} authoritative reads in 8s)`)

  const socketsAfter = socketOpened.filter((entry) => entry.at >= reconnectStart)
  results.socketsAfterReconnect = socketsAfter.length
  results.infiniteReconnect = socketsAfter.length > 3 || reconnectSpells.length > 2
  if (!results.infiniteReconnect) pass(`no reconnect loop (${socketsAfter.length} socket(s) opened after restore)`)
  else fail(`reconnect loop suspected (${socketsAfter.length} sockets, ${reconnectSpells.length} indicator changes)`)
}

try {
  console.log(`=== Login (scenario ${SCENARIO}) ===`)
  await login(customerPage, process.env.SOFRA_CUSTOMER_EMAIL, process.env.SOFRA_CUSTOMER_PASSWORD, 'customer')
  await login(staffPage, process.env.SOFRA_STAFF_EMAIL, process.env.SOFRA_STAFF_PASSWORD, 'staff')

  if (SCENARIO === 't10') await runT10()
  else await runT07()
} catch (error) {
  fail(`harness error: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  console.log('\n=== Result ===')
  results.scenario = SCENARIO
  results.pass = problems.length === 0
  console.log(JSON.stringify(results, null, 2))
  await customerContext.close().catch(() => {})
  await staffContext.close().catch(() => {})
  await browser.close().catch(() => {})
}

process.exitCode = problems.length === 0 ? 0 : 1
