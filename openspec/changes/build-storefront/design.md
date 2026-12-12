## Context

The workspace is empty. Node 24 and OpenSpec are available. See proposal.md for the requested business scope.

## Goals / Non-Goals

**Goals:** A single-machine, persistent application with transaction-safe inventory, guest checkout, protected administration, and inspectable email delivery.

**Non-Goals:** Payment verification APIs, customer accounts, tax computation, cloud provisioning, automatic shipping, and multi-instance scaling.

## Decisions

- Use React/Vite with an Express TypeScript server rather than a hosted commerce service: the app must run locally and retain the custom manual-payment flow.
- Use Node's SQLite driver and integer cents rather than an external database or floating-point currency. Transactions combine order snapshots, inventory updates, and the notification outbox.
- Store random admin session tokens as hashes in SQLite with HTTP-only same-site cookies; require same-origin JSON mutations and verify Origin when supplied. Rate limit login and checkout.
- Validate uploaded media by bytes, restrict to raster images and MP4/WebM video, generate filenames, and cap size at 30 MB. No SVG/HTML uploads.
- Use a persistent SMTP outbox and explicit development-only email capture. SMTP failures never roll back an already accepted order; the admin sees failures and can retry.
- Reserve on submission, retain reservations until admin action, restore only on pending-to-cancelled transition. Confirmation does not deduct stock again.
- Keep the shipping address optional for both fulfillment modes, as explicitly requested. Warn customers and admin that shipping arrangements may need follow-up.
- Use a random checkout reference as the Venmo note and idempotency key. Compare a canonical payload fingerprint before returning a replay result.

## Risks / Trade-offs

- [External payment cannot be verified automatically] -> Clearly label pending status and require admin confirmation.
- [Unpaid orders hold stock] -> Expose cancellation with stock restoration; automated expiration is out of scope.
- [Local disk is a single point of failure] -> Document backups of SQLite and media, and single-instance deployment.
- [SMTP is at-least-once] -> Keep a stable email message ID; an interrupted send can cause a duplicate email, never a duplicate order.
- [Stock or pricing can change while a customer pays] -> Revalidate on submission, show errors explicitly, and tell customers to contact the shop if payment was already sent.

## Migration Plan

Create schema on first startup and configure environment values. Build assets and start one server. Back up the data directory before future upgrades; rollback requires restoring matching application and database backups.
