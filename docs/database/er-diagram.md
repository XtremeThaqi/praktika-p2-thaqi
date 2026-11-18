# Sofra relational model

This is the complete product-level ER design. **Day 2 implemented `users`, `business_categories`, `restaurants`, `branches`, and `staff_memberships`; Day 3 implemented `audit_logs`; Day 4 implemented `opening_hours` and branch pickup configuration; Day 5 implemented the menu tables; Day 10 implemented `pickup_slots`, `orders`, `order_items`, `order_item_options`, `order_status_history`, `payments` and `idempotency_keys`.** Laravel's existing framework tables remain in the database but are omitted from this product diagram. Remaining entities are later-phase design commitments.

```mermaid
erDiagram
    BUSINESS_CATEGORIES ||--o{ RESTAURANTS : classifies
    RESTAURANTS ||--o{ BRANCHES : operates
    USERS ||--o{ STAFF_MEMBERSHIPS : holds
    BRANCHES ||--o{ STAFF_MEMBERSHIPS : assigns
    USERS |o--o{ RESTAURANTS : approves

    BRANCHES ||--o{ MENU_CATEGORIES : organizes
    MENU_CATEGORIES ||--o{ PRODUCTS : contains
    BRANCHES ||--o{ PRODUCTS : sells
    BRANCHES ||--o{ OPTION_GROUPS : defines
    OPTION_GROUPS ||--o{ OPTION_CHOICES : offers
    PRODUCTS ||--o{ PRODUCT_OPTION_GROUPS : configures
    OPTION_GROUPS ||--o{ PRODUCT_OPTION_GROUPS : applies_to
    BRANCHES ||--o{ STATIONS : operates
    STATIONS |o--o{ PRODUCTS : prepares

    BRANCHES ||--o{ OPENING_HOURS : schedules
    BRANCHES ||--o{ PICKUP_SLOTS : allocates
    PICKUP_SLOTS |o--o{ ORDERS : reserves

    USERS ||--o{ ORDERS : places
    BRANCHES ||--o{ ORDERS : receives
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : snapshots
    ORDER_ITEMS ||--o{ ORDER_ITEM_OPTIONS : snapshots
    OPTION_CHOICES ||--o{ ORDER_ITEM_OPTIONS : selected_from
    ORDER_ITEMS ||--o{ ITEM_PREPARATION_STATUSES : progresses
    STATIONS ||--o{ ITEM_PREPARATION_STATUSES : works_on
    USERS ||--o{ ITEM_PREPARATION_STATUSES : records

    ORDERS ||--o{ ORDER_STATUS_HISTORY : records
    USERS ||--o{ ORDER_STATUS_HISTORY : changes
    ORDERS ||--o{ READY_TIME_HISTORY : records
    USERS ||--o{ READY_TIME_HISTORY : changes
    USERS ||--o{ NOTIFICATIONS : receives
    ORDERS |o--o{ NOTIFICATIONS : concerns
    USERS |o--o{ AUDIT_LOGS : acts
    BRANCHES |o--o{ AUDIT_LOGS : scopes

    ORDERS ||--|| PAYMENTS : settles
    USERS |o--o{ PAYMENTS : records
    ORDERS ||--|| PICKUP_TOKENS : secures
    USERS |o--o{ PICKUP_TOKENS : verifies
    USERS ||--o{ IDEMPOTENCY_KEYS : submits
    BRANCHES ||--o{ IDEMPOTENCY_KEYS : scopes
    ORDERS |o--o{ IDEMPOTENCY_KEYS : resolves_to

    USERS {
        bigint id PK
        string email UK
        string name
        string password_hash
        boolean is_platform_admin
    }
    BUSINESS_CATEGORIES {
        bigint id PK
        string slug UK
        string name
        boolean is_active
    }
    RESTAURANTS {
        bigint id PK
        bigint business_category_id FK
        bigint approved_by FK
        string slug UK
        string status
        datetime approved_at
    }
    BRANCHES {
        bigint id PK
        bigint restaurant_id FK
        string slug
        string city
        string status
        string timezone
        boolean pickup_enabled
        integer max_pickup_orders_per_slot
        integer slot_interval_minutes
        integer advance_booking_days
    }
    STAFF_MEMBERSHIPS {
        bigint id PK
        bigint user_id FK
        bigint branch_id FK
        string role
        boolean is_active
    }
    MENU_CATEGORIES {
        bigint id PK
        bigint branch_id FK
        string name
        integer sort_order
        string slug
        string description
        boolean is_active
    }
    PRODUCTS {
        bigint id PK
        bigint branch_id FK
        bigint menu_category_id FK
        bigint station_id FK
        integer price_cents
        integer prep_minutes
        boolean is_available
        string name
        string slug
        string description
        string image_path
        string ingredients
        string allergens
        integer sort_order
    }
    OPTION_GROUPS {
        bigint id PK
        bigint branch_id FK
        string name
        string slug
        string description
        integer sort_order
        boolean is_active
    }
    OPTION_CHOICES {
        bigint id PK
        bigint option_group_id FK
        string name
        integer price_delta_cents
        string slug
        integer sort_order
        boolean is_available
    }
    PRODUCT_OPTION_GROUPS {
        bigint id PK
        bigint branch_id FK
        bigint product_id FK
        bigint option_group_id FK
        integer min_selections
        integer max_selections
        integer sort_order
    }
    STATIONS {
        bigint id PK
        bigint branch_id FK
        string name
        boolean is_active
        string slug
        integer sort_order
    }
    OPENING_HOURS {
        bigint id PK
        bigint branch_id FK
        integer weekday
        time opens_at
        time closes_at
        boolean closes_next_day
    }
    PICKUP_SLOTS {
        bigint id PK
        bigint branch_id FK
        datetime starts_at_utc
        datetime ends_at_utc
        integer capacity
        integer reserved_count
    }
    ORDERS {
        bigint id PK
        bigint branch_id FK
        bigint customer_id FK
        bigint pickup_slot_id FK
        string status
        integer status_version
        datetime requested_pickup_at_utc
        datetime estimated_ready_at_utc
        integer total_cents
    }
    ORDER_ITEMS {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        string product_name_snapshot
        integer quantity
        integer unit_price_cents
        integer line_total_cents
    }
    ORDER_ITEM_OPTIONS {
        bigint id PK
        bigint order_item_id FK
        bigint option_choice_id FK
        string choice_name_snapshot
        integer price_delta_cents_snapshot
    }
    ITEM_PREPARATION_STATUSES {
        bigint id PK
        bigint order_item_id FK
        bigint station_id FK
        bigint changed_by FK
        string status
        datetime changed_at_utc
    }
    ORDER_STATUS_HISTORY {
        bigint id PK
        bigint order_id FK
        bigint changed_by FK
        integer version
        string from_status
        string to_status
        datetime changed_at_utc
    }
    READY_TIME_HISTORY {
        bigint id PK
        bigint order_id FK
        bigint changed_by FK
        datetime old_ready_at_utc
        datetime new_ready_at_utc
        string reason
    }
    NOTIFICATIONS {
        bigint id PK
        bigint user_id FK
        bigint order_id FK
        string type
        datetime read_at_utc
    }
    AUDIT_LOGS {
        bigint id PK
        bigint actor_user_id FK
        bigint branch_id FK
        string action
        string subject_type
        bigint subject_id
    }
    PAYMENTS {
        bigint id PK
        bigint order_id FK
        bigint recorded_by FK
        string status
        integer amount_cents
        datetime paid_at_utc
    }
    PICKUP_TOKENS {
        bigint id PK
        bigint order_id FK
        bigint verified_by FK
        string token_hash UK
        datetime expires_at_utc
        datetime consumed_at_utc
    }
    IDEMPOTENCY_KEYS {
        bigint id PK
        bigint user_id FK
        bigint branch_id FK
        bigint order_id FK
        string key
        string request_hash
        datetime expires_at_utc
    }
```

`UK` denotes a unique key. Additional compound unique keys, indexes, nullable relationships, and deletion rules are specified in [schema-design.md](schema-design.md). In particular, branch slugs are unique **within a restaurant** and staff memberships are unique **per user and branch**.

Day 5 uses composite `(id, branch_id)` parent keys to enforce product/category/station and product/group ownership. Assignment limits belong to the product/group pivot. See [menu-architecture.md](menu-architecture.md) for implemented columns, indexes and price rules.
