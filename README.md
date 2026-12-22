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