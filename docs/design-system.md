# Sofra management design system — Day 4

The management pages extend Sofra's existing warm white, stone, and orange identity. The customer home page was left intact. The Superdesign CLI was available and authenticated, but automatic approval review blocked sending private repository context to its external design service. The pages were designed and implemented locally from the existing UI and the 20 project principles.

## Reusable choices

- **Typography:** system/Inter-like sans serif; bold, specific page titles; no decorative italic or monospace. Body text uses stone-700 or darker for readable contrast. Numbers use `tabular-nums` where page counts are compared.
- **Colors:** warm canvas `#fffdf9`, white working surfaces, stone borders/text, orange-700 primary actions and links, red for destructive actions/errors, emerald for success. Color is paired with text.
- **Spacing:** 4–6 unit gaps in forms and panels, 5–6 unit panel padding, wide page margins; sections use more space than related controls.
- **Shape:** panels `rounded-2xl`, inputs and buttons `rounded-xl`; subtle panel shadow only. No filler badges, fake statistics, or decorative animation.
- **Controls:** shared `ManagementUI` styles and `Field`/`Feedback` components. Explicit labels, native keyboard behavior, focus-visible outline, disabled states while saving. Destructive transitions ask for a reason and reactivation requires confirmation.
- **Lists:** restaurant rows are real API data with status, category, and branch count. Empty, loading, error, and success states are visible in text; failed requests can be retried.
- **Responsive layout:** single column on small screens; two-column list/detail and branch profile/settings layout at desktop widths. Forms use two columns only when space allows.

The token choices are currently Tailwind utility values in `frontend/src/lib/management-ui.ts`, shared controls in `frontend/src/components/ManagementUI.tsx`, and global focus treatment in `frontend/src/index.css`. Future screens should reuse these components and values before adding new visual patterns.
