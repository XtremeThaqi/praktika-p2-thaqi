# Sofra: The Shared Table — Redesign Brief

Read this file at the start of every phase. It holds the stable rules for the customer-facing redesign. Each phase prompt only adds that phase's scope.

**Repository:** `XtremeThaqi/praktika-p2-thaqi`
**Feature branch:** `feat/shared-table-redesign`

---

## 1. Goal

Redesign the customer-facing Sofra website around **The Shared Table**. A sofra is the shared table where a meal is laid out for people to gather around.

Sofra should feel like a real local ordering platform connected to Lipjan, Kosovo, not a generic restaurant template. It should be warm, editorial, food-oriented, easy to use and technically reliable. Ordering actions take priority over decoration.

This is a design and customer-experience project. It is not a reason to rewrite working business logic.

Customer-facing areas: home, public menus directory, individual restaurant menu, cart and checkout, account and notifications, order tracking and pickup, plus the shared header, footer, navigation, typography, buttons, forms and cards.

---

## 1b. Design ambition

You have full freedom over layout, structure and position on customer pages. Move, merge, remove or reorder anything if it makes the experience better. Only business logic and data rules are fixed.

"It works and looks tidy" is not the goal. The goal is a product that feels designed: a clear focal point on every screen, confident hierarchy, purposeful space, and care in the details (micro-copy, empty states, transitions, how prices are set).

For each page: decide what the customer is trying to do and make that the most obvious thing; remove what doesn't help; design mobile first. After building, review your own screenshots and do at least one improvement pass: Where does the eye go first? Could this page belong to any other app? Is anything repeated, crowded or floating? Does it work with a thumb at 390px? Report your design reasoning briefly.

---

## 2. Working agreement

1. Work on **one phase at a time**. Do only what the phase prompt asks. Do not start the next phase.
2. **Inspect before you change.** Read the relevant files, endpoints and types first. Do not assume what the code or API contains.
3. If this brief conflicts with the existing code, the data or the API, **stop and ask**. Do not pick silently.
4. **Never claim something was verified if you did not verify it.** If you cannot run a browser, take screenshots or run a test, say so plainly. "Not verified" is an acceptable answer. A false "verified" is not.
5. Keep changes focused. No large rewrites of working code, no unnecessary abstractions, no new dependencies unless the phase prompt allows them.
6. At the end of a phase, give a **short report** (see section 9) and stop.

---

## 3. Design direction

The design should feel warm rather than austere, editorial rather than template-driven, premium but approachable, and modern without looking like a SaaS dashboard.

Avoid: excessive small-caps labels, repeated numbered sections, decorative vertical lines, empty hero panels, generic cards, random badges, unnecessary animation, and a repeated eyebrow / headline / paragraph pattern in every section.

### 3.1 Palette

| Token | Color | Use |
|---|---|---|
| Deep teal | `#0F3F49` | Primary brand, navigation, headings |
| Deep teal dark | `#092B33` | Strong contrast surfaces |
| Warm ivory | `#ECE6DF` | Main surface |
| Paper | `#F7F3ED` | Page background |
| Sand | `#E3DAD0` | Secondary surfaces |
| Paprika | `#C8402A` | Primary actions and highlights |
| Saffron | `#E9A93A` | Secondary accents, suitable statuses |
| Ink | `#17201F` | Main text |
| Muted | `#56615F` | Secondary text |

Rules:

- Keep **semantic** success, warning and error colors separate from decorative brand colors.
- Check contrast for all text (WCAG AA: 4.5:1 for normal text, 3:1 for large text), especially muted text on teal and dark surfaces. Do not use low-opacity text as a substitute for a properly chosen readable color.
- Saffron has too little contrast as **text** on paper or ivory. Use it as a fill or accent with dark text on top, not as a text color on light surfaces.
- Define the colors as design tokens (CSS variables / Tailwind theme) in one place. Do not scatter hex values through components.

### 3.2 Typography

- **Fraunces** for display headings.
- **DM Sans** for body text, navigation, labels and interface elements.
- Both must render Albanian Latin Extended characters correctly: `ë`, `ç`, `Ë`, `Ç`. Include the Latin Extended subset.
- Load fonts reliably, with `font-display: swap` and sensible fallback stacks.
- Headings should have character and a clear hierarchy. Body text should stay readable and compact.

### 3.3 Shapes and spacing

- Standard card radius about 12px. Larger feature surfaces about 16px.
- Consistent spacing scale.
- Soft, intentional shadows.
- Rounded image crops where appropriate.
- Avoid sharp 0px corners and excessive pill-shaped UI.

### 3.4 Buttons and interactions

Three action styles only:

1. **Primary:** paprika or an equivalent high-contrast brand treatment.
2. **Secondary:** outlined or neutral surface.
3. **Text action:** minimal visual weight, for non-critical navigation.

Use sentence case everywhere. Do not mix uppercase tracked-out button text with sentence-case styles. Destructive actions must look destructive. Use subtle transitions (about 150–250ms), avoid unnecessary hover lift, and respect `prefers-reduced-motion`.

---

## 4. One consistent theme

Today the home and account pages use a light layout, while public menus and the cart use a separate dark layout. Unify the whole customer experience on the warm **paper / ivory** base.

Deep teal can be used for navigation, hero content, important sections, selected promotional surfaces and strong-contrast areas. Entire pages must **not** switch into a different design system.

The sticky header must have a sufficiently opaque background so page content never shows through it while scrolling.

Shared layout and UI files:

- `frontend/src/components/SiteLayout.tsx`
- `frontend/src/components/PublicMenuLayout.tsx`
- `frontend/src/components/ui/SiteHeader.tsx`
- `frontend/src/components/ui/SiteFooter.tsx`
- `frontend/src/components/ui/Button.tsx`
- `frontend/src/components/ui/buttonStyles.ts`
- `frontend/src/index.css`

Preserve the shared shell's accessibility: skip links, focus management and responsive navigation.

---

## 5. Imagery

The app already supports real product images through `ProductMedia` and persisted `image_url` values. Use them wherever they exist.

- Maintain aspect ratios and avoid layout shift while images load.
- Keep lazy loading for below-the-fold images and meaningful alt text.
- Handle broken image URLs gracefully.
- For items without a photo, use a refined illustrated plate/food placeholder in the brand style, not a flat empty rectangle.
- Do **not** use stock photography as if it were a real dish or restaurant photo.

---

## 6. Data integrity: never invent

Use only real data from the application and its API. Do not invent or fake:

- Restaurant names, stories, testimonials, reviews or ratings.
- Cuisine labels, price levels or dish ingredients.
- Opening status, opening hours, addresses or preparation times.
- Filters, badges or indicators with no reliable data behind them.

If a feature needs data the API does not provide, **do not fake it**. Document the limitation in your report, and propose the smallest additive backend change separately.

---

## 7. Copy and local identity

Write for customers. Avoid operator and developer language such as "from the pass", "authorized workspaces", token and countdown explanations, and kitchen-workflow labels. Prefer "restaurant menus" over "published menus" where it reads more clearly.

Do not add a language toggle unless a real localization system exists. If it does not, do not fake one: list the hardcoded customer-facing strings and recommend a clean localization approach for a later step.

---

## 8. Technical constraints

- Preserve all backend business rules, validation, authorization and order ownership checks.
- Preserve live pricing and checkout behavior: live cart quote validation, price-change acknowledgement, pickup slot checks, final re-quote before submission, idempotency key handling, checkout error recovery and cart persistence.
- Preserve pickup scheduling, notification behavior, realtime behavior and stale-event protection.
- Preserve loading, error, empty and retry states.
- Preserve keyboard accessibility and focus management.
- Backend API changes must be **additive**, supported by persisted data, and covered by feature tests.
- No database migrations for purely visual changes.
- Do not modify `.env` or environment configuration.
- Do not redesign staff, manager, kitchen or pickup-station workspaces.
- Do not overwrite or delete existing untracked diagnostic files.
- Do not stage unrelated files.
- Do not commit, push, open a PR or merge unless explicitly asked.

---

## 9. Verification and reporting

Run from `frontend/`:

```powershell
npm test
npm run lint
npm run build
```

Also run `git diff --check` and `git status --short`. Run backend tests if any backend file changed.

Viewports to review when the phase changes visible UI: 360px, 390px, 768px, 1280px and 1440px. Check for horizontal overflow, an opaque sticky header, working navigation, readable contrast, and intact loading / empty / error states.

If you cannot take real browser screenshots, say so. Do not claim visual validation you did not do.

**End-of-phase report (keep it short):**

1. Files changed.
2. What was done.
3. Test, lint and build results.
4. What you could **not** verify.
5. Data or API limitations found.
6. Open issues for the next phase.

Then stop.

---

## 10. Phases

| Phase | Scope |
|---|---|
| 0 | Read-only audit, no code changes |
| 1 | Foundation: tokens, fonts, buttons, layouts, header, footer |
| 2 | Home, menus directory, restaurant menu, product imagery |
| 3 | Cart and checkout |
| 4 | Account and notifications |
| 5a | Order tracking UI (frontend only) |
| 5b | Backend additive order-detail fields plus tests, then wire into the tracking UI |
| 6 | Final quality review and fixes |

Do not leave any page on an unrelated design system by the end of Phase 6.

**Final standard:** Sofra should feel like one complete food-ordering product, from the first restaurant search through checkout to collecting an order at the counter.
