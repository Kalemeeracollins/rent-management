# Premisely — Phase 0 Architecture and Technical Specification

**Working product name:** Premisely

Premisely is a multi-tenant SaaS platform for commercial property, arcade and building management. The name is provisional and should receive trademark/domain verification before launch.

## 1. Confirmed decisions

- Preserve and extend the existing Express + TypeScript + MySQL implementation.
- Support SaaS subscriptions from the beginning.
- Initial portals: Super Administrator, Property Owner, Property Manager and Tenant.
- Each login has one active organization. Organization switching is not part of the initial release.
- First payment integrations: MTN Mobile Money and Airtel Money.
- First communication channel: email. SMS and WhatsApp are adapter-ready, but deferred.
- Initial deployment: the building's own server, with an online-hosting path later.
- Remove demo records from the production path, while retaining a clearly isolated development seed command for testing.
- Initial operating model is designed around a commercial building such as City View Complex, Masaka, Uganda.

## 2. Recommended architecture

```text
Browser / PWA
  ├─ Owner Portal
  ├─ Manager Portal
  ├─ Tenant Portal
  └─ Super Admin Portal
          │ HTTPS / same-origin or allow-listed API origin
          ▼
Express REST API (/api/v1)
  ├─ Authentication and session security
  ├─ Organization and subscription management
  ├─ Property, tenant and lease domains
  ├─ Invoicing, payments and accounting domains
  ├─ Maintenance, documents and notifications
  ├─ Reports and audit logging
  └─ Tenant-scoped authorization middleware
          │
          ├─ MySQL 8 (transactional records and financial ledger)
          ├─ Redis/BullMQ (scheduled work; introduced before production scale)
          ├─ Private local/S3-compatible file storage
          ├─ MTN MoMo adapter
          ├─ Airtel Money adapter
          └─ Email provider adapter
```

The frontend remains Next.js with role-specific route groups and navigation. The backend remains a modular Express application with controllers, services, repositories, DTO/schema validation, authorization middleware and transaction boundaries.

## 3. Tenant isolation strategy

MySQL does not have PostgreSQL RLS. Premisely will enforce isolation through multiple layers:

1. Authentication resolves one active `organization_id` at login.
2. The signed session contains the user and active organization context.
3. Every organization-owned table has a non-null `organization_id`.
4. Every repository query requires organization context and filters by it.
5. Create/update/delete operations verify the organization before mutation.
6. Cross-entity checks verify that building, unit, tenant, lease and payment records belong to the same organization.
7. Foreign keys, composite unique keys and indexes reinforce ownership boundaries.
8. Super administrators do not receive unrestricted tenant data access; exceptional support access requires an expiring, reason-coded access grant and audit record.
9. Automated tests attempt cross-organization reads, updates, deletes, payment allocations and report access.

The API must never rely on frontend filtering for isolation. A future hosted deployment may introduce separate databases for high-value tenants, but the application contract will remain organization-scoped.

## 4. Authentication and authorization

- Argon2id password hashes.
- Email verification, password reset, login throttling and session revocation.
- Short-lived access sessions with protected, rotating refresh sessions.
- Secure, HttpOnly, SameSite cookies for browser sessions and CSRF protection for state-changing requests.
- TOTP MFA for owners, managers and super administrators; optional tenant MFA initially.
- Configurable RBAC permissions, not only hardcoded role checks.
- Resource-level checks for building assignments and tenant ownership.
- Four initial portals:

| Role | Portal scope | Key permissions |
|---|---|---|
| Super Admin | Platform | Organizations, plans, support access grants, platform health; no default tenant financial access |
| Owner | Organization/buildings | Portfolio dashboard, leases, reports, approvals, expenses, manager oversight |
| Manager | Assigned buildings | Units, tenants, leases, invoices, maintenance, notices, operational reports |
| Tenant | Own tenant account | Invoices, balances, payments, receipts, lease documents, notices, maintenance requests |

Financial maker/checker separation is required for invoice cancellation, refunds, expense approval, deposit deductions and ledger corrections.

## 5. Financial architecture

- UGX is the initial default currency; currency is stored on every monetary document.
- MySQL `DECIMAL`, never JavaScript floating-point arithmetic for money.
- Invoice status is derived from immutable invoice items and payment allocations.
- A payment is not confirmed by a browser response. Confirmation requires a verified provider callback or authorized reconciliation.
- Provider callbacks are signature-checked where supported, amount/currency/reference validated, idempotency-protected and persisted before processing.
- Payment lifecycle: `INITIATED -> PENDING -> CONFIRMED | FAILED | EXPIRED`.
- Partial payments, overpayments, unapplied funds, refunds and duplicate transaction references are explicit records.
- Posted journal entries are immutable and must balance debits and credits. Corrections use reversing entries.
- Security deposits are liabilities, not rental revenue.
- Initial accounting supports rent income, utility income, penalties, discounts, receivables, deposits, refunds, cash, bank, mobile-money clearing and operating expenses.

MTN and Airtel integrations will be implemented behind a common payment-provider interface. Provider credentials, callback URLs, production approval and merchant settlement accounts remain deployment prerequisites.

## 6. Initial entity model

```text
organizations ──< organization_users >── users
organizations ──< subscriptions >── subscription_plans
organizations ──< buildings ──< floors ──< units
organizations ──< property_owners ──< building_ownerships >── buildings
organizations ──< tenants ──< leases >── units
leases ──< invoices ──< invoice_items
payments ──< payment_allocations >── invoices
payments ──< payment_webhook_events
organizations ──< expenses ──< expense_attachments
organizations ──< maintenance_requests ──< maintenance_updates
organizations ──< documents
organizations ──< notifications ──< notification_delivery_logs
organizations ──< audit_logs
accounts ──< journal_entries ──< journal_lines
```

Core tables for the approved foundation are:

- Platform: `organizations`, `organization_settings`, `users`, `organization_users`, `roles`, `permissions`, `role_permissions`, `subscription_plans`, `subscriptions`, `subscription_payments`.
- Property: `property_owners`, `buildings`, `building_ownerships`, `building_managers`, `floors`, `unit_types`, `units`, `unit_status_history`.
- Tenancy: `tenants`, `tenant_contacts`, `leases`, `lease_terms`, `lease_amendments`, `lease_documents`.
- Finance: `invoices`, `invoice_items`, `invoice_adjustments`, `payments`, `payment_allocations`, `payment_webhook_events`, `payment_reconciliations`, `refunds`, `deposits`, `deposit_transactions`, `expenses`, `expense_categories`, `vendors`.
- Accounting: `accounts`, `journal_entries`, `journal_lines`, `accounting_periods`, `bank_accounts`, `bank_transactions`, `reconciliation_records`.
- Operations: `maintenance_requests`, `maintenance_assignments`, `maintenance_updates`, `contractors`, `assets`, `meters`, `meter_readings`.
- Platform services: `documents`, `notifications`, `notification_delivery_logs`, `user_sessions`, `audit_logs`, `support_tickets`.

All identifiers are UUIDs for new schema work. Existing integer identifiers require a migration strategy before conversion; no destructive conversion will be performed without a data backup and migration test.

## 7. API specification baseline

All endpoints use `/api/v1`, authenticated endpoints require an active organization session, and list endpoints use `page`, `limit`, `sort`, `search` and resource-specific filters.

| Domain | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/mfa/verify` |
| Organizations | `GET /organizations/me`, `PATCH /organizations/me`, `GET /organizations/me/members`, `POST /organizations/me/invitations`, `GET /organizations/me/subscription` |
| Property | CRUD `/buildings`, `/floors`, `/units`, `/owners`; `GET /buildings/:id/map` |
| Tenancy | CRUD `/tenants`, `/leases`; `POST /leases/:id/renew`, `POST /leases/:id/terminate` |
| Finance | CRUD `/invoices`, `POST /invoices/generate`, `GET /payments`, `POST /payments/manual`, `POST /payments/:id/refund`, `GET /receipts/:id` |
| Mobile money | `POST /payments/mobile-money/initiate`, `POST /webhooks/mtn`, `POST /webhooks/airtel`, `POST /payments/reconcile` |
| Accounting | `GET /accounting/accounts`, `GET /accounting/ledger`, `GET /accounting/trial-balance`, `GET /accounting/income-statement`, `GET /accounting/cash-flow` |
| Operations | CRUD `/maintenance`, `/documents`, `/notifications`; `POST /maintenance/:id/updates` |
| Reports | `GET /reports/occupancy`, `/reports/arrears`, `/reports/collections`, `/reports/expenses`, `/reports/lease-expiry`, `/reports/profitability` |
| Administration | `GET /audit-logs`, `GET /support-tickets`, `POST /support-access-grants` |

Responses use `{ data, meta, message, requestId }`; validation errors use a consistent field-error structure. Sensitive POST operations require an idempotency key.

## 8. Deployment architecture

Initial on-premises deployment:

- Docker Compose with frontend, API, MySQL, Redis/worker and reverse proxy.
- HTTPS using a building-managed certificate or an internal network certificate during installation.
- MySQL private to the host network; only the reverse proxy is externally reachable.
- Encrypted automated backups to a separate disk or approved off-site target.
- Health, readiness and database connectivity checks.
- Configuration through environment variables; no secrets in Git.

The later hosted deployment can move the same containers to a cloud VM or managed services, add an external object store, CDN/WAF, centralized logs and managed backups.

## 9. Phased roadmap

### Phase 1 — Foundation

Replace demo/fallback production paths; finalize organization schema; secure authentication and sessions; configurable RBAC; owner/manager/tenant portals; buildings, floors, units, tenants and leases; audit logs; tenant-isolation tests.

### Phase 2 — Finance

Invoice generation; payment allocations; MTN and Airtel adapters; verified webhooks; reconciliation; receipts; deposits; expenses; double-entry ledger; accountant functionality may be introduced as a permission set even though the first portal list is four roles.

### Phase 3 — Operations

Maintenance, documents, email notifications, building notices, contractor workflows, utility readings and caretaker/security capabilities as scoped permissions or later portals.

### Phase 4 — SaaS and analytics

Subscription plans, trials, usage limits, organization suspension/grace periods, owner analytics, forecasting and explainable tenant payment indicators.

### Phase 5 — Production readiness

Security review, performance tests, backup restore tests, disaster recovery, deployment automation, monitoring, operational runbooks and acceptance testing.

## 10. Key risks and controls

| Risk | Control |
|---|---|
| MySQL has no RLS | Mandatory organization-scoped repositories, composite ownership checks and cross-tenant security tests |
| Payment callback fraud or duplication | Signature validation, idempotency, persisted webhook events and reconciliation |
| Existing demo data leaks into production | Separate seed command, production startup refusal for demo credentials, removal of frontend fallbacks |
| Existing integer schema conflicts with UUID target | Phase 1 migration design and tested compatibility layer; no immediate destructive conversion |
| On-premises server failure | Encrypted off-host backups, restore drills, documented RPO/RTO |
| Provider approval delays | Payment adapter contracts and manual payment workflow kept available without faking provider success |
| Financial corrections damage history | Immutable posted ledger and reversing entries |
| Super-admin overreach | Time-limited support grants, reason capture and audit logging |

## 11. Proposed operational targets

- RPO: 24 hours initially, reduced after off-site backup automation is validated.
- RTO: 8 hours initially for the on-premises installation.
- No unresolved critical or high-severity authorization, tenant-isolation or payment-integrity findings at production acceptance.
- At least 80% coverage for authentication, authorization, payment and accounting modules, supplemented by integration and end-to-end workflow tests.

## 12. Approval requested

Approve this architecture and roadmap, or identify changes to the following decisions before Phase 1 begins:

1. Product name: Premisely.
2. Express + MySQL remains the implementation stack.
3. MySQL layered tenant isolation replaces PostgreSQL RLS.
4. Four initial portals and one active organization per login.
5. MTN and Airtel are the first payment integrations.
6. Email is the first notification channel.
7. Demo data is removed from production and isolated to development/test seeding.
