# Hosting and mobile access

Deployment destination is pending the hosting provider and domain. No public deployment has been performed.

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
