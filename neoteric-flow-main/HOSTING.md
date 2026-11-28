# Hosting and mobile access

Deployment destination: cPanel Setup Node.js App at https://neoterix.lk. No public deployment has been performed.

## cPanel setup

Use application root `Neoteric`, application URL `neoterix.lk` with an empty path,
Production mode, and startup file `app.cjs`. Select Node.js 24 when available
(the locally validated runtime). The CommonJS wrapper imports the built ESM server
for Passenger. Do not use the placeholder `app.js` shown by cPanel.

The cPanel wrapper enables `CPANEL_HTTPS_PROXY=1`: internal HTTP requests for
the exact APP_ORIGIN host are normalized to HTTPS before authentication,
origin checks, and cookie creation. Other hosts remain rejected. Enable
**Force HTTPS Redirect** for neoterix.lk in cPanel Domains; this startup wrapper
assumes TLS terminates at the hosting proxy. It does not trust forwarded host headers.

Build locally with `npm ci` and `npm run build`. Upload the complete `.output`
directory and `app.cjs` into the application root, including hidden files and
the generated server dependencies. Do not upload local `node_modules`,
`.env.local`, or database exports. The prebuilt Nitro output includes runtime
dependencies; it does not require running the source build in cPanel.

Set these environment variables in cPanel before restarting:

```text
APP_ORIGIN=https://neoterix.lk
DB_HOST=localhost
DB_PORT=3306
DB_NAME=<full cPanel database name, including account prefix>
DB_USER=<full cPanel database username, including account prefix>
DB_PASSWORD=<database password>
```

Use the database host supplied by your provider if it differs from localhost.
Leave PORT unset unless your provider specifies it; Passenger manages the listener.
Create a MySQL database and user in cPanel, assign the user to that database,
and import the application schema/data privately following the migration notes
below. Then save and restart the Node.js app. Verify HTTPS, login, saving a record,
and logout on the public domain. A local build/start check cannot validate the
host's Passenger configuration or its database connection.

## Application requirements

This project runs a persistent Node.js server and connects to MySQL/MariaDB. It cannot be uploaded as static HTML. The local validated runtime is Node.js 24.12.0. The host must support a Node application and database access.

1. Build from the project root with `npm ci` then `npm run build`.
2. Run with `npm start` from the project root. The entry point loads `.output/server/index.mjs`.
3. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and `APP_ORIGIN=https://your-real-domain` using hosting environment variables. Set `HOST=0.0.0.0` when the hosting platform requires it, and use its assigned `PORT`.
4. Configure HTTPS and a reverse proxy that preserves the public hostname and HTTPS scheme in the application request URL. Login and writes enforce exact same-origin requests. Test login, save, logout, and cookies through the public domain before handover.
5. Migrate the existing database using a private database export/import, including views and schema. Do not publish exports, `.env.local`, or database credentials under a web document root. Do not run local setup against an existing hosting database without checking host permissions and migration steps.
6. Back up the database before migration. Revoke migrated sessions (`DELETE FROM app_sessions`) on the destination so users sign in again. Keep the local database until the destination has been verified.

The app remains restricted to localhost when APP_ORIGIN is unset. An exact configured HTTPS origin enables hosting; arbitrary public hosts are not allowed.

## Mobile staff workflow

Open the public HTTPS domain in a phone browser and log in using a company staff account. Open Collector App / Mobile sales to view current stock, retail and wholesale prices, draft-order count and invoice outstanding balances. New order opens the invoice editor. Select a customer, select Retail/Wholesale, add items and Save Draft to collect an order without consuming stock. Confirm the invoice when the sale is approved. Orders & invoices opens saved records and payment/printing actions.

Internet access is required. Refresh retrieves the latest server records. Offline order submission is not implemented.

Customer self-service ordering is not implemented. Do not give customers staff accounts: staff accounts can access company business data. Customer ordering requires a separate customer-scoped login/catalog/order flow once the intended audience is confirmed.
