# Local database

The app uses XAMPP **MariaDB 10.4.27**, a MySQL-compatible server, at `127.0.0.1:3306`. Database: `neoteric_dms`. Runtime account: `neoteric_app`, restricted to SELECT/INSERT/UPDATE/DELETE in this database. The generated password is in the ignored `.env.local`; it is never included in the frontend bundle.

Start MySQL in XAMPP, then run `npm run dev -- --host 127.0.0.1`. Open http://localhost:8080. For a built application, use `npm run build` then `npm start` from the project directory. The production server defaults to loopback port 8080. MySQL TCP connections require the Node server build; this configuration does not deploy as a Cloudflare Worker.

## Tables

`companies`, `categories`, `subcategories`, `reference_values`, `suppliers`, `customers`, `items`, `invoices`, `invoice_items`, `grns`, `grn_items`, `payments`, `reminder_logs`, `app_state`, `app_users`, and `app_sessions`.

`stock_balances` is a SQL view calculating opening/received stock minus confirmed invoice quantities and its current cost valuation. Images, branding, snapshots and extended fields are in each record's validated JSON `data` column. Frequently queried fields have ordinary or generated SQL columns, including customer email, credit limit/days, invoice due date and paid amount. Foreign keys link companies, suppliers, customers, items, documents and lines. Payment rows record payments entered after connecting the database, including initial payments on newly confirmed invoices. Imported invoices retain their cumulative paid amount; historic payment dates cannot be reconstructed.

`database/schema.sql` and `database/columns.sql` define the schema. `npm run db:setup` creates/verifies it without dropping existing tables. Setup uses `DB_ADMIN_USER`/`DB_ADMIN_PASSWORD` environment variables, defaulting to this local XAMPP root account. Do not use the runtime app account for schema administration. Keep `.env.local` private and back up the database using XAMPP/phpMyAdmin before machine or server changes.

## Persistence and migration

The browser loads a database snapshot and sends explicit save commands. Domain validation runs again on the server inside an InnoDB transaction. A locked revision row serializes writes and rejects stale sessions, preventing duplicate posting and stock races. The interface reports success only after commit and does not fall back to browser-only saves. A failed connection shows an error and retry button.

If old localStorage records exist, a banner offers **Import browser records**. This one-time import creates separate companies with `IMP-...` codes and preserves original browser data and current database companies. Select an imported company in the company selector. Import validates records and rolls back completely on error. It does not send reminder emails. Import must be performed from the same browser and address that held the original records.

The initial database contains the app's existing sample company/catalog/customers. New companies start empty. The landing page provides a company chooser and a Settings shortcut to Super Admin. Super Admin lists database companies and provides Add Company, Edit settings and Open workspace. New company creation uses the same validated database save and appears immediately in the landing chooser and header selector. The first visit requires creating a Super Admin username and a password of at least 12 characters. Subsequent visits require sign-in. Super Admin has access to every company and can create companies and manage all users. Company Admin can manage users and settings only in their assigned company. Staff can create and update business records in their assigned company. Viewer can view and export records but cannot write. Company-scoped database snapshots and server-side write checks enforce these boundaries; changing company IDs or role fields in a request does not bypass them. Passwords are salted and hashed with scrypt. The server requires an authenticated session for database API access. Sessions expire after eight hours, use HttpOnly/SameSite cookies, and are invalidated by Logout. Logout is available in the top bar on all signed-in screens. Browser tabs are notified when a session is logged out. The API accepts local hostnames and same-origin write requests. The server currently reads the full installation snapshot and serializes writes, suitable for this small local installation; larger installations need paginated queries and narrower transaction scope. Delivery, collector, user management and other static demo modules have not become database-backed modules.

## Checks

- `npm run db:check`: verifies connection, schema, revision and stock view.
- `npm run db:test`: creates an isolated test company, verifies saves, SQL reloads, category changes, concurrent invoices, stock protection, GRN posting, payment entries, rollback and origin checks, then removes only that test company's records.
- `node --experimental-strip-types --test src/lib/catalog.test.ts src/lib/invoices.test.ts src/lib/business.test.ts src/lib/item-picker.test.ts`
- `npx tsc --noEmit` and `npm run build`.

## Existing server repair

During setup, `mysql.db` was already corrupt (467-byte data file; expected 16,384 bytes), preventing GRANT. Its `db.*` files were copied to `tmp/mysql-permissions-backup-...` before native `REPAIR TABLE mysql.db`. Repair and CHECK returned OK, but repair discarded three unreadable database-level permission rows. The new app grant was then created and tested. Other existing accounts may need their database-level grants restored; their credentials and business databases were not altered. The backup is excluded from version control.

Authentication check: `node --experimental-strip-types scripts/test-auth.ts` tests bootstrap, login, logout and expiry over HTTP on an installation with no existing administrator. It uses and removes only its temporary test administrator. Do not run the bootstrap test after creating your real administrator.

## Users and roles

Open **Super Admin > Users & Roles**, or **Administration > Users & Roles** inside a workspace. Add a user with a unique username, name, optional email, role, company and password of at least 12 characters. Company Admin is restricted to their own company and cannot grant Super Admin. Roles & permissions describes the four built-in roles.

Edit a user to change their profile, role/company (Super Admin only across companies), reset their password, or disable access. Leaving the password blank preserves it. Updates revoke that account's sessions immediately. A disabled account cannot sign in. You cannot disable or change the role/company of your own signed-in account, and the last active Super Admin is protected. Accounts are disabled rather than deleted. No credentials are sent by email automatically.

`node --experimental-strip-types scripts/test-roles.ts` runs HTTP integration checks using temporary users and two temporary companies, then removes only those fixtures. It tests company-scoped lists, company creation, user creation, cross-company denial, privilege escalation denial, staff/viewer permissions, password reset, disabling, company reassignment and session revocation. All existing business data and accounts are preserved.

After sign-in, Company Admin, Staff and Viewer accounts open their assigned company dashboard directly. The company landing page and company switcher are available only to Super Admin. The server-scoped snapshot selects the assigned company before the dashboard loads. Logout remains available to every role.
