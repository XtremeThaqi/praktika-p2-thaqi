// Pure helpers for the administrator's platform overview. Counts only. No imports, so unit tests can load it.

export type AdminOverview = {
  restaurants: { pending: number; approved: number; suspended: number; rejected: number; total: number }
  branches: { active: number; suspended: number; total: number }
  categories: { active: number; inactive: number }
  users: { total: number; administrators: number; staff: number; customers: number; managers: number; suspended: number }
  orders: { live: number; waiting: number; last_24_hours: number }
  server_time_utc: string
}

export type OverviewFigure = { label: string; value: number; attention?: boolean }
export type OverviewGroup = { key: string; title: string; headline: OverviewFigure; figures: OverviewFigure[]; to: string; linkLabel: string }

/** The groups on the page, each with the screen that manages it. */
export function overviewGroups(data: AdminOverview): OverviewGroup[] {
  return [
    {
      key: 'restaurants',
      title: 'Restaurants',
      headline: { label: 'Waiting for approval', value: data.restaurants.pending, attention: data.restaurants.pending > 0 },
      figures: [
        { label: 'Approved', value: data.restaurants.approved },
        { label: 'Suspended', value: data.restaurants.suspended },
        { label: 'Rejected', value: data.restaurants.rejected },
        { label: 'Total', value: data.restaurants.total },
      ],
      to: '/admin/restaurants',
      linkLabel: 'Manage restaurants',
    },
    {
      key: 'branches',
      title: 'Branches',
      headline: { label: 'Active branches', value: data.branches.active },
      figures: [
        { label: 'Suspended', value: data.branches.suspended },
        { label: 'Total', value: data.branches.total },
      ],
      to: '/admin/restaurants',
      linkLabel: 'Manage branches under Restaurants',
    },
    {
      key: 'orders',
      title: 'Orders',
      headline: { label: 'Live now', value: data.orders.live },
      figures: [
        { label: 'Waiting for a restaurant to accept', value: data.orders.waiting },
        { label: 'Placed in the last 24 hours', value: data.orders.last_24_hours },
      ],
      to: '/admin/restaurants',
      linkLabel: 'Open a branch’s orders under Restaurants',
    },
    {
      key: 'users',
      title: 'User accounts',
      headline: { label: 'Accounts', value: data.users.total },
      figures: [
        { label: 'Customers', value: data.users.customers },
        { label: 'Staff', value: data.users.staff },
        { label: 'Managers', value: data.users.managers },
        { label: 'Administrators', value: data.users.administrators },
        { label: 'Suspended', value: data.users.suspended, attention: data.users.suspended > 0 },
      ],
      to: '/admin/users',
      linkLabel: 'Manage user accounts',
    },
    {
      key: 'categories',
      title: 'Restaurant types',
      headline: { label: 'Active types', value: data.categories.active },
      figures: [{ label: 'Inactive', value: data.categories.inactive }],
      to: '/admin/categories',
      linkLabel: 'Manage restaurant types',
    },
  ]
}

/** One line for the page header: what needs an administrator now. */
export function adminAttention(data: AdminOverview): string {
  const pending = data.restaurants.pending
  if (pending) return `${pending} ${pending === 1 ? 'restaurant is' : 'restaurants are'} waiting for approval.`
  return 'No restaurants are waiting for approval.'
}
