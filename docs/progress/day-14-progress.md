# Day 14 progress: persistent notifications

Day 14 adds persistent, customer-owned in-app notifications for the two required order events:

- an estimated pickup deadline changes successfully;
- an order transitions successfully to ready.

Notifications use Laravel's database notification channel and are scheduled after the order transaction commits. They are independent of WebSocket delivery, contain only a title, message, order reference, tracking path and (for deadline changes) the updated UTC estimate, and do not expose payment, customer or staff data.

Authenticated API endpoints are:

- `GET /api/notifications` — paginated current-user notifications and unread count;
- `GET /api/notifications/unread-count` — current-user unread count;
- `PATCH /api/notifications/{notification}/read` — marks one owned notification read.

The authenticated site header now provides a responsive notification center with loading, empty, error, unread/read and order-navigation states. Marking a notification read is scoped through the authenticated user's notification relationship.

Verification is recorded from the commands run for this implementation. Browser-based manual verification remains unperformed unless explicitly reported in the final handoff.
