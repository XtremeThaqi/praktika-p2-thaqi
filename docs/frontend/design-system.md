# Sofra design system

One look for customers, staff and admins: deep teal and warm ivory, paprika for the main action and saffron for highlights. Headings use Fraunces and text uses DM Sans.

- **Tokens:** CSS variables in `frontend/src/index.css` (`--color-sofra-*`, `--font-display`, `--font-sans`), used through Tailwind.
- **Shared components:** `frontend/src/components/ui/` (`PageHeader`, `StaffNav`, `StatusBadge`, `EmptyState`, `Button`) and `frontend/src/lib/management-ui.ts`.

## Rules

- **Text:** sentence case everywhere. Prices, counts and times use `tabular-nums` so they line up.
- **Colour:** teal (`#0f3f49`) for headings and links, paprika (`#c8402a`) for the main button. A status always has a word as well as a colour, and text meets WCAG AA contrast.
- **Cards:** rounded with a thin border. Shadows only on raised elements.
- **Status:** `StatusBadge` gives every order, restaurant and account status a word and a colour. Kitchen and pickup cards have a coloured left edge.
- **Controls:** visible labels, keyboard support, at least 44 px to tap, a clear focus ring. Actions like reject or suspend open a dialog that asks for a reason.
- **Times:** one formatter (`src/lib/time-format.ts`) shows a 24-hour time in the branch's timezone: `15:21` today, `Tomorrow 10:30`, otherwise `4 Dec, 19:37`.
- **Staff screens:** no customer links in the header. Kitchen cards are readable from a distance: a big order number, one timer (`12 min left` or `Late by 8 min`), and one button for the next step. The pickup screen opens with the code field ready.
- **States:** loading, empty, error and success are always written out, and failed loads can be retried.
- **Motion:** only short fades, switched off with `prefers-reduced-motion`.
- **Screen sizes:** checked at 360, 390, 768, 1280 and 1440 px, with no sideways scrolling.

## What we learned from Wolt Kosova

Wolt Kosova (`wolt.com/sq/xkx`) was used as a reference for ordering food in Kosovo. Sofra has its own name, colours, fonts and illustrations; nothing was copied. Wolt delivers and Sofra is pickup only, so some choices differ on purpose.

| Topic | Wolt | Sofra | Why |
| --- | --- | --- | --- |
| Finding a restaurant | Scrolling category pills | One row of chips: "Open now", the restaurant types, and a city filter | For pickup, "is it open" and "which town" matter most |
| Dish cards | Name, short description, coloured price, photo | Same order, but the price in dark ink, a "+" button and "Choices available" | Easy to compare, and readable on every background |
| Sold-out dishes | Shown with an "unavailable" label | Shown greyed out with "Sold out"; they can't be added | Menus don't look smaller, and nobody gets a surprise at checkout |
| Restaurant header | Delivery time, fee, ratings, offers | Open now, address, opening hours, other branches, "Pay at the counter" | The facts a pickup customer needs, and nothing made up |
| Following the order | Centred on the courier | Big status, a five-step timeline, the ready time, and the pickup code on top once it's ready | The customer wants to know when to come and what to show |

## Restaurant cards

Directory and home page cards show a dish photo from the restaurant's own menu (16:9, lazy loaded), with an illustrated plate when there's no photo. Open or closed is a badge on the photo, closed restaurants are slightly faded, and the location is "area, city". The whole card is the link.
