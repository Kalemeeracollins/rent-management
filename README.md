# RentDesk

A multi-tenant commercial building and tenant management platform. The Next.js PWA is the management interface and the Express REST API is backed by MySQL.

## Start

1. Copy `.env.example` to `.env` and replace the database password, MySQL root password, and `JWT_SECRET` with unique values. Production databases must exist before the API starts; the API migration user needs privileges to create/alter tables in the configured database.
2. Start MySQL. The API creates the `building_management` database, applies pending module migrations in dependency order, and only then starts listening. You can also run `npm run migrate` in `server` manually.
3. Run `npm install && npm run seed` in `server` to provision the owner and fictional tenant leases.
4. Run `npm start` in `server`.
5. Run `npm install && npm run dev` in `client`.
6. Open `http://localhost:3000`; sign in with `demo.owner@example.com` / `DemoPassword123!`.
7. API health: `http://localhost:4000/api/health`.

The users page supports server-side filtering by `search`, `role`, and `status`, with pagination via `page` and `limit`. Rooms can be created from the Rooms & shops page and assigned atomically to active tenants through the room assignment API.

Docker: `docker compose up --build` starts MySQL, API, and client. Run `docker compose exec api npm run seed` once MySQL is ready.

## Demo

The client includes fictional fallback records for two properties, tenants, balances, maintenance, reports, receipts, and audit activity. The API seed creates the same owner account and relational tenant/lease records. This is a demo credential and must be changed before production use.

## Architecture

`client` presents the management workspace. `server` owns authentication, authorization, validation, SQL access, financial transactions, and audit logging. Each database table is created by an idempotent migration in its owning `server/src/modules/*` directory. The migration runner tracks applied module migrations and serializes concurrent startup migrations with a MySQL advisory lock. Demo accounts are provisioned only outside production; production credentials must be provisioned separately.

## Feature inventory and gap-assessment brief

This inventory describes functionality present in the current codebase. A feature being implemented in code does not by itself mean it has been fully tested, deployed, or made production-ready.

### Existing functionality

- **Authentication and access:** Users can sign in to an organization workspace. The application has organization-scoped access checks, refresh-token rotation and revocation, and TOTP multi-factor authentication setup and verification.
- **Roles:** The server defines Super Admin, Owner, Manager, Admin, Accountant, Tenant, Caretaker, Security, Contractor, and Staff roles. The completeness of screens and permissions varies by role.
- **User and staff records:** Management users can be listed, created, and updated. The users page supports search, role and status filters, and pagination.
- **Organization context:** Authenticated users operate in an active organization. Organization-scoped reads and writes are implemented for core property, tenant, lease, payment, arrears, maintenance, and dashboard data. Super Admins can list organizations; users can retrieve their current organization.
- **Properties:** Buildings can be listed, created, updated, and archived. Floors can be managed. Units, rooms, offices, and shops can be listed, created, updated, assigned to tenants through lease workflows, and removed subject to lease constraints. Unit status and rent are tracked.
- **Tenants:** Tenant profiles can be created, viewed, updated, and archived. Profiles include contact and business details, notes, and optional links to tenant login accounts. Tenant lists support search and filters for profile status, occupancy, and building. A tenant profile does not require an assigned unit.
- **Leases:** Leases can be created, listed, viewed, updated, renewed, and terminated. Records include tenant, unit, lease dates, rent, security deposit, payment due day, status, and notes. The manager portal includes a lease register and create, renew, and terminate actions.
- **Rent and payments:** Authorized staff can record payments against a tenant, unit, and lease. Payment records include amount, date, method, and transaction details. Payment history and receipts are available. New payment recording stores FIFO allocations against rent charges in the same transaction, uses decimal-safe cent arithmetic, and records unapplied amounts. Receipts can show those allocations; older payments remain marked as having no recorded allocation history. Managers and finance roles can generate monthly rent charges for active leases covering the entire selected calendar month; the lease's payment due day is used, partial-month leases are skipped, and repeated runs do not duplicate charges. The system calculates arrears and shows amounts due, paid, outstanding, and overdue.
- **Maintenance:** Users with access can create and view maintenance requests with building, optional unit and tenant, priority, status, and cost details. Request statuses include Open, In Progress, On Hold, Completed, and Cancelled. Managers can update status and priority; authorized users can cancel requests. Tenant accounts can submit maintenance requests.
- **Dashboards:** Management dashboards show portfolio size, occupancy, expected and collected rent, outstanding balances, maintenance indicators, recent payments, overdue accounts, expiring leases, and recent activity.
- **Reports and audit:** Reports are available for rent collection, payments, occupancy, arrears, tenants, and maintenance. The manager portal can export displayed report data to CSV. Organization audit activity can be viewed by management roles.
- **Tenant account:** Tenant users can access their own profile/account information, charges, payment information, leases, and maintenance-request workflow.
- **Additional backend endpoints:** Basic API endpoints exist for utility meter setup, visitor logging, and revenue bookings. Do not assume these have complete user-facing screens or end-to-end workflows.

### Known incomplete or unconfirmed areas

- Organization subscriptions, plans, billing, usage limits, and suspension workflows are planned but not complete.
- MTN Mobile Money and Airtel Money production provider integrations are pending provider credentials and callback details. Payment methods in records do not mean online payment processing is fully integrated.
- The payment-allocation migration is implemented in source but has not yet been applied to a database; verify it in an approved development/test database before relying on allocation receipts.
- Full invoice lifecycle, billing adjustments, invoice delivery, tenant statements, payment reconciliation, refunds, expense management, double-entry accounting, and financial approval workflows are not confirmed as complete.
- Document management and notifications have underlying groundwork, but complete user-facing workflows are not confirmed.
- Utility meter, visitor, and booking endpoints are basic backend capabilities and may not have complete validation, screens, reporting, or operational workflows.
- Full workflows for contractor management, lease documents, tenant communications/reminders, and recurring charges are not confirmed.
- Demo/fallback records remain in parts of the client. Demo data must not be confused with live production data.
- Backup restoration, disaster recovery, production deployment hardening, and real payment-provider operation still require validation.

### Prompt to assess missing features

Use the inventory above as the current-state baseline and assess it against the needs of a complete commercial property-management system. Identify missing, incomplete, or risky capabilities. Do not treat planned or unconfirmed functionality as implemented. Separate confirmed functionality from partial or backend-only functionality.

Return:

1. A prioritized list of missing features by user role and business workflow, ranked Critical, High, Medium, or Low.
2. A brief assessment of which existing features appear complete, partial, or API-only.
3. Important security, privacy, financial-integrity, compliance, and operational risks.
4. A recommended implementation sequence, including dependencies between features.
5. Testable acceptance criteria for the highest-priority features.
6. Any decisions or questions that need product-owner input before implementation.

Base recommendations on the realities of commercial property management. Avoid recommending features that duplicate existing functionality, and state assumptions where requirements are unclear.

## Verification

- Client: `cd client && npm run build`
- API syntax: `cd server && node --check index.js`
- Tests: `cd server && npm test`

See `server/docs/` and `docs/` for deployment, security, API, database, demo, and testing notes.
npm run seed
Demo accounts:
Role	Email	Password
Super Admin	demo.superadmin@example.com	DemoPass123!
Owner	demo.owner@example.com	DemoPassword123!
Manager	demo.manager@example.com	DemoPass123!
Tenant	demo.tenant@example.com	DemoPass123!