# RentDesk Implementation Progress

This checklist tracks the master implementation brief against the current repository. Status means:

- **Not started**: no complete end-to-end implementation found.
- **In progress**: an existing partial implementation is being extended.
- **Implemented**: code is present; acceptance tests have not all been verified.
- **Tested**: focused automated tests pass.
- **Verified**: end-to-end workflow and relevant quality gates have been run successfully.
- **Blocked**: progress depends on an external prerequisite; the dependency is recorded below.

Do not treat a schema, route, demo screen, or API-only endpoint as a complete user-facing feature.

## Baseline

- The application has a Next.js client, Express/TypeScript API, MySQL database, modular migrations, Docker Compose, and existing authentication and property-management flows.
- Existing core workflows include organization-scoped management of users, buildings, floors, units, tenants, leases, payments, arrears, maintenance, reports, audit activity, and tenant account data.
- Authentication includes access tokens, refresh-session rotation/revocation, and TOTP MFA setup/verification.
- Payment recording now persists FIFO allocations against rent charges in the same transaction, computes cents with integer arithmetic, and records unapplied amounts. The migration is implemented but has not yet been applied to a database.
- Managers and finance roles can generate full-calendar-month rent charges for active leases. Runs are organization-scoped, use each lease's due day, skip partial-month leases, and are idempotent.
- Utility meters/readings, visitors/security incidents, revenue bookings, documents, and notifications have partial backend/schema groundwork; complete end-to-end workflows are not established.
- There is no checked-in implementation task breakdown or feature-spec artifact. The user-provided master prompt is the requirements baseline; `docs/PHASE_0_ARCHITECTURE.md` provides architecture direction.

## Modules

| ID | Module | Status | Remaining scope / evidence |
|---|---|---|---|
| A | Financial management | Not started | Chart of accounts, journals, ledger, periods, reconciliations, approvals, and financial statements are not complete. |
| B | Invoicing and billing | In progress | Full-month rent-charge generation is available to management/finance roles and is idempotent. Invoice lifecycle, billing adjustments, delivery, and tenant statements remain incomplete. |
| C | Payment management | In progress | Manual payment recording, receipts, transaction-reference uniqueness, and FIFO rent-charge updates exist. Per-charge allocations and unapplied amounts are now persisted transactionally with exact-cent calculations. Unapplied tenant-credit ledger, refunds, reversals, and reconciliation remain; migration runtime is not verified. |
| D | Expense management | Not started | Expense, supplier, attachment, approval, budget, and reporting workflows are not established. |
| E | Tenant 360 | In progress | Tenant profiles, account linking, tenant account data, and maintenance requests exist. Consolidated communication, document, complaint, deposit, move-in/out, and clearance history remain. |
| F | Advanced lease management | In progress | Lease create/read/update/renew/terminate exists. Templates, approvals, amendments, reminders, escalation, inspections, guarantors, and deposit settlement remain. |
| G | Document management | In progress | A document migration exists. Upload, secure storage, permissions, versioning, expiry, and complete UI/API workflows remain unverified. |
| H | Utility management | In progress | Meter and reading tables and basic meter endpoints exist. Reading entry/history, consumption, tariffs, billing, alerts, and reports remain. |
| I | Maintenance and facility management | In progress | Request create/list/update/cancel and tenant requests exist. Scheduling, assignment, quotations, work verification, inspections, and facility workflows remain. |
| J | Asset management | Not started | Asset lifecycle, warranty, depreciation, transfer, maintenance, and disposal workflows are not established. |
| K | Contractor and supplier management | Not started | Registration, quotations, work assignment, invoices, payment tracking, and performance workflows are not established. |
| L | Visitor and security management | In progress | Basic visitor logging and security-incident storage/endpoints exist. Check-out, vehicle/delivery records, investigations, handovers, and complete UI/reporting remain. |
| M | Parking management | Not started | A revenue-booking type includes parking, but dedicated parking inventory, allocation, fees, and violations are not established. |
| N | Vacancy and rental marketing | Not started | Public listings, inquiries, viewings, and applications are not established. |
| O | Communication and notifications | In progress | A notification migration exists. Provider adapters, templates, scheduling, delivery/retry tracking, preferences, and automated events remain. |
| P | Owner and management analytics | In progress | Operational dashboard and basic reports exist. Historical trends, expenses, net operating income, forecasts, comparisons, and role-specific analytics remain. |
| Q | SaaS subscription management | In progress | Organizations and memberships exist. Plans, trials, billing, entitlement enforcement, usage limits, suspension, and reactivation remain. |
| R | Security and system administration | In progress | Authentication, role checks, rate limiting, validation, audit logging, MFA, refresh sessions, and tenant-isolation tests exist. Granular permissions, recovery/verification, session UI, security-event monitoring, retention/export, and full security validation remain. |

## Execution order

1. Establish and keep the source-based baseline current.
2. Add auditable exact-decimal allocations to existing rent-charge payments.
3. Complete invoice and billing records, adjustments, delivery, and tenant statements before expanding payment allocation/refunds.
4. Implement the financial ledger and expense workflows with transactional posting and reversal support.
5. Extend tenant, lease, documents, utilities, maintenance, contractor, security, parking, and vacancy workflows in dependency-aware batches.
6. Complete notifications, analytics, SaaS subscription enforcement, and role-specific user interfaces.
7. Run cross-organization, financial-integrity, role-authorization, integration, production-build, deployment, and backup/restore verification.

## External dependencies and production gates

- Live MTN and Airtel connectivity requires provider credentials, callback configuration, and provider approval. Until then, only adapter/sandbox behavior may be verified.
- Email, SMS, WhatsApp, object storage, and push notifications require provider/configuration decisions before live delivery can be verified.
- Do not run destructive migrations, production migrations, production restores, or real financial transactions without explicit approval.
- Production readiness is not verified until secrets, demo-data separation, backups/restores, monitoring, deployment, and acceptance workflows are checked in their target environment.

## Batch log

| Batch | Scope | Status | Verification |
|---|---|---|---|
| 0 | Repository and feature baseline | In progress | Module inventory, core routes, financial service, role definitions, representative UI, migrations, and tests inspected. Detailed audit and verification of all workflows remains. |
| 1 | Unit and floor organization ownership | Tested | Unit create/update now validate building/floor ownership in the active organization; floor creation validates its building. API build and full server tests passed, including MySQL cross-organization regression coverage. |
| 2 | Persistent exact-decimal payment allocations | Tested | Added allocation and per-payment summary migrations, exact-cent FIFO allocation, payment validation, and receipt detail. API build, full server tests, focused allocation tests, and client production build passed. Database migration and live payment API path are not yet verified. |
| 3 | Monthly rent-charge generation | Tested | Added an organization-scoped manager/finance endpoint and manager billing action. Generates charges only for active leases covering a full calendar month, uses the lease due day, avoids duplicates, and audits each run. MySQL integration tests cover repeat runs, partial-month exclusion, and organization isolation; all 13 server tests and the server/client production builds passed. |
