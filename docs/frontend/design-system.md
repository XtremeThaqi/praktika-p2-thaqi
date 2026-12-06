# Sofra design system

Sofra has one identity across the customer, staff and admin screens: deep teal and warm ivory surfaces, paprika for the main action, saffron for highlights, with Fraunces for headings and DM Sans for text. The tokens are CSS variables in `frontend/src/index.css` (`--color-sofra-*`, `--font-display`, `--font-sans`) and Tailwind utilities built on them. Shared controls live in `frontend/src/components/ui/` (`PageHeader`, `StaffNav`, `StatusBadge`, `EmptyState`, `Button`) and `frontend/src/lib/management-ui.ts`.

## Reusable choices

- **Typography:** Fraunces for page and section titles and large figures; DM Sans for everything else. Sentence case throughout. Customer pages keep a few small uppercase eyebrows; staff and admin screens use none, so nav, filters, badges and labels read as plain sentence-case text. Numbers that are compared (prices, counts, times) use `tabular-nums`.
- **Colour:** teal (`#0f3f49`) for headings, links and dark hero surfaces; ivory and paper for working surfaces; paprika (`#c8402a`) for the primary action; saffron (`#e9a93a`) for highlights on dark surfaces. Status colours (warning, success, error, info) always come with words, never colour alone. Text meets WCAG AA contrast.
- **Spacing and shape:** generous page margins; `rounded-sofra` cards with a thin line border; shadows only on raised elements such as the order summary and featured cards.
- **Status:** `StatusBadge` gives every order, restaurant, account and staff state a word and a tone. Operational cards carry a coloured left border by status (pending, in the kitchen, ready, error).
- **Controls:** visible labels, native keyboard behaviour, a 44 px minimum touch target, a visible focus ring, and disabled states while saving. Lifecycle actions (reject, suspend, deactivate) use `ManagementActionDialog`, with an 8–500 character reason where the API requires one.
- **Times:** one formatter (`src/lib/time-format.ts`) for customers and staff: 24-hour clock in the branch timezone (Europe/Belgrade), whatever the browser's locale or zone. Today shows the time alone (`15:21`), tomorrow `Tomorrow 10:30`, other days a short date (`4 Dec, 19:37`), and dates without a time `6 Dec 2026`. Native date and time inputs still follow the browser's own settings.
- **Staff workspaces:** the header drops customer links (Menus, Your orders, notifications, Cart) and keeps Your branches and Sign out. Kitchen cards are read from a distance: a large order number, one timer (`12 min left` or `Late by 8 min`), items with their options, and one main action for the next step, sorted by deadline. The pickup screen opens with the code field focused and the ready queue below. ASAP orders say "As soon as possible", never "Not set".
- **States:** loading, empty, error and success are written out in text, and failed loads can be retried.
- **Motion:** short colour and opacity transitions only; `prefers-reduced-motion: reduce` turns them off.
- **Responsive layout:** checked at 360, 390, 768, 1280 and 1440 px. One column on phones, two or more from tablet width, with no horizontal scrolling.

## Wolt Kosova: what we looked at and what we decided

Wolt Kosova (`wolt.com/sq/xkx`, a restaurant list and a restaurant page in Ferizaj) was used as a UX reference for ordering food in Kosovo. Sofra keeps its own name, colours, typefaces and illustrations; no Wolt logo, colour, image or layout was copied. Wolt is a delivery service and Sofra is pickup only, so several decisions differ on purpose.

1. **Finding a restaurant.**
   - *What Wolt does:* a row of horizontally scrolling category pills; on phones it sits in a bar at the bottom of the screen.
   - *What we chose:* one row of chips at the top of `/menu`: "Open now" as a separate toggle, then the restaurant types, plus a city filter when there is more than one city. The row never wraps beyond one line on a phone. On a restaurant's menu, the dish categories become a sticky bar below the header on small screens.
   - *Why:* for pickup, "is it open now" and "which town" matter more than delivery radius. The phone's bottom edge is kept for the cart total and the next step.

2. **Dish cards.**
   - *What Wolt does:* name first and larger, a short description, the price picked out in colour, and a photo.
   - *What we chose:* the same order (name in Fraunces, a two-line description, then the price) with the price in ink, not a brand colour. A "+" button sits on the image, and "Choices available" marks dishes with options. Opening a dish shows `ProductDetailDialog` with the options, required choices and the line total.
   - *Why:* the hierarchy is easy to scan and compare. A dark price passes contrast on every surface, and options are explained before anything reaches the cart.

3. **Sold-out dishes.**
   - *What Wolt does:* keeps unavailable items on the menu with an "unavailable" label.
   - *What we chose:* the same idea, after first hiding them. A sold-out dish stays in its category as a dashed, greyed card with a "Sold out" pill that can't be opened or added, and the header says "N dishes · M sold out".
   - *Why:* hiding dishes made menus look smaller and confused returning customers. Showing them honestly avoids a failed tap at checkout, and the server still refuses them (T04).

4. **What the restaurant header shows.**
   - *What Wolt does:* delivery time and fee estimates, ratings, promotions and offers.
   - *What we chose:* opening status ("Open now · until 23:00"), the address and directions, opening hours in the branch's timezone, the other branches of the same restaurant as a switcher, and "Pay at the counter". There are no ratings, promotions or delivery estimates.
   - *Why:* these are the facts a pickup customer needs. Sofra has no ratings or offers, and it never invents data to fill the space. The confirmed ready time appears on the order page once the restaurant accepts.

5. **Following the order.**
   - *What Wolt does:* centres tracking on the courier and the delivery.
   - *What we chose:* the order page leads with the status in large type, a five-step timeline (Placed, Accepted, Preparing, Ready, Collected) and the ready time with minutes left. The pickup code is hidden until the customer taps Show, and moves to the top once the order is ready. Staff screens use the same status words and colours.
   - *Why:* the customer's question is "when can I collect it, and what do I show at the counter". Matching words across customer, kitchen and pickup screens avoids mismatched expectations at the handover (T07–T09, T13).

## Earlier design notes

Kept as a record of how the screens started. The colours and surfaces described here (the dark public theme and the stone and amber palette) were replaced by the current design above; the behaviour they describe still applies.

### Day 8 public cart

The public cart extends the Day 7 dark Sofra surfaces (`#0b0908` background, warm dark panels, stone text and amber actions). The dish name, choice controls and current price lead the product dialog; its footer holds one clear add/update action. The cart keeps the item list primary and uses a compact summary at desktop width. At mobile width it becomes one column with touch-sized quantity controls. Invalid choices and changed prices have text feedback; server quote loading and failures remove the authoritative subtotal until resolved. Native controls, a modal focus trap and meaningful live regions support keyboard and assistive technology use. No new font, icon library or fake product content was added. Optional Superdesign exploration was unavailable in this environment; private repository content was not sent to an external design service.

### Day 6 menu editor

The menu page reuses `ManagementUI` surfaces, controls and feedback plus `ManagementActionDialog` for unsaved changes. Products are the primary section; categories, customizations and stations use the same navigation and editor pattern. List rows display real persisted names, prices, availability and category information. The product form groups identity, pricing, preparation, declared ingredients/allergens, image and customization rules. Missing images have a text fallback instead of decorative stock artwork. The responsive layout becomes one column on small screens; the browser check at 390px showed no horizontal overflow. Validation errors identify rejected fields in a summary and beside key inputs. A saved editor and list refresh use the API response; stale list loads are ignored after newer requests. Branch categories, stations and option groups are fetched across all API pages so the editor can select any of them.
