# Cart architecture

The cart lives in the browser, one restaurant branch at a time.

- **Where:** `CartProvider` holds the cart, and `cart-domain.ts` has the rules for adding, editing, changing quantity and removing.
- **A line** is a dish with its chosen options, a quantity (1–20) and an optional kitchen note (up to 500 characters). The same dish with the same options and note is merged into one line. The cart holds at most 20 lines.
- **Saved** in `localStorage` under `sofra.cart.v1`. Anything broken or tampered with is thrown away when it's loaded, and no personal data is stored.
- **Another restaurant:** adding a dish from another branch asks first whether to keep or replace the current cart.
- **Prices:** the cart page asks the server for the real prices ([cart quote API](../api/cart-quote.md)) every time something changes. Only the server's numbers count. If a price has changed, the customer has to confirm it, and unavailable dishes are marked and can be removed.
- **Checkout** lets the customer choose ASAP or a pickup slot, checks the prices again, and places the order with an idempotency key, so a double click creates only one order.
