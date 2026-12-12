# Fifi & Co.

A guest storefront with a password-protected admin portal, local product image/video uploads, persistent SQLite inventory, and manual Venmo payment confirmation. No payment is processed by this application.

## Requirements

- Node.js **24.15 or newer** (uses Node's built-in SQLite driver).
- npm.

## Start locally (PowerShell)

From the project directory:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before starting:

```dotenv
STORE_NAME="Fifi & Co."
VENMO_HANDLE=your-venmo-username
ADMIN_PASSWORD=replace-with-a-long-unique-password
ADMIN_EMAIL=you@example.com
MAIL_MODE=capture
```

- Use your actual public Venmo username, with or without `@`.
- Choose a unique admin password of at least **12 characters**. Do not commit `.env`.
- Without `ADMIN_PASSWORD`, admin login is disabled.
- Without `VENMO_HANDLE`, checkout is disabled.

Start the development server:

```powershell
npm run dev
```

Open **http://127.0.0.1:3000** for the store and **http://127.0.0.1:3000/admin** for administration. Keep the terminal running; press **Ctrl+C** to stop. Changes to `.env` require a restart.

The database starts empty. Sign in at `/admin`, add a product, set its price and available quantity, attach images/videos if desired, and save it. Products then appear in the storefront.

## Test checkout

1. Add products to the cart; no customer account is needed.
2. Enter name, email, phone, and an optional address.
3. Choose free in-person delivery or **$6 shipping**. Address is optional even for shipping; arrange missing details with the customer.
4. Review the total, send payment using the displayed Venmo handle, and include the displayed reference in the Venmo note.
5. Click **I sent payment** to submit the pending order and reserve stock.
6. In `/admin`, verify the payment in Venmo yourself, then confirm the order. Cancelling a pending order restores stock once.

Customer submission does **not** prove payment. Confirmation is always manual. Stock from one to four displays `Order soon, only {number} items left`; zero stock is sold out.

## Email: local capture versus real delivery

With `MAIL_MODE=capture`, notifications are saved as `.eml` files in `data\mail` rather than sent. Open those files in an email client or text editor. The admin portal labels these notifications **captured**, not delivered. The email worker runs on startup and every 15 seconds.

To send real email, configure your SMTP provider:

```dotenv
MAIL_MODE=smtp
ADMIN_EMAIL=you@example.com
MAIL_FROM=shop@example.com
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-username
SMTP_PASS=your-smtp-password
```

Use `SMTP_SECURE=true` for implicit TLS (typically port 465). Port 587 normally uses `false` with STARTTLS. Follow your email provider's settings and sender-verification requirements.

Failed emails remain visible in the admin portal. Check server logs and SMTP settings, restart after changing configuration, and retry the notification. Automatic retries stop after ten failed attempts; the admin retry action resets that count. An interrupted SMTP send can produce a duplicate email, but not a duplicate order.

## Build and run production assets

```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```

Production requires a configured Venmo handle, admin password, and real SMTP mode. **Serve production through HTTPS**: admin cookies are secure-only in production. Place the single application process behind an HTTPS reverse proxy that preserves the public Host and forwards requests securely; do not expose the development server publicly.

For a local-only check of built assets without HTTPS or live SMTP:

```powershell
npm run build
$env:NODE_ENV = "test"
npm start
```

Remove the shell override when returning to development:

```powershell
Remove-Item Env:NODE_ENV
```

## Validation and OpenSpec

```powershell
npm test
npm run build
openspec validate build-storefront --strict
```

The OpenSpec proposal, behavior specifications, design, and implementation checklist are in `openspec\changes\build-storefront`.

## Data, uploads, and operational limits

### Hosting

GitHub Pages is static-only and cannot run this application's Express backend, SQLite database, authenticated administration, file uploads, or email worker. Hosting only the frontend there would require a separately hosted backend and changes to API routing and authentication.

The simplest hosting arrangement for this version is a single Node.js 24+ server (for example, a small VPS) behind HTTPS, with a persistent disk for `DATA_DIR`. Keep the process running with a service manager and set up backups. The source code can live in a private GitHub repository; secrets and customer data must not.

Product names, prices, quantities, and orders are stored in SQLite. Product images and videos are stored in `data\uploads` and served publicly by the app. Do not rely on an ephemeral deployment filesystem. For larger-scale hosting, migrate media to object storage and use a managed database; that requires application changes.

- `data\store.sqlite`: products, inventory, order snapshots, admin sessions, and notification state.
- `data\uploads`: product media. Supported types: JPG, PNG, WebP, MP4, WebM; maximum **30 MB per file**, twelve attachments per product.
- `data\mail`: development-only email captures containing customer information.
- Override the storage directory using `DATA_DIR`; use persistent local storage.
- Back up the entire data directory with the application stopped, including any SQLite companion files. Restrict access: it contains customer personal data.
- Run **one application instance**. Local SQLite/files are not a distributed hosting setup.
- Pending orders reserve stock until the admin confirms or cancels them; there is no automatic expiration.
- An admin save is rejected if available stock changed while the editor was open. Close the editor, refresh, and reopen the product rather than overwriting a new order's reservation.
- Inventory is rechecked on submission. If stock changes after a customer sends Venmo payment, they must contact the shop for resolution.
- Prices are USD. No tax calculation, payment processing, refunds, shipping-label integration, or customer accounts are included.
- Unattached uploaded media is retained; remove abandoned files only after checking that no product uses them.

## Troubleshooting

- **Port already in use:** set `PORT` in `.env`, for example `PORT=3001`, restart, and use that port in the URL.
- **Admin cannot sign in:** confirm the password is configured, restart after changes, and use the exact same hostname throughout. Login is rate limited to ten attempts per fifteen minutes.
- **Checkout unavailable:** configure the real `VENMO_HANDLE` and restart.
- **No email received:** capture mode never sends real email. For SMTP, inspect notification state and server logs.
- **Cross-site request rejected:** use one origin consistently (do not mix `localhost` and `127.0.0.1`).
