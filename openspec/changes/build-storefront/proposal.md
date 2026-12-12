## Why

Fifi & Co. needs a small online storefront where guests can order products and pay externally with Venmo, while an administrator manages inventory and manually verifies payment.

## What Changes

- Add a responsive product catalog, cart, and guest checkout with no customer sign-in.
- Show configured Venmo instructions before the customer submits "I sent payment".
- Offer free in-person delivery or $6 shipping; shipping address is optional.
- Reserve inventory transactionally and notify the administrator of pending orders.
- Add password-protected product, media, inventory, and order administration.
- Display "Order soon, only {number} items left" for stock from one to four.

## Capabilities

### New Capabilities
- `storefront`: Guest shopping, Venmo checkout, inventory reservation, and pending-order notification.
- `administration`: Protected product/media management and manual order approval or cancellation.

### Modified Capabilities

None.

## Impact

New TypeScript web application, SQLite persistence, local media storage, SMTP integration, automated tests, and local setup documentation. No payment processor or cloud deployment.
