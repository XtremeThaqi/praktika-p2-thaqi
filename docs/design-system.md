# Sofra management design system — Day 4

The management pages extend Sofra's existing warm white, stone, and orange identity. The customer home page was left intact. The Superdesign CLI was available and authenticated, but automatic approval review blocked sending private repository context to its external design service. The pages were designed and implemented locally from the existing UI and the 20 project principles.

## Reusable choices

- **Typography:** system/Inter-like sans serif; bold, specific page titles; no decorative italic or monospace. Body text uses stone-700 or darker for readable contrast. Numbers use `tabular-nums` where page counts are compared.
- **Colors:** warm canvas `#fffdf9`, white working surfaces, stone borders/text, orange-700 primary actions and links, red for destructive actions/errors, emerald for success. Color is paired with text.
- **Spacing:** 4–6 unit gaps in forms and panels, 5–6 unit panel padding, wide page margins; sections use more space than related controls.
- **Shape:** panels `rounded-2xl`, inputs and buttons `rounded-xl`; subtle panel shadow only. No filler badges, fake statistics, or decorative animation.
- **Controls:** shared `ManagementUI` styles and `Field`/`Feedback` components. Explicit labels, native keyboard behavior, focus-visible outline, disabled states while saving. Lifecycle actions use the reusable `ManagementActionDialog` instead of browser prompts. Rejection and suspension require an 8–500 character reason, matching the API. Approval and reactivation require explicit confirmation.
- **Dialogs:** the modal has a named title and description, initial and restored focus, trapped Tab and Shift+Tab navigation, Escape and Cancel dismissal, inline validation and request errors, and a status message while saving. Controls are disabled during a request and submissions are guarded against repeated activation. At narrow widths, action buttons stack at full width.
- **Lists:** restaurant rows are real API data with status, category, and branch count. Empty, loading, error, and success states are visible in text; failed requests can be retried.
- **Responsive layout:** single column on small screens; two-column list/detail and branch profile/settings layout at desktop widths. Forms use two columns only when space allows.

The token choices are currently Tailwind utility values in `frontend/src/lib/management-ui.ts`, shared controls in `frontend/src/components/ManagementUI.tsx` and `frontend/src/components/ManagementActionDialog.tsx`, and global focus treatment in `frontend/src/index.css`. Future screens should reuse these components and values before adding new visual patterns.

## Day 8 public cart

The public cart extends the Day 7 dark Sofra surfaces (`#0b0908` background, warm dark panels, stone text and amber actions). The dish name, choice controls and current price lead the product dialog; its footer holds one clear add/update action. The cart keeps the item list primary and uses a compact summary at desktop width. At mobile width it becomes one column with touch-sized quantity controls. Invalid choices and changed prices have text feedback; server quote loading and failures remove the authoritative subtotal until resolved. Native controls, a modal focus trap and meaningful live regions support keyboard and assistive technology use. No new font, icon library or fake product content was added. Optional Superdesign exploration was unavailable in this environment; private repository content was not sent to an external design service.

## Day 6 menu editor

The menu page reuses `ManagementUI` surfaces, controls and feedback plus `ManagementActionDialog` for unsaved changes. Products are the primary section; categories, customizations and stations use the same navigation and editor pattern. List rows display real persisted names, prices, availability and category information. The product form groups identity, pricing, preparation, declared ingredients/allergens, image and customization rules. Missing images have a text fallback instead of decorative stock artwork. The responsive layout becomes one column on small screens; the browser check at 390px showed no horizontal overflow. Validation errors identify rejected fields in a summary and beside key inputs. A saved editor and list refresh use the API response; stale list loads are ignored after newer requests. Branch categories, stations and option groups are fetched across all API pages so the editor can select any of them.
