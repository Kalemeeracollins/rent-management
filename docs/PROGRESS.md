# Premisely Development Progress

## Current phase

Phase 1 — Foundation and property management.

## Completed

- Inspected the existing Next.js, Express and MySQL repository.
- Confirmed the existing implementation will be preserved and extended.
- Recorded product, portal, tenancy, payment, communication and deployment decisions.
- Prepared the Phase 0 architecture, entity model, API baseline, security model and roadmap in `docs/PHASE_0_ARCHITECTURE.md`.
- Disabled automatic demo-account creation during API startup; demo data is now explicit test-seed behavior.
- Removed demo credentials and quick-fill accounts from the login screen.
- Added role-aware navigation for owner, manager, tenant and super administrator experiences.
- Required an active organization membership during login.
- Scoped user creation/listing/update, tenant operations, building operations, units, leases, payments, arrears, maintenance lists and portfolio dashboards to the active organization.
- Added organization membership creation when a management user is created.
- Scoped floor, unit, lease, maintenance, finance and report mutations/reads that were still using legacy unscoped queries.
- Corrected `/api/v1` route precedence so versioned authentication endpoints are reachable.
- Verified compiled API login for manager and tenant accounts; tenant access to the management dashboard returns HTTP 403.
- Added encrypted TOTP MFA enrollment and verification, with MFA enforced at login after activation.
- Added opaque 30-day refresh sessions with hashed tokens, revocation and one-time rotation.
- Added tenant account linking and self-service profile, account, charge, payment, lease and maintenance-request APIs.
- Added automatic client refresh-token rotation and a tenant account dashboard.
- Added and passed a database-backed two-organization isolation test against MySQL.
- Fixed duplicate React list keys across live building, tenant, payment, arrears, maintenance and tenant-account charge views.
- Split the Manager portal into `client/src/portals/manager/ManagerPortal.tsx` and `navigation.ts`, with a dedicated `/manager` entry point.

## In progress

- Organization subscription workflows remain scheduled for the later SaaS phase.

## Pending

- Remove demo/fallback production paths.
- Implement the approved foundation changes.
- Add production-safe test seeding.
- Add MySQL tenant-isolation and financial-integrity test suites.
- Implement MTN and Airtel provider adapters after credentials and callback details are available.

## Known risks

- Existing schema uses integer identifiers and MySQL; migration compatibility must be designed before introducing UUIDs.
- Existing worktree contains prior modifications and deleted documentation files; these have not been overwritten.
- On-premises backup and restore capability is not yet validated.

## Verification

- Server TypeScript typecheck: passed.
- Client production build: passed.
- `git diff --check`: passed.
- Standard `npm test`: blocked by the local Node runtime error `uv_os_get_passwd returned ENOMEM` in the tsx launcher.
- Compiled JavaScript test run: passed RBAC tests and the database-backed cross-tenant isolation test.

## Phase 1 status

Phase 1 requested foundation work is implemented and smoke-tested. Production deployment still requires real environment secrets, backup validation and payment-provider credentials.
